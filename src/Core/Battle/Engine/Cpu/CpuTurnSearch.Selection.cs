using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Potions;
using Outcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome;

namespace RoguelikeCardGame.Core.Battle.Engine;

internal sealed partial class CpuTurnSearch
{
    private readonly record struct Sample(double Value, int Down, long HpLost, bool Win, bool Defeat,
        CpuItemHistory History, GuardResult Guard = default);

    // ゲージの増減やターン終了後のブロックからは、上限・停滞・肩代わりで判定を復元できない。
    // 先読み中の実際の判定を使い、確率手では各結果になる重みを標本ごとに足す。
    private readonly record struct GuardResult(double Perfect, double Safe, double Just, double Damage)
    {
        public GuardResult(bool just, long damage)
            : this(just && damage == 0 ? 1 : 0, damage == 0 ? 1 : 0, just ? 1 : 0, damage) { }

        public GuardResult Add(GuardResult other, double weight) => new(
            Perfect + other.Perfect * weight, Safe + other.Safe * weight,
            Just + other.Just * weight, Damage + other.Damage * weight);
    }

    private static int CompareGuard(Node a, Node b)
    {
        static (bool, double, double) Survival(Node n) => (Certain(n), -n.Defeats, -n.ExpectedLoss.Down);
        static (double, double, double, double) Guard(Node n) =>
            (Math.Round(n.Guard.Perfect, 9), Math.Round(n.Guard.Safe, 9),
             Math.Round(n.Guard.Just, 9), -Math.Round(n.Guard.Damage, 9));
        int result = Survival(a).CompareTo(Survival(b));
        if (result != 0) return result;
        result = Guard(a).CompareTo(Guard(b));
        if (result != 0) return result;
        // 同じゲージで同じ結果なら、戦技を繰り返すより奥義1回で済ませる。
        return (b.History.Carry, b.GuardCost).CompareTo((a.History.Carry, a.GuardCost));
    }

    private Sample Measure(BattleState state, double value, CpuItemHistory history)
    {
        var loss = AllyLoss(state);
        return new(value, loss.Down, loss.HpLost, state.Outcome == Outcome.Victory,
            state.Outcome == Outcome.Defeat, history, new GuardResult(false, loss.HpLost));
    }

