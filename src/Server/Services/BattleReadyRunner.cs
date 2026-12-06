using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.History;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Tutorial;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Services;

/// <summary>
/// READY（と、全員 CPU の時の「進める」）を戦闘のセッションへ適用し、行動の記録を足す。
/// 戦闘の API と、席を外した人を CPU へ渡す見張り（Rooms.RoomWatchdog）が同じ処理を使う。
/// </summary>
public static class BattleReadyRunner
{
    /// <param name="participantId">READY にする参加者。null は「進める」（誰の READY でもない）。</param>
    /// <returns>記録を足したセッション（コマンドの控えは足さない）と、Core の結果。</returns>
    public static (BattleSession Session, BattleReadyTransitionResult Transition) Run(
        BattleSession session, string? participantId, bool isReady, DataCatalog data, string commandId)
    {
        var before = session.State;
        var journalDrafts = new List<BattleActionDraft>();
        // participantId が無い = 全員 CPU の時の「進める」（誰の READY でもない）。
        var transition = participantId is null
            ? BattleEngine.AdvanceCpuOnlyTurn(before, session.Rng, data)
            : BattleEngine.SetParticipantReadyDetailed(
                before, participantId, isReady, session.Rng, data);
        var readyInput = transition.PreReadyCpuPlanning?.State ?? before;
        var after = transition.State;
        var afterReady = transition.StateAfterReady;
        var afterResolution =
            transition.StateAfterResolutionBeforeNextTurnPlanning;

        if (transition.PreReadyCpuPlanning is { } preReadyPlanning)
        {
            journalDrafts.AddRange(BattleActionJournalComposer.CpuPlanning(
                before, preReadyPlanning, data, $"{commandId}:pre-ready"));
        }

        long readyRevisionAfter = Math.Min(
            afterReady.ActionRevision,
            readyInput.ActionRevision >= long.MaxValue
                ? long.MaxValue
                : Math.Max(0, readyInput.ActionRevision) + 1);
        if (participantId is not null)
            journalDrafts.Add(BattleActionJournalComposer.Command(
                readyInput,
                afterReady,
                "ready",
                participantId,
                transition.ReadyEvents,
                commandId,
                feedChanges:
                [
                    new BattleReplayFeedChange(
                        participantId, IsReady: isReady, IsComplete: null),
                ],
                revisionBefore: readyInput.ActionRevision,
                revisionAfter: readyRevisionAfter,
                catalog: data));

        if (transition.DidResolve)
        {
            var completeFeeds = BattleParticipantAccess
                .EffectiveParticipants(readyInput)
                .Select(participant => new BattleReplayFeedChange(
                    participant.ParticipantId,
                    IsReady: true,
                    IsComplete: true))
                .ToArray();
            journalDrafts.Add(BattleActionJournalComposer.Command(
                afterReady,
                afterResolution,
                "resolveTurn",
                participantId: null,
                events: transition.ResolutionEvents,
                commandId: $"{commandId}:resolution",
                feedChanges: completeFeeds,
                isResolution: true,
                note: "all participants ready",
                revisionBefore: readyRevisionAfter,
                revisionAfter: readyRevisionAfter,
                catalog: data));
        }

        if (afterResolution.Turn > before.Turn)
        {
            // 次ターン開始時に敵が計画したカード使用（味方CPU計画より先）。
            // ターン開始の途中で選択待ちになった時は計画がまだ無い（前のターンの計画は記録しない）。
            journalDrafts.AddRange(BattleActionJournalComposer.EnemyPlanning(
                afterResolution, data, $"{commandId}:next-turn",
                minRevision: journalDrafts.Count > 0 ? journalDrafts[^1].RevisionAfter : 0));
        }

        if (transition.NextTurnCpuPlanning is { } nextTurnPlanning)
        {
            journalDrafts.AddRange(BattleActionJournalComposer.CpuPlanning(
                afterResolution,
                nextTurnPlanning,
                data,
                $"{commandId}:next-turn"));
        }


        return (session with
        {
            State = after,
            ActionJournal = session.ActionJournal.AppendSuccessfulCommands(journalDrafts),
        }, transition);
    }
}
