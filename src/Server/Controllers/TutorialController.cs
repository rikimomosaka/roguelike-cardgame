using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Tutorial;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Controllers;

/// <summary>
/// バトルのチュートリアル（2026-12-01）。チュートリアルの戦闘は通常のランとは別の保存先
/// （<see cref="RunSlots.TutorialKey"/>）に作り、戦闘中は既存の戦闘 API をヘッダ X-Run-Slot: tutorial 付きで使う。
/// 通常のランのセーブには触れない。
/// </summary>
[ApiController]
[Route("api/v1/tutorial")]
public sealed class TutorialController : ControllerBase
{
    private readonly IAccountRepository _accounts;
    private readonly ISaveRepository _saves;
    private readonly DataCatalog _data;
    private readonly BattleSessionStore _sessions;
    private readonly RunStartService _runStart;
    private readonly ITutorialProgressRepository _progress;

    public TutorialController(
        IAccountRepository accounts,
        ISaveRepository saves,
        DataCatalog data,
        BattleSessionStore sessions,
        RunStartService runStart,
        ITutorialProgressRepository progress)
    {
        _accounts = accounts;
        _saves = saves;
        _data = data;
        _sessions = sessions;
        _runStart = runStart;
        _progress = progress;
    }

    public sealed record TutorialStatusDto(bool Offered, bool Completed);

    public sealed record TutorialFinishRequestDto(bool Completed = false);

    /// <summary>チュートリアルの進み具合。offered が false なら、メインメニューで「戦い方を教えようか？」と聞く。</summary>
    [HttpGet("status")]
    public async Task<IActionResult> Status(CancellationToken ct)
    {
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;
        var progress = await _progress.GetOrDefaultAsync(accountId, ct);
        return Ok(new TutorialStatusDto(progress.Offered, progress.Completed));
    }

    /// <summary>「戦い方を教えようか？」に「大丈夫」と答えた（もう聞かない）。</summary>
    [HttpPost("decline")]
    public async Task<IActionResult> Decline(CancellationToken ct)
    {
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;
        var progress = await _progress.GetOrDefaultAsync(accountId, ct);
        await _progress.UpsertAsync(accountId, progress with { Offered = true }, ct);
        return NoContent();
    }

    /// <summary>チュートリアルの戦闘を最初から用意する（前回の途中は捨てる）。画面表示用のラン snapshot を返す。</summary>
    [HttpPost("start")]
    public async Task<IActionResult> Start(CancellationToken ct)
    {
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;

        // 始めたら、初回の確認はもう出さない。
        var progress = await _progress.GetOrDefaultAsync(accountId, ct);
        if (!progress.Offered)
            await _progress.UpsertAsync(accountId, progress with { Offered = true }, ct);

        var key = RunSlots.TutorialKey(accountId);
        _sessions.Remove(key);
        var run = TutorialBattle.CreateRun(_data, DateTimeOffset.UtcNow);
        await _saves.SaveAsync(key, run, ct);
        var map = _runStart.RehydrateMap(run.RngSeed, run.CurrentAct);
        return Ok(RunSnapshotDtoMapper.From(run, map, _data));
    }

    /// <summary>チュートリアルの戦闘を片付ける（終えた時・途中でやめた時）。最後まで終えたら completed: true で済みにする。</summary>
    [HttpPost("finish")]
    public async Task<IActionResult> Finish(
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] TutorialFinishRequestDto? body,
        CancellationToken ct)
    {
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;

        var key = RunSlots.TutorialKey(accountId);
        // 済みにするのは、チュートリアルの戦闘に実際に勝っている時だけ。
        bool won = _sessions.TryGet(key, out var session)
            && session.State.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory;
        if (body?.Completed == true && won)
        {
            var progress = await _progress.GetOrDefaultAsync(accountId, ct);
            if (!progress.Completed)
                await _progress.UpsertAsync(accountId, new TutorialProgress(true, true, DateTimeOffset.UtcNow), ct);
        }

        _sessions.Remove(key);
        await _saves.DeleteAsync(key, ct);
        return NoContent();
    }

    private async Task<(string accountId, IActionResult? error)> ResolveAccountAsync(CancellationToken ct)
    {
        if (!Request.Headers.TryGetValue(RunsController.AccountHeader, out var raw) || string.IsNullOrWhiteSpace(raw))
            return (string.Empty, Problem(statusCode: StatusCodes.Status400BadRequest,
                title: $"ヘッダ {RunsController.AccountHeader} が必要です。"));
        var accountId = raw.ToString();
        try { AccountIdValidator.Validate(accountId); }
        catch (ArgumentException ex)
        {
            return (string.Empty, Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message));
        }
        if (!await _accounts.ExistsAsync(accountId, ct))
            return (string.Empty, Problem(statusCode: StatusCodes.Status404NotFound,
                title: $"アカウントが見つかりません: {accountId}"));
        return (accountId, null);
    }
}
