using System;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.SignalR;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Services.Rooms;

namespace RoguelikeCardGame.Server.Hubs;

/// <summary>
/// ルームの知らせ（2026-12-07〜）。席にいる人だけがつなげる（本人確認は <see cref="AuthorizeAsync"/>。Program.cs が接続の前に呼ぶ）。
/// サーバー → 画面: RoomChanged / RunChanged / BattleChanged(lastSequence) / Pinned(memberId, screen, x, y) / RoomClosed(reason)。
/// 画面 → サーバー: Pin(screen, x, y)。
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
    /// 最後に押した位置を、同じルームのほかの人へ流す（保存しない）。位置は舞台の左上からの割合（0〜1）。
    /// </summary>
    public async Task Pin(string screen, double x, double y)
    {
        if (Seat() is not { } seat || string.IsNullOrWhiteSpace(screen) || screen.Length > 32
            || double.IsNaN(x) || double.IsNaN(y))
            return;
        await Clients.OthersInGroup(GroupOf(seat.Room.Code)).SendAsync(
            "Pinned", seat.Seat.MemberId, screen, Math.Clamp(x, 0, 1), Math.Clamp(y, 0, 1));
    }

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
