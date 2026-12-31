using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Cards;

namespace RoguelikeCardGame.Core.Battle.Projection;

/// <summary>予約を当ててみる相手。実際の選択・乱数・行動記録には触れない。</summary>
internal static class IntentTarget
{
    public static CombatActor? SelectedEnemy(BattleState state, CombatActor attacker)
    {
        int? selected = BattleParticipantAccess.TryGetByActor(state, attacker.InstanceId, out var owner)
            ? owner.TargetEnemyIndex : state.TargetEnemyIndex;
        return CardTargetRules.LivingEnemyIndex(state, selected) is { } index ? state.Enemies[index] : null;
    }

    public static CombatActor? AtEnemyTurn(BattleState state, CombatActor enemy, CombatActor? viewer)
    {
        if (viewer is null && !state.Allies.IsDefaultOrEmpty)
        {
            var primary = BattleParticipantAccess.GetPrimary(state);
            viewer = state.Allies.FirstOrDefault(a => a.InstanceId == primary.ActorInstanceId);
        }
        if (viewer is null) return null;
        if (state.Phase is BattlePhase.PlayerInput or BattlePhase.PlayerAttacking)
        {
            // 解除される先頭のバフも、敵行動の直前に残っているものから選ぶ。
            foreach (var id in viewer.Statuses.Keys)
            {
                var def = StatusDefinition.Get(id);
                if (def.TickDirection != StatusTickDirection.Decrement) continue;
                int remaining = SideStatusCountdown.Remaining(viewer, def);
                viewer = viewer with { Statuses = remaining > 0
                    ? viewer.Statuses.SetItem(id, remaining) : viewer.Statuses.Remove(id) };
            }
        }

        // 胞子雲など先行する敵の弱体も有効。先行者の単体効果は本来の対象だけに届く。
        foreach (var previous in state.Enemies.Where(e => e.IsAlive && e.SlotIndex < enemy.SlotIndex)
                     .OrderBy(e => e.SlotIndex))
        {
            foreach (var planned in previous.PlannedEffects)
            {
                var effect = planned.Effect;
                if (effect.Action is not ("buff" or "debuff" or "dispelBuff")) continue;
                viewer = AfterEffect(state, previous, viewer, effect);
            }
        }
        return viewer;
    }

    // 先に実行される確定した弱体は、手薄に先立つ耐性の消費も含めて順に反映する。
    [return: System.Diagnostics.CodeAnalysis.NotNullIfNotNull(nameof(target))]
    public static CombatActor? AfterEffect(BattleState state, CombatActor caster, CombatActor? target, CardEffect effect)
    {
        if (target is null || effect.Side != EffectSide.Enemy || effect.Action is not ("buff" or "debuff" or "dispelBuff"))
            return target;
        var opponents = caster.Side == ActorSide.Enemy ? state.Allies : state.Enemies;
        bool applies = effect.Scope switch
        {
            EffectScope.Single => caster.Side != ActorSide.Enemy
                || EffectApplier.AimedTarget(opponents, effect.Aim)?.InstanceId == target.InstanceId,
            EffectScope.All => !effect.ExcludeCasterClass || target.CharacterClass != caster.CharacterClass,
            EffectScope.Random => opponents.Count(a => a.IsAlive) == 1 && target.IsAlive,
            _ => false,
        };
        if (!applies) return target;
        if (effect.Action == "dispelBuff")
            return EffectApplier.Dispellable(target, true).Aggregate(target, EffectApplier.Dispel);
        if (caster.Side == ActorSide.Enemy && target.GetStatus("marked") > 0
            && effect.EffectiveStatusChanges().Any(c => c.Name == "marked")) return target;
        return WithStatuses(target, effect);
    }

    public static CombatActor WithStatuses(CombatActor actor, CardEffect effect)
    {
        var changes = effect.EffectiveStatusChanges();
        if (EffectApplier.BlocksStatusGroup(actor, effect.Action, changes)) return actor;
        if (actor.GetStatus(BattleStatusIds.Resistance) > 0 &&
            changes.Any(change => EffectApplier.IsHarmfulStatusChange(effect.Action, change)))
            return BattleStatusRules.Decrement(actor, BattleStatusIds.Resistance);

        var statuses = actor.Statuses;
        foreach (var change in changes)
        {
            var (amount, _, signed) = EffectApplier.StatusValue(statuses.GetValueOrDefault(change.Name), change);
            statuses = amount == 0 || (!signed && amount < 0)
                ? statuses.Remove(change.Name) : statuses.SetItem(change.Name, amount);
        }
        return (actor with { Statuses = statuses }).CrackBlock(statuses.GetValueOrDefault("crack") - actor.GetStatus("crack"));
    }
}
