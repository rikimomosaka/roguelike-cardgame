using System;
using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Server.Services.Rooms;

/// <summary>席を外した人への対応。</summary>
public enum RoomSeatAction
{
    /// <summary>そのまま。</summary>
    Keep,
    /// <summary>CPU へ渡す（ゲストの切断・放置）。</summary>
    HandOver,
    /// <summary>本人へ返す（戻って操作した）。</summary>
    Return,
    /// <summary>ランを終える（ホストが猶予を過ぎても戻らない）。</summary>
    EndRun,
}

/// <summary>
/// 席の今の様子。<paramref name="AwaySeconds"/> は居なくなってからの秒数（つながっていれば 0）。
/// <paramref name="IdleSeconds"/> は、待たれ始めてから（か最後の操作から）何もしていない秒数。
/// </summary>
public sealed record RoomSeatFacts(
    bool IsHost, bool HandedOver, bool Connected, double AwaySeconds, double IdleSeconds, bool WaitedOn,
    bool ActedSinceHandOver);

/// <summary>
/// 席を外した人の扱いの判断（2026-12-07〜）。
/// ゲスト: 切断が瞬断の猶予を超えた、または「その人を待っている」のに放置の秒数だけ何もしない → CPU へ渡す。戻って操作したら返す。
/// ホスト: 放置では渡さない（進行役なので、席にいる限り待つ）。切断がホストの猶予を超えたらランを終える。
/// </summary>
public static class RoomAbsence
{
    public static RoomSeatAction Decide(RoomSeatFacts seat, RoomOptions options)
    {
        ArgumentNullException.ThrowIfNull(seat);
        ArgumentNullException.ThrowIfNull(options);
        if (seat.IsHost)
            return !seat.Connected && seat.AwaySeconds > options.HostGraceSeconds
                ? RoomSeatAction.EndRun
                : RoomSeatAction.Keep;
        if (seat.HandedOver)
            return seat.ActedSinceHandOver ? RoomSeatAction.Return : RoomSeatAction.Keep;
        if (!seat.Connected && seat.AwaySeconds > options.DisconnectGraceSeconds) return RoomSeatAction.HandOver;
        if (seat.WaitedOn && seat.IdleSeconds > options.IdleSeconds) return RoomSeatAction.HandOver;
        return RoomSeatAction.Keep;
    }

    /// <summary>
    /// みんながその人を待っているか。どれも「ほかの人間は全員済んでいて、その人だけが残っている」時だけ:
    /// 戦闘中で生きていて READY でなく、ほかの人間（生きている主人公）は全員 READY／
    /// 戦闘の外で選び残しがあり、ほかの人間には選び残しが無い／
    /// ほかの人間の全員が同じ行き先に票を入れていて、その人だけ入れていない。
    /// 全員がまだ考えている間は、誰も待たれていない（長考で CPU に替えない）。
    /// </summary>
    public static bool IsWaitedOn(
        RunState run, BattleState? battle, IReadOnlyDictionary<string, int> votes, string memberId)
    {
        if (run.ActiveBattle is not null)
        {
            if (battle is null || battle.Phase != BattlePhase.PlayerInput
                || battle.Outcome != BattleOutcome.Pending
                || !BattleParticipantAccess.TryGet(battle, memberId, out var participant))
                return false;
            bool alive = battle.Allies.Any(actor =>
                actor.InstanceId == participant.ActorInstanceId && actor.CurrentHp > 0);
            if (!alive || participant.ControllerKind != BattleParticipantControllerKind.Human || participant.IsReady)
                return false;
            var memberIds = RunPartyAccess.EffectiveMembers(run).Select(member => member.MemberId).ToHashSet();
            return battle.Participants
                .Where(other => other.ParticipantId != memberId
                    && memberIds.Contains(other.ParticipantId)
                    && other.ControllerKind == BattleParticipantControllerKind.Human
                    && battle.Allies.Any(actor => actor.InstanceId == other.ActorInstanceId && actor.CurrentHp > 0))
                .All(other => other.IsReady);
        }

        var others = RunPartyAccess.EffectiveMembers(run)
            .Where(member => member.ControlMode == RunMemberControlMode.Human && member.MemberId != memberId)
            .ToArray();
        var unsettled = PartyNodeFlow.UnsettledMemberIds(run).ToHashSet();
        if (unsettled.Contains(memberId))
            return others.All(member => !unsettled.Contains(member.MemberId));
        if (others.Length == 0 || votes.ContainsKey(memberId)) return false;
        return others.All(member => votes.ContainsKey(member.MemberId))
            && others.Select(member => votes[member.MemberId]).Distinct().Count() == 1;
    }
}
