using System;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Json;
using System.Threading;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Services.Rooms;
using RoguelikeCardGame.Server.Tests.Controllers;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Services;

/// <summary>
/// 見張り: 切断・放置したゲストを CPU へ渡し、戻ったら返す。ホストが猶予を過ぎても戻らなければランを終える。
/// 時計は手で進める。
/// </summary>
public sealed class RoomWatchdogTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _factory;
    public RoomWatchdogTests(TempDataFactory factory) => _factory = factory;

    private sealed class ManualClock : TimeProvider
    {
        private DateTimeOffset _now = new(2026, 12, 7, 0, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => _now;
        public void Advance(double seconds) => _now = _now.AddSeconds(seconds);
    }

    private (WebApplicationFactory<Program> App, ManualClock Clock) NewApp()
    {
        var clock = new ManualClock();
        var app = RoomRun.WithRooms(_factory, builder =>
        {
            builder.UseSetting("Rooms:DisconnectGraceSeconds", "10");
            builder.UseSetting("Rooms:HostGraceSeconds", "180");
            builder.UseSetting("Rooms:IdleSeconds", "90");
            builder.ConfigureTestServices(services => services.AddSingleton<TimeProvider>(clock));
        });
        return (app, clock);
    }

    private static Task<HttpResponseMessage> Post(HttpClient client, string path, object? body = null) =>
        client.PostAsJsonAsync("/api/v1" + path, body ?? new { });

    private static Task TickAsync(WebApplicationFactory<Program> app) =>
        app.Services.GetRequiredService<RoomWatchdog>().TickAsync(CancellationToken.None);

    private static async Task<int> FirstNextNodeAsync(RoomRun room)
    {
        var snapshot = await RoomRun.JsonAsync(await room.Host.GetAsync("/api/v1/runs/current"));
        int current = snapshot.GetProperty("run").GetProperty("currentNodeId").GetInt32();
        return snapshot.GetProperty("map").GetProperty("nodes").EnumerateArray()
            .Single(n => n.GetProperty("id").GetInt32() == current)
            .GetProperty("outgoingNodeIds").EnumerateArray().First().GetInt32();
    }

    private static async Task<BattleSession> StartBattleAsync(WebApplicationFactory<Program> app, RoomRun room,
        string? encounter = null)
    {
        var data = app.Services.GetRequiredService<DataCatalog>();
        encounter ??= data.Encounters.Keys.OrderBy(k => k, StringComparer.Ordinal).First();
        await room.ChangeAsync(run => BattlePlaceholder.StartEncounter(run, encounter, data));
        (await Post(room.Host, "/runs/current/battle/start")).EnsureSuccessStatusCode();
        return Session(app, room);
    }

    private static BattleSession Session(WebApplicationFactory<Program> app, RoomRun room)
    {
        Assert.True(app.Services.GetRequiredService<BattleSessionStore>().TryGet(room.RunKey, out var session));
        return session!;
    }

    private static BattleParticipantState P(BattleSession session, string id) =>
        session.State.Participants.Single(p => p.ParticipantId == id);

    [Fact]
    public async Task A_disconnected_guest_out_of_battle_becomes_cpu_and_the_host_can_move_on_alone()
    {
        var (app, clock) = NewApp();
        using var _ = app;
        var room = await RoomRun.StartAsync(app, "dog-host-1", "dog-guest-1");
        int target = await FirstNextNodeAsync(room);
        clock.Advance(11);
        // ホストは票を入れて待っている（ゲストは 11 秒音沙汰なし）。
        await RoomRun.JsonAsync(await Post(room.Host, "/runs/current/move", new { nodeId = target, elapsedSeconds = 0 }));
        Assert.NotEqual(target, (await room.LoadAsync()).CurrentNodeId);

        await TickAsync(app);

        var run = await room.LoadAsync();
        Assert.Equal(RunMemberControlMode.Cpu, RoomRun.Member(run, "player:1").ControlMode);
        Assert.Equal(RunMemberControlMode.Human, RoomRun.Member(run, "player:0").ControlMode);
        // 残った人の票がそろったので、そのまま進む。
        Assert.Equal(target, run.CurrentNodeId);
    }

    private static void Connect(WebApplicationFactory<Program> app, params string[] accountIds)
    {
        var presence = app.Services.GetRequiredService<RoomPresence>();
        foreach (string accountId in accountIds) presence.Connected(accountId, "conn-" + accountId);
    }

    [Fact]
    public async Task A_guest_thinking_in_battle_is_not_handed_over_while_the_host_is_still_playing()
    {
        var (app, clock) = NewApp();
        using var _ = app;
        var room = await RoomRun.StartAsync(app, "dog-host-8", "dog-guest-8");
        Connect(app, "dog-host-8", "dog-guest-8");
        await StartBattleAsync(app, room);
        // 2 人とも考えている（どちらも READY でない）。誰もゲストを待っていない。
        await TickAsync(app);
        clock.Advance(120);

        await TickAsync(app);

        Assert.Equal(BattleParticipantControllerKind.Human, P(Session(app, room), "player:1").ControllerKind);
        Assert.Null(P(Session(app, room), "player:1").PendingControllerKind);
        Assert.Equal(RunMemberControlMode.Human, RoomRun.Member(await room.LoadAsync(), "player:1").ControlMode);
    }

    [Fact]
    public async Task A_guest_who_keeps_a_ready_host_waiting_in_battle_is_handed_over()
    {
        var (app, clock) = NewApp();
        using var _ = app;
        var room = await RoomRun.StartAsync(app, "dog-host-9", "dog-guest-9");
        Connect(app, "dog-host-9", "dog-guest-9");
        await StartBattleAsync(app, room);
        (await Post(room.Host, "/runs/current/battle/set-ready", new { participantId = "player:0", isReady = true }))
            .EnsureSuccessStatusCode();
        // ホストは READY で待っている。ゲストは 91 秒操作していない。
        await TickAsync(app);
        clock.Advance(91);

        await TickAsync(app);

        Assert.Equal(RunMemberControlMode.Cpu, RoomRun.Member(await room.LoadAsync(), "player:1").ControlMode);
        Assert.Equal(2, Session(app, room).State.Turn);
    }

    [Fact]
    public async Task A_guest_with_an_open_reward_is_not_handed_over_while_the_host_also_has_one()
    {
        var (app, clock) = NewApp();
        using var _ = app;
        var room = await RoomRun.StartAsync(app, "dog-host-10", "dog-guest-10");
        Connect(app, "dog-host-10", "dog-guest-10");
        // 2 人とも報酬を受け取っていない（2 人とも選び残しがある）。誰もゲストだけを待ってはいない。
        await room.ChangeAsync(run => RoomRun.ForAll(run, m => m with
        {
            ActiveReward = new RoguelikeCardGame.Core.Rewards.RewardState(
                Gold: 10, GoldClaimed: false, PotionId: null, PotionClaimed: true,
                CardChoices: System.Collections.Immutable.ImmutableArray<string>.Empty,
                CardStatus: RoguelikeCardGame.Core.Rewards.CardRewardStatus.Claimed),
        }));
        Assert.Equal(2, RoguelikeCardGame.Core.Run.PartyNodeFlow.UnsettledMemberIds(await room.LoadAsync()).Count());
        await TickAsync(app);
        clock.Advance(120);

        await TickAsync(app);

        Assert.All((await room.LoadAsync()).PartyMembers, m => Assert.Equal(RunMemberControlMode.Human, m.ControlMode));
    }

    [Fact]
    public async Task A_short_absence_changes_nothing()
    {
        var (app, clock) = NewApp();
        using var _ = app;
        var room = await RoomRun.StartAsync(app, "dog-host-2", "dog-guest-2");
        await RoomRun.JsonAsync(await room.Guest.GetAsync("/api/v1/runs/current"));
        clock.Advance(5);

        await TickAsync(app);

        Assert.All((await room.LoadAsync()).PartyMembers, m => Assert.Equal(RunMemberControlMode.Human, m.ControlMode));
    }

    [Fact]
    public async Task A_disconnected_guest_in_battle_is_readied_now_and_cpu_from_the_next_turn()
    {
        var (app, clock) = NewApp();
        using var _ = app;
        var room = await RoomRun.StartAsync(app, "dog-host-3", "dog-guest-3");
        var before = await StartBattleAsync(app, room);
        (await Post(room.Host, "/runs/current/battle/set-ready", new { participantId = "player:0", isReady = true }))
            .EnsureSuccessStatusCode();
        Assert.Equal(1, Session(app, room).State.Turn);
        clock.Advance(11);

        await TickAsync(app);

        var after = Session(app, room);
        Assert.Equal(2, after.State.Turn);
        Assert.Equal(BattleParticipantControllerKind.Cpu, P(after, "player:1").ControllerKind);
        Assert.True(P(after, "player:1").HumanOwned);
        // ターンの解決が、行動の記録に残る（ほかの人の画面がそれを流す）。
        Assert.True(after.ActionJournal.LastSequence > before.ActionJournal.LastSequence);
        Assert.Equal(RunMemberControlMode.Cpu, RoomRun.Member(await room.LoadAsync(), "player:1").ControlMode);
    }

    [Fact]
    public async Task Host_replays_absent_guests_mix_then_use_on_the_front_hero()
    {
        var (app, clock) = NewApp();
        using var _ = app;
        var room = await RoomRun.StartAsync(app, "mix-host", "mix-guest");
        // ID順の先頭はボス。持込の原本を温存して複製を使う場面は通常戦で検査する。
        await StartBattleAsync(app, room, "enc_s_act2_brute");
        async Task Ready() =>
            (await Post(room.Host, "/runs/current/battle/set-ready", new { participantId = "player:0", isReady = true }))
                .EnsureSuccessStatusCode();
        await Ready();
        clock.Advance(11);
        await TickAsync(app);
        var session = Session(app, room);
        var guest = P(session, "player:1");
        Assert.Equal(BattleParticipantControllerKind.Cpu, guest.ControllerKind);
        // 交代後、追加の合法手で再開する場面。ホストが前衛で、ゲストの持込品は残す。
        var bag = Core.BackpackState.FromItems([Alchemy.Dawn, "block_potion+"]);
        guest = guest with
        {
            CharacterId = Alchemy.Character, Hand = [], Energy = 0, ComboGauge = 0, CpuSearchNodesThisTurn = 0,
            Backpack = bag with { Items = bag.Items.SetItem(0, bag.Get(1) with { Brewed = true }) },
        };
        var state = BattleParticipantAccess.Replace(session.State, guest);
        var hit = new PlannedCardEffect(new CardEffect("attack", EffectScope.Single, EffectSide.Enemy, 6),
            CombatSource.Unattributed);
        state = state with
        {
            Allies = [.. state.Allies.Select(a => a.InstanceId == guest.ActorInstanceId
                ? a with { CharacterId = Alchemy.Character, Phase = ActorPhase.None } : a with { Block = BlockPool.Empty })],
            Enemies = [.. state.Enemies.Select((e, i) => e with { PlannedEffects = i == 0 ? [hit, hit] : [] })],
        };
        app.Services.GetRequiredService<BattleSessionStore>().Set(room.RunKey, session with { State = state });
        await Ready();
        var replay = await room.Host.GetFromJsonAsync<BattleReplayDto>(
            "/api/v1/runs/current/battle/replay?afterSequence=" + session.ActionJournal.LastSequence,
            new JsonSerializerOptions(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } });
        var mix = Assert.Single(replay!.Entries, e => e.Turn == state.Turn && e.Kind == "backpack");
        var use = Assert.Single(replay.Entries, e => e.Turn == state.Turn && e.Kind == "usePotion");
        Assert.Equal(guest.ParticipantId, mix.ParticipantId);
        Assert.Equal(bag.Get(2), Assert.Single(use.StateAfter!.Participants!
            .Single(p => p.ParticipantId == guest.ParticipantId).Backpack.Items));
        Assert.Null(mix.Ability);
        Assert.Equal(mix.RevisionAfter, use.RevisionBefore);
        Assert.Equal("block_potion+", use.Ability!.DefinitionId);
        Assert.Contains(P(session, "player:0").ActorInstanceId, use.TargetActorInstanceIds);
    }

    [Fact]
    public async Task A_guest_who_comes_back_in_battle_plays_again_from_the_next_turn()
    {
        var (app, clock) = NewApp();
        using var _ = app;
        var room = await RoomRun.StartAsync(app, "dog-host-4", "dog-guest-4");
        await StartBattleAsync(app, room);
        (await Post(room.Host, "/runs/current/battle/set-ready", new { participantId = "player:0", isReady = true }))
            .EnsureSuccessStatusCode();
        clock.Advance(11);
        await TickAsync(app);
        Assert.Equal(BattleParticipantControllerKind.Cpu, P(Session(app, room), "player:1").ControllerKind);

        // ゲストが戻って何か操作する。
        clock.Advance(1);
        (await Post(room.Guest, "/runs/current/battle/set-target", new { participantId = "player:1", side = "Enemy", slotIndex = 0 }))
            .Dispose();
        app.Services.GetRequiredService<RoomPresence>().Touch(room.GuestId);
        await TickAsync(app);

        Assert.Equal(RunMemberControlMode.Human, RoomRun.Member(await room.LoadAsync(), "player:1").ControlMode);
        var returning = Session(app, room);
        Assert.Equal(BattleParticipantControllerKind.Cpu, P(returning, "player:1").ControllerKind);
        Assert.Equal(BattleParticipantControllerKind.Human, P(returning, "player:1").PendingControllerKind);

        (await Post(room.Host, "/runs/current/battle/set-ready", new { participantId = "player:0", isReady = true }))
            .EnsureSuccessStatusCode();
        var next = Session(app, room);
        Assert.Equal(3, next.State.Turn);
        Assert.Equal(BattleParticipantControllerKind.Human, P(next, "player:1").ControllerKind);
    }

    [Fact]
    public async Task The_run_ends_for_everyone_when_the_host_stays_away()
    {
        var (app, clock) = NewApp();
        using var _ = app;
        var room = await RoomRun.StartAsync(app, "dog-host-5", "dog-guest-5");
        clock.Advance(179);
        app.Services.GetRequiredService<RoomPresence>().Touch(room.GuestId);
        await TickAsync(app);
        Assert.NotNull(await room.TryLoadAsync());

        clock.Advance(2);
        await TickAsync(app);

        Assert.Null(await room.TryLoadAsync());
        Assert.Null(app.Services.GetRequiredService<RoomService>().FindByCode(room.Code));
        foreach (string account in new[] { room.HostId, room.GuestId })
        {
            var client = await RoomRun.ClientAsync(app, account, roomSlot: false);
            Assert.Equal(1, (await RoomRun.JsonAsync(await client.GetAsync("/api/v1/history"))).GetArrayLength());
        }
    }

    [Fact]
    public async Task The_party_does_not_move_while_the_host_is_away_and_moves_when_they_are_back()
    {
        var (app, clock) = NewApp();
        using var _ = app;
        var room = await RoomRun.StartAsync(app, "dog-host-6", "dog-guest-6");
        int target = await FirstNextNodeAsync(room);
        await RoomRun.JsonAsync(await Post(room.Host, "/runs/current/move", new { nodeId = target, elapsedSeconds = 0 }));
        clock.Advance(11);

        await RoomRun.JsonAsync(await Post(room.Guest, "/runs/current/move", new { nodeId = target, elapsedSeconds = 0 }));
        await TickAsync(app);
        Assert.NotEqual(target, (await room.LoadAsync()).CurrentNodeId);

        // ホストが戻ると、そろっていた票で進む。
        app.Services.GetRequiredService<RoomPresence>().Touch(room.HostId);
        await TickAsync(app);
        Assert.Equal(target, (await room.LoadAsync()).CurrentNodeId);
    }
}
