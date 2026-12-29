using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.History;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Potions;
using Microsoft.Extensions.Configuration;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Tutorial;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Controllers;

/// <summary>
/// Phase 10.3-MVP: in-memory <see cref="BattleSessionStore"/> 上で BattleEngine を駆動する戦闘 API。
/// spec §2-2 / §4 / §6-2 参照。Tasks 5-10 で PlayCard / EndTurn / SetTarget / UsePotion / Finalize を追加予定。
/// </summary>
[ApiController]
[Route("api/v1/runs/current/battle")]
public sealed class BattleController : ControllerBase
{
    public const string AccountHeader = "X-Account-Id";

    private readonly IAccountRepository _accounts;
    private readonly ISaveRepository _saves;
    private readonly DataCatalog _data;
    private readonly BattleSessionStore _sessions;
    private readonly RunStartService _runStart;
    private readonly IHistoryRepository _history;
    private readonly IBestiaryRepository _bestiary;
    private readonly HashSet<string> _fullyUnlockedAccountIds;

    public BattleController(
        IAccountRepository accounts,
        ISaveRepository saves,
        DataCatalog data,
        BattleSessionStore sessions,
        RunStartService runStart,
        IHistoryRepository history,
        IBestiaryRepository bestiary, IConfiguration? configuration = null)
    {
        _accounts = accounts;
        _saves = saves;
        _data = data;
        _sessions = sessions;
        _runStart = runStart;
        _history = history;
        _bestiary = bestiary;
        _fullyUnlockedAccountIds = new(
            configuration?.GetSection("Bestiary:FullyUnlockedAccountIds").Get<string[]>() ?? [],
            StringComparer.OrdinalIgnoreCase);
    }

    private BattleIntentView Viewer(string? actingParticipantId = null) =>
        BattleIntentView.From(HttpContext, actingParticipantId);

