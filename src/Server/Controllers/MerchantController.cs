using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Services.Rooms;

namespace RoguelikeCardGame.Server.Controllers;

[ApiController]
[Route("api/v1/merchant")]
public sealed class MerchantController : ControllerBase
{
    private readonly IAccountRepository _accounts;
    private readonly ISaveRepository _saves;
    private readonly RunStartService _runStart;
    private readonly DataCatalog _data;
    private readonly RoomPresence _presence;
    private readonly TimeProvider _time;

    public MerchantController(IAccountRepository accounts, ISaveRepository saves, RunStartService runStart, DataCatalog data,
        RoomPresence presence, TimeProvider time)
    {
        _accounts = accounts;
        _saves = saves;
        _runStart = runStart;
        _data = data;
        _presence = presence;
        _time = time;
    }

    [HttpGet("inventory")]
    public async Task<IActionResult> GetInventory(CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var s = RunMemberScope.Enter(
            Prune(await _saves.TryLoadAsync(accountId, ct)), Request, out var memberId, out var scopeError);
        if (scopeError is not null)
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: scopeError);
        if (s is null || s.Progress != RunProgress.InProgress)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "進行中のランがありません。");
        if (s.ActiveMerchant is null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "商人マスにいません。");

        return Ok(MerchantInventoryDto.From(s.ActiveMerchant));
    }

    [HttpPost("buy")]
    public async Task<IActionResult> PostBuy([FromBody] MerchantBuyRequestDto body, CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (body is null) return BadRequest();
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var s = RunMemberScope.Enter(
            Prune(await _saves.TryLoadAsync(accountId, ct)), Request, out var memberId, out var scopeError);
        if (scopeError is not null)
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: scopeError);
        if (s is null || s.Progress != RunProgress.InProgress)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "進行中のランがありません。");
        if (s.ActiveMerchant is null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "商人マスにいません。");

        RunState updated;
        try
        {
            updated = body.Kind switch
            {
                "card" => MerchantActions.BuyCard(s, body.Id, _data),
                "relic" => MerchantActions.BuyRelic(s, body.Id, _data),
                "potion" => MerchantActions.BuyPotion(s, body.Id, _data, body.ConfirmFull),
                _ => throw new ArgumentException($"unknown kind \"{body.Kind}\"", nameof(body)),
            };
        }
        catch (ArgumentException ex) when (ex.Message.Contains("not in inventory") || ex.Message.Contains("unknown"))
        {
            return Problem(statusCode: StatusCodes.Status404NotFound, title: ex.Message);
        }
        catch (InvalidOperationException ex) when (ex.Message.Contains("Not enough gold"))
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
        catch (InvalidOperationException ex)
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, title: ex.Message);
        }

        return await SaveAsync(accountId, RunMemberScope.Leave(updated, memberId), ct);
    }

    [HttpPost("discard")]
    public async Task<IActionResult> PostDiscard([FromBody] MerchantDiscardRequestDto body, CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (body is null) return BadRequest();
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var s = RunMemberScope.Enter(
            Prune(await _saves.TryLoadAsync(accountId, ct)), Request, out var memberId, out var scopeError);
        if (scopeError is not null)
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: scopeError);
        if (s is null || s.Progress != RunProgress.InProgress)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "進行中のランがありません。");
        if (s.ActiveMerchant is null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "商人マスにいません。");

        RunState updated;
        try
        {
            updated = MerchantActions.DiscardCard(s, body.DeckIndex, _data);
        }
        catch (ArgumentOutOfRangeException ex)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
        catch (InvalidOperationException ex) when (ex.Message.Contains("Not enough gold"))
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
        catch (InvalidOperationException ex)
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, title: ex.Message);
        }

        return await SaveAsync(accountId, RunMemberScope.Leave(updated, memberId), ct);
    }

    [HttpPost("leave")]
    public async Task<IActionResult> PostLeave(CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var s = RunMemberScope.Enter(
            Prune(await _saves.TryLoadAsync(accountId, ct)), Request, out var memberId, out var scopeError);
        if (scopeError is not null)
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: scopeError);
        if (s is null || s.Progress != RunProgress.InProgress)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "進行中のランがありません。");
        if (s.ActiveMerchant is null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "商人マスにいません。");

        RunState updated;
        try
        {
            updated = MerchantActions.Leave(s);
        }
        catch (InvalidOperationException ex)
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, title: ex.Message);
        }

        return await SaveAsync(accountId, RunMemberScope.Leave(updated, memberId), ct);
    }

    [HttpPost("reserve")]
    public Task<IActionResult> Reserve(MerchantReserveDto body, CancellationToken ct) =>
        TradeAsync((run, seat, present, now) =>
        {
            if (run.CurrentAct != body.Act || run.CurrentNodeId != body.NodeId)
                throw new InvalidOperationException("すでに別のマスへ移動しています。");
            return MerchantTrades.Reserve(run, seat, body.RecipientId, body.Kind, body.Id, body.Price,
                body.DeckIndex, body.Upgraded, body.ConfirmFull, _data, present, now, Guid.NewGuid(),
                body.ImmediateMemberId);
        }, ct);

    [HttpPost("resolve")]
    public Task<IActionResult> Resolve(MerchantResolveDto body, CancellationToken ct) =>
        TradeAsync((run, seat, present, now) =>
            MerchantTrades.Resolve(run, seat, body.TradeId, body.Price, body.Action, body.ConfirmFull, _data, present, now), ct);

    // Program のラン単位のコマンドロック内で両席を一度だけ保存し、成功時に RunChanged が届く。
    private async Task<IActionResult> TradeAsync(
        Func<RunState, string, IReadOnlyDictionary<string, Guid>?, DateTimeOffset, RunState> change, CancellationToken ct)
    {
        if (!TryGetAccountId(out var key, out var err)) return err!;
        var access = RunAccess.Of(HttpContext);
        if (!await RunAccess.OwnerExistsAsync(HttpContext, _accounts, key, ct))
            return Problem(statusCode: 404, title: "アカウントが見つかりません。");
        var run = await _saves.TryLoadAsync(key, ct);
        if (run == null || run.PartyMembers.Length < 2)
            return Problem(statusCode: 403, title: "取引には2人以上のパーティーが必要です。");
        // 相手への書き戻しまで Core が担うため、ここでは操作中の ID だけを取り出す。
        RunMemberScope.Enter(run, Request, out var memberId, out var scopeError);
        if (scopeError != null) return BadRequest(scopeError);
        if (run is not { Progress: RunProgress.InProgress, ActiveBattle: null })
            return Problem(statusCode: 409, title: "商人マスにいません。");
        var now = _time.GetUtcNow();
        var present = access == null ? null : _presence.Sessions(access.Room);
        RunState updated;
        try
        {
            updated = change(MerchantTrades.Prune(run, present, now), memberId, present, now);
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
        {
            return Problem(statusCode: 409, title: ex.Message);
        }
        return await SaveAsync(key, updated, ct);
    }

    private RunState? Prune(RunState? run) =>
        run == null ? null : MerchantTrades.Prune(run,
            RunAccess.Of(HttpContext) is { } access ? _presence.Sessions(access.Room) : null, _time.GetUtcNow());

    private async Task<IActionResult> SaveAsync(string key, RunState updated, CancellationToken ct)
    {
        updated = Prune(RunPartyAccess.CaptureRootIntoHost(updated))! with { SavedAtUtc = _time.GetUtcNow() };
        await _saves.SaveAsync(key, updated, ct);
        var map = _runStart.RehydrateMap(updated.RngSeed, updated.CurrentAct);
        return Ok(RunSnapshotDtoMapper.From(updated, map, _data));
    }

    private bool TryGetAccountId(out string accountId, out IActionResult? error)
    {
        accountId = string.Empty;
        error = null;
        if (!Request.Headers.TryGetValue(RunsController.AccountHeader, out var raw) || string.IsNullOrWhiteSpace(raw))
        {
            error = Problem(statusCode: StatusCodes.Status400BadRequest,
                title: $"ヘッダ {RunsController.AccountHeader} が必要です。");
            return false;
        }
        var candidate = raw.ToString();
        try { AccountIdValidator.Validate(candidate); }
        catch (ArgumentException ex)
        {
            error = Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
            return false;
        }
        // ルームのランでは、ホストの別枠が保存先になる。
        accountId = Services.Rooms.RunAccess.RunKeyOf(HttpContext, candidate);
        return true;
    }
}
