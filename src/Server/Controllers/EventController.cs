using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.History;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Controllers;

[ApiController]
[Route("api/v1/event")]
public sealed class EventController : ControllerBase
{
    private readonly IAccountRepository _accounts;
    private readonly ISaveRepository _saves;
    private readonly RunStartService _runStart;
    private readonly DataCatalog _data;
    private readonly IHistoryRepository _history;
    private readonly IBestiaryRepository _bestiary;

    public EventController(
        IAccountRepository accounts,
        ISaveRepository saves,
        RunStartService runStart,
        DataCatalog data,
        IHistoryRepository history,
        IBestiaryRepository bestiary)
    {
        _accounts = accounts;
        _saves = saves;
        _runStart = runStart;
        _data = data;
        _history = history;
        _bestiary = bestiary;
    }

    [HttpGet("current")]
    public async Task<IActionResult> GetCurrent(CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var s = RunMemberScope.Enter(
            await _saves.TryLoadAsync(accountId, ct), Request, out var memberId, out var scopeError);
        if (scopeError is not null)
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: scopeError);
        if (s is null || s.Progress != RunProgress.InProgress)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "進行中のランがありません。");
        if (s.ActiveEvent is null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "イベントが発生していません。");

        return Ok(EventInstanceDtoFactory.From(s.ActiveEvent, s, _data));
    }

    [HttpPost("choose")]
    public Task<IActionResult> PostChoose([FromBody] EventChooseRequestDto body, CancellationToken ct)
    {
        if (body is null) return Task.FromResult<IActionResult>(BadRequest());
        return ApplyAsync((s, _) =>
        {
            // 多段イベントでは同じ番号を何度も選ぶので、本文の違いも乱数に混ぜる。
            int step = s.ActiveEvent?.Message is { } message ? StableHash(message) : 0;
            var rng = new SystemRng(RunRngSeed.Derive(
                s.RngSeed, s.CurrentAct, s.CurrentNodeId, RunRngPurpose.EventChoice, body.ChoiceIndex ^ step));
            return EventResolver.ApplyChoice(s, body.ChoiceIndex, _data, rng);
        }, ct, sharedVoteChoice: body.ChoiceIndex);
    }

    /// <summary>保留中のカード選択（削除・強化・複製・変化）に答える。</summary>
    [HttpPost("select-cards")]
    public Task<IActionResult> PostSelectCards([FromBody] EventSelectCardsRequestDto body, CancellationToken ct)
    {
        if (body?.DeckIndices is null) return Task.FromResult<IActionResult>(BadRequest());
        return ApplyAsync((s, _) =>
        {
            var rng = new SystemRng(RunRngSeed.Derive(
                s.RngSeed, s.CurrentAct, s.CurrentNodeId, RunRngPurpose.EventSelection,
                s.Deck.Length * 31 + body.DeckIndices.Sum()));
            return EventResolver.SelectCards(s, body.DeckIndices, _data, rng);
        }, ct);
    }

    /// <summary>保留中のレリック選択（入手 / 手放す）に答える。</summary>
    [HttpPost("choose-relic")]
    public Task<IActionResult> PostChooseRelic([FromBody] EventChooseRelicRequestDto body, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(body?.RelicId)) return Task.FromResult<IActionResult>(BadRequest());
        return ApplyAsync((s, _) =>
        {
            var rng = new SystemRng(RunRngSeed.Derive(
                s.RngSeed, s.CurrentAct, s.CurrentNodeId, RunRngPurpose.EventSelection,
                s.Relics.Count * 131 + StableHash(body.RelicId)));
            return EventResolver.ChooseRelic(s, body.RelicId, _data, rng);
        }, ct);
    }

    /// <summary>イベントへの操作を適用し、HP が尽きればゲームオーバー、そうでなければ保存してスナップショットを返す。</summary>
    /// <remarks>
    /// <paramref name="sharedVoteChoice"/>: パーティで、戦闘が始まるかもしれないイベントの選択肢を選んだ時の番号。
    /// その時は各自で確定せず、投票にする（全員の票がそろった時に、全員へ同じ選択肢を適用する）。
    /// </remarks>
    private async Task<IActionResult> ApplyAsync(
        System.Func<RunState, CancellationToken, RunState> apply, CancellationToken ct, int? sharedVoteChoice = null)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var loaded = await _saves.TryLoadAsync(accountId, ct);
        var s = RunMemberScope.Enter(loaded, Request, out var memberId, out var scopeError);
        if (scopeError is not null)
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: scopeError);
        if (s is null || s.Progress != RunProgress.InProgress)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "進行中のランがありません。");
        if (s.ActiveEvent is null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "イベントが発生していません。");

        RunState updated;
        try
        {
            if (sharedVoteChoice is { } vote && PartyNodeFlow.IsParty(loaded!)
                && PartyNodeFlow.IsSharedDecision(s.ActiveEvent))
            {
                // 全員で 1 つの答えにそろえるイベント: 票を入れる。全員の票がそろったら Core が全員に適用する。
                var voteRng = new SystemRng(RunRngSeed.Derive(
                    s.RngSeed, s.CurrentAct, s.CurrentNodeId, RunRngPurpose.EventChoice, vote));
                updated = PartyNodeFlow.VoteEventChoice(loaded!, memberId, vote, _data, voteRng);
            }
            else if (sharedVoteChoice is { } pick && Services.Rooms.RunAccess.Of(HttpContext) is not null
                && PartyNodeFlow.IsParty(loaded!) && s.ActiveEvent.ChosenIndex is null)
            {
                // ルームのラン: 各自の選択は仮に入れておき、その場にいる全員が選び終えた時に一斉に確定する。
                int step = s.ActiveEvent.Message is { } message ? StableHash(message) : 0;
                var pickRng = new SystemRng(RunRngSeed.Derive(
                    s.RngSeed, s.CurrentAct, s.CurrentNodeId, RunRngPurpose.EventChoice, pick ^ step));
                updated = PartyNodeFlow.PickEventChoice(loaded!, memberId, pick, _data, pickRng);
            }
            else
            {
                updated = RunMemberScope.Leave(apply(s, ct), memberId);
            }
        }
        catch (ArgumentOutOfRangeException ex)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
        catch (InvalidOperationException ex)
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, title: ex.Message);
        }

        // パーティ: イベントで HP が尽きたメンバーは 1 で残す（戦闘で倒れたメンバーが 1 で戻るのと同じ）。
        if (PartyNodeFlow.IsParty(updated))
            updated = PartyNodeFlow.ForEachMember(updated, member =>
                member.CurrentHp <= 0 ? member with { CurrentHp = 1 } : member);

        if (updated.CurrentHp <= 0)
        {
            var finished = ActTransition.FinishRun(updated, RunProgress.GameOver);
            var defeatedMap = _runStart.RehydrateMap(finished.RngSeed, finished.CurrentAct);
            var record = await RunFinisher.FinishAsync(HttpContext, accountId, finished, defeatedMap, RunProgress.GameOver, ct);
            return Ok(RunSnapshotDtoMapper.ToResultDto(record));
        }

        var map = _runStart.RehydrateMap(updated.RngSeed, updated.CurrentAct);
        // 「？」マスを見えるようにする効果: この層の「？」マスの中身を今決めて記録する。
        if (updated.UnknownRoomsRevealed)
            updated = UnknownTileRolls.ResolveAll(updated, map, _data);
        updated = updated with { SavedAtUtc = DateTimeOffset.UtcNow };
        await _saves.SaveAsync(accountId, updated, ct);
        return Ok(RunSnapshotDtoMapper.From(updated, map, _data));
    }

    /// <summary>プロセスをまたいで変わらない文字列のハッシュ（乱数の種の区別用）。</summary>
    private static int StableHash(string value)
    {
        unchecked
        {
            int hash = 17;
            foreach (char c in value) hash = hash * 31 + c;
            return hash & 0x7FFFFFFF;
        }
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

public sealed record EventChooseRequestDto(int ChoiceIndex);

public sealed record EventSelectCardsRequestDto(int[] DeckIndices);

public sealed record EventChooseRelicRequestDto(string RelicId);
