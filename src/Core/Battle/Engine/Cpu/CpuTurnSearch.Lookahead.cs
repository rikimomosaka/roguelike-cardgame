using System.Collections.Immutable;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using Outcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome;

namespace RoguelikeCardGame.Core.Battle.Engine;

internal sealed partial class CpuTurnSearch
{
    private const int NextSamples = 2;
    private const int NextNodes = 32;
    private const int MaxFinalists = 6;
    private const double CloseGap = 0.5;
    private const double ReserveGap = 8;

    // 当ターンの探索・対象調整・確率手の比較が終わって余った枠だけを使う。
    // 抽選や未知札の後は実物が見えてから再計画するので、仮の結果で今の順位を変えない。
    private Node CompareNextTurn(List<Node> plans, Node best)
    {
        static bool Stable(Node n)
        {
            if (n.Terminal || n.UsedRandom || n.Wins != 0 || n.Defeats != 0 || n.ExpectedLoss.Down != 0)
                return false;
            for (; n.Parent != null; n = n.Parent)
                if (n.Step!.RevealsHiddenInfo) return false;
            return true;
        }

        if (!_cardsAllowed || plans.Count < 2 || _nodes + MaxFinalists + 2 * NextSamples * NextNodes > _totalCap
            || !Stable(best) || _timeUp?.Invoke() == true) return best;

        // 同じ結果に至る手順違いは飛ばす。温存条件・防御調整で劣る案を点差で復活させない。
        var others = plans.Where(n => n != best && best.StopValue - n.StopValue <= ReserveGap
                && n.StopValue <= best.StopValue + Epsilon && Stable(n)
                && (!_guardFinish || CompareGuard(best, n) == 0)
                && !(_context.CanSpendItems && best.History.Carry == 0 && n.History.Carry == 0
                    && best.ExpectedLoss == default && n.ExpectedLoss != default))
            .OrderByDescending(n => n.StopValue).Take(MaxFinalists - 1);
        BattleState? first = null;
        foreach (var other in others)
        {
            if (_timeUp?.Invoke() == true) break;
            first ??= End(best);
            var second = End(other);
            if (first.PendingTurnResolution != null || second.PendingTurnResolution != null
                || first.Outcome != Outcome.Pending || second.Outcome != Outcome.Pending) break;
            if (_context.FindParticipant(first) is not { } x || _context.FindParticipant(second) is not { } y)
                break; // 退場した召喚ユニットは次の手を選べない。
            bool reserve = x.ComboGauge != y.ComboGauge || !x.Backpack.Items.SequenceEqual(y.Backpack.Items)
                || Changed(first.Allies, second.Allies) || Changed(first.Enemies, second.Enemies);
            if (!reserve && CpuStateFingerprint.Compute(first, _participantId)
                == CpuStateFingerprint.Compute(second, _participantId)) continue;
            double gap = best.StopValue - other.StopValue;
            if (!reserve && gap > CloseGap) break;

            // 同一の基点で測った二つの終端評価を半分ずつ。片方の仮勝利だけでは覆さない。
            CpuSearchStatistics.Current?.StartLookahead();
            bool changed = true;
            for (int i = 0; i < NextSamples; i++)
            {
                ulong seed = CpuSearchRng.Mix(_seed, 0xD000UL + (ulong)i);
                if (Forecast(first, seed) is not double a || Forecast(second, seed) is not double b)
                    return best;
                changed &= b - a > gap + Epsilon;
            }
            CpuSearchStatistics.Current?.RecordLookahead(changed);
            return changed ? other : best;
        }
        return best;

        BattleState End(Node candidate)
        {
            _nodes++;
            Preview(candidate.State, 0, 1, out _, out var end, candidate);
            return end;
        }

        static bool Changed(ImmutableArray<CombatActor> left, ImmutableArray<CombatActor> right)
        {
            foreach (var actor in left)
            {
                var other = right.FirstOrDefault(c => c.InstanceId == actor.InstanceId);
                if (other == null || !actor.IsAlive || !other.IsAlive) continue;
                if (actor.EffectiveBlock() != other.EffectiveBlock() || actor.Phase != other.Phase
                    || actor.Statuses.Count != other.Statuses.Count
                    || actor.Statuses.Any(p => other.GetStatus(p.Key) != p.Value)) return true;
            }
            return false;
        }
    }

