using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;

namespace RoguelikeCardGame.Server.Services.Rooms;

/// <summary>
/// ルームのランの見張り（1 秒ごと。2026-12-07〜）。判断は <see cref="RoomAbsence"/>。
/// ・ゲストが切断・放置 → CPU へ渡す（戦闘中は今のターンを READY にして、次のターンから CPU）。戻って操作したら返す。
/// ・ホストが猶予を過ぎても戻らない → ランを終える（全員に記録を残す）。
/// ・人が減って票・イベントの選択がそろった時は、その場で進める。
/// 同じランへの変更と同じ鍵で並ぶ（API の変更と混ざらない）。
/// </summary>
public sealed class RoomWatchdog : BackgroundService
{
    private readonly RoomService _rooms;
    private readonly RoomPresence _presence;
    private readonly RoomOptions _options;
    private readonly ISaveRepository _saves;
    private readonly BattleSessionStore _sessions;
    private readonly RunStartService _runStart;
    private readonly RunFinisher _finisher;
    private readonly RoomNotifier _notifier;
    private readonly IServiceProvider _services;
    private readonly TimeProvider _time;
    private readonly ILogger<RoomWatchdog> _logger;

    private readonly object _gate = new();
    /// <summary>CPU へ渡した時刻（アカウント → 時刻）。これより後に操作したら返す。</summary>
    private readonly Dictionary<string, DateTimeOffset> _handedOverAt = new(StringComparer.OrdinalIgnoreCase);
    /// <summary>みんなに待たれ始めた時刻（アカウント → 時刻）。</summary>
    private readonly Dictionary<string, DateTimeOffset> _waitedSince = new(StringComparer.OrdinalIgnoreCase);

