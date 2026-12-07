using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

public static partial class BattleEngine
{
    /// <summary>
    /// 主人公の手動／CPU の切り替えを頼む。次のターンの開始から効く（確定済みの行動は巻き戻さない）。
    /// 今と同じ種類を頼むと、予約を取り消す。召喚は CPU 固定で、切り替えられない。
    /// </summary>
    public static BattleState RequestController(
        BattleState state, string participantId, BattleParticipantControllerKind kind)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentException.ThrowIfNullOrWhiteSpace(participantId);
        if (state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending)
            throw new InvalidOperationException("Controller changes require a pending battle");
        if (!BattleParticipantAccess.TryGet(state, participantId, out var participant))
            throw new InvalidOperationException(
                $"Battle participant '{participantId}' does not exist.");
        if (!IsHeroParticipant(state, participant))
            throw new InvalidOperationException(
                $"Battle participant '{participantId}' is not a hero; only heroes can be switched.");

        // 持ち主の記録が無い古い状態: 切り替えの前に、今人間が操作している主人公を持ち主として覚える
        // （でないと、全員を CPU に任せた時に敗北の判定が持ち主を見失う）。
        var current = state.Participants.Any(p => p.HumanOwned) ? state : RecordHeroOwnership(state);
        BattleParticipantAccess.TryGet(current, participantId, out participant);