    // 最初の確率手が劇薬なら、余った本体ノードだけで不発と各効果を分ける。
    // 後続にも確率手がある場合は標本のまま。比較用の通常4標本は増やさない。
    private IEnumerable<(double Weight, int[]? Choices)> Samples(Node node, int count, int spare)
    {
        Node? reveal = null;
        for (var n = node; n.Parent != null; n = n.Parent)
            if (n.Step!.RevealsHiddenInfo) reveal = n;
        var first = reveal?.Step;
        // 最初の抽選が試薬2本だけなら、4標本で同種と異種の全組み合わせを正確に比較できる。
        if (count == 4 && reveal?.Generated == 2 && _alchemy?.Fill is { Effects: [{ Action: "fillReagents" }] } fill
            && first?.SkillId == fill.Id)
        {
            for (int i = 0; i < 4; i++) yield return (0.25, [i / 2, i % 2]);
            yield break;
        }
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
        if (!_isEnemy && (_context.CanSpendItems || _guardFinish))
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
            var ranked = plans.Where(n => n.UsedRandom).OrderByDescending(n => n.StopValue);
            if (_guardFinish) ranked = ranked.OrderByDescending(n => n, Comparer<Node>.Create(CompareGuard));
            var random = ranked.ToList();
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
                // 素材が違う標本でも再現できる、生成までの手順を比較に残す。
                Keep(random.Where(n => n.Generated > 0 && n.History.Carry == 0)
                    .OrderByDescending(n => n.Generated).FirstOrDefault());
                Keep(random.FirstOrDefault(n => n.Generated > 0 && n.History.Carry == 0));
                Keep(random.Where(n => n.Filled > 0 && n.History.Carry == 0)
                    .OrderByDescending(n => n.Filled).FirstOrDefault());
                Keep(random.Where(n => n.Filled > 0 && n.History.Carry == 0 && n.History.Mixes == 0)
                    .OrderBy(n => n.AllyLoss).FirstOrDefault());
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
                if (_turnRemaining - _nodes < samples) break;
                var cases = Samples(n, samples, Math.Min(spare, _turnRemaining - _nodes - samples)).ToArray();
                spare -= Math.Max(0, cases.Length - samples);
                int beforeReplay = _nodes;
                double value = 0, down = 0, hp = 0, wins = 0, defeats = 0;
                GuardResult guard = default;
                bool comparable = true;
                for (int i = 0; i < cases.Length; i++)
                {
                    var (weight, choices) = cases[i];
                    var result = Replay(state, n, i, cases.Length, choices);
                    guard = guard.Add(result.Guard, weight);
                    value += result.Value * weight;
                    down += result.Down * weight;
                    hp += result.HpLost * weight;
                    if (result.Win) wins += weight;
                    if (result.Defeat) defeats += weight;
                    comparable &= result.History.Spent == n.History.Spent && result.History.Carry == n.History.Carry
                        && (n.History.Carry == 0 || result.History.Lost!.SetEquals(n.History.Lost!));
                }
                // 結果によって必要な消費が変わる場合、対照を取れない後続は採用しない。
                _replayNodes += Math.Min(samples, _nodes - beforeReplay);
                if (!comparable)
                {
                    if (_counts != null) _counts.ConsumptionMismatch++;
                    continue;
                }
                n.StopValue = value;
                n.Guard = guard;
                n.ExpectedLoss = (Math.Round(down, 9), Math.Round(hp, 9));
                n.Wins = Math.Round(wins, 9);
                n.Defeats = Math.Round(defeats, 9);
                plans.Add(n);
            }
        }
        stop = pending ? double.NegativeInfinity : root.StopValue;
        if (!_isEnemy && _context.CanSpendItems)
        {
            if (_context.Boss)
                plans.RemoveAll(n => n.History.Transfers > 0 && HasUnusedTransfer(n));
            int before = plans.Count;
            FilterCarry(plans, _context.Boss);
            if (_counts != null) _counts.CarryRejected = before - plans.Count;
        }
        Node? best = null;
        // 温存の対照は全候補から取った後。袋を触らない手順は召喚を含め通常の重みで比較する。
        Node? items = null, carried = null;
        foreach (var n in plans)
        {
            if (n.History.Spent == 0 && n.History.Mixes == 0)
            {
                if (best == null || (!_isEnemy && _context.CanSpendItems && Certain(n) != Certain(best)
                    ? Certain(n) : IsBetter(n, best))) best = n;
            }
            else if (n.History.Carry > 0)
            {
                if (carried == null || Prefer(n, carried)) carried = n;
            }
            else if (items == null || Prefer(n, items)) items = n;
        }
        if (items != null && (best == null || Prefer(items, best))) best = items;
        if (carried != null && (best == null || Prefer(carried, best))) best = carried;
        if (!_isEnemy && _limits.NextTurnLookahead && best != null)
            best = CompareNextTurn(plans, best);
        if (_counts != null && best != null)
        {
            _counts.Outscored = plans.Count - 1;
            _counts.CertainWin = !best.UsedRandom && best.Wins == 1;
            _counts.SampleWins = best.UsedRandom && best.Wins == 1;
        }
        return best;
    }

    private static bool HasUnusedTransfer(Node n)
    {
        var played = new HashSet<string>(StringComparer.Ordinal);
        for (; n.Parent != null; n = n.Parent)
        {
            if (n.Step!.Kind == CpuPlannedStepKind.Card) played.Add(n.Step.CardInstanceId);
            if (n.Step.Input?.First.Card != null && !played.Contains(n.Step.CardInstanceId)) return true;
        }
        return false;
    }

    // 調合品だけの使用回数では絞らない。持込品は合成で失った分も含めて比較する。
    private static void FilterCarry(List<Node> plans, bool boss)
    {
        if (plans.Count == 0) return;
        int max = plans.Max(n => n.History.Carry);
        if (max == 0) return;
        var least = new (double Down, double HpLost)[max + 1];
        var defeat = new double[max + 1];
        Array.Fill(least, (double.PositiveInfinity, double.PositiveInfinity));
        Array.Fill(defeat, double.PositiveInfinity);
        foreach (var n in plans)
        {
            int k = n.History.Carry;
            if (n.ExpectedLoss.CompareTo(least[k]) < 0) least[k] = n.ExpectedLoss;
            defeat[k] = Math.Min(defeat[k], n.Defeats);
        }
        for (int k = 1; k <= max; k++)
        {
            if (least[k - 1].CompareTo(least[k]) < 0) least[k] = least[k - 1];
            defeat[k] = Math.Min(defeat[k], defeat[k - 1]);
        }
        plans.RemoveAll(n =>
        {
            int fewer = n.History.Carry - 1;
            return fewer >= 0 && (double.IsInfinity(defeat[fewer]) || n.Defeats > defeat[fewer]
                || (boss ? n.ExpectedLoss.Down > least[fewer].Down
                    : n.ExpectedLoss.CompareTo(least[fewer]) >= 0));
        });
    }

    private static bool Certain(Node n) => !n.UsedRandom && n.Wins == 1;

    private bool Prefer(Node a, Node b)
    {
        if (_isEnemy || !_context.CanSpendItems) return IsBetter(a, b);
        bool winA = Certain(a), winB = Certain(b);
        if (winA != winB) return winA;
        if (a.Defeats != b.Defeats) return a.Defeats < b.Defeats;
        if (a.ExpectedLoss.Down != b.ExpectedLoss.Down) return a.ExpectedLoss.Down < b.ExpectedLoss.Down;
        if (_guardFinish)
        {
            int guard = CompareGuard(a, b);
            if (guard != 0) return guard > 0;
        }
        if (winA && a.ExpectedLoss != b.ExpectedLoss)
            return a.ExpectedLoss.HpLost < b.ExpectedLoss.HpLost;
        if (a.History.Carry == 0 && b.History.Carry == 0
            && (a.ExpectedLoss == default) != (b.ExpectedLoss == default))
            return a.ExpectedLoss == default;
        if (winA || Math.Abs(a.StopValue - b.StopValue) <= Epsilon)
        {
            if (!winA && a.ExpectedLoss == b.ExpectedLoss && a.History.Carry == b.History.Carry
                && a.Filled > 0 && b.Filled > 0 && a.Filled != b.Filled)
                return a.Filled > b.Filled;
            int order = (a.History.Carry, a.History.Spent, a.History.Mixes)
                .CompareTo((b.History.Carry, b.History.Spent, b.History.Mixes));
            if (order != 0) return order < 0;
            // 同等なら既知の素材でできる手を先に済ませ、生成後は実物で再計画する。
            if (!winA && a.ExpectedLoss == b.ExpectedLoss && a.UsedRandom && b.UsedRandom
                && a.Generated != b.Generated)
                return a.Generated > b.Generated;
        }
        return IsBetter(a, b);
    }
}
