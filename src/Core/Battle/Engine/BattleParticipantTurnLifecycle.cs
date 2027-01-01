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
/// Applies the card-zone/resource portion of a turn boundary to participants
/// other than the compatibility primary. Global combat ticks and actor-pool
/// resets remain owned by the existing TurnStart/TurnEnd processors and run
/// exactly once per battle turn.
/// </summary>
internal static class BattleParticipantTurnLifecycle
{
    public static BattleState CommitPrimaryRoot(BattleState state)
    {
        if (state.Participants.IsDefaultOrEmpty)
            return state;
        return BattleParticipantAccess.CommitRootToParticipant(
            state, state.Participants[0].ParticipantId);
    }

    public static BattleState ApplyEndToSecondaryParticipants(
        BattleState state,
        DataCatalog catalog)
    {
        if (state.Participants.IsDefaultOrEmpty || state.Participants.Length == 1)
            return state;

        string primaryParticipantId = state.Participants[0].ParticipantId;
        var participantIds = BattleParticipantAccess.InActorSlotOrder(state)
            .Where(participant => !string.Equals(
                participant.ParticipantId,
                primaryParticipantId,
                StringComparison.Ordinal))
            .Select(participant => participant.ParticipantId)
            .ToArray();
        var result = state;
        foreach (string participantId in participantIds)
        {
            if (!BattleParticipantAccess.TryGet(
                    result,
                    participantId,
                    out var participant))
                continue;
            var projected = BattleParticipantAccess.ProjectToRoot(result, participantId);
            var participantActor = result.Allies.FirstOrDefault(actor =>
                string.Equals(
                    actor.InstanceId,
                    participant.ActorInstanceId,
                    StringComparison.Ordinal));
            // ダウン中の主人公は、手札を入れ替えない（倒れた時の手札・コンボのまま止まる）。
            if (participantActor is { IsAlive: false, DefinitionId: "hero" })
                continue;
            projected = ApplyTurnEndToProjectedRoot(
                projected, participantActor, catalog);
            result = BattleParticipantAccess.CommitRootToParticipant(
                projected, participantId);
            result = ResetCpuPlayCount(result, participantId);
        }

        return result;
    }

    /// <summary>
    /// root へ投影済みの参加者 1 人分のターン終了処理（コンボ・ターン限定状態のリセット、
    /// ターン終了まで有効なコスト変更の解除、待機以外の手札を捨札へ）。
    /// 味方の副参加者と敵参加者（<see cref="EnemyCardPlanner"/>）で共通利用する。
    /// </summary>
    internal static BattleState ApplyTurnEndToProjectedRoot(
        BattleState projected,
        CombatActor? participantActor,
        DataCatalog catalog,
        IRng? rng = null)
    {
        projected = ComboTurnBoundaryRules.ResetAtTurnEnd(
            projected,
            participantActor);
        projected = BattleCardCostModifierLifecycle.Remove(
            projected, CardCostModifierDuration.UntilTurnEnd);

        // 静でターンを終えた時の特性（手札を捨てる前）。乱数は使わない効果だけなので、無ければ固定の乱数で足りる。
        int phaseOrder = 0;
        projected = PhaseRules.ApplyCalmTurnEnd(
            projected, participantActor, catalog, rng ?? new SequentialRng(0), ref phaseOrder, events: null);

        return SettleHandAtTurnEnd(
            projected, participantActor, catalog, rng ?? new SequentialRng(0), events: null);
    }

