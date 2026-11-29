using System;
using System.Linq;
using RoguelikeCardGame.Core.Battle.State;

namespace RoguelikeCardGame.Core.Battle.Engine;

public static partial class BattleEngine
{
    /// <summary>
    /// 対象スロットを切替する。Phase=PlayerInput でのみ呼出可能、
    /// 範囲外 / 死亡スロットで InvalidOperationException。
    /// イベント発火なし（BattleState のみ返す）。
    /// 親 spec §7-3 / Phase 10.2.C spec §4 参照。
    /// </summary>
    public static BattleState SetTarget(BattleState state, ActorSide side, int slotIndex)
    {
        RejectIfParticipantReady(state, participantId: null, "SetTarget");
        var actorId = !state.Participants.IsDefaultOrEmpty
            ? state.Participants[0].ActorInstanceId
            : state.Allies.FirstOrDefault(a => a.DefinitionId == "hero")?.InstanceId;
        var next = SetTargetCore(state, side, slotIndex, actorId);
        if (!next.Participants.IsDefaultOrEmpty)
        {
            next = BattleParticipantAccess.CommitRootToParticipant(
                next, next.Participants[0].ParticipantId);
        }
        return IncrementActionRevision(next);
    }

    public static BattleState SetTarget(
        BattleState state,
        string participantId,
        ActorSide side,
        int slotIndex)
    {
        if (!BattleParticipantAccess.TryGet(state, participantId, out var participant))
            throw new InvalidOperationException(
                $"Battle participant '{participantId}' does not exist.");
        RejectIfParticipantReady(state, participantId, "SetTarget");
        var projected = BattleParticipantAccess.ProjectToRoot(state, participantId);
        var processed = SetTargetCore(projected, side, slotIndex, participant.ActorInstanceId);
        var committed = BattleParticipantAccess.CommitRootToParticipant(
            processed, participantId);
        return IncrementActionRevision(committed);
    }

    private static BattleState SetTargetCore(
        BattleState state,
        ActorSide side,
        int slotIndex,
        string? actorInstanceId)
    {
        if (state.Phase != BattlePhase.PlayerInput)
            throw new InvalidOperationException(
                $"SetTarget requires Phase=PlayerInput, got {state.Phase}");
        RejectWhileCardChoiceIsPending(state, "SetTarget");

        var pool = side == ActorSide.Ally ? state.Allies : state.Enemies;

        if (slotIndex < 0 || slotIndex >= pool.Length)
            throw new InvalidOperationException(
                $"slotIndex {slotIndex} out of range [0, {pool.Length}) for side={side}");

        if (!pool[slotIndex].IsAlive)
            throw new InvalidOperationException(
                $"slot {side}[{slotIndex}] is dead and cannot be targeted");

        if (side == ActorSide.Ally)
            return state with { TargetAllyIndex = slotIndex };

        // 単体アタックは READY 時点で選んでいる敵に当たる（2026-11-29〜）。このターンに予約済みの
        // 自分の単体アタックも、新しい対象に付け替える。味方 CPU・召喚の予約はそれぞれの対象のまま。
        var targeted = state with { TargetEnemyIndex = slotIndex };
        if (actorInstanceId is null) return targeted;
        var newTargetId = pool[slotIndex].InstanceId;
        int actorIndex = -1;
        for (int i = 0; i < targeted.Allies.Length; i++)
            if (targeted.Allies[i].InstanceId == actorInstanceId) { actorIndex = i; break; }
        if (actorIndex < 0 || targeted.Allies[actorIndex].AttackSingle.Hits.IsEmpty) return targeted;
        var actor = targeted.Allies[actorIndex];
        return targeted with
        {
            Allies = targeted.Allies.SetItem(actorIndex, actor with { AttackSingle = actor.AttackSingle.Retarget(newTargetId) }),
        };
    }
}
