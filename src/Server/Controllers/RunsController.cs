using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using System;
using System.Collections.Immutable;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.History;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Controllers;

[ApiController]
[Route("api/v1/runs")]
public sealed class RunsController : ControllerBase
{
    public const string AccountHeader = "X-Account-Id";
    private const long MaxElapsedSecondsPerRequest = 86400L;

    private readonly IAccountRepository _accounts;
    private readonly ISaveRepository _saves;
    private readonly RunStartService _runStart;
    private readonly DataCatalog _data;
    private readonly IHistoryRepository _history;
    private readonly IBestiaryRepository _bestiary;
    private readonly BattleSessionStore _sessions;
    private readonly PlaytestRun _playtest;
    private readonly CharacterAvailability _availability;

    public RunsController(IAccountRepository accounts, ISaveRepository saves, RunStartService runStart, DataCatalog data, IHistoryRepository history, IBestiaryRepository bestiary, BattleSessionStore sessions, Microsoft.Extensions.Configuration.IConfiguration configuration)
    {
        _playtest = PlaytestRun.FromConfiguration(configuration);
        _availability = CharacterAvailability.FromConfiguration(configuration);
        _accounts = accounts;
        _saves = saves;
        _runStart = runStart;
        _data = data;
        _history = history;
        _bestiary = bestiary;
        _sessions = sessions;
    }

    [HttpGet("current")]
    public async Task<IActionResult> GetCurrent(CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var state = await _saves.TryLoadAsync(accountId, ct);
        if (state is null || state.Progress != RunProgress.InProgress) return NoContent();

        var map = _runStart.RehydrateMap(state.RngSeed, state.CurrentAct);
        return Ok(RunSnapshotDtoMapper.From(state, map, _data));
    }

    [HttpPost("new")]
    public async Task<IActionResult> PostNew(
        [FromBody(EmptyBodyBehavior = Microsoft.AspNetCore.Mvc.ModelBinding.EmptyBodyBehavior.Allow)]
        NewRunRequestDto? body,
        [FromQuery] bool force,
        CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var characterIds = body?.CharacterIds is null
            ? new[] { "default" }
            : body.CharacterIds.ToArray();
        if (characterIds.Length is < 1 or > 4)
            return Problem(
                statusCode: StatusCodes.Status400BadRequest,
                title: "CharacterIds must contain between 1 and 4 entries.");
        if (characterIds.Any(string.IsNullOrWhiteSpace))
            return Problem(
                statusCode: StatusCodes.Status400BadRequest,
                title: "CharacterIds must not contain empty values.");
        if (characterIds.Distinct(StringComparer.Ordinal).Count() != characterIds.Length)
            return Problem(
                statusCode: StatusCodes.Status400BadRequest,
                title: "The same character cannot be selected more than once.");
        var unknownCharacterId = characterIds.FirstOrDefault(id => !_data.Characters.ContainsKey(id));
        if (unknownCharacterId is not null)
            return Problem(
                statusCode: StatusCodes.Status400BadRequest,
                title: $"Character '{unknownCharacterId}' was not found.");
        // 非表示のキャラ（チュートリアル専用など）は通常のランでは選べない。
        var hiddenCharacterId = characterIds.FirstOrDefault(id => _data.Characters[id].Hidden);
        if (hiddenCharacterId is not null)
            return Problem(
                statusCode: StatusCodes.Status400BadRequest,
                title: $"Character '{hiddenCharacterId}' cannot be selected.");
        // 準備中のキャラ（まだ遊べないクラス）も選べない。
        var unreleasedCharacterId = characterIds.FirstOrDefault(id => !_availability.IsPlayable(_data.Characters[id]));
        if (unreleasedCharacterId is not null)
            return Problem(
                statusCode: StatusCodes.Status400BadRequest,
                title: $"Character '{unreleasedCharacterId}' is not playable yet.");

        // 複数のキャラを選べるのは、設定 Party:MaxMembers で開けたサーバーだけ（既定は 1 人）。
        if (characterIds.Length > _availability.MaxPartyMembers)
            return Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: $"このサーバーでは {_availability.MaxPartyMembers} 人までしか選べません。");

