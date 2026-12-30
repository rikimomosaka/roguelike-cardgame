using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Hosting;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.History;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Services.Rooms;

namespace RoguelikeCardGame.Server.Controllers;

[ApiController]
[Route("api/v1/debug")]
public sealed class DebugController : ControllerBase
{
    private readonly IHostEnvironment _env;
    private readonly IAccountRepository _accounts;
    private readonly ISaveRepository _saves;
    private readonly IHistoryRepository _history;
    private readonly RunStartService _runStart;
    private readonly DataCatalog _data;
    private readonly IBestiaryRepository _bestiary;

    public DebugController(
        IHostEnvironment env, IAccountRepository a, ISaveRepository s,
        IHistoryRepository h, RunStartService rs, DataCatalog d, IBestiaryRepository b)
    { _env = env; _accounts = a; _saves = s; _history = h; _runStart = rs; _data = d; _bestiary = b; }

    /// <summary>開発用。ボス戦・報酬・クリア記録を作らず、地図から次の層の出発点へ進む。</summary>
    [HttpPost("skip-act")]
    public async Task<IActionResult> SkipAct(CancellationToken ct)
    {
        if (!_env.IsDevelopment()) return NotFound();
        if (!TryAcc(out var accountId, out var err)) return err!;
        if (!await RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: "アカウントなし");

        var state = await _saves.TryLoadAsync(accountId, ct);
        if (state is null || state.Progress != RunProgress.InProgress)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "進行中のランなし");
        if (state.CurrentAct >= RunConstants.MaxAct)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "最終層はスキップできません。");
        if (state.ActiveBattle is not null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "戦闘中は層をスキップできません。");

        // 地図へ一時的に戻っていても、誰かの報酬や選択が残っていれば捨てない。
        var pending = RunPartyAccess.CaptureRootIntoHost(state).PartyMembers.FirstOrDefault(m =>
            m.ActiveReward is not null || m.ActiveMerchant is not null || m.ActiveEvent is not null
            || m.ActiveRestPending || m.ActiveActStartRelicChoice is not null || m.Backpack.NeedsSorting);
        if (pending is not null)
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: $"場面の途中または持ち物の整理中のため、層をスキップできません（{pending.MemberId}）。");

        RunState advanced;
        DungeonMap map;
        try { (advanced, map) = _runStart.AdvanceAct(state, _data); }
        catch (InvalidOperationException ex)
        { return Problem(statusCode: StatusCodes.Status409Conflict, title: ex.Message); }

        await _saves.SaveAsync(accountId, advanced, ct);
        if (RunAccess.Of(HttpContext) is { } access)
            HttpContext.RequestServices.GetRequiredService<RoomService>().ClearDestinationVotes(access.Room.Code);
        return Ok(RunSnapshotDtoMapper.From(advanced, map, _data));
    }

    [HttpPost("damage")]
    public async Task<IActionResult> Damage([FromBody] DebugDamageRequestDto body, CancellationToken ct)
    {
        if (!_env.IsDevelopment()) return NotFound();
        if (body is null || body.Amount <= 0) return BadRequest();
        if (!TryAcc(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: "アカウントなし");

        var s = await _saves.TryLoadAsync(accountId, ct);
        if (s is null || s.Progress != RunProgress.InProgress)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "進行中のランなし");

        var damaged = DebugActions.ApplyDamage(s, body.Amount);
        if (damaged.CurrentHp <= 0)
        {
            var finished = ActTransition.FinishRun(damaged, RunProgress.GameOver);
            var goMap = _runStart.RehydrateMap(finished.RngSeed, finished.CurrentAct);
            var rec = await RunFinisher.FinishAsync(HttpContext, accountId, finished, goMap, RunProgress.GameOver, ct);
            return Ok(RunSnapshotDtoMapper.ToResultDto(rec));
        }

        damaged = damaged with { SavedAtUtc = DateTimeOffset.UtcNow };
        await _saves.SaveAsync(accountId, damaged, ct);
        var map = _runStart.RehydrateMap(damaged.RngSeed, damaged.CurrentAct);
        return Ok(RunSnapshotDtoMapper.From(damaged, map, _data));
    }

    /// <summary>
    /// 開発用: 今のマスで指定のイベントを発生させる（イベントの試遊・確認用）。
    /// 戦闘・報酬・商人・休憩所・幕開けのレリック選択の最中は使えない。
    /// </summary>
    [HttpPost("event")]
    public async Task<IActionResult> ForceEvent([FromBody] DebugEventRequestDto body, CancellationToken ct)
    {
        if (!_env.IsDevelopment()) return NotFound();
        if (body is null || string.IsNullOrWhiteSpace(body.EventId)) return BadRequest();
        if (!TryAcc(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: "アカウントなし");
        if (!_data.Events.TryGetValue(body.EventId, out var definition))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"イベントなし: {body.EventId}");

        var s = await _saves.TryLoadAsync(accountId, ct);
        if (s is null || s.Progress != RunProgress.InProgress)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "進行中のランなし");
        if (s.ActiveBattle is not null || s.ActiveReward is not null || s.ActiveMerchant is not null
            || s.ActiveRestPending || s.ActiveActStartRelicChoice is not null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "他の画面の途中のため、イベントを発生させられません。");

        var next = s with
        {
            ActiveEvent = new Core.Events.EventInstance(definition.Id, definition.Choices),
            SavedAtUtc = DateTimeOffset.UtcNow,
        };
        await _saves.SaveAsync(accountId, next, ct);
        var map = _runStart.RehydrateMap(next.RngSeed, next.CurrentAct);
        return Ok(RunSnapshotDtoMapper.From(next, map, _data));
    }

    /// <summary>開発用: 今のマスで指定の敵編成と戦闘を始める（イベント中なら終わらせる）。</summary>
    [HttpPost("battle")]
    public async Task<IActionResult> ForceBattle([FromBody] DebugBattleRequestDto body, CancellationToken ct)
    {
        if (!_env.IsDevelopment()) return NotFound();
        if (body is null || string.IsNullOrWhiteSpace(body.EncounterId)) return BadRequest();
        if (!TryAcc(out var accountId, out var err)) return err!;
        if (!_data.Encounters.ContainsKey(body.EncounterId))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"敵編成なし: {body.EncounterId}");
        var s = await _saves.TryLoadAsync(accountId, ct);
        if (s is null || s.Progress != RunProgress.InProgress)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "進行中のランなし");
        if (s.ActiveBattle is not null || s.ActiveReward is not null || s.ActiveMerchant is not null
            || s.ActiveRestPending || s.ActiveActStartRelicChoice is not null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "他の画面の途中のため、戦闘を始められません。");
        var next = Core.Battle.BattlePlaceholder.StartEncounter(s with { ActiveEvent = null }, body.EncounterId, _data)
            with { SavedAtUtc = DateTimeOffset.UtcNow };
        await _saves.SaveAsync(accountId, next, ct);
        var map = _runStart.RehydrateMap(next.RngSeed, next.CurrentAct);
        return Ok(RunSnapshotDtoMapper.From(next, map, _data));
    }

    private bool TryAcc(out string id, out IActionResult? err)
    {
        id = string.Empty; err = null;
        if (!Request.Headers.TryGetValue(RunsController.AccountHeader, out var raw) || string.IsNullOrWhiteSpace(raw))
        { err = Problem(statusCode: 400, title: "account header missing"); return false; }
        id = raw.ToString();
        try { AccountIdValidator.Validate(id); }
        catch (ArgumentException ex) { err = Problem(statusCode: 400, title: ex.Message); return false; }
        id = Services.Rooms.RunAccess.RunKeyOf(HttpContext, id);
        return true;
    }
}
