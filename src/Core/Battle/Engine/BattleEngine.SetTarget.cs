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
            return SelectAllyTarget(state, slotIndex, actorInstanceId);

        return SelectEnemyTarget(state, slotIndex, actorInstanceId);
    }

    // カード・瓶の対象を同時に選んだ時も同じ選択。CPU の一時的なカード対象は
    // 手動の選択を上書きせず、READY 時に SelectForCpu が通常の選択へ戻す。
    private static BattleState SelectAllyTarget(BattleState state, int index, string? actorId)
    {
        var selected = state with { TargetAllyIndex = index };
        if (actorId is null || (!state.Participants.IsDefaultOrEmpty &&
            state.Participants.Any(p => p.ActorInstanceId == actorId && p.ControllerKind == BattleParticipantControllerKind.Cpu)))
            return selected;
        return GuardianCombatRules.FollowSelection(selected, actorId, index);
    }

    /// <summary>
    /// 敵の対象を選び直す。単体アタックは READY 時点で選んでいる敵に当たる（2026-11-29〜）ので、このターンに予約済みの
    /// 自分の単体アタックも、新しい対象に付け替える。味方 CPU・召喚の予約はそれぞれの対象のまま。
    /// 対象を変える入口（対象の切り替え・カードやポーションと一緒に渡された対象）は、全部ここを通す。
    /// 通さないと、CPU だけが 1 ターンの攻撃を複数の敵へ分けられてしまう（2026-12-16 に修正）。
    /// </summary>
    private static BattleState SelectEnemyTarget(
        BattleState state, int enemyIndex, string? actorInstanceId)
    {
        var targeted = state with { TargetEnemyIndex = enemyIndex };
        if (actorInstanceId is null
            || enemyIndex < 0
            || enemyIndex >= state.Enemies.Length
            || !state.Enemies[enemyIndex].IsAlive)
            return targeted;
        var newTargetId = state.Enemies[enemyIndex].InstanceId;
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