        var existing = await _saves.TryLoadAsync(accountId, ct);
        if (!force && existing is not null && existing.Progress == RunProgress.InProgress)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "進行中のランがあります。force=true で上書き可能。");

        if (body?.SummonMemberId != null && body.SummonCardId == null)
            return Problem(statusCode: 400, title: "持ち込む札を指定してください。");
        var (state, map) = _runStart.Prepare(characterIds);
        if (body?.SummonCardId is { } card)
        {
            var seat = new Services.Rooms.RoomSeat(body.SummonMemberId ?? state.HostMemberId, accountId, null, true, card);
            try
            {
                state = await HttpContext.RequestServices.GetRequiredService<SummonTransfers>()
                    .StartAsync(accountId, state, _data, [seat], null, null, ct);
            }
            catch (Services.Rooms.RoomException ex) { return Problem(statusCode: ex.StatusCode, title: ex.Message); }
        }
        else await _saves.SaveAsync(accountId, state, ct);
        // 新規ランの保存成功後にだけ、旧ランに属する戦闘 session を破棄する。
        _sessions.Remove(accountId);
        return Ok(RunSnapshotDtoMapper.From(state, map, _data));
    }

    /// <summary>
    /// カードのテストプレイ（開発用）が使えるか、何で始まるか。使えない環境・使えないアカウントでも 200 で enabled: false を返す。
    /// </summary>
    [HttpGet("playtest")]
    public IActionResult GetPlaytest()
    {
        if (!TryGetAccountId(out var accountId, out _) || !_playtest.IsAvailableTo(accountId))
            return Ok(new PlaytestInfoDto(false, null, Array.Empty<string>()));
        return Ok(new PlaytestInfoDto(true, _playtest.CharacterId, _playtest.ResolveDeck(_data)));
    }

    /// <summary>
    /// カードのテストプレイを始める（開発用）。設定 Playtest のキャラクターと初期デッキで、通常のランを最初から始める
    /// （進行中のランは上書きする）。設定で有効にしていない環境・許可していないアカウントでは 404。
    /// </summary>
    [HttpPost("playtest")]
    public async Task<IActionResult> PostPlaytest(CancellationToken ct)
    {
        if (!_playtest.Enabled) return NotFound();
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (!_playtest.IsAvailableTo(accountId)) return NotFound();
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");
        if (!_data.Characters.ContainsKey(_playtest.CharacterId))
            return Problem(
                statusCode: StatusCodes.Status500InternalServerError,
                title: $"Playtest character '{_playtest.CharacterId}' was not found.");

        var (state, map) = await _runStart.StartAsync(accountId, _playtest.CharacterId, _playtest.ResolveDeck(_data), ct);
        if (_playtest.SummonDropPercent is { } dropPercent)
        {
            // テストプレイのランにだけ、サモンカードが落ちる確率の置き換えを付ける。
            state = state with { SummonDropPercentOverride = dropPercent };
            await _saves.SaveAsync(accountId, state, ct);
        }
        _sessions.Remove(accountId);
        return Ok(RunSnapshotDtoMapper.From(state, map, _data));
    }

    [HttpPost("current/move")]
    public async Task<IActionResult> PostMove([FromBody] MoveRequestDto body, CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (body is null) return BadRequest();
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var state = await _saves.TryLoadAsync(accountId, ct);
        if (state is null || state.Progress != RunProgress.InProgress)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "進行中のランがありません。");

        // ルームのラン: マスを押すのは「行き先の票」。その場にいる人間の全員が同じマスを選んだ時だけ進む。
        int targetNodeId = body.NodeId;
        if (Services.Rooms.RunAccess.Of(HttpContext) is { } access)
        {
            if (state.ActiveBattle is not null)
                return Problem(statusCode: StatusCodes.Status409Conflict, title: "戦闘中は移動できません。");
            if (PartyNodeFlow.UnsettledMemberIds(state).Contains(access.SeatMemberId))
                return Problem(statusCode: StatusCodes.Status409Conflict, title: "まだ選んでいない物があるため、行き先を選べません。");
            var voteMap = _runStart.RehydrateMap(state.RngSeed, state.CurrentAct);
            if (!voteMap.GetNode(state.CurrentNodeId).OutgoingNodeIds.Contains(body.NodeId))
                return Problem(statusCode: StatusCodes.Status400BadRequest, title: "そのマスへは進めません。");

            var rooms = HttpContext.RequestServices.GetRequiredService<Services.Rooms.RoomService>();
            var presence = HttpContext.RequestServices.GetRequiredService<Services.Rooms.RoomPresence>();
            var votes = rooms.ToggleDestinationVote(access.Room.Code, access.SeatMemberId, body.NodeId);
            int? decided = PartyDestinationVote.Decide(state, votes);
            // ホストが居ない間は進めない（戻るのを待つ）。
            if (decided is null || !rooms.IsHostPresent(access.Room, presence))
                return Ok(RunSnapshotDtoMapper.From(state, voteMap, _data));
            rooms.ClearDestinationVotes(access.Room.Code);
            targetNodeId = decided.Value;
        }

        if (state.ActiveBattle is null && PartyNodeFlow.IsParty(state)
            && PartyNodeFlow.UnsettledMemberIds(state) is { IsEmpty: false } unsettled)
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "まだ選んでいないメンバーがいるため移動できません: " + string.Join(", ", unsettled));
        if (state.ActiveBattle is not null || state.ActiveReward is not null)
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "戦闘中または報酬未受取のため移動できません。");
        if (state.ActiveEvent is { HasPendingSelection: true })
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "イベントの選択が残っているため移動できません。");

        DungeonMap map;
        RunState advanced;
        try
        {
            long elapsed = Math.Clamp(body.ElapsedSeconds, 0, MaxElapsedSecondsPerRequest);
            (advanced, map) = RunMover.Advance(state, targetNodeId, elapsed, _runStart, _data);
        }
        catch (ArgumentException ex)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
        catch (InvalidOperationException ex)
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, title: ex.Message);
        }
        await _saves.SaveAsync(accountId, advanced, ct);
        // 移動後の状態を返す（画面は取り直さずに使う。通信 1 往復分の待ちを省く）。
        return Ok(RunSnapshotDtoMapper.From(advanced, map, _data));
    }

    [HttpPost("current/battle/win")]
    public async Task<IActionResult> PostBattleWin([FromBody] BattleWinRequestDto body, CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        // 実 BattleEngine の session は /battle/finalize だけで確定する。
        // 旧 placeholder API が進行中戦闘を上書きすることを防ぐ。
        if (_sessions.TryGet(accountId, out _))
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "進行中の戦闘セッションはこの API では完了できません。");

        var s = await _saves.TryLoadAsync(accountId, ct);
        if (s is null || s.Progress != RunProgress.InProgress || s.ActiveBattle is null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "進行中の戦闘がありません。");

        var afterWin = BattlePlaceholder.Win(s);
        var enc = _data.Encounters[afterWin.ActiveBattle!.EncounterId];
        bool isBoss = enc.Pool.Tier == EncounterGroup.Boss;

        long elapsed = body is null ? 0 : Math.Clamp(body.ElapsedSeconds, 0, MaxElapsedSecondsPerRequest);

        // ボス かつ 最終アクト → クリア処理
        if (isBoss && afterWin.CurrentAct == RunConstants.MaxAct)
        {
            var finished = ActTransition.FinishRun(afterWin with
            {
                ActiveBattle = null,
                PlaySeconds = afterWin.PlaySeconds + elapsed,
            }, RunProgress.Cleared);
            var clearMap = _runStart.RehydrateMap(finished.RngSeed, finished.CurrentAct);
            var rec = await RunFinisher.FinishAsync(HttpContext, accountId, finished, clearMap, RunProgress.Cleared, ct);
            return Ok(RunSnapshotDtoMapper.ToResultDto(rec));
        }

        var rewardRng = new SystemRng(RunRngSeed.Derive(
            s.RngSeed, s.CurrentAct, s.CurrentNodeId, RunRngPurpose.BattleReward));

        RunState updated;
        if (isBoss)
        {
            // ボス かつ 非最終アクト → BossRewardFlow.Resolve で報酬生成 + OnRewardGenerated 発火
            updated = BossRewardFlow.Resolve(afterWin, _data, rewardRng, enc.EnemyIds);
            if (updated.ActiveReward is null)
                throw new InvalidOperationException(
                    $"BossRewardFlow.Resolve returned null reward for non-final act {afterWin.CurrentAct}.");
            updated = updated with
            {
                ActiveBattle = null,
                PlaySeconds = afterWin.PlaySeconds + elapsed,
                SavedAtUtc = DateTimeOffset.UtcNow,
            };
        }
        else
        {
            // 通常エンカウンター
            // 報酬の生成は Core（PartyNodeFlow）。パーティではその場にいる各自に 1 つずつ作る。
            updated = PartyNodeFlow.GenerateBattleRewards(
                afterWin,
                enc.Pool,
                _data.RewardTables.TryGetValue($"act{s.CurrentAct}", out var tbl) ? tbl : _data.RewardTables["act1"],
                _data, rewardRng, enc.EnemyIds)
                with { ActiveBattle = null, PlaySeconds = afterWin.PlaySeconds + elapsed, SavedAtUtc = DateTimeOffset.UtcNow };
        }
        await _saves.SaveAsync(accountId, updated, ct);
        var winMap = _runStart.RehydrateMap(updated.RngSeed, updated.CurrentAct);
        return Ok(RunSnapshotDtoMapper.From(updated, winMap, _data));
    }

    [HttpPost("current/reward/gold")]
    public async Task<IActionResult> PostRewardGold(CancellationToken ct)
        => await ApplyReward(s => RewardApplier.ApplyGold(s), ct);

    [HttpPost("current/reward/potion")]
    public async Task<IActionResult> PostRewardPotion(CancellationToken ct, [FromQuery] bool autoOnly = false)
        => await ApplyReward(s => RewardApplier.ApplyPotion(s, _data, autoOnly), ct);

    private async Task<IActionResult> ApplyReward(Func<RunState, RunState> action, CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var s = RunMemberScope.Enter(
            await _saves.TryLoadAsync(accountId, ct), Request, out var memberId, out var scopeError);
        if (scopeError is not null)
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: scopeError);
        if (s is null || s.Progress != RunProgress.InProgress || s.ActiveReward is null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "報酬画面がありません。");

        RunState updated;
        try { updated = action(s); }
        catch (InvalidOperationException ex)
        { return Problem(statusCode: StatusCodes.Status409Conflict, title: ex.Message); }

        // 一括受取で入らなかった品は未受取のまま。保存・入手演出を行わない。
        if (ReferenceEquals(updated, s)) return Ok(new { skipped = true });
        updated = updated with { SavedAtUtc = DateTimeOffset.UtcNow };
        updated = RunMemberScope.Leave(updated, memberId);
        await _saves.SaveAsync(accountId, updated, ct);
        return NoContent();
    }

    [HttpPost("current/reward/card")]
    public async Task<IActionResult> PostRewardCard([FromBody] RewardCardRequestDto body, CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (body is null) return BadRequest();
        bool hasCard = !string.IsNullOrEmpty(body.CardId);
        bool skip = body.Skip == true;
        if (hasCard == skip)
            return Problem(statusCode: StatusCodes.Status400BadRequest,
                title: "cardId と skip のうち片方のみ指定してください。");

        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var s = RunMemberScope.Enter(
            await _saves.TryLoadAsync(accountId, ct), Request, out var memberId, out var scopeError);
        if (scopeError is not null)
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: scopeError);
        if (s is null || s.Progress != RunProgress.InProgress || s.ActiveReward is null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "報酬画面がありません。");

        RunState updated;
        try
        {
            updated = skip ? RewardApplier.SkipCard(s) : RewardApplier.PickCard(s, body.CardId!, _data);
        }
        catch (ArgumentException ex)
        { return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message); }
        catch (InvalidOperationException ex)
        { return Problem(statusCode: StatusCodes.Status409Conflict, title: ex.Message); }

        updated = updated with { SavedAtUtc = DateTimeOffset.UtcNow };
        updated = RunMemberScope.Leave(updated, memberId);
        await _saves.SaveAsync(accountId, updated, ct);
        return NoContent();
    }

    [HttpPost("current/reward/proceed")]
    public async Task<IActionResult> PostRewardProceed([FromBody] RewardProceedRequestDto body, CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var s = RunMemberScope.Enter(
            await _saves.TryLoadAsync(accountId, ct), Request, out var memberId, out var scopeError);
        if (scopeError is not null)
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: scopeError);
        if (s is null || s.Progress != RunProgress.InProgress || s.ActiveReward is null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "報酬画面がありません。");

        long elapsed = body is null ? 0 : Math.Clamp(body.ElapsedSeconds, 0, MaxElapsedSecondsPerRequest);

        var environment = HttpContext.RequestServices.GetRequiredService<IHostEnvironment>();
        if (s.ActiveReward.IsBossReward && (environment.IsEnvironment("Share") || environment.IsProduction()))
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "共有版では帰還してください。");

        RunState updated;
        // パーティのボス報酬: 1 人ずつ自分の報酬を閉じ、最後の 1 人が閉じた時に次の層へ進む。
        bool othersStillChoosing = false;
        if (s.ActiveReward.IsBossReward && s.CurrentAct < RunConstants.MaxAct && PartyNodeFlow.IsParty(s))
        {
            try { s = RunMemberScope.Leave(RewardApplier.Proceed(s), memberId); }
            catch (InvalidOperationException ex)
            { return Problem(statusCode: StatusCodes.Status409Conflict, title: ex.Message); }
            memberId = RunPartyAccess.EffectiveHostMemberId(s);
            othersStillChoosing = !PartyNodeFlow.UnsettledMemberIds(s).IsEmpty;
        }

        if (othersStillChoosing)
        {
            updated = s with
            {
                PlaySeconds = s.PlaySeconds + elapsed,
                SavedAtUtc = DateTimeOffset.UtcNow,
            };
        }
        else if ((s.ActiveReward?.IsBossReward ?? PartyNodeFlow.IsParty(s)) && s.CurrentAct < RunConstants.MaxAct)
        {
            // act 遷移: 新マップ生成 → Unknown 解決 → AdvanceAct
            int nextAct = s.CurrentAct + 1;
            var oldMap = _runStart.RehydrateMap(s.RngSeed, s.CurrentAct);
            var newMap = _runStart.RehydrateMap(s.RngSeed, nextAct);
            var newResolutions = _runStart.ResolveUnknownsForAct(newMap, s.RngSeed, nextAct);
            var advanceRng = new SystemRng(RunRngSeed.Derive(
                s.RngSeed, nextAct, newMap.StartNodeId, RunRngPurpose.ActTransition));
            updated = ActTransition.AdvanceAct(s, oldMap, newMap, _data, advanceRng, newResolutions);
            // 新アクトの層開始レリック選択はスタートマスに入った時点で ActStartController.Enter が生成する。
            updated = updated with
            {
                PlaySeconds = updated.PlaySeconds + elapsed,
                SavedAtUtc = DateTimeOffset.UtcNow,
            };
        }
        else
        {
            try { updated = RewardApplier.Proceed(s); }
            catch (InvalidOperationException ex)
            { return Problem(statusCode: StatusCodes.Status409Conflict, title: ex.Message); }
            updated = updated with
            {
                PlaySeconds = updated.PlaySeconds + elapsed,
                SavedAtUtc = DateTimeOffset.UtcNow,
            };
        }

        updated = RunMemberScope.Leave(updated, memberId);
        await _saves.SaveAsync(accountId, updated, ct);
        var proceedMap = _runStart.RehydrateMap(updated.RngSeed, updated.CurrentAct);
        return Ok(RunSnapshotDtoMapper.From(updated, proceedMap, _data));
    }

    [HttpPost("current/reward/claim-relic")]
    public async Task<IActionResult> PostRewardClaimRelic(CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var s = RunMemberScope.Enter(
            await _saves.TryLoadAsync(accountId, ct), Request, out var memberId, out var scopeError);
        if (scopeError is not null)
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: scopeError);
        if (s is null || s.Progress != RunProgress.InProgress || s.ActiveReward is null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "報酬画面がありません。");
        if (s.ActiveReward.RelicId is null || s.ActiveReward.RelicClaimed)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "relic を受け取れません。");

        RunState updated;
        try { updated = RewardApplier.ClaimRelic(s, _data); }
        catch (InvalidOperationException ex)
        { return Problem(statusCode: StatusCodes.Status409Conflict, title: ex.Message); }

        updated = updated with { SavedAtUtc = DateTimeOffset.UtcNow };
        updated = RunMemberScope.Leave(updated, memberId);
        await _saves.SaveAsync(accountId, updated, ct);
        return NoContent();
    }

    /// <summary>報酬のサモンカード（倒した敵が落とした物）を受け取る。受け取らずに進んでもよい。</summary>
    [HttpPost("current/reward/claim-summon-card")]
    public async Task<IActionResult> PostRewardClaimSummonCard(CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var s = RunMemberScope.Enter(
            await _saves.TryLoadAsync(accountId, ct), Request, out var memberId, out var scopeError);
        if (scopeError is not null)
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: scopeError);
        if (s is null || s.Progress != RunProgress.InProgress || s.ActiveReward is null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "報酬画面がありません。");
        if (s.ActiveReward.SummonCardId is null || s.ActiveReward.SummonCardClaimed)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "サモンカードを受け取れません。");

        RunState updated;
        try { updated = RewardApplier.ClaimSummonCard(s, _data); }
        catch (Exception ex) when (ex is InvalidOperationException or ArgumentException)
        { return Problem(statusCode: StatusCodes.Status409Conflict, title: ex.Message); }

        updated = updated with { SavedAtUtc = DateTimeOffset.UtcNow };
        updated = RunMemberScope.Leave(updated, memberId);
        await _saves.SaveAsync(accountId, updated, ct);
        return NoContent();
    }

    [HttpPost("current/reward/reroll-card-choices")]
    public async Task<IActionResult> PostRerollCardChoices(CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var s = RunMemberScope.Enter(
            await _saves.TryLoadAsync(accountId, ct), Request, out var memberId, out var scopeError);
        if (scopeError is not null)
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: scopeError);
        if (s is null || s.Progress != RunProgress.InProgress || s.ActiveReward is null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "報酬画面がありません。");

        // EncounterPool の reconstruct: 現在ノードのタイル種別・行から再構築する。
        // (battle 終了後は ActiveBattle == null なので EncounterId 参照不可。
        //  CurrentNodeId = 戦闘ノード。MapNode.Row と TileKind から pool tier を復元する。)
        var map = _runStart.RehydrateMap(s.RngSeed, s.CurrentAct);
        var node = map.GetNode(s.CurrentNodeId);
        var effectiveKind = s.UnknownResolutions.TryGetValue(node.Id, out var resolved) ? resolved : node.Kind;
        if (effectiveKind is not (TileKind.Enemy or TileKind.Elite or TileKind.Boss))
            return Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: "カード報酬のリロールは戦闘報酬でのみ使用できます。");
        var table = _data.RewardTables.TryGetValue($"act{s.CurrentAct}", out var tbl) ? tbl : _data.RewardTables["act1"];

        EncounterPool pool;
        if (effectiveKind == TileKind.Elite)
            pool = new EncounterPool(s.CurrentAct, EncounterGroup.Elite);
        else if (effectiveKind == TileKind.Boss)
            pool = new EncounterPool(s.CurrentAct, EncounterGroup.Boss);
        else
        {
            // TileKind.Enemy: row によって Weak / Strong を判定
            var tier = node.Row < table.EnemyPoolRouting.WeakRowsThreshold ? EncounterGroup.Early : EncounterGroup.Late;
            pool = new EncounterPool(s.CurrentAct, tier);
        }

        var rerollRng = RunMemberScope.MemberRng(s, memberId, RunRngPurpose.RewardReroll);

        RunState updated;
        try
        {
            updated = RewardActions.Reroll(s, _data, rerollRng, pool, table);
        }
        catch (InvalidOperationException ex)
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, title: ex.Message);
        }

        updated = updated with { SavedAtUtc = DateTimeOffset.UtcNow };
        updated = RunMemberScope.Leave(updated, memberId);
        await _saves.SaveAsync(accountId, updated, ct);
        var rerollMap = _runStart.RehydrateMap(updated.RngSeed, updated.CurrentAct);
        return Ok(RunSnapshotDtoMapper.From(updated, rerollMap, _data));
    }

    [HttpPost("current/backpack")]
    public async Task<IActionResult> PostBackpack([FromBody] BackpackRequestDto body, CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return NotFound();
        var state = RunMemberScope.Enter(
            await _saves.TryLoadAsync(accountId, ct), Request, out var memberId, out var scopeError);
        if (scopeError != null) return BadRequest(scopeError);
        if (state == null || state.ActiveBattle != null || _sessions.TryGet(accountId, out _))
            return Problem(statusCode: 409, title: "今はマップで操作できません。");
        if (Services.Rooms.RunAccess.Of(HttpContext) is { } access &&
            HttpContext.RequestServices.GetRequiredService<Services.Rooms.RoomService>()
                .DestinationVotes(access.Room.Code).ContainsKey(memberId))
            return Problem(statusCode: 409, title: "行き先の票を取り消してください。");
        try
        {
            var updated = body.Action switch
            {
                "move" when body.ItemId is { } id => BackpackActions.Move(state, id, body.Position),
                "close" when body.Confirmed != null => BackpackActions.Close(state, body.Confirmed, body.RewardCardId),
                "use" when body.ItemId is { } id => RunPotionActions.UseOutsideBattle(state, id, _data),
                "chooseCard" when body.CardId != null => BackpackActions.ChooseCard(state, body.CardId, _data),
                "reselect" when body.ItemId is { } id => BackpackActions.Reselect(state, id),
                _ => throw new ArgumentException("操作を指定してください。"),
            };
            updated = RunMemberScope.Leave(updated with { SavedAtUtc = DateTimeOffset.UtcNow }, memberId);
            await _saves.SaveAsync(accountId, updated, ct);
            return NoContent();
        }
        catch (ArgumentException ex) { return Problem(statusCode: 400, title: ex.Message); }
        catch (InvalidOperationException ex) { return Problem(statusCode: 409, title: ex.Message); }
    }

    [HttpPost("current/abandon")]
    public async Task<IActionResult> PostAbandon([FromBody] HeartbeatRequestDto body, CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var state = await _saves.TryLoadAsync(accountId, ct);
        if (state is null || state.Progress != RunProgress.InProgress)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "進行中のランがありません。");

        long elapsed = body is null ? 0 : Math.Clamp(body.ElapsedSeconds, 0, MaxElapsedSecondsPerRequest);
        var finished = ActTransition.FinishRun(state with
        {
            PlaySeconds = state.PlaySeconds + elapsed,
        }, RunProgress.Abandoned);
        var abandonMap = _runStart.RehydrateMap(finished.RngSeed, finished.CurrentAct);
        var rec = await RunFinisher.FinishAsync(HttpContext, accountId, finished, abandonMap, RunProgress.Abandoned, ct);
        _sessions.Remove(accountId);   // 永続化成功後に戦闘 session を cleanup
        return Ok(RunSnapshotDtoMapper.ToResultDto(rec));
    }

    /// <summary>
    /// 層をクリアした所で帰る（途中帰還。2026-12-09〜）。ボスの報酬の画面でだけ選べる（最後の層はクリアになるので出ない）。
    /// ランはそこで終わり、デッキのサモンカードをアカウントのコレクションへ持ち帰る。
    /// </summary>
    [HttpPost("current/return-home")]
    public async Task<IActionResult> PostReturnHome([FromBody] HeartbeatRequestDto body, CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var state = await _saves.TryLoadAsync(accountId, ct);
        if (state is null || state.Progress != RunProgress.InProgress)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "進行中のランがありません。");
        // パーティでは誰か 1 人でもボスの報酬の画面に居れば、層はクリアしている。
        bool actCleared = state.CurrentAct < RunConstants.MaxAct
            && (state.ActiveReward is { IsBossReward: true }
                || RunPartyAccess.EffectiveMembers(state).Any(member => member.ActiveReward is { IsBossReward: true }));
        if (!actCleared)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "帰れるのは、層をクリアした時だけです。");

        long elapsed = body is null ? 0 : Math.Clamp(body.ElapsedSeconds, 0, MaxElapsedSecondsPerRequest);
        var finished = ActTransition.FinishRun(state with
        {
            PlaySeconds = state.PlaySeconds + elapsed,
        }, RunProgress.Returned);
        var map = _runStart.RehydrateMap(finished.RngSeed, finished.CurrentAct);
        var rec = await RunFinisher.FinishAsync(HttpContext, accountId, finished, map, RunProgress.Returned, ct);
        _sessions.Remove(accountId);
        return Ok(RunSnapshotDtoMapper.ToResultDto(rec));
    }

    [HttpPost("current/heartbeat")]
    public async Task<IActionResult> PostHeartbeat([FromBody] HeartbeatRequestDto body, CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err)) return err!;
        if (body is null) return BadRequest();
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {accountId}");

        var state = await _saves.TryLoadAsync(accountId, ct);
        if (state is null || state.Progress != RunProgress.InProgress)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "進行中のランがありません。");

        long elapsed = Math.Clamp(body.ElapsedSeconds, 0, MaxElapsedSecondsPerRequest);
        var updated = state with
        {
            PlaySeconds = state.PlaySeconds + elapsed,
            SavedAtUtc = DateTimeOffset.UtcNow,
        };
        await _saves.SaveAsync(accountId, updated, ct);
        return NoContent();
    }

    private bool TryGetAccountId(out string accountId, out IActionResult? error)
    {
        accountId = string.Empty;
        error = null;
        if (!Request.Headers.TryGetValue(AccountHeader, out var raw) || string.IsNullOrWhiteSpace(raw))
        {
            error = Problem(statusCode: StatusCodes.Status400BadRequest,
                title: $"ヘッダ {AccountHeader} が必要です。");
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
