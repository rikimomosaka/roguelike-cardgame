using System;
using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

public static partial class BattleEngine
{
    /// <summary>
    /// 戦闘内でポーションを使用する。第 6 公開 API。
    /// Phase=PlayerInput 限定、cost なし、コンボ更新なし、捨札移動なし。
    /// effects は EffectApplier.Apply で順次適用、効果の前に個体を取り出す。
    /// 親 spec §7-3 / §8-1 / 10.2.E spec §4 参照。
    /// </summary>
    public static (BattleState, IReadOnlyList<BattleEvent>) UsePotion(
        BattleState state,
        int itemId,
        int? targetEnemyIndex,
        int? targetAllyIndex,
        IRng rng,
        DataCatalog catalog)
    {
        RejectIfParticipantReady(state, participantId: null, "UsePotion");
        var (next, events) = UsePotionForActor(
            state,
            casterActorInstanceId: null,
            itemId,
            targetEnemyIndex,
            targetAllyIndex,
            rng,
            catalog);
        if (!next.Participants.IsDefaultOrEmpty)
        {
            next = BattleParticipantAccess.CommitRootToParticipant(
                next, next.Participants[0].ParticipantId);
        }
        (next, events) = ApplyOutcomeAfterPlanningCommand(next, events);
        return (IncrementActionRevision(next), events);
    }

    public static (BattleState, IReadOnlyList<BattleEvent>) UsePotion(
        BattleState state,
        string participantId,
        int itemId,
        int? targetEnemyIndex,
        int? targetAllyIndex,
        IRng rng,
        DataCatalog catalog)
    {
        if (!BattleParticipantAccess.TryGet(state, participantId, out var participant))
            throw new InvalidOperationException(
                $"Battle participant '{participantId}' does not exist.");
        RejectIfParticipantReady(state, participantId, "UsePotion");
        var projected = BattleParticipantAccess.ProjectToRoot(state, participantId);
        var (processed, events) = UsePotionForActor(
            projected,
            participant.ActorInstanceId,
            itemId,
            targetEnemyIndex,
            targetAllyIndex,
            rng,
            catalog);
        var committed = BattleParticipantAccess.CommitRootToParticipant(
            processed, participantId);
        (committed, events) = ApplyOutcomeAfterPlanningCommand(
            committed, events);
        return (IncrementActionRevision(committed), events);
    }

