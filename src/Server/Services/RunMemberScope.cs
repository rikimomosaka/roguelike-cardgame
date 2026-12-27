using System;
using System.Linq;
using Microsoft.AspNetCore.Http;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Server.Services;

/// <summary>
/// 戦闘の外の API を「どのメンバーの操作か」で切り替える。要求のクエリ <c>?memberId=player:1</c> がそのメンバー、無ければホスト。
/// <para>
/// 使い方: セーブを読む → <see cref="Enter(RunState?, HttpRequest, out string, out string?)"/>（直下がそのメンバーの写しになる）
/// → 今までの 1 人用の処理 → <see cref="Leave"/>（メンバーへ戻し、直下をホストの写しに戻す）→ 保存 → 応答。
/// 応答は必ず Leave の後の状態から作る。パーティ全体に効く処理（全員に配る、次の層へ進む、投票など）は Leave の後に行う。
/// </para>
/// </summary>
public static class RunMemberScope
{
    public const string QueryKey = "memberId";

    /// <summary>別々の要求で行う個人抽選。席は Enter で確定したメンバーから取得する。</summary>
    public static SystemRng MemberRng(RunState run, string memberId, RunRngPurpose purpose, int sequence = 0)
    {
        int slot = RunPartyAccess.EffectiveMembers(run).Single(m => m.MemberId == memberId).SlotIndex;
        return new SystemRng(RunRngSeed.Derive(run.RngSeed, run.CurrentAct, run.CurrentNodeId, purpose, sequence, slot));
    }

    /// <summary>
    /// 要求のクエリからメンバーを決めて入る。<paramref name="run"/> が null ならそのまま null を返す
    /// （呼び出し側の「ランが無い」の判定に任せる）。知らないメンバーは <paramref name="error"/> に理由を入れる（400 にする）。
    /// </summary>
    public static RunState? Enter(RunState? run, HttpRequest request, out string memberId, out string? error)
    {
        ArgumentNullException.ThrowIfNull(request);
        string? requested = request.Query.TryGetValue(QueryKey, out var values) ? values.ToString() : null;
        // ルームのランでは、メンバーは要求した人の席で決まる（要求では選べない）。
        if (Rooms.RunAccess.Of(request.HttpContext) is { } access) requested = access.SeatMemberId;
        error = null;
        if (run is null)
        {
            memberId = RunPartyAccess.DefaultHostMemberId;
            return null;
        }
        try
        {
            var (scoped, id) = Enter(run, requested);
            memberId = id;
            return scoped;
        }
        catch (ArgumentException ex)
        {
            memberId = RunPartyAccess.EffectiveHostMemberId(run);
            error = ex.Message;
            return run;
        }
    }

    /// <summary>メンバーを直下へ映す。<paramref name="memberId"/> が空ならホスト。知らない ID は <see cref="ArgumentException"/>。</summary>
    public static (RunState Scoped, string MemberId) Enter(RunState run, string? memberId)
    {
        ArgumentNullException.ThrowIfNull(run);
        string hostId = RunPartyAccess.EffectiveHostMemberId(run);
        if (string.IsNullOrWhiteSpace(memberId) || string.Equals(memberId, hostId, StringComparison.Ordinal))
            return (run, hostId);
        if (!RunPartyAccess.EffectiveMembers(run).Any(m => string.Equals(m.MemberId, memberId, StringComparison.Ordinal)))
            throw new ArgumentException($"Unknown party member '{memberId}'.", nameof(memberId));
        return (RunPartyAccess.ProjectMemberToRoot(run, memberId), memberId);
    }

    /// <summary>直下の内容をメンバーへ戻し、直下をホストの写しに戻す。ホストなら何もしない。</summary>
    public static RunState Leave(RunState scoped, string memberId)
    {
        ArgumentNullException.ThrowIfNull(scoped);
        string hostId = RunPartyAccess.EffectiveHostMemberId(scoped);
        return string.Equals(memberId, hostId, StringComparison.Ordinal)
            ? scoped
            : RunPartyAccess.CommitRootToMember(scoped, memberId);
    }
}
