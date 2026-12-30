using System;
using System.Linq;
using System.Collections.Immutable;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Run;

public static class ActTransition
{
    public static RunState AdvanceAct(
        RunState state, DungeonMap oldMap, DungeonMap newMap, DataCatalog catalog, IRng rng,
        ImmutableDictionary<int, TileKind>? unknownResolutions = null)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentNullException.ThrowIfNull(oldMap);
        ArgumentNullException.ThrowIfNull(newMap);
        ArgumentNullException.ThrowIfNull(catalog);
        ArgumentNullException.ThrowIfNull(rng);
        if (state.Progress != RunProgress.InProgress)
            throw new InvalidOperationException("Only an in-progress run can advance to the next act");
        if (state.CurrentAct < 1 || state.CurrentAct >= RunConstants.MaxAct)
            throw new InvalidOperationException(
                $"Cannot advance from act {state.CurrentAct}; valid source acts are 1..{RunConstants.MaxAct - 1}");

        // パーティ: ホスト以外の人間のメンバーに選び残し（ボスの報酬など）がある間は、次の層へ進めない。
        if (PartyNodeFlow.IsParty(state))
        {
            string hostId = RunPartyAccess.EffectiveHostMemberId(state);
            var unsettled = PartyNodeFlow.UnsettledMemberIds(state).Where(id => id != hostId).ToArray();
            if (unsettled.Length > 0)
                throw new InvalidOperationException(
                    "Cannot advance to the next act while party members still have a choice left: "
                    + string.Join(", ", unsettled));
        }

        int nextAct = state.CurrentAct + 1;
        // 従来の第2層と抽選列を分離。戦闘用の乱数は消費しない。
        bool city = nextAct == 2 && (state.RngSeed & 1) == 1
            && catalog.Encounters.Values.Any(e => e.Pool.Act == 2 && e.FieldId != null);
        var fields = city ? newMap.Nodes.Where(n =>
                n.Kind is TileKind.Enemy or TileKind.Elite or TileKind.Boss or TileKind.Unknown)
            .ToImmutableDictionary(n => n.Id, n => (n.Row + (int)(state.RngSeed >> 1)) % 2 == 0
                ? Battle.Engine.FieldRules.Rain : Battle.Engine.FieldRules.Light)
            : ImmutableDictionary<int, string>.Empty;
        var queueEarly = EncounterQueue.Initialize(new EncounterPool(nextAct, EncounterGroup.Early), catalog, rng, city: city);
        var queueLate = EncounterQueue.Initialize(new EncounterPool(nextAct, EncounterGroup.Late), catalog, rng, city: city);
        var queueElite = EncounterQueue.Initialize(new EncounterPool(nextAct, EncounterGroup.Elite), catalog, rng, city: city);
        var queueBoss = EncounterQueue.Initialize(new EncounterPool(nextAct, EncounterGroup.Boss), catalog, rng, city: city);

        var oldActEntries = JourneyLogger.EntriesFor(state, oldMap);
        var existingLog = state.JourneyLog.IsDefault
            ? ImmutableArray<JourneyEntry>.Empty
            : state.JourneyLog;

        var advanced = state with
        {
            CurrentAct = nextAct,
            SecondActPatternId = city ? Battle.Engine.FieldRules.City : null,
            NodeFields = fields,
            RecentFields = [],
            NormalBattleCount = 0,
            LastNormalNodeId = null,
            LastNormalEncounterId = null,
            CurrentHp = state.MaxHp,
            CurrentNodeId = newMap.StartNodeId,
            VisitedNodeIds = ImmutableArray<int>.Empty,
            UnknownResolutions = unknownResolutions ?? ImmutableDictionary<int, TileKind>.Empty,
            ActiveBattle = null,
            ActiveReward = null,
            ActiveMerchant = null,
            ActiveEvent = null,
            ActiveRestPending = false,
            ActiveRestCompleted = false,
            ActiveActStartRelicChoice = null,
            UnknownRoomsRevealed = false,
            UnknownRoomOverride = null,
            EncounterQueueEarly = queueEarly,
            EncounterQueueLate = queueLate,
            EncounterQueueElite = queueElite,
            EncounterQueueBoss = queueBoss,
            JourneyLog = existingLog.AddRange(oldActEntries),
            SavedAtUtc = DateTimeOffset.UtcNow,
        };

        // 回復と前の層の片付けは全員に行う（1 人のランでは、上で済ませた内容と同じ）。
        return PartyNodeFlow.ForEachMember(advanced, member => member with
        {
            CurrentHp = member.MaxHp,
            ActiveReward = null,
            ActiveMerchant = null,
            ActiveEvent = null,
            ActiveRestPending = false,
            ActiveRestCompleted = false,
            ActiveActStartRelicChoice = null,
        });
    }

    public static RunState FinishRun(RunState state, RunProgress outcome)
    {
        ArgumentNullException.ThrowIfNull(state);
        if (state.Progress != RunProgress.InProgress)
            throw new InvalidOperationException(
                $"Run is already finished with outcome {state.Progress}");
        if (outcome == RunProgress.InProgress)
            throw new ArgumentException("FinishRun cannot be called with InProgress", nameof(outcome));
        return state with
        {
            Progress = outcome,
            SavedAtUtc = DateTimeOffset.UtcNow,
        };
    }
}
