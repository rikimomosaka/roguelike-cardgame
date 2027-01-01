using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

internal static class ClassTraitRuntime
{
    internal static bool HasTrigger(CombatActor actor, ClassTraitTrigger trigger) =>
        actor.CharacterClass is { } owner && ClassTraitDefinition.For(owner).Trigger == trigger;

    private static CombatSource Source(CombatActor owner, ClassTraitDefinition trait) =>
        new(CombatSourceKind.CharacterTrait, owner.OwnerPlayerSlot ?? owner.SlotIndex,
            owner.InstanceId, owner.InstanceId, DefinitionId: trait.Id, Scope: trait.Trigger.ToString());

    internal static BattleEvent Activation(CombatActor owner, int order, int amount,
        string? targetId = null, int? hitIndex = null)
    {
        var trait = ClassTraitDefinition.For(owner.CharacterClass!.Value);
        return new(BattleEventKind.CharacterTraitTriggered, order, owner.InstanceId, targetId,
            Amount: amount, Note: trait.Id, HitIndex: hitIndex, Source: Source(owner, trait));
    }

    // 戦技・奥義は使用者を投影済み。先駆けは発動者ごとに投影してから同じ効果処理を通す。
    internal static BattleState OnSkillUsed(BattleState state, CombatActor caster,
        DataCatalog catalog, IRng rng, List<BattleEvent> events)
    {
        if (!HasTrigger(caster, ClassTraitTrigger.OnCharacterSkillUsed)) return state;
        var current = state.Allies.First(a => a.InstanceId == caster.InstanceId);
        return current.IsAlive ? ApplyToAllies(state, current, catalog, rng, events) : state;
    }

    internal static BattleState OnAttackDamage(BattleState state, CombatActor actor, DataCatalog catalog,
        IRng rng, List<BattleEvent> events, ref int order)
    {
        if (!actor.IsAlive || !HasTrigger(actor, ClassTraitTrigger.OnFirstAttackHpLossDealt) ||
            !BattleParticipantAccess.TryGetByActor(state, actor.InstanceId, out var owner))
            return state;
        var projected = BattleParticipantAccess.ProjectToRoot(state, owner.ParticipantId);
        var applied = new List<BattleEvent>();
        projected = ApplyToAllies(projected, actor, catalog, rng, applied);
        foreach (var ev in applied) events.Add(ev with { Order = order++ });
        return BattleParticipantAccess.CommitRootToParticipant(projected, owner.ParticipantId);
    }

    private static BattleState ApplyToAllies(BattleState state, CombatActor owner,
        DataCatalog catalog, IRng rng, List<BattleEvent> events)
    {
        var trait = ClassTraitDefinition.For(owner.CharacterClass!.Value);
        int uses = state.CharacterTraitUsesThisTurn.GetValueOrDefault(trait.Id);
        if (trait.UsesPerTurn > 0 && uses >= trait.UsesPerTurn) return state;
        var source = Source(owner, trait);
        // 味方全体への効果だけなので、予約済みの単体対象は変更しない。
        var (next, applied) = EffectApplier.Apply(state, owner,
            trait.Effect with { ExcludeCasterClass = true }, rng, catalog, source: source);
        // 上限や停滞で増えなくても初回は消費し、実際に付与した時だけ通知する。
        if (applied.Count > 0)
            events.Add(Activation(owner, events.Count, trait.Effect.Amount));
        foreach (var ev in applied)
            events.Add(ev with { Order = events.Count, Source = ev.Source ?? source });
        return next with
        {
            CharacterTraitUsesThisTurn = next.CharacterTraitUsesThisTurn.SetItem(trait.Id, uses + 1),
        };
    }

    // 通常の復活でもHPが戻らず、ActorDeath を出す直前にだけ呼ぶ。毒・反射・自傷も同じ判定。
    internal static bool TryRescue(ref BattleState state, CombatActor fallen,
        List<BattleEvent> events, ref int order, IRng rng, DataCatalog catalog, int? hitIndex = null)
    {
        if (fallen.IsAlive || fallen.Side != ActorSide.Ally) return false;
        if (state.RescueUsed || fallen.DefinitionId != "hero" || fallen.MaxHp <= 0)
        {
            state = GuardianCombatRules.ClearDownedSelections(state);
            return false;
        }
        var rescuer = state.Allies
            .Where(a => a.IsAlive && a.CharacterClass != fallen.CharacterClass &&
                HasTrigger(a, ClassTraitTrigger.OnFirstAllyHeroDown))
            .MinBy(a => a.SlotIndex);
        if (rescuer is null)
        {
            state = GuardianCombatRules.ClearDownedSelections(state);
            return false;
        }

        var trait = ClassTraitDefinition.For(rescuer.CharacterClass!.Value);
        int hp = Math.Min(fallen.MaxHp, trait.Effect.Amount);
        var actor = state.Allies.First(a => a.InstanceId == fallen.InstanceId);
        state = state with
        {
            RescueUsed = true,
            Allies = state.Allies.Replace(actor, actor with { CurrentHp = hp }),
        };
        events.Add(Activation(rescuer, order++, hp, fallen.InstanceId, hitIndex));
        events.Add(new(BattleEventKind.Heal, order++, rescuer.InstanceId, fallen.InstanceId,
            Amount: hp, Note: trait.Id, HitIndex: hitIndex, Source: Source(rescuer, trait)));
        if (hp > 0) state = EffectApplier.OnHealed(state, fallen.InstanceId, events, ref order, rng, catalog);
        return true;
    }
}