    [HttpPost("start")]
    public async Task<IActionResult> Start(CancellationToken ct)
    {
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;

        var run = await _saves.TryLoadAsync(accountId, ct);
        if (run is null || run.Progress != RunProgress.InProgress)
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "進行中のランがありません。");
        if (run.ActiveBattle is null)
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "進行中の戦闘がありません。");

        // 冪等性: 既存セッションがあれば events 空でそのまま返す (リロード対応)
        if (_sessions.TryGet(accountId, out var existing))
        {
            return Ok(Viewer().Select(BattleStateDtoMapper.ToActionResponse(
                existing.State, Array.Empty<BattleEvent>(), _data)));
        }

        var rng = MakeBattleRng(run);
        // チュートリアルは手札と敵の行動の引く順番を台本どおりにする。
        var startOptions = IsTutorialSlot() ? TutorialBattle.StartOptions : null;
        var (startedState, startEvents) = BattleEngine.Start(
            run, run.ActiveBattle.EncounterId, rng, _data, out var preOpeningState, startOptions);
        // ルームの保存キーや開始操作をした人の図鑑を、別の席の抽選に使わない。
        var room = Services.Rooms.RunAccess.Of(HttpContext)?.Room;
        foreach (var member in startedState.Participants.Where(p => p.CharacterId == _data.Alchemist))
        {
            var account = room == null ? accountId
                : room.Seats.FirstOrDefault(s => s.MemberId == member.ParticipantId)?.AccountId;
            if (account == null) continue;
            IEnumerable<string> discovered = _fullyUnlockedAccountIds.Contains(account)
                ? _data.Potions.Keys : (await _bestiary.LoadAsync(account, ct)).DiscoveredPotionIds;
            startedState = BattleParticipantAccess.Replace(startedState,
                member with { AlchemyPool = Alchemy.DrawPool(_data, discovered) });
        }
        var initialCpu = BattleCpuPlanningCoordinator.PlanUntilReady(
            startedState, rng, _data);
        var state = initialCpu.State;
        var events = CombineEvents(
            startEvents,
            initialCpu.Actions.SelectMany(action => action.Events));

        // F1 (spec §6-2): 図鑑に新敵を記録。BattlePlaceholder.Start 経路で既に
        // 記録済の場合でも NoteEnemiesEncountered は集合の和なので冪等。
        // セッション登録より前に save するのは、SaveAsync が失敗した場合に
        // _sessions.Set を実行しないことで「冪等分岐に入って図鑑記録だけ抜ける」
        // 状態を防ぐため。再試行で完全フローが回る。
        if (_data.TryGetEncounter(run.ActiveBattle.EncounterId, out var encounter))
        {
            var noted = BestiaryTracker.NoteEnemiesEncountered(run, encounter.EnemyIds);
            if (!ReferenceEquals(noted, run))
                await _saves.SaveAsync(accountId, noted, ct);
        }

        // §4-1: state と rng を組で保持。以降の PlayCard / EndTurn は同じ rng instance を
        // 受け取り、決定性 (BattleDeterminismTests と同等) を維持する。
        string startCommandId = NewCommandId("start");
        var journal = BattleActionJournal.Empty;
        // 敵の計画行動（ターン開始時、味方CPUより先）も再生できるよう記録する。
        var enemyDrafts = BattleActionJournalComposer.EnemyPlanning(
            startedState, _data, startCommandId);
        if (enemyDrafts.Count > 0)
            journal = journal.AppendSuccessfulCommands(enemyDrafts);
        var cpuDrafts = BattleActionJournalComposer.CpuPlanning(
            startedState, initialCpu, _data, startCommandId);
        if (cpuDrafts.Count > 0)
            journal = journal.AppendSuccessfulCommands(cpuDrafts);
        _sessions.Set(accountId, new BattleSession(state, rng)
        {
            ActionJournal = journal,
        });

        return Ok(Viewer().Select(BattleStateDtoMapper.ToActionResponse(state, events, _data) with
        {
            InitialState = preOpeningState is null ? null : BattleStateDtoMapper.ToDto(preOpeningState, _data),
        }));
    }

    /// <summary>
    /// spec §2-3: リロード時の State 復元用。session がなければ 404
    /// (Client は POST /start で再開始する)。
    /// </summary>
    [HttpGet("")]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;

        if (!_sessions.TryGet(accountId, out var session))
            return Problem(statusCode: StatusCodes.Status404NotFound,
                title: "戦闘セッションが存在しません。");

        return Ok(Viewer().Select(BattleStateDtoMapper.ToDto(session.State, _data)));
    }

    /// <summary>Returns an append-only replay feed filtered for one participant/actor.</summary>
    [HttpGet("replay")]
    public async Task<IActionResult> GetReplay(
        [FromQuery] int? turn,
        [FromQuery] string? participantId,
        [FromQuery] string? actorInstanceId,
        [FromQuery] long afterSequence = 0,
        [FromQuery] long? throughSequence = null,
        CancellationToken ct = default)
    {
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;
        if (!_sessions.TryGet(accountId, out var session))
            return Problem(statusCode: StatusCodes.Status404NotFound,
                title: "battle session does not exist");

        try
        {
            return Ok(Viewer().Select(BattleReplayDtoMapper.ToDto(
                session.ActionJournal,
                new BattleActionFilter(
                    Turn: turn,
                    ParticipantId: participantId,
                    ActorInstanceId: actorInstanceId,
                    AfterSequence: afterSequence,
                    ThroughSequence: throughSequence))));
        }
        catch (ArgumentOutOfRangeException ex)
        {
            return Problem(
                statusCode: StatusCodes.Status400BadRequest,
                title: ex.Message);
        }
    }

    /// <summary>
    /// spec §2-4 / §4-5: 手札からカードプレイ。BattleEngine.PlayCard 呼出、
    /// InvalidOperationException (cost 不足 / handIndex 範囲外 / Phase 不正) +
    /// IndexOutOfRangeException (target index 負値) +
    /// ArgumentException を 400 に変換。
    /// </summary>
    [HttpPost("play-card")]
    public async Task<IActionResult> PlayCard(
        [FromBody] PlayCardRequestDto body, CancellationToken ct)
    {
        if (body is null) return BadRequest();
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;

        if (!_sessions.TryGet(accountId, out var session))
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "戦闘セッションが存在しません。");
        try
        {
            var before = session.State;
            string participantId = ResolveParticipantId(before, body.ParticipantId);
            string commandFingerprint = CreateCommandFingerprint(
                before, participantId, body.ActorInstanceId, body.ExpectedRevision,
                "playCard",
                ("handIndex", body.HandIndex),
                ("targetEnemyIndex", body.TargetEnemyIndex),
                ("targetAllyIndex", body.TargetAllyIndex),
                ("cardInstanceId", body.CardInstanceId));
            if (ValidateCommandEnvelope(
                    session,
                    participantId,
                    body.ActorInstanceId,
                    body.CommandId,
                    body.ExpectedRevision,
                    commandKind: "playCard",
                    commandFingerprint,
                    stateOnlyResponse: false,
                    out string commandId) is { } envelopeResponse)
                return envelopeResponse;
            if (RejectIfPending(session, participantId) is { } pendingResponse)
                return pendingResponse;
            BattleParticipantAccess.TryGet(before, participantId, out var participant);
            if (body.CardInstanceId is not null)
            {
                string? actualCardInstanceId = body.HandIndex >= 0
                    && body.HandIndex < participant.Hand.Length
                    ? participant.Hand[body.HandIndex].InstanceId
                    : null;
                if (!string.Equals(
                        body.CardInstanceId,
                        actualCardInstanceId,
                        StringComparison.Ordinal))
                    return StaleCommandTarget(
                        body.CardInstanceId, actualCardInstanceId);
            }
            var (commandState, commandEvents) = string.IsNullOrWhiteSpace(body.ParticipantId)
                ? BattleEngine.PlayCard(
                    before, body.HandIndex,
                    body.TargetEnemyIndex, body.TargetAllyIndex,
                    session.Rng, _data)
                : BattleEngine.PlayCard(
                    before, participantId, body.HandIndex,
                    body.TargetEnemyIndex, body.TargetAllyIndex,
                    session.Rng, _data);
            var humanDraft = BattleActionJournalComposer.CardPlay(
                before, commandState, participantId, body.HandIndex,
                commandEvents, _data, commandId);
            var completed = CompleteExternalCommand(
                session, before, commandState, participantId,
                commandEvents, humanDraft, commandId, commandFingerprint);
            _sessions.Set(accountId, completed.Session);
            return Ok(Viewer(participantId).Select(BattleStateDtoMapper.ToActionResponse(
                completed.Session.State, completed.Events, _data)));
        }
        catch (Exception ex) when (ex is InvalidOperationException
                                      or ArgumentException
                                      or IndexOutOfRangeException)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
    }

    /// <summary>
    /// Phase 10.5.M2-Choose: choose modal の選択結果で pending を resolve する。
    /// session.Rng を再利用し決定論を維持する。BattleEngine.ResolveCardChoice を呼び、
    /// 残り effect を適用 → 必要に応じて再 pause、または FinalizeCardPlay まで進める。
    /// 選択数 / 候補不一致 / pending 未設定などはすべて 400 に変換 (broad catch)。
    /// </summary>
    [HttpPost("resolve-card-choice")]
    public async Task<IActionResult> ResolveCardChoice(
        [FromBody] ResolveCardChoiceRequestDto body, CancellationToken ct)
    {
        if (body is null) return BadRequest();
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;

        if (!_sessions.TryGet(accountId, out var session))
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "戦闘セッションが存在しません。");

        try
        {
            var before = session.State;
            string participantId = ResolveParticipantId(before, body.ParticipantId);
            string commandFingerprint = CreateCommandFingerprint(
                before, participantId, body.ActorInstanceId, body.ExpectedRevision,
                "resolveCardChoice",
                ("pendingCardInstanceId", body.PendingCardInstanceId),
                ("selectedInstanceIds", BattleCommandFingerprint.NormalizeUnorderedIds(
                    body.SelectedInstanceIds)));
            if (ValidateCommandEnvelope(
                    session,
                    participantId,
                    body.ActorInstanceId,
                    body.CommandId,
                    body.ExpectedRevision,
                    commandKind: "resolveCardChoice",
                    commandFingerprint,
                    stateOnlyResponse: false,
                    out string commandId) is { } envelopeResponse)
                return envelopeResponse;
            BattleParticipantAccess.TryGet(before, participantId, out var participant);
            string? actualPendingCardInstanceId = participant.PendingCardPlay?.CardInstanceId;
            if (body.PendingCardInstanceId is not null
                && !string.Equals(
                    body.PendingCardInstanceId,
                    actualPendingCardInstanceId,
                    StringComparison.Ordinal))
            {
                return StaleCommandTarget(
                    body.PendingCardInstanceId, actualPendingCardInstanceId);
            }
            var selected = (body.SelectedInstanceIds ?? Array.Empty<string>())
                .ToImmutableArray();
            var (commandState, commandEvents) = string.IsNullOrWhiteSpace(body.ParticipantId)
                ? BattleEngine.ResolveCardChoice(
                    before, selected, session.Rng, _data)
                : BattleEngine.ResolveCardChoice(
                    before, participantId, selected, session.Rng, _data);
            var draft = BattleActionJournalComposer.Command(
                before, commandState, "resolveCardChoice", participantId,
                commandEvents, commandId,
                selectedInstanceIds: selected,
                note: actualPendingCardInstanceId,
                catalog: _data);
            var completed = CompleteExternalCommand(
                session, before, commandState, participantId,
                commandEvents, draft, commandId, commandFingerprint);
            _sessions.Set(accountId, completed.Session);
            return Ok(Viewer(participantId).Select(BattleStateDtoMapper.ToActionResponse(
                completed.Session.State, completed.Events, _data)));
        }
        catch (Exception ex) when (ex is InvalidOperationException
                                      or ArgumentException
                                      or IndexOutOfRangeException)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
    }

    /// <summary>
    /// spec §2-5: ターン終了。BattleEngine.EndTurn 呼出で
    /// PlayerAttacking → EnemyAttacking → 次 PlayerInput (または Resolved) まで進める。
    /// session.Rng を再利用し決定論を維持する (Task 6 follow-up)。
    /// </summary>
    [HttpPost("end-turn")]
    public async Task<IActionResult> EndTurn(
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)]
        BattleCommandRequestDto? body,
        CancellationToken ct)
    {
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;

        if (!_sessions.TryGet(accountId, out var session))
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "戦闘セッションが存在しません。");
        if (RejectIfPending(session) is { } pendingResp) return pendingResp;

        var run = await _saves.TryLoadAsync(accountId, ct);
        if (run is null)
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "進行中のランがありません。");

        try
        {
            // Keep the legacy route retry-safe. A body-less retry could arrive
            // after resolution and accidentally Ready the next turn.
            if (body is null
                || string.IsNullOrWhiteSpace(body.CommandId)
                || body.ExpectedRevision is null)
            {
                return Problem(
                    statusCode: StatusCodes.Status400BadRequest,
                    title: "end-turn requires commandId and expectedRevision; use set-ready",
                    type: "/errors/battle-command-envelope-required");
            }
            var primary = BattleParticipantAccess.GetPrimary(session.State);
            string participantId = string.IsNullOrWhiteSpace(body.ParticipantId)
                ? primary.ParticipantId
                : body.ParticipantId;
            if (!string.Equals(
                    participantId,
                    primary.ParticipantId,
                    StringComparison.Ordinal))
            {
                return Problem(
                    statusCode: StatusCodes.Status400BadRequest,
                    title: "legacy end-turn can only Ready the primary participant");
            }
            RequireHumanParticipant(session.State, participantId);
            string commandFingerprint = CreateCommandFingerprint(
                session.State,
                participantId,
                body.ActorInstanceId,
                body.ExpectedRevision,
                "ready",
                ("isReady", true));
            if (ValidateCommandEnvelope(
                    session,
                    participantId,
                    body.ActorInstanceId,
                    body.CommandId,
                    body.ExpectedRevision,
                    commandKind: "ready",
                    commandFingerprint,
                    stateOnlyResponse: false,
                    out string commandId) is { } envelopeResponse)
                return envelopeResponse;
            return ExecuteReadyChange(
                accountId,
                session,
                participantId,
                isReady: true,
                commandId,
                commandFingerprint);
        }
        catch (Exception ex) when (ex is InvalidOperationException
                                      or ArgumentException
                                      or IndexOutOfRangeException)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
    }

    /// <summary>
    /// Reversibly changes one participant's Ready state. The supplied revision
    /// prevents a stale browser from overwriting actions appended by another
    /// participant. Core performs the all-ready transition atomically.
    /// </summary>
    [HttpPost("set-ready")]
    public async Task<IActionResult> SetReady(
        [FromBody] SetBattleParticipantReadyRequestDto body,
        CancellationToken ct)
    {
        if (body is null || string.IsNullOrWhiteSpace(body.ParticipantId))
            return BadRequest();
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;
        if (!_sessions.TryGet(accountId, out var session))
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "battle session does not exist");
        try
        {
            RequireHumanParticipant(session.State, body.ParticipantId);
            string commandFingerprint = CreateCommandFingerprint(
                session.State, body.ParticipantId, body.ActorInstanceId,
                body.ExpectedRevision, "ready", ("isReady", body.IsReady));
            if (ValidateCommandEnvelope(
                    session,
                    body.ParticipantId,
                    body.ActorInstanceId,
                    body.CommandId,
                    body.ExpectedRevision,
                    commandKind: "ready",
                    commandFingerprint,
                    stateOnlyResponse: false,
                    out string commandId) is { } envelopeResponse)
                return envelopeResponse;
            return ExecuteReadyChange(
                accountId, session, body.ParticipantId, body.IsReady,
                commandId, commandFingerprint);
        }
        catch (Exception ex) when (ex is InvalidOperationException
                                      or ArgumentException
                                      or IndexOutOfRangeException)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
    }

    public sealed record SetControllerRequestDto(string ParticipantId, string ControllerKind, string? CommandId = null);

    /// <summary>
    /// 主人公の手動／CPU を、その場で切り替える（AUTO ボタン。2026-12-07〜）。召喚は切り替えられない。
    /// CPU へ: このターンの残りの手札を CPU が続きから使い、READY まで済ませる（全員の READY がそろえば、ターンが解決する）。
    /// 手動へ: すぐ本人の操作に戻し、CPU が済ませていた READY を外す。
    /// 返事は READY と同じ形（状態 + 演出）。CPU が使ったカードは行動の記録に残る。
    /// </summary>
    [HttpPost("set-controller")]
    public async Task<IActionResult> SetController(
        [FromBody] SetControllerRequestDto body, CancellationToken ct)
    {
        if (body is null || string.IsNullOrWhiteSpace(body.ParticipantId))
            return BadRequest();
        if (!Enum.TryParse<BattleParticipantControllerKind>(body.ControllerKind, out var kind)
            || !Enum.IsDefined(kind))
            return Problem(statusCode: StatusCodes.Status400BadRequest,
                title: $"不正な ControllerKind: {body.ControllerKind}");
        if (body.CommandId is { } requested
            && (string.IsNullOrWhiteSpace(requested) || requested.Length > 128 || requested.Any(char.IsControl)))
            return Problem(statusCode: StatusCodes.Status400BadRequest,
                title: "battle commandId must be 1-128 printable characters");
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;
        if (!_sessions.TryGet(accountId, out var session))
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "戦闘セッションが存在しません。");
        try
        {
            string fingerprint = CreateCommandFingerprint(session.State, body.ParticipantId, null, null,
                "controller", ("kind", kind));
            if (ValidateCommandEnvelope(session, body.ParticipantId, null, body.CommandId, null,
                    "controller", fingerprint, false, out var commandId) is { } rejected) return rejected;
            var (prepared, readyChange) = BattleEngine.PrepareControllerSwitchNow(
                session.State, body.ParticipantId, kind);
            var switched = session with { State = prepared };
            if (readyChange is not { } isReady)
            {
                _sessions.Set(accountId, switched with
                {
                    CommandReceipts = BattleCommandReceiptStore.Add(session.CommandReceipts, commandId, fingerprint),
                });
                return Ok(Viewer(body.ParticipantId).Select(BattleStateDtoMapper.ToActionResponse(
                    prepared, Array.Empty<BattleEvent>(), _data)));
            }
            // READY の処理に乗せる: CPU へ渡した時は、まだ READY でない CPU の計画（残りの手札）を先に済ませる。
            return ExecuteReadyChange(
                accountId, switched, body.ParticipantId, isReady, commandId, fingerprint);
        }
        catch (Exception ex) when (ex is InvalidOperationException
                                      or ArgumentException
                                      or IndexOutOfRangeException)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
    }

    public sealed record AutoPlayRequestDto
    {
        public string? ParticipantId { get; set; }
        public string? CommandId { get; init; }
    }

    /// <summary>行動の記録の命令 ID に付ける印。AUTO で CPU が使ったカードの記録は「{命令}:auto:pre-ready:cpu:N」になる。</summary>
    public const string AutoPlayCommandMarker = ":auto";

    /// <summary>
    /// AUTO: 手動の主人公の「このターンの残り」を CPU に任せる。CPU の判断で使えるカードを最後まで使い、READY まで押して、
    /// 操作は手動に戻る（全員の READY がそろえば、ターンが解決する。次のターンは本人の操作で始まる）。
    /// 返事には、CPU が使ったカードの記録（AutoEntries）が順に入る。画面はそれを 1 枚ずつ再生する。
    /// </summary>
    [HttpPost("auto-play")]
    public async Task<IActionResult> AutoPlay(
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] AutoPlayRequestDto? body, CancellationToken ct)
    {
        body ??= new AutoPlayRequestDto();
        if (body.CommandId is { } requested
            && (string.IsNullOrWhiteSpace(requested) || requested.Length > 100 || requested.Any(char.IsControl)))
            return Problem(statusCode: StatusCodes.Status400BadRequest,
                title: "battle commandId must be 1-100 printable characters");
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;
        if (!_sessions.TryGet(accountId, out var session))
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "戦闘セッションが存在しません。");
        try
        {
            string participantId = ResolveParticipantId(session.State, body.ParticipantId);
            string fingerprint = CreateCommandFingerprint(session.State, participantId, null, null, "auto");
            var validation = ValidateCommandEnvelope(session, participantId, null, body.CommandId, null,
                "auto", fingerprint, false, out var externalId);
            string commandId = externalId + AutoPlayCommandMarker;
            string cpuPrefix = $"{commandId}:pre-ready:";
            List<BattleReplayEntryDto> Entries(BattleSession source) =>
                BattleReplayDtoMapper.ToDto(source.ActionJournal, source.CommandReceipts[externalId].AutoRange)
                    .Entries.Where(entry => entry.CommandId.StartsWith(cpuPrefix, StringComparison.Ordinal)).ToList();

            if (validation is OkObjectResult { Value: BattleActionResponseDto duplicate })
                return Ok(Viewer(participantId).Select(duplicate with { AutoEntries = Entries(session) }));
            if (validation != null) return validation;
            if (RejectIfPending(session, participantId) is { } pendingResponse) return pendingResponse;
            long sequenceBefore = session.ActionJournal.LastSequence;

            var prepared = BattleEngine.PrepareAutoPlay(session.State, participantId);
            var (readied, transition) = BattleReadyRunner.Run(
                session with { State = prepared }, participantId, isReady: true, _data, commandId);
            var finished = readied with
            {
                State = BattleEngine.FinishAutoPlay(readied.State, participantId),
                CommandReceipts = BattleCommandReceiptStore.Add(session.CommandReceipts, externalId, fingerprint,
                    new BattleActionFilter(AfterSequence: sequenceBefore, ThroughSequence: readied.ActionJournal.LastSequence)),
            };
            _sessions.Set(accountId, finished);
            var autoEntries = Entries(finished);
            return Ok(Viewer(participantId).Select(BattleStateDtoMapper.ToActionResponse(
                finished.State, transition.EventsFromReady, _data) with
            {
                AutoEntries = autoEntries,
            }));
        }
        catch (Exception ex) when (ex is InvalidOperationException
                                      or ArgumentException
                                      or IndexOutOfRangeException)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
    }

    /// <summary>
    /// 生きている主人公が全員 CPU の時に、誰の READY も待たずにターンを進める。
    /// 人間が操作する主人公が残っていれば 400（その時は set-ready を使う）。
    /// </summary>
    [HttpPost("advance")]
    public async Task<IActionResult> Advance(CancellationToken ct)
    {
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;
        if (!_sessions.TryGet(accountId, out var session))
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "戦闘セッションが存在しません。");
        if (RejectIfPending(session) is { } pendingResponse) return pendingResponse;
        try
        {
            return ExecuteReadyChange(accountId, session, participantId: null, isReady: true);
        }
        catch (Exception ex) when (ex is InvalidOperationException
                                      or ArgumentException
                                      or IndexOutOfRangeException)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
    }

    /// <summary>
    /// ゲージを消費してタクティカルスキルを使用する。
    /// 使用可否（ゲージ量、phase、outcome、保留中選択）は Core が検証する。
    /// </summary>
    [HttpPost("use-tactical-skill")]
    public async Task<IActionResult> UseTacticalSkill(
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)]
        BattleCommandRequestDto? body,
        CancellationToken ct)
    {
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;

        if (!_sessions.TryGet(accountId, out var session))
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "戦闘セッションが存在しません。");

        try
        {
            body ??= new BattleCommandRequestDto();
            var before = session.State;
            string participantId = ResolveParticipantId(before, body.ParticipantId);
            string commandFingerprint = CreateCommandFingerprint(
                before, participantId, body.ActorInstanceId, body.ExpectedRevision,
                "useCharacterSkill", ("skillId", BattleEngine.TacticalSkillId));
            if (ValidateCommandEnvelope(
                    session,
                    participantId,
                    body.ActorInstanceId,
                    body.CommandId,
                    body.ExpectedRevision,
                    commandKind: "useCharacterSkill",
                    commandFingerprint,
                    stateOnlyResponse: false,
                    out string commandId) is { } envelopeResponse)
                return envelopeResponse;
            var (commandState, commandEvents) = string.IsNullOrWhiteSpace(body.ParticipantId)
                ? BattleEngine.UseCharacterSkill(
                    before, BattleEngine.TacticalSkillId, _data, session.Rng)
                : BattleEngine.UseCharacterSkill(
                    before, participantId, BattleEngine.TacticalSkillId, _data, session.Rng);
            var draft = BattleActionJournalComposer.CharacterSkill(
                before, commandState, participantId,
                BattleEngine.TacticalSkillId, commandEvents, _data, commandId);
            var completed = CompleteExternalCommand(
                session, before, commandState, participantId,
                commandEvents, draft, commandId, commandFingerprint);
            _sessions.Set(accountId, completed.Session);
            return Ok(Viewer(participantId).Select(BattleStateDtoMapper.ToActionResponse(
                completed.Session.State, completed.Events, _data)));
        }
        catch (Exception ex) when (ex is InvalidOperationException
                                      or ArgumentException
                                      or IndexOutOfRangeException)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
    }

    public sealed record UseCharacterSkillRequestDto(
        string SkillId,
        string? ParticipantId = null,
        string? ActorInstanceId = null,
        string? CommandId = null,
        long? ExpectedRevision = null);

    /// <summary>Uses the skill id defined by the active character catalog entry.</summary>
    [HttpPost("use-character-skill")]
    public async Task<IActionResult> UseCharacterSkill(
        [FromBody] UseCharacterSkillRequestDto body, CancellationToken ct)
    {
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;
        if (body is null || string.IsNullOrWhiteSpace(body.SkillId))
            return BadRequest();
        if (!_sessions.TryGet(accountId, out var session))
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "battle session does not exist");

        try
        {
            var before = session.State;
            string participantId = ResolveParticipantId(before, body.ParticipantId);
            string commandFingerprint = CreateCommandFingerprint(
                before, participantId, body.ActorInstanceId, body.ExpectedRevision,
                "useCharacterSkill", ("skillId", body.SkillId));
            if (ValidateCommandEnvelope(
                    session,
                    participantId,
                    body.ActorInstanceId,
                    body.CommandId,
                    body.ExpectedRevision,
                    commandKind: "useCharacterSkill",
                    commandFingerprint,
                    stateOnlyResponse: false,
                    out string commandId) is { } envelopeResponse)
                return envelopeResponse;
            var (commandState, commandEvents) = string.IsNullOrWhiteSpace(body.ParticipantId)
                ? BattleEngine.UseCharacterSkill(
                    before, body.SkillId, _data, session.Rng)
                : BattleEngine.UseCharacterSkill(
                    before, participantId, body.SkillId, _data, session.Rng);
            var draft = BattleActionJournalComposer.CharacterSkill(
                before, commandState, participantId,
                body.SkillId, commandEvents, _data, commandId);
            var completed = CompleteExternalCommand(
                session, before, commandState, participantId,
                commandEvents, draft, commandId, commandFingerprint);
            _sessions.Set(accountId, completed.Session);
            return Ok(Viewer(participantId).Select(BattleStateDtoMapper.ToActionResponse(
                completed.Session.State, completed.Events, _data)));
        }
        catch (Exception ex) when (ex is InvalidOperationException
                                      or ArgumentException
                                      or IndexOutOfRangeException)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
    }

    /// <summary>
    /// ゲージを消費してアルティメットスキルを使用する。
    /// 使用可否（ゲージ量、phase、outcome、保留中選択）は Core が検証する。
    /// </summary>
    [HttpPost("use-ultimate-skill")]
    public async Task<IActionResult> UseUltimateSkill(
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)]
        BattleCommandRequestDto? body,
        CancellationToken ct)
    {
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;

        if (!_sessions.TryGet(accountId, out var session))
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "戦闘セッションが存在しません。");

        try
        {
            body ??= new BattleCommandRequestDto();
            var before = session.State;
            string participantId = ResolveParticipantId(before, body.ParticipantId);
            string commandFingerprint = CreateCommandFingerprint(
                before, participantId, body.ActorInstanceId, body.ExpectedRevision,
                "useCharacterSkill", ("skillId", BattleEngine.UltimateSkillId));
            if (ValidateCommandEnvelope(
                    session,
                    participantId,
                    body.ActorInstanceId,
                    body.CommandId,
                    body.ExpectedRevision,
                    commandKind: "useCharacterSkill",
                    commandFingerprint,
                    stateOnlyResponse: false,
                    out string commandId) is { } envelopeResponse)
                return envelopeResponse;
            var (commandState, commandEvents) = string.IsNullOrWhiteSpace(body.ParticipantId)
                ? BattleEngine.UseCharacterSkill(
                    before, BattleEngine.UltimateSkillId, _data, session.Rng)
                : BattleEngine.UseCharacterSkill(
                    before, participantId, BattleEngine.UltimateSkillId, _data, session.Rng);
            var draft = BattleActionJournalComposer.CharacterSkill(
                before, commandState, participantId,
                BattleEngine.UltimateSkillId, commandEvents, _data, commandId);
            var completed = CompleteExternalCommand(
                session, before, commandState, participantId,
                commandEvents, draft, commandId, commandFingerprint);
            _sessions.Set(accountId, completed.Session);
            return Ok(Viewer(participantId).Select(BattleStateDtoMapper.ToActionResponse(
                completed.Session.State, completed.Events, _data)));
        }
        catch (Exception ex) when (ex is InvalidOperationException
                                      or ArgumentException
                                      or IndexOutOfRangeException)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
    }

    /// <summary>
    /// spec §2-7: ターゲット切替。BattleEngine.SetTarget 呼出。events 発火なしのため、
    /// レスポンスは <see cref="BattleStateDto"/> のみ (steps 配列なし)。
    /// 不正な Side / 範囲外 / 死亡スロットなどはすべて 400 に変換 (broad catch)。
    /// </summary>
    [HttpPost("set-target")]
    public async Task<IActionResult> SetTarget(
        [FromBody] SetTargetRequestDto body, CancellationToken ct)
    {
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;
        if (body is null) return BadRequest();

        if (!_sessions.TryGet(accountId, out var session))
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "戦闘セッションが存在しません。");
        if (!Enum.TryParse<ActorSide>(body.Side, out var side))
            return Problem(statusCode: StatusCodes.Status400BadRequest,
                title: $"不正な Side: {body.Side}");

        try
        {
            var before = session.State;
            string participantId = ResolveParticipantId(before, body.ParticipantId);
            string commandFingerprint = CreateCommandFingerprint(
                before, participantId, body.ActorInstanceId, body.ExpectedRevision,
                "setTarget",
                ("side", side.ToString()),
                ("slotIndex", body.SlotIndex));
            if (ValidateCommandEnvelope(
                    session,
                    participantId,
                    body.ActorInstanceId,
                    body.CommandId,
                    body.ExpectedRevision,
                    commandKind: "setTarget",
                    commandFingerprint,
                    stateOnlyResponse: true,
                    out string commandId) is { } envelopeResponse)
                return envelopeResponse;
            if (RejectIfPending(session, participantId) is { } pendingResponse)
                return pendingResponse;
            var commandState = string.IsNullOrWhiteSpace(body.ParticipantId)
                ? BattleEngine.SetTarget(before, side, body.SlotIndex)
                : BattleEngine.SetTarget(before, participantId, side, body.SlotIndex);
            var draft = BattleActionJournalComposer.Command(
                before, commandState, "setTarget", participantId,
                Array.Empty<BattleEvent>(), commandId,
                note: $"{side}:{body.SlotIndex}",
                catalog: _data);
            var completed = CompleteExternalCommand(
                session, before, commandState, participantId,
                Array.Empty<BattleEvent>(), draft, commandId, commandFingerprint);
            _sessions.Set(accountId, completed.Session);
            return Ok(Viewer(participantId).Select(BattleStateDtoMapper.ToDto(completed.Session.State, _data)));
        }
        catch (Exception ex) when (ex is InvalidOperationException
                                      or ArgumentException
                                      or IndexOutOfRangeException)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
    }

    [HttpPost("backpack")]
    public async Task<IActionResult> EditBackpack([FromBody] BattleBackpackRequestDto body, CancellationToken ct)
    {
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err != null) return err;
        if (!_sessions.TryGet(accountId, out var session)) return Conflict();
        try
        {
            var before = session.State;
            string owner = ResolveParticipantId(before, body.ParticipantId);
            // 旧クライアントの整理命令は action を省略できる。手札への移動は明示した時だけ。
            string action = body.Action ?? (body.Confirmed == null ? "move" : "close");
            var fingerprint = CreateCommandFingerprint(before, owner, body.ActorInstanceId, body.ExpectedRevision,
                "backpack", ("action", action), ("itemId", body.ItemId), ("secondItemId", body.SecondItemId), ("x", body.Position?.X), ("y", body.Position?.Y),
                ("rotation", body.Position?.Rotation), ("confirmed", body.Confirmed == null ? null : string.Join(",", body.Confirmed)));
            if (ValidateCommandEnvelope(session, owner, body.ActorInstanceId, body.CommandId,
                body.ExpectedRevision, "backpack", fingerprint, false, out var commandId) is { } rejected) return rejected;
            RequireHumanParticipant(before, owner);
            if (action != "mix" && body.SecondItemId != null)
                throw new InvalidOperationException("2本目を指定できるのは調合時だけです。");
            var after = (action, body.ItemId, body.Position, body.Confirmed) switch
            {
                ("mix", { } id, null, null) when body.SecondItemId is { } second =>
                    BattleEngine.MixPotions(before, owner, id, second, session.Rng, _data),
                ("addToHand", { } id, null, null) =>
                    BattleEngine.AddBackpackCardToHand(before, owner, id, session.Rng, _data),
                ("move", { } id, var position, null) =>
                    BattleEngine.EditBackpack(before, owner, id, position, null),
                ("close", null, null, { } confirmed) =>
                    BattleEngine.EditBackpack(before, owner, null, null, confirmed),
                _ => throw new InvalidOperationException("バックパックの操作が不正です。"),
            };
            var draft = BattleActionJournalComposer.Command(before, after, "backpack", owner, [], commandId, catalog: _data);
            _sessions.Set(accountId, session with
            {
                State = after,
                CommandReceipts = BattleCommandReceiptStore.Add(session.CommandReceipts, commandId, fingerprint),
                ActionJournal = session.ActionJournal.AppendSuccessfulCommands([draft]),
            });
            return Ok(Viewer(owner).Select(BattleStateDtoMapper.ToActionResponse(after, [], _data)));
        }
        catch (InvalidOperationException ex) { return Problem(statusCode: 409, title: ex.Message); }
    }

    [HttpPost("use-potion")]
    public async Task<IActionResult> UsePotion(
        [FromBody] UsePotionRequestDto body, CancellationToken ct)
    {
        if (body is null) return BadRequest();
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;

        if (!_sessions.TryGet(accountId, out var session))
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "戦闘セッションが存在しません。");
        try
        {
            var before = session.State;
            string participantId = ResolveParticipantId(before, body.ParticipantId);
            string commandFingerprint = CreateCommandFingerprint(
                before, participantId, body.ActorInstanceId, body.ExpectedRevision,
                "usePotion",
                ("itemId", body.ItemId),
                ("targetEnemyIndex", body.TargetEnemyIndex),
                ("targetAllyIndex", body.TargetAllyIndex),
                ("potionId", body.PotionId));
            if (ValidateCommandEnvelope(
                    session,
                    participantId,
                    body.ActorInstanceId,
                    body.CommandId,
                    body.ExpectedRevision,
                    commandKind: "usePotion",
                    commandFingerprint,
                    stateOnlyResponse: false,
                    out string commandId) is { } envelopeResponse)
                return envelopeResponse;
            if (RejectIfPending(session, participantId) is { } pendingResponse)
                return pendingResponse;
            BattleParticipantAccess.TryGet(before, participantId, out var participant);
            var item = participant.Backpack.Get(body.ItemId);
            if (body.PotionId != null && body.PotionId != item.DefinitionId)
                return StaleCommandTarget(body.PotionId, item.DefinitionId);
            var (commandState, commandEvents) = BattleEngine.UsePotion(before, participantId, item.Id,
                body.TargetEnemyIndex, body.TargetAllyIndex, session.Rng, _data);
            var draft = BattleActionJournalComposer.Potion(before, commandState, participantId, item.Id,
                commandEvents, _data, commandId);
            var completed = CompleteExternalCommand(
                session, before, commandState, participantId,
                commandEvents, draft, commandId, commandFingerprint);
            _sessions.Set(accountId, completed.Session);
            return Ok(Viewer(participantId).Select(BattleStateDtoMapper.ToActionResponse(
                completed.Session.State, completed.Events, _data)));
        }
        catch (Exception ex) when (ex is InvalidOperationException
                                      or ArgumentException
                                      or IndexOutOfRangeException)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }
    }

    /// <summary>
    /// spec §2-8 / §4-6: 戦闘終了確定。BattleEngine.Finalize 呼出 → Victory なら Reward
    /// 生成 (boss + last act は Cleared)、Defeat なら GameOver 履歴記録 + save 削除。
    /// ActiveBattle を null にして永続化し、成功後に session を削除する。
    /// Victory/Defeat の経路は <see cref="RunsController.PostBattleWin"/> + Abandon を流用。
    /// </summary>
    [HttpPost("finalize")]
    public async Task<IActionResult> Finalize(CancellationToken ct)
    {
        var (accountId, err) = await ResolveAccountAsync(ct);
        if (err is not null) return err;
        // チュートリアルの戦闘は報酬・履歴を作らない（終わったら /tutorial/finish で片付ける）。
        if (IsTutorialSlot())
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "チュートリアルの戦闘は finalize しません。");

        if (!_sessions.TryGet(accountId, out var session))
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "戦闘セッションが存在しません。");
        if (RejectIfPending(session) is { } pendingResp) return pendingResp;

        if (session.State.Phase != BattlePhase.Resolved)
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "戦闘がまだ終了していません。");

        var run = await _saves.TryLoadAsync(accountId, ct);
        if (run is null)
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "進行中のランがありません。");

        var (afterFinalize, summary) = BattleEngine.Finalize(session.State, run);
        // BattleEngine.Finalize 内で ActiveBattle=null は既に設定済だが念のため明示。
        afterFinalize = afterFinalize with { ActiveBattle = null };

        IActionResult response;
        if (summary.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory)
            response = await HandleVictoryAsync(accountId, afterFinalize, run, ct);
        else
            response = await HandleDefeatAsync(accountId, afterFinalize, ct);

        // 永続化が失敗・キャンセルされた場合は Resolved session を残し、再試行可能にする。
        _sessions.Remove(accountId);
        return response;
    }

    /// <summary>
    /// Victory 分岐。ボス + 最終 act → Cleared 履歴記録、それ以外 → Reward 生成。
    /// 既存 <see cref="RunsController.PostBattleWin"/> の Victory 経路をコピー流用。
    /// </summary>
    private async Task<IActionResult> HandleVictoryAsync(
        string accountId, RunState afterFinalize, RunState beforeRun, CancellationToken ct)
    {
        // beforeRun.ActiveBattle は Finalize 前の RunState から取得 (encounter 解決用)。
        var enc = _data.Encounters[beforeRun.ActiveBattle!.EncounterId];
        bool isBoss = enc.Pool.Tier == EncounterGroup.Boss;

        var rewardRng = new SystemRng(RunRngSeed.Derive(
            beforeRun.RngSeed,
            beforeRun.CurrentAct,
            beforeRun.CurrentNodeId,
            RunRngPurpose.BattleReward));

        // ボス かつ 最終アクト → クリア処理
        if (isBoss && afterFinalize.CurrentAct == RunConstants.MaxAct)
        {
            var finished = ActTransition.FinishRun(afterFinalize, RunProgress.Cleared);
            var clearMap = _runStart.RehydrateMap(finished.RngSeed, finished.CurrentAct);
            var rec = await RunFinisher.FinishAsync(HttpContext, accountId, finished, clearMap, RunProgress.Cleared, ct);
            return Ok(RunSnapshotDtoMapper.ToResultDto(rec));
        }

        RunState updated;
        if (isBoss)
        {
            // ボス かつ 非最終アクト → BossRewardFlow.Resolve で報酬生成 + OnRewardGenerated 発火
            updated = BossRewardFlow.Resolve(afterFinalize, _data, rewardRng, enc.EnemyIds);
            if (updated.ActiveReward is null)
                throw new InvalidOperationException(
                    $"BossRewardFlow.Resolve returned null reward for non-final act {afterFinalize.CurrentAct}.");
            updated = updated with { SavedAtUtc = DateTimeOffset.UtcNow };
        }
        else
        {
            // 通常エンカウンター
            // 報酬の生成は Core（PartyNodeFlow）。パーティではその場にいる各自に 1 つずつ作る。
            // 戦闘の報酬はデッキとの重複を許し、提示したカードは図鑑の「見た」に記録する。
            updated = PartyNodeFlow.GenerateBattleRewards(
                afterFinalize,
                beforeRun.ActiveBattle.RewardPool(enc),
                _data.RewardTables.TryGetValue($"act{beforeRun.CurrentAct}", out var tbl)
                    ? tbl : _data.RewardTables["act1"],
                _data, rewardRng,
                // 倒した敵（この戦闘の敵）から、サモンカードが落ちるかを抽選する。
                enc.EnemyIds)
                with { SavedAtUtc = DateTimeOffset.UtcNow };
        }
        await _saves.SaveAsync(accountId, updated, ct);
        var winMap = _runStart.RehydrateMap(updated.RngSeed, updated.CurrentAct);
        return Ok(RunSnapshotDtoMapper.From(updated, winMap, _data));
    }

    /// <summary>
    /// Defeat 分岐。GameOver で履歴記録 + save 削除 + ResultDto 返却。
    /// 既存 <see cref="RunsController.PostAbandon"/> 同等の経路。
    /// </summary>
    private async Task<IActionResult> HandleDefeatAsync(
        string accountId, RunState afterFinalize, CancellationToken ct)
    {
        var defeatedMap = _runStart.RehydrateMap(afterFinalize.RngSeed, afterFinalize.CurrentAct);
        var rec = await RunFinisher.FinishAsync(HttpContext, accountId, afterFinalize, defeatedMap, RunProgress.GameOver, ct);
        return Ok(RunSnapshotDtoMapper.ToResultDto(rec));
    }

    /// <summary>
    /// 共通 prologue: header から accountId を取得し、アカウント存在を確認する。
    /// 失敗時は <see cref="IActionResult"/> を返し、呼出側はそのまま return する。
    /// </summary>
    private async Task<(string accountId, IActionResult? error)> ResolveAccountAsync(CancellationToken ct)
    {
        if (!TryGetAccountId(out var accountId, out var err))
            return (string.Empty, err);
        if (!await Services.Rooms.RunAccess.OwnerExistsAsync(HttpContext, _accounts, accountId, ct))
            return (string.Empty, Problem(statusCode: StatusCodes.Status404NotFound,
                title: $"アカウントが見つかりません: {accountId}"));
        // チュートリアル中は別の保存先（セーブ・戦闘セッションとも）を使う。
        if (!RunSlots.TryResolve(accountId, Request.Headers[RunSlots.Header].ToString(), out var key))
            return (string.Empty, Problem(statusCode: StatusCodes.Status400BadRequest,
                title: $"ヘッダ {RunSlots.Header} の値が不正です。"));
        return (key, null);
    }

    private bool IsTutorialSlot() =>
        string.Equals(Request.Headers[RunSlots.Header].ToString(), RunSlots.Tutorial, StringComparison.Ordinal);

    private bool TryGetAccountId(out string accountId, out IActionResult? err)
    {
        accountId = string.Empty;
        err = null;
        if (!Request.Headers.TryGetValue(AccountHeader, out var v) || string.IsNullOrWhiteSpace(v))
        {
            err = Problem(statusCode: StatusCodes.Status400BadRequest,
                title: $"ヘッダ {AccountHeader} が必要です。");
            return false;
        }
        var candidate = v.ToString();
        try { AccountIdValidator.Validate(candidate); }
        catch (ArgumentException ex)
        {
            err = Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
            return false;
        }
        // ルームのランでは、ホストの別枠が保存先になる。
        accountId = Services.Rooms.RunAccess.RunKeyOf(HttpContext, candidate);
        return true;
    }

    /// <summary>
    /// 戦闘用 RNG。同じ run / act / node から同じ shuffle を再現できるようにする。
    /// 注意: この関数は Start でしか呼ばない。PlayCard / EndTurn 等は session.Rng を
    /// 再利用する (spec §4-1 / Issue 1 review)。
    /// </summary>
    private static IRng MakeBattleRng(RunState run) =>
        new SystemRng(RunRngSeed.Derive(
            run.RngSeed, run.CurrentAct, run.CurrentNodeId, RunRngPurpose.Battle));

    private CompletedExternalCommand CompleteExternalCommand(
        BattleSession session,
        BattleState before,
        BattleState commandState,
        string actingParticipantId,
        IReadOnlyList<BattleEvent> commandEvents,
        BattleActionDraft commandDraft,
        string commandId,
        string commandFingerprint)
    {
        // A resolving effect choice is the only legal command while the
        // queued-turn state machine is paused. Do not initialize, reopen, or
        // plan any CPU participant until the final choice resumes PlayerInput.
        var planning = commandState.PendingTurnResolution is not null
            || commandState.Phase is BattlePhase.PlayerAttacking
                or BattlePhase.EnemyAttacking
            ? new BattleCpuPlanningResult(
                commandState,
                ImmutableArray<CpuCommittedAction>.Empty,
                ImmutableArray<CpuPlanningStop>.Empty,
                ImmutableArray<string>.Empty)
            {
                StateBeforePlanning = commandState,
            }
            : BattleCpuPlanningCoordinator.PlanAfterCommittedAction(
                before, commandState, actingParticipantId, session.Rng, _data);
        var events = CombineEvents(
            commandEvents,
            planning.Actions.SelectMany(action => action.Events));
        var reopenedByCpuAction = planning.Actions
            .SelectMany(action => action.ReopenedParticipantIds)
            .ToHashSet(StringComparer.Ordinal);
        var stateBeforeCpuPlanning = planning.StateBeforePlanning ?? commandState;
        var drafts = new List<BattleActionDraft>
        {
            commandDraft with
            {
                FeedChanges = planning.ReopenedParticipantIds
                    .Where(id => !reopenedByCpuAction.Contains(id))
                    .Select(id => new BattleReplayFeedChange(
                        id, IsReady: false, IsComplete: null))
                    .ToArray(),
                // Participant initialization and Ready reopens occur before the
                // first CPU decision. Keep that causal boundary on the human
                // command so the following CPU snapshot starts continuously.
                StateAfter = BattleStateDtoMapper.ToDto(
                    stateBeforeCpuPlanning, _data),
            },
        };
        // 選択待ちだったターン処理がこのコマンドで再開して次のターンに進んだ時は、
        // その途中で行われた敵の計画も記録する（READY の時と同じく、味方CPU計画より先）。
        if (commandState.Turn > before.Turn)
        {
            drafts.AddRange(BattleActionJournalComposer.EnemyPlanning(
                stateBeforeCpuPlanning, _data, $"{commandId}:next-turn",
                minRevision: drafts[^1].RevisionAfter));
        }
        drafts.AddRange(BattleActionJournalComposer.CpuPlanning(
            stateBeforeCpuPlanning, planning, _data, commandId));
        var journal = session.ActionJournal.AppendSuccessfulCommands(drafts);
        return new CompletedExternalCommand(
            session with
            {
                State = planning.State,
                ActionJournal = journal,
                CommandReceipts = BattleCommandReceiptStore.Add(
                    session.CommandReceipts, commandId, commandFingerprint),
            },
            events);
    }

    private IActionResult ExecuteReadyChange(
        string accountId,
        BattleSession session,
        string? participantId,
        bool isReady,
        string? requestedCommandId = null,
        string? commandFingerprint = null)
    {
        string commandId = requestedCommandId ?? NewCommandId("ready");
        var (readied, transition) = BattleReadyRunner.Run(session, participantId, isReady, _data, commandId);
        var newSession = readied with
        {
            CommandReceipts = commandFingerprint is null
                ? session.CommandReceipts
                : BattleCommandReceiptStore.Add(
                    session.CommandReceipts, commandId, commandFingerprint),
        };
        _sessions.Set(accountId, newSession);
        return Ok(Viewer(participantId).Select(BattleStateDtoMapper.ToActionResponse(
            newSession.State, transition.Events, _data)));
    }

    private static string ResolveParticipantId(
        BattleState state,
        string? requestedParticipantId)
    {
        string participantId = string.IsNullOrWhiteSpace(requestedParticipantId)
            ? BattleParticipantAccess.GetPrimary(state).ParticipantId
            : requestedParticipantId;
        RequireHumanParticipant(state, participantId);
        return participantId;
    }

    /// <summary>
    /// Validates one client command envelope before any Core/RNG mutation.
    /// A successful duplicate is answered from the latest authoritative state
    /// without executing the command again. Missing metadata remains accepted
    /// for legacy solo clients.
    /// </summary>
    private IActionResult? ValidateCommandEnvelope(
        BattleSession session,
        string participantId,
        string? actorInstanceId,
        string? requestedCommandId,
        long? expectedRevision,
        string commandKind,
        string commandFingerprint,
        bool stateOnlyResponse,
        out string commandId)
    {
        commandId = requestedCommandId is null
            ? NewCommandId(commandKind)
            : requestedCommandId;

        if (string.IsNullOrWhiteSpace(commandId)
            || commandId.Length > 128
            || commandId.Any(char.IsControl))
        {
            return Problem(
                statusCode: StatusCodes.Status400BadRequest,
                title: "battle commandId must be 1-128 printable characters",
                type: "/errors/battle-command-id-invalid");
        }

        if (session.CommandReceipts.TryGetValue(commandId, out var duplicate))
        {
            if (!string.Equals(
                    duplicate.PayloadFingerprint,
                    commandFingerprint,
                    StringComparison.Ordinal))
            {
                return Problem(
                    statusCode: StatusCodes.Status409Conflict,
                    title: "battle commandId was already used by another command",
                    detail: $"commandId={commandId}",
                    type: "/errors/battle-command-id-conflict");
            }

            HttpContext.Items["DuplicateBattleCommand"] = true;
            return stateOnlyResponse
                ? Ok(Viewer(participantId).Select(BattleStateDtoMapper.ToDto(session.State, _data)))
                : Ok(Viewer(participantId).Select(BattleStateDtoMapper.ToActionResponse(
                    session.State, Array.Empty<BattleEvent>(), _data)));
        }

        if (expectedRevision is { } expected
            && expected != session.State.ActionRevision)
        {
            return Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: "battle action revision is stale",
                detail: $"expected={expected}; actual={session.State.ActionRevision}",
                type: "/errors/battle-revision-conflict");
        }

        if (!BattleParticipantAccess.TryGet(
                session.State, participantId, out var participant))
        {
            return Problem(
                statusCode: StatusCodes.Status400BadRequest,
                title: $"Battle participant '{participantId}' does not exist.");
        }

        if (actorInstanceId is not null
            && !string.Equals(
                actorInstanceId,
                participant.ActorInstanceId,
                StringComparison.Ordinal))
        {
            return Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: "battle actor identity is stale",
                detail: $"expected={participant.ActorInstanceId}; actual={actorInstanceId}",
                type: "/errors/battle-actor-conflict");
        }

        return null;
    }

    private static string CreateCommandFingerprint(
        BattleState state,
        string participantId,
        string? requestedActorInstanceId,
        long? expectedRevision,
        string commandKind,
        params (string Name, object? Value)[] payload)
    {
        string? actorInstanceId = requestedActorInstanceId;
        if (actorInstanceId is null
            && BattleParticipantAccess.TryGet(state, participantId, out var participant))
            actorInstanceId = participant.ActorInstanceId;

        var fields = new (string Name, object? Value)[payload.Length + 3];
        fields[0] = ("participantId", participantId);
        fields[1] = ("actorInstanceId", actorInstanceId);
        fields[2] = ("expectedRevision", expectedRevision);
        Array.Copy(payload, 0, fields, 3, payload.Length);
        return BattleCommandFingerprint.Create(commandKind, fields);
    }

    private IActionResult StaleCommandTarget(
        string expected,
        string? actual) => Problem(
        statusCode: StatusCodes.Status409Conflict,
        title: "battle command target is stale",
        detail: $"expected={expected}; actual={actual ?? "<missing>"}",
        type: "/errors/battle-command-target-conflict");

    private static void RequireHumanParticipant(
        BattleState state,
        string participantId)
    {
        if (!BattleParticipantAccess.TryGet(
                state, participantId, out var participant))
        {
            throw new InvalidOperationException(
                $"Battle participant '{participantId}' does not exist.");
        }
        if (participant.ControllerKind != BattleParticipantControllerKind.Human)
        {
            throw new InvalidOperationException(
                $"Battle participant '{participantId}' is CPU-controlled.");
        }
    }

    private static IReadOnlyList<BattleEvent> CombineEvents(
        IEnumerable<BattleEvent> first,
        IEnumerable<BattleEvent> second)
    {
        var combined = new List<BattleEvent>();
        foreach (var battleEvent in first.Concat(second))
            combined.Add(battleEvent with { Order = combined.Count });
        return combined;
    }

    private static string NewCommandId(string kind) =>
        $"{kind}:{Guid.NewGuid():N}";

    private sealed record CompletedExternalCommand(
        BattleSession Session,
        IReadOnlyList<BattleEvent> Events);

    /// <summary>
    /// Phase 10.5.M2-Choose: PendingCardPlay (choose modal 待ち) 中は
    /// 他 player action を全て reject する共通 guard。409 Conflict + locale-friendly error。
    /// PlayCard / EndTurn / SetTarget / UsePotion / Finalize の各 endpoint で
    /// session 取得直後に呼ぶ。ResolveCardChoice はこの guard を適用しない (それ自体が unlock 操作)。
    /// </summary>
    private IActionResult? RejectIfPending(
        BattleSession session,
        string? participantId = null)
    {
        PendingCardPlay? pending;
        if (string.IsNullOrWhiteSpace(participantId))
        {
            pending = session.State.PendingCardPlay;
        }
        else if (!BattleParticipantAccess.TryGet(
                     session.State, participantId, out var participant))
        {
            return Problem(
                statusCode: StatusCodes.Status400BadRequest,
                title: $"Battle participant '{participantId}' does not exist.");
        }
        else
        {
            pending = participant.PendingCardPlay;
            // The root remains the compatibility mirror for the primary.
            // Older persisted snapshots and maintenance/test tooling can
            // update that mirror directly, so never let a pending primary
            // choice bypass the HTTP guard because the participant copy is
            // momentarily stale.
            if (pending is null
                && string.Equals(
                    participantId,
                    BattleParticipantAccess.GetPrimary(session.State).ParticipantId,
                    StringComparison.Ordinal))
                pending = session.State.PendingCardPlay;
        }

        if (pending is not null)
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: "保留中のカード選択を先に解決してください。",
                detail: "Resolve the pending card choice before performing other actions.",
                type: "/errors/card-choice-pending");
        return null;
    }
}
