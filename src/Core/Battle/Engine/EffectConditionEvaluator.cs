using System;
using System.Linq;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// 効果の条件（<see cref="EffectCondition"/>、2026-12-08〜）を今の戦闘の状態で判定する。副作用なし。
/// state は、使う側の参加者を root に投影したもの（手札・除外・このターンに使ったカードは root を見る）。
/// </summary>
internal static class EffectConditionEvaluator
{
    /// <param name="selfCardInstanceId">
    /// 使っている（または発動した）カード自身。手札の枚数を見る条件では数えない。
    /// </param>
    public static bool IsMet(
        BattleState state, CombatActor caster, CardEffect effect, string? selfCardInstanceId = null)
    {
        if (effect.Condition is not { } condition) return true;
        int value = condition.Value ?? 0;
        switch (condition.Type)
        {
            case "targetCrackAtLeast": return Target(state, caster)?.GetStatus("crack") >= value;
            case "energyAtLeast": return state.Energy >= value;
            case "gaugeAtLeast": return state.ComboGauge >= value;
            case "chargeAtLeast": return Latest(state, caster).Charge >= value;
            case EffectConditions.TargetHasStatus:
                return Target(state, caster) is { } statusTarget
                    && !string.IsNullOrEmpty(condition.Name)
                    && statusTarget.GetStatus(condition.Name) > 0;
            case EffectConditions.SelfHasStatus:
                return !string.IsNullOrEmpty(condition.Name)
                    && Latest(state, caster).GetStatus(condition.Name) > 0;
            case EffectConditions.TargetHpAtMost:
                return Target(state, caster) is { } hpTarget && HpAtMost(hpTarget, value);
            case EffectConditions.SelfHpAtMost:
                return HpAtMost(Latest(state, caster), value);
            case EffectConditions.HandAtMost:
                return OtherHandCount(state, selfCardInstanceId) <= value;
            case EffectConditions.SelfBlockAtLeast:
                return Latest(state, caster).EffectiveBlock() >= value;
            case EffectConditions.HandAtLeast:
                return OtherHandCount(state, selfCardInstanceId) >= value;
            case EffectConditions.ExileAtLeast:
                return state.ExhaustPile.Length >= value;
            case EffectConditions.DiscardAtLeast:
                return state.DiscardPile.Length >= value;
            case EffectConditions.CardsPlayedAtLeast:
                return state.PlayedCardHistoryThisTurn.Length >= value;
            case EffectConditions.CardsPlayedAtMost:
                return state.PlayedCardHistoryThisTurn.Length <= value;
            case EffectConditions.ComboAtMost:
                return state.ComboCount <= value;
            case EffectConditions.ComboAtLeast:
                return state.ComboCount >= value;
            default:
                // データの検査で弾いている。知らない条件は満たさない扱いにする。
                return false;
        }
    }

    private static bool HpAtMost(CombatActor actor, int percent) =>
        (long)actor.CurrentHp * 100 <= (long)actor.MaxHp * percent;

    private static int OtherHandCount(BattleState state, string? selfCardInstanceId) =>
        selfCardInstanceId is null
            ? state.Hand.Length
            : state.Hand.Count(card => !string.Equals(card.InstanceId, selfCardInstanceId, StringComparison.Ordinal));

    /// <summary>効果の途中で変わった後の自身（状態異常・HP は state 側が最新）。</summary>
    private static CombatActor Latest(BattleState state, CombatActor caster) =>
        state.Allies.Concat(state.Enemies).FirstOrDefault(actor =>
            string.Equals(actor.InstanceId, caster.InstanceId, StringComparison.Ordinal)) ?? caster;

    /// <summary>
    /// 今の対象。味方が使う時は選んでいる敵（倒れていれば先頭の生きている敵）、敵が使う時は先頭の生きている味方。
    /// </summary>
    private static CombatActor? Target(BattleState state, CombatActor caster)
    {
        if (caster.Side == ActorSide.Ally)
            return CardTargetRules.LivingEnemyIndex(state, state.TargetEnemyIndex) is { } index
                ? state.Enemies[index]
                : null;
        return state.Allies.Where(ally => ally.IsAlive).OrderBy(ally => ally.SlotIndex).FirstOrDefault();
    }
}
