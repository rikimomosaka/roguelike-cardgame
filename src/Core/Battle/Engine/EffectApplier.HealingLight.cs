using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

internal static partial class EffectApplier
{
    private static readonly string[] HealingLightBuffs =
        [BattleStatusIds.Strength, BattleStatusIds.Dexterity, BattleStatusIds.Vigor, BattleStatusIds.Resistance];

    // HP が実際に増えた直後に呼ぶ。回復量によらず、受け手の癒光 1 につき独立に 1 回。
    internal static BattleState OnHealed(BattleState state, string actorId,
        List<BattleEvent> events, ref int order, IRng rng, DataCatalog catalog)
    {
        var actor = FindActor(state, actorId);
        if (actor is not { IsAlive: true }) return state;
        int count = actor.GetStatus(BattleStatusIds.HealingLight);
        if (count <= 0 || actor.GetStatus(BattleStatusIds.BuffLock) > 0) return state;
        if (rng is AttackPreview preview)
        {
            preview.HasUncertain = true;
            return state;
        }

        // 他者の回復で共鳴する場合も、特性は受け手のもの。使用中の手札・ゲージは元へ戻す。
        BattleParticipantState? saved = null;
        string? projectedId = null;
        if (actor.GetStatus(BattleStatusIds.Resonance) > 0 && !state.Participants.IsDefaultOrEmpty
            && BattleParticipantAccess.TryGetByActor(state, actorId, out var owner)
            && owner.CharacterId != state.CharacterId)
        {
            saved = BattleParticipantAccess.CaptureRootResources(state, BattleParticipantAccess.GetPrimary(state));
            projectedId = owner.ParticipantId;
            state = BattleParticipantAccess.ProjectToRoot(state, projectedId);
        }

        var source = new CombatSource(CombatSourceKind.Status, actor.OwnerPlayerSlot ?? actor.SlotIndex,
            actorId, actorId, BattleStatusIds.HealingLight);
        for (int i = 0; i < count; i++)
        {
            string buff = HealingLightBuffs[rng.NextInt(0, HealingLightBuffs.Length)];
            var (next, applied) = ApplyStatusChange(state, actor,
                new("buff", EffectScope.Self, null, 1, buff), rng, catalog, source);
            state = next;
            foreach (var ev in applied) events.Add(ev with { Order = order++ });
        }

        if (saved is null) return state;
        state = BattleParticipantAccess.CommitRootToParticipant(state, projectedId!);
        return BattleParticipantAccess.RestoreRoot(state, saved);
    }

    // 単体のダメージ計算から返る復活は、対象の書き戻し後に解決する。
    internal static BattleState AfterRevive(BattleState state, IReadOnlyList<BattleEvent> hits,
        List<BattleEvent> events, ref int order, IRng rng, DataCatalog catalog)
    {
        for (int i = 0; i < hits.Count; i++)
            if (hits[i] is { Kind: BattleEventKind.Heal, Note: BattleStatusIds.Revive,
                Amount: > 0, TargetInstanceId: { } id })
                state = OnHealed(state, id, events, ref order, rng, catalog);
        return state;
    }
}
