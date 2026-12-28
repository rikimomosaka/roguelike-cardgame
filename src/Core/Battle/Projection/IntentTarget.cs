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

    public static CombatActor? AtEnemyTurn(BattleState state, CombatActor? viewer)
    {
        if (viewer is null && !state.Allies.IsDefaultOrEmpty)
        {
            var primary = BattleParticipantAccess.GetPrimary(state);
            viewer = state.Allies.FirstOrDefault(a => a.InstanceId == primary.ActorInstanceId);
        }
        if (viewer is null || state.Phase is not (BattlePhase.PlayerInput or BattlePhase.PlayerAttacking))
            return viewer;

        const string id = BattleStatusIds.Vulnerable;
        if (viewer.GetStatus(id) <= 0) return viewer;
        int remaining = SideStatusCountdown.Remaining(viewer, StatusDefinition.Get(id));
        return viewer with { Statuses = remaining > 0
            ? viewer.Statuses.SetItem(id, remaining) : viewer.Statuses.Remove(id) };
    }

    // 先に実行される確定した弱体は、手薄に先立つ耐性の消費も含めて順に反映する。
    public static CombatActor? AfterEffect(BattleState state, CombatActor caster, CombatActor? target, CardEffect effect)
    {
        if (target is null || effect.Side != EffectSide.Enemy || effect.Action is not ("buff" or "debuff"))
            return target;
        var opponents = caster.Side == ActorSide.Enemy ? state.Allies : state.Enemies;
        bool applies = effect.Scope switch
        {
            EffectScope.Single => true,
            EffectScope.All => !effect.ExcludeCasterClass || target.CharacterClass != caster.CharacterClass,
            EffectScope.Random => opponents.Count(a => a.IsAlive) == 1 && target.IsAlive,
            _ => false,
        };
        return applies ? WithStatuses(target, effect) : target;
    }

    public static CombatActor WithStatuses(CombatActor actor, CardEffect effect)
    {
        var changes = effect.EffectiveStatusChanges();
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
        return actor with { Statuses = statuses };
    }
}
