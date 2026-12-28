using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.History;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services.Rooms;

namespace RoguelikeCardGame.Server.Services;

/// <summary>
/// ランの終わり（クリア・ゲームオーバー・あきらめた）の後始末: 履歴と図鑑に記録し、セーブを消す。
/// ルームのランは、席にいた全員のアカウントに記録を付け、ルームを閉じる（2026-12-07〜）。
/// 1 人のラン・1 人で複数キャラのランは今までどおり 1 人分。
/// </summary>
public sealed class RunFinisher
{
    private readonly SummonTransfers _transfers;
    private readonly BattleSessionStore _sessions;
    private readonly RoomService _rooms;

    public RunFinisher(
        SummonTransfers transfers, BattleSessionStore sessions, RoomService rooms)
    {
        _transfers = transfers;
        _sessions = sessions;
        _rooms = rooms;
    }

    /// <summary>API から呼ぶ形。要求がルームのランなら全員に、違えば <paramref name="runKey"/> の 1 人に記録する。</summary>
    public static Task<RunHistoryRecord> FinishAsync(
        HttpContext context, string runKey, RunState finished, DungeonMap map, RunProgress outcome,
        CancellationToken ct)
    {
        var access = RunAccess.Of(context);
        return context.RequestServices.GetRequiredService<RunFinisher>()
            .FinishAsync(runKey, access?.Room, access?.AccountId ?? runKey, finished, map, outcome, ct);
    }

    /// <returns><paramref name="actorAccountId"/> の記録（結果画面に出す物）。</returns>
    public async Task<RunHistoryRecord> FinishAsync(
        string runKey, Room? room, string actorAccountId, RunState finished, DungeonMap map, RunProgress outcome,
        CancellationToken ct, string closeReason = "finished")
    {
        // 持ち帰るサモンカード: ルームは自分の席のキャラの分だけ、ほかは全員の分（1 人で動かしているため）。
        var accounts = room is null
            ? new[] { (AccountId: actorAccountId, MemberId: (string?)null) }
            : room.Seats.Select(seat => (seat.AccountId, MemberId: (string?)seat.MemberId)).ToArray();

        var records = accounts.Select(a => RunHistoryBuilder.From(a.AccountId, finished, map, outcome, a.MemberId)).ToArray();
        records = await _transfers.FinishAsync(runKey, room, _rooms, records,
            !finished.CarriedSummons.IsDefaultOrEmpty, closeReason, ct);
        if (room != null) _sessions.Remove(runKey);
        return records.First(r => string.Equals(r.AccountId, actorAccountId, StringComparison.OrdinalIgnoreCase));
    }
}