    private static (BattleState, IReadOnlyList<BattleEvent>) UsePotionForActor(
        BattleState state,
        string? casterActorInstanceId,
        int itemId,
        int? targetEnemyIndex,
        int? targetAllyIndex,
        IRng rng,
        DataCatalog catalog)
    {
        if (state.Phase != BattlePhase.PlayerInput)
            throw new InvalidOperationException(
                $"UsePotion requires Phase=PlayerInput, got {state.Phase}");
        RejectWhileCardChoiceIsPending(state, "UsePotion");

        var item = state.Backpack.Get(itemId);
        if (item.Card != null || state.Backpack.HasOutside)
            throw new InvalidOperationException("消耗品を使える状態ではありません。");
        if (targetEnemyIndex is { } e && (e < 0 || e >= state.Enemies.Length || !state.Enemies[e].IsAlive)
            || targetAllyIndex is { } a && (a < 0 || a >= state.Allies.Length || !state.Allies[a].IsAlive))
            throw new InvalidOperationException("対象がいません。");
        var potionId = item.DefinitionId;

        if (!catalog.TryGetPotion(potionId, out var def))
            throw new InvalidOperationException($"potion '{potionId}' not in catalog");
        if (def.Effects.Any(e => e.Action == "clearCharge") && targetEnemyIndex.HasValue == targetAllyIndex.HasValue)
            throw new InvalidOperationException("味方か敵1人を選んでください。");
        if (catalog.Medicines.ContainsKey(def.Id)
            && (def.TargetSide == Cards.EffectSide.Enemy
                ? targetEnemyIndex == null || targetAllyIndex != null
                : targetAllyIndex == null || targetEnemyIndex != null))
            throw new InvalidOperationException("薬の対象を選んでください。");
        if (PotionUsageTracker.HasReachedLimit(state, def.Id, def.UsesPerTurn))
            throw new InvalidOperationException(
                $"potion '{def.Id}' has reached its per-turn usage limit");

        var caster = casterActorInstanceId is null
            ? ProvisionalSoloHeroOwnerResolver.Resolve(state)?.Hero
            : state.Allies.FirstOrDefault(actor =>
                actor.IsAlive
                && string.Equals(
                    actor.InstanceId,
                    casterActorInstanceId,
                    StringComparison.Ordinal));
        if (caster is null)
            throw new InvalidOperationException("potion owner is not available");

        // 効果中の X はこの個体を消費した後のマス数を使う。
        if (def.UseLimit is { } limit)
        {
            if (limit.Remaining(state, caster, "potion:" + def.Id) > 0)
                throw new InvalidOperationException("消耗品の再使用待ちです");
            state = limit.Spend(state, caster, "potion:" + def.Id);
        }
        state = state with { Backpack = state.Backpack.UsePotion(itemId) };
        var s = targetAllyIndex is { } selectedAlly
            ? SelectAllyTarget(state, selectedAlly, caster.InstanceId)
            : state;
        // カードと同じく、ポーションと一緒に渡された対象も「対象を選び直してから使う」のと同じ。
        if (targetEnemyIndex is { } selectedEnemy)
        {
            s = SelectEnemyTarget(s, selectedEnemy, caster.InstanceId);
        }
        if (targetEnemyIndex != null || targetAllyIndex != null)
        {
            caster = s.Allies.First(actor =>
                string.Equals(actor.InstanceId, caster.InstanceId, StringComparison.Ordinal));
        }
        s = PotionUsageTracker.MarkUsed(s, def.Id, def.UsesPerTurn);

        var useSource = new CombatSource(
            CombatSourceKind.PotionEffect,
            OwnerSlot: caster.OwnerPlayerSlot ?? caster.SlotIndex,
            OwnerInstanceId: caster.OwnerActorInstanceId ?? caster.InstanceId,
            ActorInstanceId: caster.InstanceId,
            DefinitionId: def.Id);
        var events = new List<BattleEvent>
        {
            new(BattleEventKind.UsePotion, Order: 0,
                CasterInstanceId: caster.InstanceId,
                CardId: def.Id,
                Amount: itemId,
                Source: useSource),
        };
        int order = 1;

        if (item.Brewed)
        {
            var trait = CharacterTraitRuntime.TryTrigger(s, caster.InstanceId,
                CharacterTraitTrigger.OnBrewedItemUsed, catalog, rng, orderStart: order);
            s = trait.State;
            events.AddRange(trait.Events);
            order += trait.Events.Count;
        }

        var effects = Potions.Alchemy.RollEffects(def, rng);
        for (int effectIndex = 0; effectIndex < effects.Count; effectIndex++)
        {
            var eff = effects[effectIndex];
            if (eff.Action == "clearCharge" && targetEnemyIndex.HasValue) eff = eff with { Side = Cards.EffectSide.Enemy };
            if (s.ComboCount < eff.ComboMin || s.MaxComboThisTurn < eff.MaxComboMin ||
                !EffectConditionEvaluator.IsMet(s, caster, eff)) continue;
            var source = useSource with
            {
                EffectIndex = effectIndex,
                Scope = eff.Scope.ToString().ToLowerInvariant(),
            };
            var (afterEff, evs) = EffectApplier.Apply(
                s, caster, eff, rng, catalog, source);
            s = afterEff;
            foreach (var ev in evs)
            {
                events.Add(ev with
                {
                    Order = order++,
                    Source = ev.Source ?? source,
                });
            }
            caster = s.Allies.FirstOrDefault(actor =>
                actor.IsAlive
                && string.Equals(
                    actor.InstanceId,
                    caster.InstanceId,
                    StringComparison.Ordinal));
            if (caster is null) break;
        }

        return (s, events);
    }
}
