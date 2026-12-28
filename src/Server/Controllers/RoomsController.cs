using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Services.Rooms;

namespace RoguelikeCardGame.Server.Controllers;

/// <summary>
/// ロビーの API（2026-12-07〜）: ルームを作る・番号で入る・キャラを選ぶ・準備・開始・出る。
/// 設定 <c>Rooms:Enabled</c> が false のサーバーには無い（404）。
/// </summary>
[ApiController]
[Route("api/v1/rooms")]
public sealed class RoomsController : ControllerBase
{
    private const string AccountHeader = "X-Account-Id";
    private readonly RoomService _rooms;
    private readonly RoomPresence _presence;

    public RoomsController(RoomService rooms, RoomPresence presence)
    {
        _rooms = rooms;
        _presence = presence;
    }

    private RoomDto Dto(Room room, string accountId) => RoomDto.From(room, accountId, _presence.IsConnected);

    public sealed record JoinRequest(string? Code);
    public sealed record CharacterRequest(string? CharacterId, string? SummonCardId = null);
    public sealed record ReadyRequest(bool Ready);

    [HttpPost("")]
    public IActionResult Create() => Run(accountId => _rooms.Create(accountId));

    [HttpPost("join")]
    public IActionResult Join([FromBody] JoinRequest body) =>
        Run(accountId => _rooms.Join(accountId, (body.Code ?? string.Empty).Trim()));

    [HttpGet("current")]
    public IActionResult Current()
    {
        if (!TryEnter(out var accountId, out var error)) return error!;
        var room = _rooms.FindByAccount(accountId);
        return room is null ? NoContent() : Ok(Dto(room, accountId));
    }

    [HttpPost("current/character")]
    public async Task<IActionResult> SetCharacter([FromBody] CharacterRequest body, CancellationToken ct)
    {
        if (!TryEnter(out var accountId, out var error)) return error!;
        try
        {
            var room = await _rooms.SelectAsync(accountId,
                string.IsNullOrWhiteSpace(body.CharacterId) ? null : body.CharacterId, body.SummonCardId, ct);
            return Ok(Dto(room, accountId));
        }
        catch (RoomException ex) { return Problem(statusCode: ex.StatusCode, title: ex.Message); }
    }

    [HttpPost("current/ready")]
    public IActionResult SetReady([FromBody] ReadyRequest body) =>
        Run(accountId => _rooms.SetReady(accountId, body.Ready));

    [HttpPost("current/start")]
    public async Task<IActionResult> Start(CancellationToken ct)
    {
        if (!TryEnter(out var accountId, out var error)) return error!;
        try
        {
            return Ok(Dto(await _rooms.StartAsync(accountId, ct), accountId));
        }
        catch (RoomException ex)
        {
            return Problem(statusCode: ex.StatusCode, title: ex.Message);
        }
    }

    [HttpPost("current/leave")]
    public IActionResult Leave()
    {
        if (!TryEnter(out var accountId, out var error)) return error!;
        try
        {
            _rooms.Leave(accountId);
            return NoContent();
        }
        catch (RoomException ex)
        {
            return Problem(statusCode: ex.StatusCode, title: ex.Message);
        }
    }

    private IActionResult Run(Func<string, Room> action)
    {
        if (!TryEnter(out var accountId, out var error)) return error!;
        try
        {
            return Ok(Dto(action(accountId), accountId));
        }
        catch (RoomException ex)
        {
            return Problem(statusCode: ex.StatusCode, title: ex.Message);
        }
    }

    private bool TryEnter(out string accountId, out IActionResult? error)
    {
        accountId = string.Empty;
        error = null;
        if (!_rooms.Enabled)
        {
            error = Problem(statusCode: StatusCodes.Status404NotFound, title: "このサーバーではルームを使えません。");
            return false;
        }
        if (!Request.Headers.TryGetValue(AccountHeader, out var raw) || string.IsNullOrWhiteSpace(raw))
        {
            error = Problem(statusCode: StatusCodes.Status400BadRequest, title: $"ヘッダ {AccountHeader} が必要です。");
            return false;
        }
        string candidate = raw.ToString();
        try { AccountIdValidator.Validate(candidate); }
        catch (ArgumentException ex)
        {
            error = Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
            return false;
        }
        accountId = candidate;
        return true;
    }
}
