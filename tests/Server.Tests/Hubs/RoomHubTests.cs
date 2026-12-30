using System;
using System.Collections.Concurrent;
using System.Collections.Immutable;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Services.Rooms;
using RoguelikeCardGame.Server.Tests.Controllers;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Hubs;

/// <summary>
/// ルームのハブ: 席にいる人だけがつなげる。誰かの操作が成功したら、同じルームの全員へ「変わった」と知らせる（中身は流さない）。
/// </summary>
public sealed class RoomHubTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _factory;
    public RoomHubTests(TempDataFactory factory) => _factory = factory;

    /// <summary>届いた知らせを覚えておく接続。</summary>
    private sealed class Listener : IAsyncDisposable
    {
        public required HubConnection Connection { get; init; }
        public ConcurrentQueue<string> Received { get; } = new();

        public async Task<bool> WaitForAsync(string message, int timeoutMs = 3000)
        {
            var until = DateTime.UtcNow.AddMilliseconds(timeoutMs);
            while (DateTime.UtcNow < until)
            {
                if (Received.Any(m => m.StartsWith(message, StringComparison.Ordinal))) return true;
                await Task.Delay(20);
            }
            return false;
        }

        public ValueTask DisposeAsync() => Connection.DisposeAsync();
    }

    private static async Task<Listener> ConnectAsync(
        WebApplicationFactory<Program> app, string accountId, string? token = null)
    {
        var connection = new HubConnectionBuilder()
            .WithUrl($"http://localhost/hubs/room?accountId={Uri.EscapeDataString(accountId)}", options =>
            {
                options.HttpMessageHandlerFactory = _ => app.Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
                if (token is not null) options.AccessTokenProvider = () => Task.FromResult<string?>(token);
            })
            .Build();
        var listener = new Listener { Connection = connection };
        connection.On("RoomChanged", () => listener.Received.Enqueue("RoomChanged"));
        connection.On("RunChanged", () => listener.Received.Enqueue("RunChanged"));
        connection.On<long>("BattleChanged", sequence => listener.Received.Enqueue($"BattleChanged:{sequence}"));
        connection.On<string, string, double, double>("Pinned",
            (member, screen, x, y) => listener.Received.Enqueue($"Pinned:{member}:{screen}:{x}:{y}"));
        connection.On<string, string, int, double, double[]>("Drawn",
            (member, id, act, width, points) => listener.Received.Enqueue($"Drawn:{member}:{id}:{act}:{width}:{points.Length}"));
        connection.On<string, string[]>("StrokesRemoved",
            (member, ids) => listener.Received.Enqueue($"StrokesRemoved:{member}:{string.Join(",", ids)}"));
        connection.On<string>("RoomClosed", reason => listener.Received.Enqueue($"RoomClosed:{reason}"));
        await connection.StartAsync();
        return listener;
    }

    private static RewardState Reward(int gold) => new(
        Gold: gold, GoldClaimed: false, PotionId: null, PotionClaimed: true,
        CardChoices: ImmutableArray<string>.Empty, CardStatus: CardRewardStatus.Claimed);

    private static Task<HttpResponseMessage> Post(HttpClient client, string path, object? body = null) =>
        client.PostAsJsonAsync("/api/v1" + path, body ?? new { });

    private static async Task<bool> ConnectedAsync(HttpClient client, string accountId)
    {
        var room = await RoomRun.JsonAsync(await client.GetAsync("/api/v1/rooms/current"));
        return room.GetProperty("seats").EnumerateArray()
            .Single(s => s.GetProperty("accountId").GetString() == accountId)
            .GetProperty("connected").GetBoolean();
    }

    [Fact]
    public async Task Host_skipping_an_act_notifies_the_guest()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "hub-skip-host", "hub-skip-guest", resolveActStart: false);
        await using var guest = await ConnectAsync(app, room.GuestId);
        (await room.Host.PostAsync("/api/v1/debug/skip-act", null)).EnsureSuccessStatusCode();
        Assert.True(await guest.WaitForAsync("RunChanged"));
    }

    [Fact]
    public async Task A_seated_account_connects_and_is_marked_connected()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "hub-host-1", "hub-guest-1");
        Assert.False(await ConnectedAsync(room.Host, room.GuestId));

        await using var host = await ConnectAsync(app, room.HostId);
        await using (var guest = await ConnectAsync(app, room.GuestId))
        {
            Assert.True(await host.WaitForAsync("RoomChanged"));
            Assert.True(await ConnectedAsync(room.Host, room.GuestId));
        }

        // 切れたら、在席の印が外れる。
        for (int i = 0; i < 100 && await ConnectedAsync(room.Host, room.GuestId); i++) await Task.Delay(20);
        Assert.False(await ConnectedAsync(room.Host, room.GuestId));
    }

    [Fact]
    public async Task A_wrong_token_or_an_unseated_account_is_dropped()
    {
        using var app = RoomRun.WithRooms(_factory);
        await RoomRun.StartAsync(app, "hub-host-2", "hub-guest-2");
        var client = app.CreateClient();
        (await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = "hub-stranger-2" })).EnsureSuccessStatusCode();

        await Assert.ThrowsAnyAsync<Exception>(() => ConnectAsync(app, "hub-stranger-2"));
        await Assert.ThrowsAnyAsync<Exception>(() => ConnectAsync(app, "hub-nobody-2"));
    }

    [Fact]
    public async Task A_password_account_needs_its_token_to_connect()
    {
        using var app = RoomRun.WithRooms(_factory);
        var client = app.CreateClient();
        var created = await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = "hub-locked-3", password = "secret-pass-3" });
        created.EnsureSuccessStatusCode();
        string token = JsonDocument.Parse(await created.Content.ReadAsStringAsync()).RootElement.GetProperty("token").GetString()!;
        BattleTestHelpers.WithAccount(client, "hub-locked-3");
        client.DefaultRequestHeaders.Add(AccountTokenService.HeaderName, token);
        (await client.PostAsJsonAsync("/api/v1/rooms", new { })).EnsureSuccessStatusCode();

        await Assert.ThrowsAnyAsync<Exception>(() => ConnectAsync(app, "hub-locked-3"));
        await Assert.ThrowsAnyAsync<Exception>(() => ConnectAsync(app, "hub-locked-3", "wrong-token"));
        await using var ok = await ConnectAsync(app, "hub-locked-3", token);
        Assert.Equal(HubConnectionState.Connected, ok.Connection.State);
    }

    [Fact]
    public async Task A_guests_action_tells_the_host_the_run_changed()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "hub-host-4", "hub-guest-4");
        await room.ChangeAsync(run => RoomRun.ForAll(run, m => m with { ActiveReward = Reward(10) }));
        await using var host = await ConnectAsync(app, room.HostId);
        await using var guest = await ConnectAsync(app, room.GuestId);

        Assert.Equal(HttpStatusCode.NoContent, (await Post(room.Guest, "/runs/current/reward/gold")).StatusCode);

        Assert.True(await host.WaitForAsync("RunChanged"));
        Assert.True(await guest.WaitForAsync("RunChanged"));
    }

    [Fact]
    public async Task Merchant_reservation_payment_and_disconnect_refresh_the_room()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "hub-shop-host", "hub-shop-guest");
        const string id = "striker_sera_crimson_draw";
        await room.ChangeAsync(run => RoomRun.ForAll(run, member => member with
        {
            ActiveMerchant = new MerchantInventory([new("card", id, 600, false)], [], [], false, 500)
        }));
        var state = await room.LoadAsync();
        var ask = new MerchantReserveDto(state.CurrentAct, state.CurrentNodeId, "card", id, 600);
        await using var host = await ConnectAsync(app, room.HostId);
        await using (var guest = await ConnectAsync(app, room.GuestId))
        {
            async Task BothUpdated()
            {
                foreach (var client in new[] { host, guest })
                {
                    Assert.True(await client.WaitForAsync("RunChanged"));
                    client.Received.Clear();
                }
            }

            (await Post(room.Host, "/merchant/reserve", ask)).EnsureSuccessStatusCode();
            await BothUpdated();
            var snapshot = await RoomRun.JsonAsync(await room.Guest.GetAsync("/api/v1/runs/current"));
            var trade = snapshot.GetProperty("run").GetProperty("partyMembers")[0]
                .GetProperty("activeMerchant").GetProperty("trades")[0];
            var payment = new MerchantResolveDto(trade.GetProperty("tradeId").GetGuid(), 600, "pay");
            (await Post(room.Guest, "/merchant/resolve", payment)).EnsureSuccessStatusCode();
            await BothUpdated();
            Assert.Single((await room.LoadAsync()).Deck, card => card.Id == id);
            (await Post(room.Guest, "/merchant/reserve", ask)).EnsureSuccessStatusCode();
            await BothUpdated();
        }
        for (int i = 0; i < 100 && await ConnectedAsync(room.Host, room.GuestId); i++) await Task.Delay(20);
        await app.Services.GetRequiredService<RoomWatchdog>().TickAsync(CancellationToken.None);
        Assert.True(await host.WaitForAsync("RunChanged"));
        var after = RoomRun.Member(await room.LoadAsync(), "player:1");
        Assert.Empty(after.ActiveMerchant!.Trades);
        Assert.False(after.ActiveMerchant.Cards[0].Sold);
        Assert.Equal(400, after.Gold);
    }

    [Fact]
    public async Task A_failed_request_tells_no_one()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "hub-host-5", "hub-guest-5");
        await using var host = await ConnectAsync(app, room.HostId);

        // 報酬が無いので 409。
        Assert.Equal(HttpStatusCode.Conflict, (await Post(room.Guest, "/runs/current/reward/gold")).StatusCode);

        Assert.False(await host.WaitForAsync("RunChanged", timeoutMs: 400));
    }

    [Fact]
    public async Task Guest_ally_selection_notifies_both_players_before_ready()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "hub-guard-host", "hub-guard-guest", guestCharacter: "guardian_baldo");
        var data = app.Services.GetRequiredService<DataCatalog>();
        await room.ChangeAsync(run => BattlePlaceholder.StartEncounter(run, data.Encounters.Keys.First(), data));
        const string path = "/runs/current/battle";
        var response = await Post(room.Host, path + "/start");
        var state = (await response.Content.ReadFromJsonAsync<BattleActionResponseDto>())!.State;
        var guard = state.Participants!.Single(p => p.ParticipantId == "player:1");
        var ally = state.Participants!.Single(p => p.ParticipantId == "player:0").ActorInstanceId;
        await using var host = await ConnectAsync(app, room.HostId);
        await using var guest = await ConnectAsync(app, room.GuestId);
        foreach (var id in new[] { ally, guard.ActorInstanceId })
        {
            int index = state.Allies.ToList().FindIndex(actor => actor.InstanceId == id);
            var command = new SetTargetRequestDto("Ally", index, guard.ParticipantId, guard.ActorInstanceId,
                $"aim-{index}", state.ActionRevision);
            var changed = await Post(room.Guest, path + "/set-target", command);
            changed.EnsureSuccessStatusCode();
            state = (await changed.Content.ReadFromJsonAsync<BattleStateDto>())!;
            var replay = await room.Host.GetFromJsonAsync<BattleReplayDto>("/api/v1" + path + "/replay?afterSequence=0");
            string signal = $"BattleChanged:{replay!.LatestSequence}";
            Assert.True(await host.WaitForAsync(signal));
            Assert.True(await guest.WaitForAsync(signal));
            var recorded = replay.Entries.Last().StateAfter!.Participants!.Single(p => p.ActorInstanceId == guard.ActorInstanceId);
            Assert.Equal(id == ally ? ally : null, recorded.GuardTargetInstanceId);
            Assert.False(recorded.IsReady);
        }
    }

    [Fact]
    public async Task A_battle_command_tells_everyone_the_battle_changed_with_the_last_sequence()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "hub-host-6", "hub-guest-6");
        var data = app.Services.GetRequiredService<DataCatalog>();
        string encounter = data.Encounters.Keys.OrderBy(k => k, StringComparer.Ordinal).First();
        await room.ChangeAsync(run => BattlePlaceholder.StartEncounter(run, encounter, data));
        (await Post(room.Host, "/runs/current/battle/start")).EnsureSuccessStatusCode();
        await using var host = await ConnectAsync(app, room.HostId);

        (await Post(room.Guest, "/runs/current/battle/set-ready", new { participantId = "player:1", isReady = true }))
            .EnsureSuccessStatusCode();

        Assert.True(await host.WaitForAsync("BattleChanged:"));
        var session = app.Services.GetRequiredService<BattleSessionStore>();
        Assert.True(session.TryGet(room.RunKey, out var battle));
        Assert.Contains($"BattleChanged:{battle!.ActionJournal.LastSequence}", host.Received);
        // ゲストの席で READY になっている。
        Assert.True(battle.State.Participants.Single(p => p.ParticipantId == "player:1").IsReady);
        Assert.False(battle.State.Participants.Single(p => p.ParticipantId == "player:0").IsReady);
    }

    [Fact]
    public async Task A_pin_reaches_the_other_seats_but_not_the_sender()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "hub-host-7", "hub-guest-7");
        await using var host = await ConnectAsync(app, room.HostId);
        await using var guest = await ConnectAsync(app, room.GuestId);

        await guest.Connection.InvokeAsync("Pin", "map", 0.25, 0.5);

        Assert.True(await host.WaitForAsync("Pinned:player:1:map:0.25:0.5"));
        Assert.False(await guest.WaitForAsync("Pinned", timeoutMs: 300));
    }

    [Fact]
    public async Task A_drawn_line_reaches_the_other_seats_and_is_kept_for_late_joiners()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "hub-host-draw", "hub-guest-draw");
        await using var guest = await ConnectAsync(app, room.GuestId);
        await using (var host = await ConnectAsync(app, room.HostId))
        {
            await guest.Connection.InvokeAsync("Draw", "g1", 1, 5d, new[] { 0.1, 0.2, 0.3, 0.4 });
            await guest.Connection.InvokeAsync("Draw", "g2", 1, 2d, new[] { 0.5, 0.5, 0.6, 0.6 });

            Assert.True(await host.WaitForAsync("Drawn:player:1:g1:1:5:4"));
            Assert.True(await host.WaitForAsync("Drawn:player:1:g2:1:2:4"));
            Assert.False(await guest.WaitForAsync("Drawn", timeoutMs: 300));

            await guest.Connection.InvokeAsync("UndoStroke");
            Assert.True(await host.WaitForAsync("StrokesRemoved:player:1:g2"));
        }

        // 後からつないだ人は、残っている線をまとめて受け取る。
        await using var late = await ConnectAsync(app, room.HostId);
        var strokes = await late.Connection.InvokeAsync<RoomStrokeDto[]>("Strokes");
        var stroke = Assert.Single(strokes);
        Assert.Equal(("g1", "player:1", 1), (stroke.Id, stroke.MemberId, stroke.Act));
        Assert.Equal(new[] { 0.1, 0.2, 0.3, 0.4 }, stroke.Points);
        Assert.Equal(5d, stroke.Width);

        await guest.Connection.InvokeAsync("ClearStrokes");
        Assert.True(await late.WaitForAsync("StrokesRemoved:player:1:g1"));
        Assert.Empty(await late.Connection.InvokeAsync<RoomStrokeDto[]>("Strokes"));
    }

    [Fact]
    public async Task Solo_requests_notify_no_one()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "hub-host-8", "hub-guest-8");
        await using var guest = await ConnectAsync(app, room.GuestId);
        var soloHost = await RoomRun.ClientAsync(app, room.HostId, roomSlot: false);

        (await soloHost.PostAsync("/api/v1/runs/new", content: null)).EnsureSuccessStatusCode();

        Assert.False(await guest.WaitForAsync("RunChanged", timeoutMs: 400));
    }

    [Fact]
    public async Task Closing_the_room_tells_everyone_why()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "hub-host-9", "hub-guest-9");
        await using var guest = await ConnectAsync(app, room.GuestId);

        (await Post(room.Host, "/runs/current/abandon", new { elapsedSeconds = 0 })).EnsureSuccessStatusCode();

        Assert.True(await guest.WaitForAsync("RoomClosed:finished"));
    }
}
