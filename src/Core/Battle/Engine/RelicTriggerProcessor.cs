using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// Resolves per-effect relic triggers for the participant that owns them.
/// </summary>
internal static class RelicTriggerProcessor
{
    /// <summary>Legacy/root-compatible entry point. The current root owner fires.</summary>
    public static (BattleState, IReadOnlyList<BattleEvent>) Fire(
        BattleState state, string trigger,
        DataCatalog catalog, IRng rng, int orderStart,
        string? playingCardInstanceId = null)
    {
        var caster = ResolveLegacyRootCaster(state);
        return caster is null
            ? (state, Array.Empty<BattleEvent>())
            : FireProjectedInternal(
                state, caster.InstanceId, trigger, deadEnemyInstanceId: null,
                catalog, rng, orderStart, playingCardInstanceId);
    }

    /// <summary>
    /// Fires one participant's relics and commits independently owned resources.
    /// </summary>
    public static (BattleState, IReadOnlyList<BattleEvent>) FireForActor(
        BattleState state, string actorInstanceId, string trigger,
        DataCatalog catalog, IRng rng, int orderStart,
        string? playingCardInstanceId = null)
    {
        if (state.Participants.IsDefaultOrEmpty)
        {
            var legacyCaster = ResolveLegacyRootCaster(state);
            if (legacyCaster is null
                || !string.Equals(
                    legacyCaster.InstanceId, actorInstanceId,
                    StringComparison.Ordinal))
                return (state, Array.Empty<BattleEvent>());

            return FireProjectedInternal(
                state, actorInstanceId, trigger, deadEnemyInstanceId: null,
                catalog, rng, orderStart, playingCardInstanceId);
        }

        if (!BattleParticipantAccess.TryGetByActor(
                state, actorInstanceId, out var participant)
            || !IsLivingAlly(state, actorInstanceId))
            return (state, Array.Empty<BattleEvent>());

        var projected = BattleParticipantAccess.ProjectToRoot(
            state, participant.ParticipantId);
        var (processed, events) = FireProjectedInternal(
            projected, actorInstanceId, trigger, deadEnemyInstanceId: null,
            catalog, rng, orderStart, playingCardInstanceId);
        return (
            BattleParticipantAccess.CommitRootToParticipant(
                processed, participant.ParticipantId),
            events);
    }

    /// <summary>
    /// Entry point for a command whose participant resources are already
    /// projected to the root. Its outer command boundary owns the commit.
    /// </summary>
    public static (BattleState, IReadOnlyList<BattleEvent>) FireFromProjectedOwner(
        BattleState state, string actorInstanceId, string trigger,
        DataCatalog catalog, IRng rng, int orderStart,
        string? playingCardInstanceId = null)
    {
        if (!CanUseProjectedOwner(state, actorInstanceId))
            return (state, Array.Empty<BattleEvent>());

        return FireProjectedInternal(
            state, actorInstanceId, trigger, deadEnemyInstanceId: null,
            catalog, rng, orderStart, playingCardInstanceId);
    }

    /// <summary>Fires once for every living participant in actor-slot order.</summary>
    public static (BattleState, IReadOnlyList<BattleEvent>) FireForAllLivingParticipants(
        BattleState state, string trigger,
        DataCatalog catalog, IRng rng, int orderStart,
        string? playingCardInstanceId = null)
    {
        if (state.Participants.IsDefaultOrEmpty)
            return Fire(
                state, trigger, catalog, rng, orderStart,
                playingCardInstanceId);

        var participantIds = BattleParticipantAccess.InActorSlotOrder(state)
            .Where(participant => IsLivingAlly(state, participant.ActorInstanceId))
            .Select(participant => participant.ParticipantId)
            .ToArray();

        // Turn/resolution processors keep an in-flight primary in the root.
        var current = BattleParticipantAccess.CommitRootToParticipant(
            state, state.Participants[0].ParticipantId);
        var events = new List<BattleEvent>();
        int order = orderStart;
        foreach (string participantId in participantIds)
        {
            if (!BattleParticipantAccess.TryGet(
                    current, participantId, out var participant)
                || !IsLivingAlly(current, participant.ActorInstanceId))
                continue;

            var (after, fired) = FireForActor(
                current, participant.ActorInstanceId, trigger,
                catalog, rng, order, playingCardInstanceId);
            current = after;
            foreach (var battleEvent in fired)
                events.Add(battleEvent with { Order = order++ });
        }

        return (current, events);
    }

