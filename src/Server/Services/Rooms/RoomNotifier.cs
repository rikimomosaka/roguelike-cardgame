using System;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.SignalR;
using RoguelikeCardGame.Server.Hubs;

namespace RoguelikeCardGame.Server.Services.Rooms;

/// <summary>
/// ルームの全員へ「変わった」と知らせる。中身は流さない（画面は知らせを受けたら、今ある GET で取り直す）。
/// </summary>
public sealed class RoomNotifier
{
    private const string BattlePath = "/api/v1/runs/current/battle";
    private readonly IHubContext<RoomHub> _hub;
    private readonly BattleSessionStore _sessions;

    public RoomNotifier(IHubContext<RoomHub> hub, RoomService rooms, BattleSessionStore sessions)
    {
        _hub = hub;
        _sessions = sessions;
        rooms.Changed += code => _ = RoomChangedAsync(code);
        rooms.Closed += (room, reason) => _ = _hub.Clients.Group(RoomHub.GroupOf(room.Code)).SendAsync("RoomClosed", reason);
    }

    /// <summary>席・準備・在席が変わった。</summary>
    public Task RoomChangedAsync(string code) => _hub.Clients.Group(RoomHub.GroupOf(code)).SendAsync("RoomChanged");

    /// <summary>ランのセーブが変わった（票も含む）。</summary>
    public Task RunChangedAsync(string code) => _hub.Clients.Group(RoomHub.GroupOf(code)).SendAsync("RunChanged");

    /// <summary>戦闘が変わった。行動の記録の最後の番号を付ける（画面は、見た番号より後の記録を取りに行く）。</summary>
    public Task BattleChangedAsync(string code, string runKey)
    {
        long lastSequence = _sessions.TryGet(runKey, out var session) ? session.ActionJournal.LastSequence : 0;
        return _hub.Clients.Group(RoomHub.GroupOf(code)).SendAsync("BattleChanged", lastSequence);
    }

    /// <summary>ルームのランへの変更（POST など）が成功した後に呼ぶ。</summary>
    public async Task AfterRunMutationAsync(RunAccessResult access, PathString path)
    {
        string value = path.Value ?? string.Empty;
        bool battle = value.StartsWith(BattlePath, StringComparison.OrdinalIgnoreCase);
        if (battle) await BattleChangedAsync(access.Room.Code, access.RunKey);
        // 戦闘の開始・終了はランも変える（報酬が出る・戦闘が消える）。戦闘の外の操作は全部ラン。
        if (!battle
            || value.EndsWith("/start", StringComparison.OrdinalIgnoreCase)
            || value.EndsWith("/finalize", StringComparison.OrdinalIgnoreCase))
            await RunChangedAsync(access.Room.Code);
    }
}
