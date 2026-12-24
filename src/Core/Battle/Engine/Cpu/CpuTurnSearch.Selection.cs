using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Potions;
using Outcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome;

namespace RoguelikeCardGame.Core.Battle.Engine;

internal sealed partial class CpuTurnSearch
{
    private readonly record struct Sample(double Value, int Down, long HpLost, bool Win, bool Defeat,
        CpuItemHistory History);

    private Sample Measure(BattleState state, double value, CpuItemHistory history)
    {
        var loss = AllyLoss(state);
        return new(value, loss.Down, loss.HpLost, state.Outcome == Outcome.Victory,
            state.Outcome == Outcome.Defeat, history);
    }

    // 最初の確率手が劇薬なら、余った本体ノードだけで不発と各効果を分ける。
    // 後続にも確率手がある場合は標本のまま。比較用の通常4標本は増やさない。
    private static IEnumerable<(double Weight, int[]? Choices)> Samples(Node node, int count, int spare)
    {
        CpuPlannedStep? first = null;
        for (var n = node; n.Parent != null; n = n.Parent)
            if (n.Step!.RevealsHiddenInfo) first = n.Step;
        if (first is { Kind: CpuPlannedStepKind.Backpack, CardDefinitionId: Alchemy.Smoke or Alchemy.Eclipse })
        {
            bool smoke = first.CardDefinitionId == Alchemy.Smoke;
            int effects = Alchemy.EnemyDebuffs.Length;
            if (effects + (smoke ? 1 : 0) <= count + spare)
            {
                double chance = smoke ? Alchemy.SmokeChancePercent / 100.0 : 1;
                if (smoke) yield return (1 - chance, [99]);
                for (int i = 0; i < effects; i++)
                    yield return (chance / effects, smoke ? [0, i] : [i]);
                yield break;
            }
        }
        for (int i = 0; i < count; i++) yield return (1.0 / count, null);
    }

    // 確定手は全て比較に残す。確率手は初回の当たり外れで温存判定を行わない。
    private Node? SelectPlan(BattleState state, Node root, bool pending, out double stop, out int samples)
    {
        var plans = new List<Node>(_all.Count + 1);
        if (!pending) plans.Add(root);
        if (!_isEnemy && _context.CanSpendItems)
            plans.AddRange(_all);
        else
        {
            // 消耗品の比較が不要な探索は従来どおり、初手ごとの最善だけを残す。
            var byRoot = new Dictionary<int, Node>();
            foreach (var n in _all)
                if (!byRoot.TryGetValue(n.RootIndex, out var current) || IsBetter(n, current))
                    byRoot[n.RootIndex] = n;
            plans.AddRange(byRoot.OrderBy(p => p.Key).Select(p => p.Value));
        }
        samples = 1;
        if (_limits.RandomSampleCount > 1 && plans.Any(n => n.UsedRandom))
        {
            samples = _limits.RandomSampleCount;
            var random = plans.Where(n => n.UsedRandom).OrderByDescending(n => n.StopValue).ToList();
            var replay = new List<Node>();
            void Keep(Node? node)
            {
                if (node != null && replay.Count < MaxReplayCandidates && !replay.Contains(node))
                    replay.Add(node);
            }
            if (root.UsedRandom && !pending) Keep(root);
            if (!_isEnemy && _context.CanSpendItems)
            {
                Keep(random.FirstOrDefault(n => n.History.Spent == 0));
                Keep(random.FirstOrDefault(n => n.History.Spent == 1 && n.History.Carry == 0));
                Keep(random.FirstOrDefault(n => n.History.Mixes == 0 && n.History.Spent > 0));
                Keep(random.FirstOrDefault(n => n.History.Mixes > 0 && n.History.Spent > 0));
            }
            foreach (var group in random.GroupBy(n => n.RootIndex)) Keep(group.First());
            foreach (var n in random) Keep(n);
            plans.RemoveAll(n => n.UsedRandom);
            int spare = Math.Max(0, _totalCap - _nodes);
            foreach (var n in replay)
            {
                var cases = Samples(n, samples, spare).ToArray();
                spare -= Math.Max(0, cases.Length - samples);
                int beforeReplay = _nodes;
                double value = 0, down = 0, hp = 0, wins = 0, defeats = 0;
                bool comparable = true;
                for (int i = 0; i < cases.Length; i++)
                {
                    var (weight, choices) = cases[i];
                    var result = Replay(state, n, i, cases.Length, choices);
                    value += result.Value * weight;
                    down += result.Down * weight;
                    hp += result.HpLost * weight;
                    if (result.Win) wins += weight;
                    if (result.Defeat) defeats += weight;
                    comparable &= result.History.Spent == n.History.Spent && result.History.Carry == n.History.Carry;
                }
                // 結果によって必要な消費が変わる場合、対照を取れない後続は採用しない。
                _replayNodes += Math.Min(samples, _nodes - beforeReplay);
                if (!comparable) continue;
                n.StopValue = value;
                n.ExpectedLoss = (Math.Round(down, 9), Math.Round(hp, 9));
                n.Wins = Math.Round(wins, 9);
                n.Defeats = Math.Round(defeats, 9);
                plans.Add(n);
            }
        }
        stop = pending ? double.NegativeInfinity : root.StopValue;
        if (!_isEnemy && _context.CanSpendItems)
        {
            // 調合品の連打で同じ被弾にできる時、持込1個で済む案を先に除く。
            Filter(plans, n => n.History.Carry);
            Filter(plans, n => n.History.Spent);
        }
        Node? best = null;
        foreach (var n in plans)
            if (best == null || Prefer(n, best)) best = n;
        return best;
    }