    /// <summary>
    /// Enemy death is global: every living participant-owned relic fires once.
    /// </summary>
    public static (BattleState, IReadOnlyList<BattleEvent>) FireOnEnemyDeath(
        BattleState state, string deadEnemyInstanceId,
        DataCatalog catalog, IRng rng, int orderStart,
        string? playingCardInstanceId = null)
    {
        if (state.Participants.IsDefaultOrEmpty)
        {
            var caster = ResolveLegacyRootCaster(state);
            return caster is null
                ? (state, Array.Empty<BattleEvent>())
                : FireProjectedInternal(
                    state, caster.InstanceId, "OnEnemyDeath",
                    deadEnemyInstanceId, catalog, rng, orderStart,
                    playingCardInstanceId);
        }

        var participantIds = BattleParticipantAccess.InActorSlotOrder(state)
            .Where(participant => IsLivingAlly(state, participant.ActorInstanceId))
            .Select(participant => participant.ParticipantId)
            .ToArray();
        var current = BattleParticipantAccess.CommitRootToParticipant(
            state, state.Participants[0].ParticipantId);
        var events = new List<BattleEvent>();
        int order = orderStart;

        foreach (string participantId in participantIds)
        {
            if (!BattleParticipantAccess.TryGet(
                    current, participantId, out var participant)
                || !IsLivingAlly(current, participant.ActorInstanceId))
                continue;

            var projected = BattleParticipantAccess.ProjectToRoot(
                current, participant.ParticipantId);
            var (processed, fired) = FireProjectedInternal(
                projected, participant.ActorInstanceId, "OnEnemyDeath",
                deadEnemyInstanceId, catalog, rng, order,
                playingCardInstanceId);
            current = BattleParticipantAccess.CommitRootToParticipant(
                processed, participant.ParticipantId);
            foreach (var battleEvent in fired)
                events.Add(battleEvent with { Order = order++ });
        }

        return (current, events);
    }

    /// <summary>
    /// Fires relic OnHit effects for one target. Ownership comes from the attack
    /// source actor, never from the compatibility primary.
    /// </summary>
    public static (BattleState, IReadOnlyList<BattleEvent>) FireOnHit(
        BattleState state, string targetInstanceId, HitContext hitContext,
        DataCatalog catalog, IRng rng, int orderStart,
        string? playingCardInstanceId = null)
    {
        string? actorInstanceId = ResolveSourceActorId(state, hitContext.Source);
        if (actorInstanceId is null)
            return (state, Array.Empty<BattleEvent>());

        if (state.Participants.IsDefaultOrEmpty)
            return FireOnHitProjectedInternal(
                state, actorInstanceId, targetInstanceId, hitContext,
                catalog, rng, orderStart, playingCardInstanceId);

        if (!BattleParticipantAccess.TryGetByActor(
                state, actorInstanceId, out var participant)
            || !IsLivingAlly(state, actorInstanceId))
            return (state, Array.Empty<BattleEvent>());

        var projected = BattleParticipantAccess.ProjectToRoot(
            state, participant.ParticipantId);
        var (processed, events) = FireOnHitProjectedInternal(
            projected, actorInstanceId, targetInstanceId, hitContext,
            catalog, rng, orderStart, playingCardInstanceId);
        return (
            BattleParticipantAccess.CommitRootToParticipant(
                processed, participant.ParticipantId),
            events);
    }

    private static (BattleState, IReadOnlyList<BattleEvent>) FireOnHitProjectedInternal(
        BattleState state, string actorInstanceId, string targetInstanceId,
        HitContext hitContext, DataCatalog catalog, IRng rng, int orderStart,
        string? playingCardInstanceId)
    {
        var events = new List<BattleEvent>();
        var current = state;
        int order = orderStart;
        var caster = FindLivingAlly(current, actorInstanceId);
        if (caster is null) return (current, events);

        foreach (var relicId in current.OwnedRelicIds.ToArray())
        {
            if (!catalog.TryGetRelic(relicId, out var definition)
                || !definition.Implemented)
                continue;

            for (int effectIndex = 0;
                 effectIndex < definition.Effects.Count;
                 effectIndex++)
            {
                var effect = definition.Effects[effectIndex];
                if (effect.Trigger != "OnHit" || !TryActivate(ref current, caster, definition, effectIndex, rng, playingCardInstanceId))
                    continue;

                int? oldEnemyTarget = current.TargetEnemyIndex;
                int? oldAllyTarget = current.TargetAllyIndex;
                int enemyIndex = CardTargetRules.OnHitEnemyIndex(
                    current, FindIndex(current.Enemies, targetInstanceId), definition.Effects);
                int allyIndex = FindIndex(current.Allies, targetInstanceId);
                if (enemyIndex >= 0)
                    current = current with { TargetEnemyIndex = enemyIndex };
                if (allyIndex >= 0)
                    current = current with { TargetAllyIndex = allyIndex };

                var source = CreateSource(
                    current, caster, CombatSourceKind.RelicEffect,
                    relicId, instanceId: null, effectIndex, effect);
                var triggeredContext = hitContext.CreateChild(
                    hitContext.DamageType, source, "OnHit");
                var targetedEffect = TargetOnHitEffect(effect, enemyIndex);
                var (afterEffect, fired) = EffectApplier.Apply(
                    current, caster, targetedEffect, rng, catalog, source,
                    triggeredContext.CauseChain, playingCardInstanceId);
                current = afterEffect with
                {
                    TargetEnemyIndex = oldEnemyTarget,
                    TargetAllyIndex = oldAllyTarget,
                };

                foreach (var battleEvent in fired)
                {
                    string note = string.IsNullOrEmpty(battleEvent.Note)
                        ? $"relic:{relicId};OnHit"
                        : $"{battleEvent.Note};relic:{relicId};OnHit";
                    events.Add(battleEvent with
                    {
                        Order = order++,
                        Note = note,
                        Source = source,
                        CauseChain = triggeredContext.CauseChain,
                    });
                }

                caster = FindLivingAlly(current, actorInstanceId);
                if (caster is null) return (current, events);
            }
        }

        return (current, events);
    }

