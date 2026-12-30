using System;
using System.Collections.Generic;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// 「カード 1 枚の中の対象指定は、いつも同じ 1 体」の決まり（2026-12-16〜。docs/current-battle-status-spec.md の「攻撃の対象」）。
/// カードの効果は 1 つずつ実行するので、対象を決めるのは効果ごとではなく、カードの実行を始める時の 1 回だけにする。
/// アタック・弱体・位相・条件は、どれもここで決めた対象（root の Target…Index）を見る。
/// </summary>
internal static class CardTargetRules
{
    /// <summary>
    /// 味方が狙う敵の位置: 選んでいる敵が生きていればその敵、もういなければ、残っている敵のうち一番前の枠の敵。
    /// 敵が残っていなければ null。
    /// </summary>
    public static int? LivingEnemyIndex(BattleState state, int? selectedIndex)
    {
        if (selectedIndex is { } index && index >= 0 && index < state.Enemies.Length
            && state.Enemies[index].IsAlive)
            return index;

        int? front = null;
        for (int i = 0; i < state.Enemies.Length; i++)
        {
            if (!state.Enemies[i].IsAlive) continue;
            if (front is null || state.Enemies[i].SlotIndex < state.Enemies[front.Value].SlotIndex)
                front = i;
        }
        return front;
    }

    /// <summary>
    /// 味方のカード（残光の再実行・伏策・アーツ・レリック・特性など）の実行を始める時に呼ぶ。
    /// 選んでいる敵がもう倒れていれば、そのカードの対象を、残っている敵に決め直す。
    /// state は、使う側の参加者を root に投影したもの。
    /// </summary>
    public static BattleState BeginAllyCard(BattleState state)
    {
        int? target = LivingEnemyIndex(state, state.TargetEnemyIndex);
        // 敵が残っていなければ、選択は動かさない。
        return target is null || target == state.TargetEnemyIndex
            ? state
            : state with { TargetEnemyIndex = target };
    }

    // 味方を選んでいない時だけ、使用者自身へ。敵の単体行動で対象が消えた時は不発のまま。
    public static IReadOnlyList<CombatActor> SelectedAlly(BattleState state, CombatActor caster)
    {
        if (state.TargetAllyIndex is { } index)
            return (uint)index < (uint)state.Allies.Length ? [state.Allies[index]] : [];
        if (caster.Side == ActorSide.Ally)
            foreach (var actor in state.Allies)
                if (actor.InstanceId == caster.InstanceId) return [actor];
        return [];
    }

    /// <summary>
    /// 敵の行動の、アタック以外の効果の対象を、その行動のアタックと同じ味方にした状態を返す。
    /// プレイヤーが選んでいる味方（TargetAllyIndex）は関係ない。その味方がもう倒れていれば対象なし
    /// （同じ行動の残りのアタックが無駄になるのと同じ）。実行した後は、選択を元に戻すこと。
    /// </summary>
    public static BattleState AimEnemyAction(BattleState state, string? targetAllyInstanceId)
    {
        int? target = null;
        for (int i = 0; i < state.Allies.Length; i++)
        {
            if (state.Allies[i].IsAlive
                && string.Equals(state.Allies[i].InstanceId, targetAllyInstanceId, StringComparison.Ordinal))
            {
                target = i;
                break;
            }
        }
        return state with { TargetAllyIndex = target };
    }

    /// <summary>
    /// 「当たった時」の効果の対象。当たった敵の物なので、倒れていても別の敵へは移さない。
    /// ただし、同じカード・レリックの「当たった時」に単体アタックがある時は、そのアタックが残っている敵へ移るので、
    /// ほかの効果も同じ敵にする。
    /// </summary>
    public static int OnHitEnemyIndex(
        BattleState state, int hitEnemyIndex, IReadOnlyList<CardEffect> effects)
    {
        if (hitEnemyIndex < 0 || state.Enemies[hitEnemyIndex].IsAlive) return hitEnemyIndex;
        foreach (var effect in effects)
        {
            if (effect is { Trigger: "OnHit", Action: "attack", Scope: EffectScope.Single })
                return LivingEnemyIndex(state, state.TargetEnemyIndex) ?? hitEnemyIndex;
        }
        return hitEnemyIndex;
    }
}