        var updated = participant with
        {
            PendingControllerKind = kind == participant.ControllerKind ? null : kind,
        };
        return BattleParticipantAccess.Replace(current, updated) with
        {
            ActionRevision = IncrementRevision(current.ActionRevision),
        };
    }

    /// <summary>
    /// 主人公の手動／CPU を、その場で切り替える（AUTO ボタン。2026-12-07〜）。
    /// CPU へ: このターンの残りの手札・エナジーを CPU が続きから使い、READY まで済ませる（既に使ったカードはそのまま）。
    /// これで全員の READY がそろえば、今までどおりターンが解決する。
    /// 手動へ: すぐ本人の操作に戻る。CPU が済ませていた READY は外す（CPU が使った分は巻き戻さない）。
    /// 予約（<see cref="RequestController"/>）が残っていれば消す。
    /// </summary>
    public static BattleReadyTransitionResult SwitchControllerNow(
        BattleState state, string participantId, BattleParticipantControllerKind kind, IRng rng, DataCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(rng);
        ArgumentNullException.ThrowIfNull(catalog);
        var (prepared, readyChange) = PrepareControllerSwitchNow(state, participantId, kind);
        return readyChange is { } isReady
            ? SetParticipantReadyDetailed(prepared, participantId, isReady, rng, catalog)
            : BattleReadyTransitionResult.WithoutResolution(prepared, ImmutableArray<BattleEvent>.Empty);
    }

    /// <summary>
    /// <see cref="SwitchControllerNow"/> の前半: 操作の種類だけを替える。
    /// ReadyChange が null でなければ、続けてその参加者の READY をその値にする
    /// （サーバーは行動の記録を残すため、READY を自分の処理で行う）。
    /// true = CPU に続きを任せて READY（READY の処理が、まだ READY でない CPU の計画を先に済ませる）。false = 本人に戻すので READY を外す。
    /// </summary>
    public static (BattleState State, bool? ReadyChange) PrepareControllerSwitchNow(
        BattleState state, string participantId, BattleParticipantControllerKind kind)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentException.ThrowIfNullOrWhiteSpace(participantId);
        if (state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending)
            throw new InvalidOperationException("Controller changes require a pending battle");
        if (!BattleParticipantAccess.TryGet(state, participantId, out var participant))
            throw new InvalidOperationException(
                $"Battle participant '{participantId}' does not exist.");
        if (!IsHeroParticipant(state, participant))
            throw new InvalidOperationException(
                $"Battle participant '{participantId}' is not a hero; only heroes can be switched.");
        if (kind == BattleParticipantControllerKind.Cpu
            && participant.ControllerKind != BattleParticipantControllerKind.Cpu
            && participant.PendingCardPlay is not null)
            throw new InvalidOperationException(
                $"Battle participant '{participantId}' must resolve its card choice before handing over to the CPU.");

        // 持ち主の記録が無い古い状態: 切り替えの前に、今人間が操作している主人公を持ち主として覚える。
        var current = state.Participants.Any(p => p.HumanOwned) ? state : RecordHeroOwnership(state);
        BattleParticipantAccess.TryGet(current, participantId, out participant);

        bool changed = participant.ControllerKind != kind;
        if (!changed && participant.PendingControllerKind is null)
            return (current, null);
        current = BattleParticipantAccess.Replace(
            current, participant with { ControllerKind = kind, PendingControllerKind = null }) with
        {
            ActionRevision = IncrementRevision(current.ActionRevision),
        };
        // 操作を待っている間の、生きている主人公だけ、READY も合わせる。
        if (!changed
            || current.Phase != BattlePhase.PlayerInput
            || !IsParticipantActorAlive(current, participant))
            return (current, null);
        if (kind == BattleParticipantControllerKind.Cpu)
            return (current, participant.IsReady ? null : true);
        return (current, participant.IsReady ? false : null);
    }

    /// <summary>
    /// 席を外した人（切断・放置）の主人公を CPU へ渡す。「次のターンから CPU」を予約し、今のターンは READY にする
    /// （残りの手札は使わない。カードの選択待ちがあれば、ランダムに選んで済ませる）。
    /// これで全員の READY がそろえば、今までどおりターンが解決する。持ち主（HumanOwned）は変えない。
    /// 既に CPU の主人公・ダウン中・召喚・知らない参加者・操作を待っていない時は、何も変えずに返す（何度呼んでも安全）。
    /// 戻す時は <see cref="RequestController"/> で Human を頼む（次のターンから本人）。
    /// </summary>
    public static BattleReadyTransitionResult HandOverToCpu(
        BattleState state, string participantId, IRng rng, DataCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentException.ThrowIfNullOrWhiteSpace(participantId);
        ArgumentNullException.ThrowIfNull(rng);
        ArgumentNullException.ThrowIfNull(catalog);

        var (prepared, needsReady) = PrepareHandOverToCpu(state, participantId, rng, catalog);
        return needsReady
            ? SetParticipantReadyDetailed(prepared, participantId, true, rng, catalog)
            : new BattleReadyTransitionResult(
                prepared, ImmutableArray<BattleEvent>.Empty, ImmutableArray<BattleEvent>.Empty, null, null);
    }

    /// <summary>
    /// <see cref="HandOverToCpu"/> の前半: 「次のターンから CPU」の予約と、カードの選択待ちの片付けだけを行う。
    /// NeedsReady が true なら、続けてその参加者を READY にする（サーバーは行動の記録を残すため、READY を自分の処理で行う）。
    /// 渡す相手でない時（既に CPU・ダウン中・召喚・知らない参加者・操作を待っていない）は、状態を変えずに false。
    /// </summary>
    public static (BattleState State, bool NeedsReady) PrepareHandOverToCpu(
        BattleState state, string participantId, IRng rng, DataCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentException.ThrowIfNullOrWhiteSpace(participantId);
        ArgumentNullException.ThrowIfNull(rng);
        ArgumentNullException.ThrowIfNull(catalog);

        if (state.Phase != BattlePhase.PlayerInput
            || state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
            || !BattleParticipantAccess.TryGet(state, participantId, out var participant)
            || !IsHeroParticipant(state, participant)
            || !IsParticipantActorAlive(state, participant)
            || participant.ControllerKind != BattleParticipantControllerKind.Human)
            return (state, false);
        if (participant.IsReady && participant.PendingControllerKind == BattleParticipantControllerKind.Cpu)
            return (state, false);

        var current = participant.PendingControllerKind == BattleParticipantControllerKind.Cpu
            ? state
            : RequestController(state, participantId, BattleParticipantControllerKind.Cpu);

        // カードの選択待ち: 候補からランダムに選んで済ませる（続けて別の選択が出ることがあるので、回数に上限を置く）。
        for (int step = 0; step < 16; step++)
        {
            if (!BattleParticipantAccess.TryGet(current, participantId, out participant)
                || participant.PendingCardPlay is not { } pending)
                break;
            var candidates = pending.Choice.CandidateInstanceIds.ToList();
            var selected = ImmutableArray.CreateBuilder<string>();
            while (selected.Count < pending.Choice.Count && candidates.Count > 0)
            {
                int index = rng.NextInt(0, candidates.Count);
                selected.Add(candidates[index]);
                candidates.RemoveAt(index);
            }
            (current, _) = ResolveCardChoice(current, participantId, selected.ToImmutable(), rng, catalog);
        }

        if (current.Phase != BattlePhase.PlayerInput
            || current.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
            || !BattleParticipantAccess.TryGet(current, participantId, out participant)
            || !IsParticipantActorAlive(current, participant)
            || participant.IsReady)
            return (current, false);
        return (current, true);
    }

    /// <summary>
    /// 生きている主人公が全員 CPU の時に、誰の READY も待たずにターンを進める。
    /// 人間が操作する主人公が 1 人でも生きていれば <see cref="InvalidOperationException"/>。
    /// </summary>
    public static BattleReadyTransitionResult AdvanceCpuOnlyTurn(
        BattleState state, IRng rng, DataCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentNullException.ThrowIfNull(rng);
        ArgumentNullException.ThrowIfNull(catalog);
        if (state.Phase != BattlePhase.PlayerInput)
            throw new InvalidOperationException(
                $"Advancing requires Phase=PlayerInput, got {state.Phase}");
        if (state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending)
            throw new InvalidOperationException("Advancing requires a pending battle");

        var current = BattleCpuPlanningCoordinator.EnsureParticipants(state, rng, catalog);
        if (BattleParticipantAccess.EffectiveParticipants(current).Any(participant =>
                participant.ControllerKind == BattleParticipantControllerKind.Human
                && IsParticipantActorAlive(current, participant)))
            throw new InvalidOperationException(
                "A human-controlled participant is still acting; use Ready instead.");

        var planning = BattleCpuPlanningCoordinator.PlanAfterExternalStateChange(current, rng, catalog);
        current = planning.State with
        {
            ActionRevision = IncrementRevision(planning.State.ActionRevision),
        };
        if (!AllActiveParticipantsReady(current))
            throw new InvalidOperationException("CPU participants could not finish planning.");

        return ResolveReadyBarrier(
            current, ImmutableArray<BattleEvent>.Empty, planning, rng, catalog);
    }

    /// <summary>主人公の参加者に、持ち主が人間かを記録する（今人間が操作している = 人間の持ち主）。</summary>
    private static BattleState RecordHeroOwnership(BattleState state)
    {
        if (state.Participants.IsDefaultOrEmpty)
            return state;
        return state with
        {
            Participants = state.Participants
                .Select(participant => IsHeroParticipant(state, participant)
                    ? participant with
                    {
                        HumanOwned = participant.ControllerKind == BattleParticipantControllerKind.Human,
                    }
                    : participant)
                .ToImmutableArray(),
        };
    }

    private static bool IsHeroParticipant(BattleState state, BattleParticipantState participant) =>
        state.Allies.Any(actor =>
            BattleCpuPlanningCoordinator.IsHeroActor(actor)
            && string.Equals(actor.InstanceId, participant.ActorInstanceId, StringComparison.Ordinal));
}