    private static void Filter(List<Node> plans, Func<Node, int> cost)
    {
        if (plans.Count == 0) return;
        int max = plans.Max(cost);
        if (max == 0) return;
        var least = new (double Down, double HpLost)[max + 1];
        var defeat = new double[max + 1];
        Array.Fill(least, (double.PositiveInfinity, double.PositiveInfinity));
        Array.Fill(defeat, double.PositiveInfinity);
        foreach (var n in plans)
        {
            int k = cost(n);
            if (n.ExpectedLoss.CompareTo(least[k]) < 0) least[k] = n.ExpectedLoss;
            defeat[k] = Math.Min(defeat[k], n.Defeats);
        }
        for (int k = 1; k <= max; k++)
        {
            if (least[k - 1].CompareTo(least[k]) < 0) least[k] = least[k - 1];
            defeat[k] = Math.Min(defeat[k], defeat[k - 1]);
        }
        plans.RemoveAll(n => cost(n) > 0 && (double.IsInfinity(defeat[cost(n) - 1])
            || n.Defeats > defeat[cost(n) - 1] || n.ExpectedLoss.CompareTo(least[cost(n) - 1]) >= 0));
    }

    private bool Prefer(Node a, Node b)
    {
        if (_isEnemy || !_context.CanSpendItems) return IsBetter(a, b);
        bool winA = !a.UsedRandom && a.Wins == 1, winB = !b.UsedRandom && b.Wins == 1;
        if (winA != winB) return winA;
        if (winA && a.ExpectedLoss == b.ExpectedLoss && a.History.Carry == b.History.Carry)
        {
            int order = (a.History.Spent, a.History.Mixes).CompareTo((b.History.Spent, b.History.Mixes));
            if (order != 0) return order < 0;
        }
        if (a.Defeats != b.Defeats) return a.Defeats < b.Defeats;
        if (a.ExpectedLoss.Down != b.ExpectedLoss.Down) return a.ExpectedLoss.Down < b.ExpectedLoss.Down;
        if (a.History.Carry == 0 && b.History.Carry == 0 && (a.History.Uses > 0 || b.History.Uses > 0)
            && (a.ExpectedLoss == default) != (b.ExpectedLoss == default))
            return a.ExpectedLoss == default;
        if (Math.Abs(a.StopValue - b.StopValue) <= Epsilon && a.History.Mixes != b.History.Mixes)
            return a.History.Mixes < b.History.Mixes;
        return IsBetter(a, b);
    }
}