    /// <summary>
    /// ターン終了時の手札の整理（root へ投影済みの参加者 1 人分）。
    /// ①手札にあるカードの「ターン終了時に手札にある時」の効果 → ②待機などで残るカードは手札に残す →
    /// ③霧散のカードは除外（除外された時の効果・特性が発動する）→ ④残りは捨札へ。
    /// ①と、③の「除外された時」の効果・特性は味方の手札だけ。霧散の除外そのものは敵の行動デッキでも起きる
    /// （敵が使わなかった・使えなかったカードは、次の計画の前の手札の整理で除外へ行く）。events が null なら出来事は記録しない。
    /// </summary>
    internal static BattleState SettleHandAtTurnEnd(
        BattleState projected,
        CombatActor? owner,
        DataCatalog catalog,
        IRng rng,
        List<BattleEvent>? events)
    {
        var fired = new List<BattleEvent>();
        bool ownerActs = owner is { Side: ActorSide.Ally, IsAlive: true };
        if (ownerActs && EffectApplier.AnyCardHasSelfTrigger(
                projected.Hand, CardEffectTriggers.OnSelfTurnEndInHand, catalog))
        {
            projected = EffectApplier.FireCardSelfTrigger(
                projected, owner!.InstanceId, projected.Hand.ToArray(),
                CardEffectTriggers.OnSelfTurnEndInHand, "turnEnd", fired, rng, catalog);
        }

        // 位相は ① の効果で変わり得るので、最新の持ち主で見る。
        var latestOwner = owner is null
            ? null
            : projected.Allies.Concat(projected.Enemies).FirstOrDefault(actor =>
                string.Equals(actor.InstanceId, owner.InstanceId, StringComparison.Ordinal)) ?? owner;
        var retained = ImmutableArray.CreateBuilder<BattleCardInstance>();
        var discard = projected.DiscardPile.ToBuilder();
        var exiled = new List<BattleCardInstance>();
        foreach (var card in projected.Hand)
        {
            if (!catalog.TryGetCard(card.CardDefinitionId, out var definition))
            {
                discard.Add(card);
                continue;
            }

            if (BattleCardRetention.ShouldRetain(
                    card, definition, latestOwner?.Phase ?? ActorPhase.None))
                retained.Add(card);
            else if (owner is not null
                && (definition.EffectiveKeywords(card.IsUpgraded)?.Contains(CardKeywords.Ethereal) ?? false))
                exiled.Add(card);
            else
                discard.Add(card);
        }

        projected = projected with
        {
            Hand = retained.ToImmutable(),
            DiscardPile = discard.ToImmutable(),
            ExhaustPile = exiled.Count == 0 ? projected.ExhaustPile : projected.ExhaustPile.AddRange(exiled),
        };
        if (exiled.Count > 0 && ownerActs)
        {
            var (afterExile, exileEvents) = EffectApplier.FireCardExiledTrait(
                projected, owner!.InstanceId, exiled.Count, fired, rng, catalog, exiled);
            projected = afterExile;
            fired = exileEvents.ToList();
        }
        events?.AddRange(fired);
        return projected;
    }

    public static BattleState ApplyStartToAllParticipants(
        BattleState state,
        IRng rng,
        DataCatalog catalog) => ApplyStartToAllParticipants(
            state, rng, catalog, out _);

    public static BattleState ApplyStartToAllParticipants(
        BattleState state,
        IRng rng,
        DataCatalog catalog,
        out IReadOnlyList<BattleEvent> shuffleEvents)
    {
        var events = new List<BattleEvent>();
        if (state.Participants.IsDefaultOrEmpty)
        {
            var owner = ProvisionalSoloHeroOwnerResolver.Resolve(state)?.Hero;
            var next = DrawHelper.Draw(
                CharacterTraitRuntime.ResetTurnUsage(state) with
                {
                    Energy = EnergyMath.RefillTo(
                        state.Energy, state.EnergyMax),
                },
                state.DrawPerTurn,
                rng,
                DrawHelper.HandCap,
                owner,
                out int soloDrawn,
                out int shuffledCardCount, catalog: catalog);
            if (shuffledCardCount > 0)
            {
                events.Add(new BattleEvent(
                    BattleEventKind.Shuffle,
                    Order: 0,
                    CasterInstanceId: owner?.InstanceId,
                    TargetInstanceId: owner?.InstanceId,
                    Amount: shuffledCardCount));
            }
            // 引いたカード自身の「引いた時」の効果。
            next = EffectApplier.FireCardsDrawn(next, owner, soloDrawn, events, rng, catalog);
            shuffleEvents = events;
            return next;
        }

        var participantIds = BattleParticipantAccess.InActorSlotOrder(state)
            .Select(participant => participant.ParticipantId)
            .ToArray();
        var result = state;
        foreach (string participantId in participantIds)
        {
            if (!BattleParticipantAccess.TryGet(result, participantId, out var participant))
                continue;
            var actor = result.Allies.FirstOrDefault(candidate =>
                string.Equals(
                    candidate.InstanceId,
                    participant.ActorInstanceId,
                    StringComparison.Ordinal));
            if (actor is null || !actor.IsAlive)
                continue;

            var projected = BattleParticipantAccess.ProjectToRoot(result, participantId);
            projected = ComboTurnBoundaryRules.ResetAtTurnStart(projected);
            projected = CharacterTraitRuntime.ResetTurnUsage(projected);
            projected = BattleCardCostModifierLifecycle.Remove(
                projected, CardCostModifierDuration.UntilTurnEnd);
            projected = projected with
            {
                Energy = EnergyMath.RefillTo(
                    projected.Energy, projected.EnergyMax),
            };

            int handLimit = catalog.TryGetUnit(participant.CharacterId, out var unit)
                ? unit.HandLimit
                : DrawHelper.HandCap;
            projected = DrawHelper.Draw(
                projected,
                projected.DrawPerTurn,
                rng,
                handLimit,
                actor,
                out int drawnCount,
                out int shuffledCardCount, catalog: catalog);
            if (shuffledCardCount > 0)
            {
                events.Add(new BattleEvent(
                    BattleEventKind.Shuffle,
                    Order: events.Count,
                    CasterInstanceId: actor.InstanceId,
                    TargetInstanceId: actor.InstanceId,
                    Amount: shuffledCardCount));
            }
            // 引いたカード自身の「引いた時」の効果。
            projected = EffectApplier.FireCardsDrawn(projected, actor, drawnCount, events, rng, catalog);
            result = BattleParticipantAccess.CommitRootToParticipant(
                projected, participantId);
            result = ResetCpuPlayCount(result, participantId);
        }

        shuffleEvents = events;
        return SetAllReady(ApplyPendingControllers(result), isReady: false);
    }