    public RoomWatchdog(
        RoomService rooms, RoomPresence presence, IOptions<RoomOptions> options, ISaveRepository saves,
        BattleSessionStore sessions, RunStartService runStart, RunFinisher finisher, RoomNotifier notifier,
        IServiceProvider services, TimeProvider time, ILogger<RoomWatchdog> logger)
    {
        _rooms = rooms;
        _presence = presence;
        _options = options.Value;
        _saves = saves;
        _sessions = sessions;
        _runStart = runStart;
        _finisher = finisher;
        _notifier = notifier;
        _services = services;
        _time = time;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!_rooms.Enabled) return;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await Task.Delay(TimeSpan.FromSeconds(1), stoppingToken);
                await TickAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "ルームの見張りで失敗しました。");
            }
        }
    }

    /// <summary>全ルームを 1 回見る。</summary>
    public async Task TickAsync(CancellationToken ct)
    {
        var rooms = _rooms.RoomsInRun();
        foreach (var room in rooms)
        {
            try
            {
                await TickRoomAsync(room.Code, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "ルーム {Code} の見張りで失敗しました。", room.Code);
            }
        }

        // 居なくなったルームの人の覚え書きを捨てる。
        var seated = rooms.SelectMany(room => room.Seats).Select(seat => seat.AccountId)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        lock (_gate)
        {
            foreach (string account in _handedOverAt.Keys.Where(a => !seated.Contains(a)).ToArray())
                _handedOverAt.Remove(account);
            foreach (string account in _waitedSince.Keys.Where(a => !seated.Contains(a)).ToArray())
                _waitedSince.Remove(account);
        }
    }

    private async Task TickRoomAsync(string code, CancellationToken ct)
    {
        string? hostId = _rooms.FindByCode(code)?.HostAccountId;
        if (hostId is null) return;
        string runKey = RunSlots.RoomKey(hostId);
        await using var commandLock = await _sessions.AcquireCommandLockAsync(runKey, ct);

        // 鍵を取った後で読み直す（待っている間に終わっているかもしれない）。
        var room = _rooms.FindByCode(code);
        if (room is not { Phase: RoomPhase.InRun }) return;
        var loaded = await _saves.TryLoadAsync(runKey, ct);
        if (loaded is null || loaded.Progress != RunProgress.InProgress) return;

        _services.GetService<AdminWorkspace>()?.SelectRun(loaded);
        var data = _services.GetRequiredService<DataCatalog>();
        var run = RunPartyAccess.EnsureInitialized(loaded);
        var original = run;
        _sessions.TryGet(runKey, out var session);
        var originalSession = session;
        var now = _time.GetUtcNow();
        bool seatsChanged = false;

        foreach (var seat in room.Seats)
        {
            var member = run.PartyMembers.FirstOrDefault(m => m.MemberId == seat.MemberId);
            if (member is null) continue;
            bool handedOver = member.ControlMode == RunMemberControlMode.Cpu;
            var votes = _rooms.DestinationVotes(code);
            bool waitedOn = !handedOver && RoomAbsence.IsWaitedOn(run, session?.State, votes, seat.MemberId);
            var lastAction = _presence.LastActionAt(seat.AccountId);
            DateTimeOffset handedAt, waitedSince;
            lock (_gate)
            {
                if (!waitedOn) _waitedSince.Remove(seat.AccountId);
                else if (!_waitedSince.ContainsKey(seat.AccountId)) _waitedSince[seat.AccountId] = now;
                waitedSince = _waitedSince.GetValueOrDefault(seat.AccountId, now);
                // サーバーを再起動した後など、渡した時刻を覚えていない時は「今渡した」ことにする。
                if (handedOver && !_handedOverAt.ContainsKey(seat.AccountId)) _handedOverAt[seat.AccountId] = now;
                handedAt = _handedOverAt.GetValueOrDefault(seat.AccountId, now);
            }
            var awaySince = _presence.AwaySince(seat.AccountId);
            var idleFrom = lastAction > waitedSince ? lastAction : waitedSince;
            var facts = new RoomSeatFacts(
                IsHost: string.Equals(seat.AccountId, room.HostAccountId, StringComparison.OrdinalIgnoreCase),
                HandedOver: handedOver,
                Connected: awaySince is null,
                AwaySeconds: awaySince is null ? 0 : (now - awaySince.Value).TotalSeconds,
                IdleSeconds: (now - idleFrom).TotalSeconds,
                WaitedOn: waitedOn,
                ActedSinceHandOver: handedOver && lastAction > handedAt);

            switch (RoomAbsence.Decide(facts, _options))
            {
                case RoomSeatAction.EndRun:
                    await EndRunAsync(runKey, room, run, ct);
                    return;
                case RoomSeatAction.HandOver:
                    run = WithControl(run, seat.MemberId, RunMemberControlMode.Cpu);
                    _rooms.RemoveDestinationVote(code, seat.MemberId);
                    lock (_gate)
                    {
                        _handedOverAt[seat.AccountId] = now;
                        _waitedSince.Remove(seat.AccountId);
                    }
                    if (session is not null) session = HandOverInBattle(session, seat.MemberId, data);
                    seatsChanged = true;
                    break;
                case RoomSeatAction.Return:
                    run = WithControl(run, seat.MemberId, RunMemberControlMode.Human);
                    lock (_gate) _handedOverAt.Remove(seat.AccountId);
                    if (session is not null) session = ReturnInBattle(session, seat.MemberId);
                    seatsChanged = true;
                    break;
            }
        }

        if (run.ActiveBattle is null)
        {
            if (run.PartyMembers.Any(m => m.ActiveMerchant?.Trades.Length > 0))
                run = MerchantTrades.Prune(run, _presence.Sessions(room), now);
            run = SettleEventPicks(run, data);
            run = MoveWhenDecided(run, room, data);
        }

        bool battleChanged = !ReferenceEquals(session, originalSession);
        bool runChanged = !ReferenceEquals(run, original);
        if (battleChanged && session is not null) _sessions.Set(runKey, session);
        if (runChanged) await _saves.SaveAsync(runKey, run with { SavedAtUtc = DateTimeOffset.UtcNow }, ct);
        if (battleChanged) await _notifier.BattleChangedAsync(code, runKey);
        if (runChanged) await _notifier.RunChangedAsync(code);
        if (seatsChanged) await _notifier.RoomChangedAsync(code);
    }

    private async Task EndRunAsync(string runKey, Room room, RunState run, CancellationToken ct)
    {
        var finished = ActTransition.FinishRun(run, RunProgress.Abandoned);
        var map = _runStart.RehydrateMap(finished.RngSeed, finished.CurrentAct);
        await _finisher.FinishAsync(
            runKey, room, room.HostAccountId, finished, map, RunProgress.Abandoned, ct, closeReason: "hostLeft");
        _rooms.ClearDestinationVotes(room.Code);
    }

    private static RunState WithControl(RunState run, string memberId, RunMemberControlMode mode) =>
        run with
        {
            PartyMembers = run.PartyMembers
                .Select(member => member.MemberId == memberId ? member with { ControlMode = mode } : member)
                .ToImmutableArray(),
        };

    /// <summary>戦闘中に渡す: 次のターンから CPU。今のターンは READY にする（そろえばターンが解決する）。</summary>
    private static BattleSession HandOverInBattle(BattleSession session, string participantId, DataCatalog data)
    {
        var (prepared, needsReady) = BattleEngine.PrepareHandOverToCpu(
            session.State, participantId, session.Rng, data);
        if (ReferenceEquals(prepared, session.State) && !needsReady) return session;
        var next = session with { State = prepared };
        if (!needsReady) return next;
        return BattleReadyRunner.Run(next, participantId, isReady: true, data, $"handover-{Guid.NewGuid():N}").Session;
    }

    /// <summary>戦闘中に返す: 次のターンから本人（まだ今のターンで CPU になっていなければ、予約を取り消す）。</summary>
    private static BattleSession ReturnInBattle(BattleSession session, string participantId)
    {
        var state = session.State;
        if (state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
            || !BattleParticipantAccess.TryGet(state, participantId, out var participant))
            return session;
        bool alreadyHuman = participant.ControllerKind == BattleParticipantControllerKind.Human
            && participant.PendingControllerKind is null;
        bool alreadyAsked = participant.PendingControllerKind == BattleParticipantControllerKind.Human;
        if (alreadyHuman || alreadyAsked) return session;
        try
        {
            return session with
            {
                State = BattleEngine.RequestController(state, participantId, BattleParticipantControllerKind.Human),
            };
        }
        catch (InvalidOperationException)
        {
            return session;
        }
    }

    /// <summary>
    /// イベント: まだ選んでいない人間の全員に仮の選択が入っているのに確定していない（待っていた相手が CPU に替わった）なら、確定する。
    /// </summary>
    private RunState SettleEventPicks(RunState run, DataCatalog data)
    {
        var pickers = run.PartyMembers
            .Where(m => m.ControlMode == RunMemberControlMode.Human && m.ActiveEvent is { ChosenIndex: null })
            .OrderBy(m => m.SlotIndex)
            .ToArray();
        if (pickers.Length == 0 || pickers.Any(m => m.ActiveEvent!.VoteIndex is null)) return run;
        int pick = pickers[0].ActiveEvent!.VoteIndex!.Value;
        try
        {
            var rng = new SystemRng(RunRngSeed.Derive(
                run.RngSeed, run.CurrentAct, run.CurrentNodeId, RunRngPurpose.EventChoice, pick));
            var updated = PartyNodeFlow.PickEventChoice(run, pickers[0].MemberId, pick, data, rng);
            // イベントで HP が尽きたメンバーは 1 で残す（イベントの API と同じ）。
            updated = PartyNodeFlow.ForEachMember(updated, member =>
                member.CurrentHp <= 0 ? member with { CurrentHp = 1 } : member);
            if (updated.UnknownRoomsRevealed)
                updated = UnknownTileRolls.ResolveAll(
                    updated, _runStart.RehydrateMap(updated.RngSeed, updated.CurrentAct), data);
            return updated;
        }
        catch (Exception ex) when (ex is InvalidOperationException or ArgumentException)
        {
            _logger.LogWarning(ex, "イベントの選択を確定できませんでした。");
            return run;
        }
    }

    /// <summary>行き先: その場にいる人間の票がそろっていて、ホストが居れば進む。</summary>
    private RunState MoveWhenDecided(RunState run, Room room, DataCatalog data)
    {
        var votes = _rooms.DestinationVotes(room.Code);
        if (votes.IsEmpty) return run;
        if (PartyDestinationVote.Decide(run, votes) is not { } target) return run;
        if (!_rooms.IsHostPresent(room, _presence)) return run;
        if (!PartyNodeFlow.UnsettledMemberIds(run).IsEmpty) return run;
        try
        {
            var (advanced, _) = RunMover.Advance(run, target, 0, _runStart, data);
            _rooms.ClearDestinationVotes(room.Code);
            return advanced;
        }
        catch (Exception ex) when (ex is InvalidOperationException or ArgumentException)
        {
            // 進めない票（マップが変わった等）は捨てる。入れ直してもらう。
            _logger.LogWarning(ex, "票の行き先へ進めませんでした。");
            _rooms.ClearDestinationVotes(room.Code);
            return run;
        }
    }
}