    private double? Forecast(BattleState end, ulong seed)
    {
        if (_timeUp?.Invoke() == true) return null;
        // 敵の手札・山・再生履歴は標本に持ち込まない。捨札も個体順にして引き直しを揃える。
        var state = end with
        {
            EnemyPlanningActions = [],
            EnemyParticipants = [.. end.EnemyParticipants.Select(p => p with
            {
                Hand = [], DrawPile = [], DiscardPile = [], ExhaustPile = [],
                UsedCharacterSkillIdsThisTurn = [], CharacterSkillUsesThisTurn = p.CharacterSkillUsesThisTurn.Clear(),
                ComboCount = 0, MaxComboThisTurn = 0,
            })],
        };
        foreach (var p in BattleParticipantAccess.EffectiveParticipants(state))
            state = BattleParticipantAccess.Replace(state, p with
            {
                DrawPile = Shuffled(p.DrawPile, new CpuSearchRng(seed)),
                DiscardPile = [.. p.DiscardPile.OrderBy(c => c.InstanceId, StringComparer.Ordinal)],
            });
        var (started, _) = TurnStartProcessor.Process(state, new CpuSearchRng(CpuSearchRng.Mix(seed, 1)), _catalog);
        state = BattleParticipantTurnLifecycle.CommitPrimaryRoot(started);
        if (state.PendingTurnResolution != null) return null;
        if (state.Outcome != Outcome.Pending) return CpuStateEvaluator.Evaluate(state, _context);
        if (_context.FindActor(state) is not { IsAlive: true } || _context.FindParticipant(state) == null)
            return null;
        state = state with { Phase = BattlePhase.PlayerInput };
        foreach (var owner in BattleParticipantAccess.EffectiveParticipants(state))
            state = GuardianCombatRules.FollowSelection(state, owner.ActorInstanceId, owner.TargetAllyIndex);
        foreach (var enemyId in BattleEngine.ActorIdsBySlot(state.Enemies))
        {
            var enemy = state.Enemies.First(e => e.InstanceId == enemyId);
            if (!enemy.IsAlive || !_catalog.TryGetEnemy(enemy.DefinitionId, out var def) || !def.IsCardControlled)
                continue;
            int index = state.Enemies.IndexOf(enemy);
            var forecast = enemy with { PlannedEffects = MeanIntent(enemy, def) };
            state = state with { Enemies = state.Enemies.SetItem(index, forecast) };
            state = EnemyCardPlanner.PreviewSkills(state, enemy.InstanceId, def);
        }

        // 次ターンは同じ探索を小さく一度だけ。得点の基準（デッキ・持込消失等）は今の根に固定。
        var limits = _limits with { NextTurnLookahead = false, BeamWidth = 1, MaxTargetVariants = 0,
            RandomSampleCount = 1, MaxNodesPerPlan = NextNodes };
        var search = new CpuTurnSearch(state, false, _participantId, _actorId, _priorities, _cardsAllowed,
            _catalog, limits, NextNodes, _timeUp, seed, _context);
        var plan = search.Search(state);
        _nodes += plan.NodesUsed;
        return plan.Incomplete || _timeUp?.Invoke() == true ? null : plan.Value;
    }

    // 公開デッキの枚数加重平均。多段は基礎量を合算し、攻勢・守勢や萎縮の補正は解決時に通す。
    private ImmutableArray<PlannedCardEffect> MeanIntent(CombatActor actor, EnemyDefinition def)
    {
        int count = def.EffectiveDeck.Sum(e => e.Count);
        int plays = Math.Min(count, Math.Min(def.DrawPerTurn, def.EnergyPerTurn));
        if (plays <= 0) return [];
        var totals = new Dictionary<(string Action, EffectScope Scope), double>();
        foreach (var entry in def.EffectiveDeck)
        {
            if (!_catalog.TryGetCard(entry.CardId, out var card)) continue;
            foreach (var effect in EffectsOf(card, entry.Upgraded))
            {
                if (effect.Action is not ("attack" or "block")) continue;
                int value = effect.AmountSource switch
                {
                    "selfAttack" => AmountSourceEvaluator.Scale(actor.AttackPower, effect.AmountScalePercent),
                    "selfDefense" => AmountSourceEvaluator.Scale(actor.DefensePower, effect.AmountScalePercent),
                    _ => effect.Amount,
                };
                var key = (effect.Action, effect.Scope);
                totals[key] = totals.GetValueOrDefault(key)
                    + (double)value * entry.Count * effect.Repeat * (effect.ChancePercent ?? 100) / 100;
            }
        }
        var source = new CombatSource(CombatSourceKind.CardEffect, actor.SlotIndex, actor.InstanceId, actor.InstanceId);
        var result = ImmutableArray.CreateBuilder<PlannedCardEffect>();
        foreach (var ((action, scope), total) in totals)
        {
            int amount = (int)Math.Round(total * plays / count);
            if (amount <= 0) continue;
            EffectSide? side = scope == EffectScope.Self ? null : action == "attack" ? EffectSide.Enemy : EffectSide.Ally;
            result.Add(new(new CardEffect(action, scope, side, amount), source));
        }
        return result.ToImmutable();
    }
}