    private static (BattleState, IReadOnlyList<BattleEvent>) FireProjectedInternal(
        BattleState state, string actorInstanceId, string trigger,
        string? deadEnemyInstanceId, DataCatalog catalog, IRng rng,
        int orderStart, string? playingCardInstanceId)
    {
        var events = new List<BattleEvent>();
        // 敵を倒した時など、選んでいる敵がもう倒れていれば、対象（アタックも弱体も同じ 1 体）を決め直す。
        var current = CardTargetRules.BeginAllyCard(state);
        int order = orderStart;
        var caster = FindLivingAlly(current, actorInstanceId);
        if (caster is null) return (state, events);

        foreach (var relicId in current.OwnedRelicIds.ToArray())
        {
            if (!catalog.TryGetRelic(relicId, out var definition)
                || !definition.Implemented)
                continue;

            for (int effectIndex = 0;
                 effectIndex < definition.Effects.Count;
                 effectIndex++)
            {
                var effect = definition.Effects[effectIndex];
            var timing = effect is { Action: "electricalDamage", Trigger: "OnTurnEnd" }
                    ? "BeforeLightning" : effect.Trigger;
                    if (string.IsNullOrEmpty(timing) || timing != trigger) continue;
                var resolving = current.ResolvingRelicEffects;
                var key = (caster.InstanceId, relicId, effectIndex);
                bool nested = trigger is "OnCardDiscarded" or "OnCardExhausted";
                if (nested && resolving.Contains(key) ||
                    !TryActivate(ref current, caster, definition, effectIndex, rng, playingCardInstanceId))
                    continue;

                var source = CreateSource(
                    current, caster, CombatSourceKind.RelicEffect,
                    relicId, instanceId: null, effectIndex, effect);
                var (afterEffect, fired) = EffectApplier.Apply(
                    nested ? current with { ResolvingRelicEffects = resolving.Add(key) } : current,
                    caster, effect, rng, catalog, source,
                    playingCardInstanceId: playingCardInstanceId);
                current = nested ? afterEffect with { ResolvingRelicEffects = resolving } : afterEffect;
                foreach (var battleEvent in fired)
                {
                    string suffix = deadEnemyInstanceId is null
                        ? string.Empty
                        : $";deadEnemy:{deadEnemyInstanceId}";
                    string prefix = $"relic:{relicId}{suffix}";
                    string note = string.IsNullOrEmpty(battleEvent.Note)
                        ? prefix
                        : $"{battleEvent.Note};{prefix}";
                    events.Add(battleEvent with
                    {
                        Order = order++,
                        Note = note,
                        Source = battleEvent.Source ?? source,
                    });
                }

                caster = FindLivingAlly(current, actorInstanceId);
                if (caster is null) break;
            }

            if (caster is null) break;
        }

        return (current, events);
    }

    private static CombatSource CreateSource(
        BattleState state, CombatActor caster, CombatSourceKind kind,
        string definitionId, string? instanceId, int effectIndex,
        CardEffect effect)
    {
        int? ownerSlot = caster.OwnerPlayerSlot ?? caster.SlotIndex;
        if (!state.Participants.IsDefaultOrEmpty
            && BattleParticipantAccess.TryGetByActor(
                state, caster.InstanceId, out var participant))
            ownerSlot = participant.OwnerPlayerSlot;

        return new CombatSource(
            kind,
            OwnerSlot: ownerSlot,
            OwnerInstanceId: caster.InstanceId,
            ActorInstanceId: caster.InstanceId,
            DefinitionId: definitionId,
            InstanceId: instanceId,
            EffectIndex: effectIndex,
            Scope: effect.Scope.ToString().ToLowerInvariant());
    }

