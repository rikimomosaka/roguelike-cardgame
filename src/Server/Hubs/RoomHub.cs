using System;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.SignalR;
using System.Linq;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Services.Rooms;

namespace RoguelikeCardGame.Server.Hubs;

/// <summary>
/// ルームの知らせ（2026-12-07〜）。席にいる人だけがつなげる（本人確認は <see cref="AuthorizeAsync"/>。Program.cs が接続の前に呼ぶ）。
/// サーバー → 画面: RoomChanged / RunChanged / BattleChanged(lastSequence) / Pinned(memberId, screen, x, y) / RoomClosed(reason)。
/// マップの線（2026-12-08〜）: Drawn(memberId, strokeId, act, width, points) / StrokesRemoved(memberId, strokeIds)。
/// 画面 → サーバー: Pin(screen, x, y) / Back() / Draw(strokeId, act, width, points) / UndoStroke() / ClearStrokes() / Strokes()。
/// </summary>
public sealed class RoomHub : Hub
{
    public const string Path = "/hubs/room";
    private readonly RoomService _rooms;
    private readonly RoomPresence _presence;
    private readonly RoomNotifier _notifier;

    public RoomHub(RoomService rooms, RoomPresence presence, RoomNotifier notifier)
    {
        _rooms = rooms;
        _presence = presence;
        _notifier = notifier;
    }

    public static string GroupOf(string code) => "room:" + code;

    /// <summary>
    /// ハブへの要求を通してよいか。クエリの accountId と、トークン（クエリ access_token か Authorization: Bearer）で本人を確かめ、
    /// ルームに席があるかを見る。断る時は HTTP の状態コードを返す（通す時は null）。
    /// </summary>
    public static async Task<int?> AuthorizeAsync(HttpContext context)
    {
        var services = context.RequestServices;
        var rooms = (RoomService)services.GetService(typeof(RoomService))!;
        if (!rooms.Enabled) return StatusCodes.Status404NotFound;

        string accountId = context.Request.Query["accountId"].ToString();
        Account? account;
        try
        {
            var accounts = (IAccountRepository)services.GetService(typeof(IAccountRepository))!;
            account = string.IsNullOrWhiteSpace(accountId)
                ? null
                : await accounts.GetAsync(accountId, context.RequestAborted);
        }
        catch (ArgumentException)
        {
            account = null;
        }
        if (account is null) return StatusCodes.Status404NotFound;

        if (!string.IsNullOrEmpty(account.PasswordHash))
        {
            string token = context.Request.Query["access_token"].ToString();
            if (string.IsNullOrEmpty(token))
            {
                string header = context.Request.Headers.Authorization.ToString();
                if (header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)) token = header["Bearer ".Length..].Trim();
            }
            var tokens = (AccountTokenService)services.GetService(typeof(AccountTokenService))!;
            if (!tokens.IsValid(account, token)) return StatusCodes.Status401Unauthorized;
        }

        return rooms.SeatOf(account.Id) is null ? StatusCodes.Status404NotFound : null;
    }

    public override async Task OnConnectedAsync()
    {
        if (Seat() is not { } seat)
        {
            Context.Abort();
            return;
        }
        await Groups.AddToGroupAsync(Context.ConnectionId, GroupOf(seat.Room.Code));
        _presence.Connected(seat.Seat.AccountId, Context.ConnectionId);
        _presence.Touch(seat.Seat.AccountId);
        await _notifier.RoomChangedAsync(seat.Room.Code);
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        if (_presence.Disconnected(Context.ConnectionId) is { } accountId
            && _rooms.SeatOf(accountId) is { } seat)
            await _notifier.RoomChangedAsync(seat.Room.Code);
        await base.OnDisconnectedAsync(exception);
    }

    /// <summary>
    /// 最後に押した位置を、同じルームのほかの人へ流す（保存しない）。位置は置き場所の左上からの割合（中は 0〜1。地図の層の外は −1〜2 まで）。
    /// </summary>
    public async Task Pin(string screen, double x, double y)
    {
        if (Seat() is not { } seat || string.IsNullOrWhiteSpace(screen) || screen.Length > 32
            || double.IsNaN(x) || double.IsNaN(y))
            return;
        await Clients.OthersInGroup(GroupOf(seat.Room.Code)).SendAsync(
            "Pinned", seat.Seat.MemberId, screen, Math.Clamp(x, -1, 2), Math.Clamp(y, -1, 2));
    }

    /// <summary>
    /// マップに線を引く（描いている途中も、同じ ID で伸ばして送る）。ほかの人へ流し、後から来た人のために覚えておく。
    /// 点は地図の左上からの割合（0〜1）を x, y, x, y… と並べた物。太さは、地図を等倍で見た時の px。
    /// </summary>
    public async Task Draw(string strokeId, int act, double width, double[] points)
    {
        if (Seat() is not { } seat) return;
        if (_rooms.UpsertStroke(seat.Room.Code, seat.Seat.MemberId, strokeId, act, points, width) is not { } stroke) return;
        await Clients.OthersInGroup(GroupOf(seat.Room.Code)).SendAsync(
            "Drawn", stroke.MemberId, stroke.Id, stroke.Act, stroke.Width, stroke.Points.ToArray());
    }

    /// <summary>自分が最後に引いた線を 1 本消す。</summary>
    public async Task UndoStroke()
    {
        if (Seat() is not { } seat) return;
        if (_rooms.UndoStroke(seat.Room.Code, seat.Seat.MemberId) is not { } id) return;
        await Clients.OthersInGroup(GroupOf(seat.Room.Code)).SendAsync(
            "StrokesRemoved", seat.Seat.MemberId, new[] { id });
    }

    /// <summary>自分の線を全部消す。</summary>
    public async Task ClearStrokes()
    {
        if (Seat() is not { } seat) return;
        var ids = _rooms.ClearStrokes(seat.Room.Code, seat.Seat.MemberId);
        if (ids.IsEmpty) return;
        await Clients.OthersInGroup(GroupOf(seat.Room.Code)).SendAsync(
            "StrokesRemoved", seat.Seat.MemberId, ids.ToArray());
    }

    /// <summary>今ルームに残っている線（つないだ時・つなぎ直した時に取る）。</summary>
    public RoomStrokeDto[] Strokes() =>
        Seat() is { } seat
            ? _rooms.Strokes(seat.Room.Code)
                .Select(stroke => new RoomStrokeDto(stroke.Id, stroke.MemberId, stroke.Act, stroke.Width, stroke.Points.ToArray()))
                .ToArray()
            : Array.Empty<RoomStrokeDto>();

    /// <summary>「戻りました」: CPU に替わっていた人が、操作を自分へ戻してもらう（見張りが次の 1 秒で返す）。</summary>
    public Task Back()
    {
        if (Seat() is { } seat) _presence.Touch(seat.Seat.AccountId);
        return Task.CompletedTask;
    }

    private (Room Room, RoomSeat Seat)? Seat()
    {
        string accountId = Context.GetHttpContext()?.Request.Query["accountId"].ToString() ?? string.Empty;
        return string.IsNullOrWhiteSpace(accountId) ? null : _rooms.SeatOf(accountId);
    }
}
