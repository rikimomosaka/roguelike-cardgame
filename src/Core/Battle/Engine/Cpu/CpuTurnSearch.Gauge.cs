using System.Collections.Immutable;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;

namespace RoguelikeCardGame.Core.Battle.Engine;

internal sealed partial class CpuTurnSearch
{
    // 通常の技は本探索で順序も比較済み。末尾に限定している技だけ、同じ技・札を
    // 実際に別の順で使い、戦闘結果を悪くせずゲージを多く残せる場合に限り入れ替える。
    private void TrySpendBeforeOverflow(Node best, List<CpuPlannedStep> steps)
    {
        if (best.Terminal || best.UsedRandom || _nodes + 2 > _totalCap
            || steps.Any(s => s.RevealsHiddenInfo)) return;
        var end = best;
        while (end.Step?.Kind == CpuPlannedStepKind.Skill) end = end.Parent!;
        if ((_guardFinish && end == best) || end.Depth == 0
            || Gauge(end.State) != BattleEngine.MaxComboGauge) return;
        if (!_guardFinish && (_context.FindActor(end.State) is not { } actor
            || !_catalog.TryGetEnemy(actor.DefinitionId, out var def)
            || (def.TacticalSkill?.GaugeCost == null && def.UltimateSkill?.GaugeCost == null))) return;

        // 上限に届いた札から試す。そこで必要量が揃うなら、次の札の直前も候補になる。
        var positions = new Stack<Node>();
        for (var n = end; n.Parent != null && n.Step?.Kind == CpuPlannedStepKind.Card
            && Gauge(n.State) == BattleEngine.MaxComboGauge; n = n.Parent)
            positions.Push(n.Parent);
        if (positions.Count == 0) return;

        var normal = new List<CpuPlannedStep>();
        var rng = new CpuSearchRng(_seed);
        var baseline = _guardFinish ? best.State : UseSkills(end.State, normal, rng);
        if (rng.Consumed > 0 || Gauge(baseline) >= Gauge(end.State)) return;
        foreach (var before in positions)
        {
            if (_nodes + 2 > _totalCap || _timeUp?.Invoke() == true) return;
            if (_context.FindActor(before.State)?.GetStatus(BattleStatusIds.Stagnation) > 0) continue;
            var earlier = new List<CpuPlannedStep>();
            BattleState changed;
            try
            {
                var trial = new CpuSearchRng(_seed);
                changed = UseSkills(before.State, earlier, trial);
                if (!_guardFinish && !normal.Select(s => s.SkillId).SequenceEqual(earlier.Select(s => s.SkillId))) continue;
                if (end.Depth + earlier.Count > _limits.MaxDepth) return;
                for (int i = before.Depth; i < end.Depth; i++)
                {
                    var step = steps[i];
                    var next = ApplyStep(changed, step, trial);
                    if (ReferenceEquals(changed, next) || trial.Consumed > 0 || next.Outcome != State.BattleOutcome.Pending) return;
                    changed = next;
                    earlier.Add(step with { PredictedFingerprint = CpuStateFingerprint.Compute(next) });
                }
            }
            catch (InvalidOperationException)
            {
                // 先払いで後続の条件・支払いを満たせない手順は除く。
                continue;
            }
            if (Gauge(changed) <= Gauge(baseline)) continue;
            if (_enemySummon && CpuCardPlayPolicy.SummonedEnemySkill(changed, _context.FindParticipant(changed)!, _catalog) != null)
                continue;

            // 自動技を含めた両順を同じ種で解決。条件・攻撃順・ジャストガードの違いも見る。
            var original = new Node { State = baseline };
            var candidate = new Node { State = changed };
            _nodes += 2;
            double a = Preview(baseline, 0, 1, out bool randomA, out var afterA, original);
            double b = Preview(changed, 0, 1, out bool randomB, out var afterB, candidate);
            if (randomA || randomB || original.Guard != candidate.Guard
                || Gauge(afterB) <= Gauge(afterA) || b + Epsilon < a) continue;
            steps.RemoveRange(before.Depth, steps.Count - before.Depth);
            steps.AddRange(earlier);
            best.StopValue += b - a;
            return;
        }

        int Gauge(BattleState state) => _context.FindParticipant(state)?.ComboGauge ?? 0;

        BattleState UseSkills(BattleState state, List<CpuPlannedStep> result, CpuSearchRng rng)
        {
            void Record(string id, BattleState after) => result.Add(new CpuPlannedStep(
                CpuPlannedStepKind.Skill, "", "", null, null, id, [], CpuStateFingerprint.Compute(after), false));
            if (_isEnemy)
            {
                var actions = ImmutableArray.CreateBuilder<CpuCommittedAction>();
                var enemy = _catalog.Enemies[_context.FindActor(state)!.DefinitionId];
                state = EnemyCardPlanner.PlanSkills(state, _actorId, enemy, [], actions);
                foreach (var action in actions) Record(action.SkillId!, action.StateAfter!);
                return state;
            }
            if (_guardFinish)
            {
                foreach (var step in steps.Skip(end.Depth))
                {
                    state = ApplyStep(state, step, rng);
                    Record(step.SkillId!, state);
                }
                return state;
            }
            // 自動使用は戦技と奥義の各1回まで。
            while (result.Count < 2 && _context.FindParticipant(state) is { } owner
                && CpuCardPlayPolicy.SummonedEnemySkill(state, owner, _catalog) is { } id)
            {
                state = BattleEngine.UseCharacterSkill(state, _participantId, id, _catalog, rng).Item1;
                Record(id, state);
            }
            return state;
        }
    }
}