    private static CardEffect TargetOnHitEffect(
        CardEffect effect, int enemyIndex) =>
        effect.Scope == EffectScope.Self
            || (effect.Action == "attack"
                && effect.Scope is EffectScope.Random or EffectScope.All)
            ? effect
            : effect with
            {
                Scope = EffectScope.Single,
                Side = enemyIndex >= 0
                    ? EffectSide.Enemy
                    : EffectSide.Ally,
            };

    private static bool TryActivate(ref BattleState state, CombatActor caster, Relics.RelicDefinition relic,
        int index, IRng rng, string? playingCardInstanceId)
    {
        var effect = relic.Effects[index];
        // レリック ID に「:」は使えない。無制限の既存品ではキーも作らない。
        var key = relic.UsesPerTurn > 0 ? $"{caster.InstanceId}:{relic.Id}:{index}" : null;
        int count = key == null ? 0 : state.RelicUsesThisTurn.GetValueOrDefault(key);
        if (relic.UseLimit?.Remaining(state, caster, $"relic:{relic.Id}:{index}") > 0 ||
            key != null && count >= relic.UsesPerTurn ||
            state.ComboCount < effect.ComboMin || state.MaxComboThisTurn < effect.MaxComboMin ||
            !EffectConditionEvaluator.IsMet(state, caster, effect, playingCardInstanceId) ||
            !PassesChance(effect, rng)) return false;
        // 入れ子の発動より先に数える。条件不成立・確率不発では消費しない。
        if (relic.UseLimit != null) state = relic.UseLimit.Spend(state, caster, $"relic:{relic.Id}:{index}");
        if (key != null)
            state = state with { RelicUsesThisTurn = state.RelicUsesThisTurn.SetItem(key, count + 1) };
        return true;
    }

    private static bool PassesChance(CardEffect effect, IRng rng)
    {
        int chance = effect.ChancePercent ?? 100;
        return chance > 0
            && (chance >= 100 || rng.NextInt(0, 100) < chance);
    }

    private static string? ResolveSourceActorId(
        BattleState state, CombatSource source)
    {
        if (!string.IsNullOrWhiteSpace(source.ActorInstanceId))
        {
            string actorId = source.ActorInstanceId!;
            if (state.Participants.IsDefaultOrEmpty)
            {
                var hero = ResolveLegacyRootCaster(state);
                return hero is not null
                    && string.Equals(hero.InstanceId, actorId, StringComparison.Ordinal)
                    ? actorId
                    : null;
            }

            if (BattleParticipantAccess.TryGetByActor(state, actorId, out _))
                return actorId;
        }

        if (!string.IsNullOrWhiteSpace(source.OwnerInstanceId))
        {
            string ownerId = source.OwnerInstanceId!;
            if (!state.Participants.IsDefaultOrEmpty
                && BattleParticipantAccess.TryGetByActor(state, ownerId, out _))
                return ownerId;
            var hero = ResolveLegacyRootCaster(state);
            if (state.Participants.IsDefaultOrEmpty
                && hero is not null
                && string.Equals(hero.InstanceId, ownerId, StringComparison.Ordinal))
                return ownerId;
        }

        return state.Participants.IsDefaultOrEmpty
            ? ResolveLegacyRootCaster(state)?.InstanceId
            : null;
    }

    private static bool CanUseProjectedOwner(
        BattleState state, string actorInstanceId)
    {
        if (state.Participants.IsDefaultOrEmpty)
        {
            var hero = ResolveLegacyRootCaster(state);
            return hero is not null
                && string.Equals(
                    hero.InstanceId, actorInstanceId,
                    StringComparison.Ordinal);
        }

        return BattleParticipantAccess.TryGetByActor(
                state, actorInstanceId, out _)
            && IsLivingAlly(state, actorInstanceId);
    }

    private static CombatActor? ResolveLegacyRootCaster(BattleState state) =>
        ProvisionalSoloHeroOwnerResolver.Resolve(state)?.Hero;

    private static bool IsLivingAlly(
        BattleState state, string actorInstanceId) =>
        FindLivingAlly(state, actorInstanceId) is not null;

    private static CombatActor? FindLivingAlly(
        BattleState state, string actorInstanceId) =>
        state.Allies.FirstOrDefault(actor =>
            actor.IsAlive
            && string.Equals(
                actor.InstanceId, actorInstanceId,
                StringComparison.Ordinal));

    private static int FindIndex(
        ImmutableArray<CombatActor> actors, string instanceId)
    {
        for (int i = 0; i < actors.Length; i++)
            if (string.Equals(
                    actors[i].InstanceId, instanceId,
                    StringComparison.Ordinal))
                return i;
        return -1;
    }
}
