using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.History;

public static class RunHistoryBuilder
{
    /// <param name="memberId">
    /// ルームのランで、どの席の記録か。その席の主人公・HP・ゴールド・デッキ・レリックで書く（2026-12-24〜。前は全員ホストの物になっていた）。
    /// null は直下のまま（1 人のラン・1 人で複数キャラのラン）。
    /// </param>
    public static RunHistoryRecord From(
        string accountId, RunState state, DungeonMap currentMap,
        RunProgress outcome, string? memberId = null)
    {
        ArgumentNullException.ThrowIfNull(accountId);
        ArgumentNullException.ThrowIfNull(state);
        ArgumentNullException.ThrowIfNull(currentMap);

        var existingLog = state.JourneyLog.IsDefault
            ? ImmutableArray<JourneyEntry>.Empty
            : state.JourneyLog;
        var currentActEntries = JourneyLogger.EntriesFor(state, currentMap);
        var fullJourney = existingLog.AddRange(currentActEntries);
        // 直下（ホストの写し）の方が新しいことがあるので、先にホストへ写してから、席の中身を直下へ映す。
        var seat = memberId is null
            ? state
            : RunPartyAccess.ProjectMemberToRoot(RunPartyAccess.CaptureRootIntoHost(state), memberId);

        return new RunHistoryRecord(
            SchemaVersion: RunHistoryRecord.CurrentSchemaVersion,
            AccountId: accountId,
            RunId: state.RunId,
            Outcome: outcome,
            ActReached: state.CurrentAct,
            NodesVisited: fullJourney.Length,
            PlaySeconds: state.PlaySeconds,
            CharacterId: seat.CharacterId,
            FinalHp: seat.CurrentHp,
            FinalMaxHp: seat.MaxHp,
            FinalGold: seat.Gold,
            FinalDeck: seat.Deck,
            FinalRelics: seat.Relics.ToImmutableArray(),
            EndedAtUtc: DateTimeOffset.UtcNow,
            SeenCardBaseIds: seat.SeenCardBaseIds.IsDefault ? ImmutableArray<string>.Empty : seat.SeenCardBaseIds,
            AcquiredRelicIds: seat.AcquiredRelicIds.IsDefault ? ImmutableArray<string>.Empty : seat.AcquiredRelicIds,
            AcquiredPotionIds: seat.AcquiredPotionIds.IsDefault ? ImmutableArray<string>.Empty : seat.AcquiredPotionIds,
            EncounteredEnemyIds: state.EncounteredEnemyIds.IsDefault ? ImmutableArray<string>.Empty : state.EncounteredEnemyIds,
            JourneyLog: fullJourney)
        {
            RewardLog = state.RewardLog.Where(r => memberId == null || r.CharacterId == seat.CharacterId).ToImmutableArray(),
            BattleLog = state.BattleLog.Where(b => memberId == null || b.CharacterId == seat.CharacterId).ToImmutableArray(),
            DefeatedEncounterId = outcome == RunProgress.GameOver
                ? state.BattleLog.LastOrDefault(b => b.Defeated)?.EncounterId : null,
            BroughtBackSummonCardIds = Summons.SummonCarryRules.Returns(state, memberId, outcome),
        };
    }
}