    /// <summary>ターン開始: 予約してあった手動／CPU の切り替えを反映する。</summary>
    private static BattleState ApplyPendingControllers(BattleState state)
    {
        if (state.Participants.All(participant => participant.PendingControllerKind is null))
            return state;
        return state with
        {
            Participants = state.Participants
                .Select(participant => participant.PendingControllerKind is { } kind
                    ? participant with { ControllerKind = kind, PendingControllerKind = null }
                    : participant)
                .ToImmutableArray(),
        };
    }

    public static BattleState SetAllReady(BattleState state, bool isReady)
    {
        if (state.Participants.IsDefaultOrEmpty)
            return state;
        return state with
        {
            Participants = state.Participants
                .Select(participant => participant with { IsReady = isReady })
                .ToImmutableArray(),
        };
    }

    public static BattleState ResetCpuPlayCountsForAllParticipants(
        BattleState state)
    {
        if (state.CpuTotalCardPlaysThisTurn == 0
            && (state.Participants.IsDefaultOrEmpty
                || state.Participants.All(participant =>
                    participant.CpuCardPlaysThisTurn == 0
                    && participant.CpuSearchNodesThisTurn == 0
                    && !participant.CpuReviewedThisTurn
                    && participant.CpuLegalActionKeysWhenReadied.Count == 0)))
            return state;

        return state with
        {
            CpuTotalCardPlaysThisTurn = 0,
            Participants = state.Participants
                .Select(participant => participant with
                {
                    CpuCardPlaysThisTurn = 0,
                    CpuSearchNodesThisTurn = 0,
                    CpuReviewedThisTurn = false,
                    CpuLegalActionKeysWhenReadied = ImmutableHashSet<string>.Empty,
                })
                .ToImmutableArray(),
        };
    }

    public static BattleState ApplyTerminalReset(BattleState state)
    {
        state = GuardianCombatRules.EndGuarding(state);
        if (state.Participants.IsDefaultOrEmpty)
            return state with { CpuTotalCardPlaysThisTurn = 0 };

        var participantIds = BattleParticipantAccess.InActorSlotOrder(state)
            .Select(participant => participant.ParticipantId)
            .ToArray();
        var result = state;
        foreach (string participantId in participantIds)
        {
            var projected = BattleParticipantAccess.ProjectToRoot(result, participantId);
            projected = ComboTurnBoundaryRules.ResetWithoutCarryover(projected);
            projected = BattleCardCostModifierLifecycle.Remove(
                projected, CardCostModifierDuration.UntilTurnEnd);
            result = BattleParticipantAccess.CommitRootToParticipant(
                projected, participantId);
            result = ResetCpuPlayCount(result, participantId);
        }

        return SetAllReady(
            result with { CpuTotalCardPlaysThisTurn = 0 },
            isReady: true);
    }

    private static BattleState ResetCpuPlayCount(
        BattleState state,
        string participantId)
    {
        if (!BattleParticipantAccess.TryGet(state, participantId, out var participant)
            || (participant.CpuCardPlaysThisTurn == 0
                && participant.CpuLegalActionKeysWhenReadied.Count == 0))
            return state;
        return BattleParticipantAccess.Replace(
            state, participant with
            {
                CpuCardPlaysThisTurn = 0,
                CpuLegalActionKeysWhenReadied = ImmutableHashSet<string>.Empty,
            });
    }
}
