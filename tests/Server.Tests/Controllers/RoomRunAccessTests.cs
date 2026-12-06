using System.Collections.Immutable;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Services.Rooms;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>
/// ルームのラン: 要求に X-Run-Slot: room が付いていれば、サーバーが要求した人の席を調べて、保存先（ホストの別枠）とメンバーを決める。
/// ほかの人のキャラは操作できない。
/// </summary>
public sealed class RoomRunAccessTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _factory;
    public RoomRunAccessTests(TempDataFactory factory) => _factory = factory;

    private static RewardState Reward(int gold) => new(
        Gold: gold, GoldClaimed: false, PotionId: null, PotionClaimed: true,
        CardChoices: ImmutableArray<string>.Empty, CardStatus: CardRewardStatus.Claimed);

    private static Task<HttpResponseMessage> Post(HttpClient client, string path, object? body = null) =>
        client.PostAsJsonAsync("/api/v1" + path, body ?? new { });

    [Fact]
    public async Task Both_seats_read_the_same_run_through_the_room_slot()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "acc-host-1", "acc-guest-1");

        var seenByHost = await RoomRun.JsonAsync(await room.Host.GetAsync("/api/v1/runs/current"));
        var seenByGuest = await RoomRun.JsonAsync(await room.Guest.GetAsync("/api/v1/runs/current"));

        foreach (var seen in new[] { seenByHost, seenByGuest })
        {
            var members = seen.GetProperty("run").GetProperty("partyMembers").EnumerateArray().ToArray();
            Assert.Equal(new[] { "default", "striker_shion" }, members.Select(m => m.GetProperty("characterId").GetString()));
        }
    }

    [Fact]
    public async Task A_guest_acts_as_their_own_member_without_naming_it()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "acc-host-2", "acc-guest-2");
        await room.ChangeAsync(run => RoomRun.ForAll(run, m => m with { ActiveReward = Reward(10 + m.SlotIndex) }));
        var before = await room.LoadAsync();

        Assert.Equal(HttpStatusCode.NoContent, (await Post(room.Guest, "/runs/current/reward/gold")).StatusCode);

        var after = await room.LoadAsync();
        Assert.Equal(RoomRun.Member(before, "player:1").Gold + 11, RoomRun.Member(after, "player:1").Gold);
        Assert.Equal(RoomRun.Member(before, "player:0").Gold, RoomRun.Member(after, "player:0").Gold);
        Assert.False(RoomRun.Member(after, "player:0").ActiveReward!.GoldClaimed);
    }

    [Fact]
    public async Task A_guest_cannot_act_as_another_member()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "acc-host-3", "acc-guest-3");
        await room.ChangeAsync(run => RoomRun.ForAll(run, m => m with { ActiveReward = Reward(10) }));

        Assert.Equal(HttpStatusCode.Forbidden,
            (await Post(room.Guest, "/runs/current/reward/gold?memberId=player:0")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await Post(room.Guest, "/runs/current/battle/set-controller",
                new { participantId = "player:0", controllerKind = "Cpu" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await Post(room.Guest, "/runs/current/battle/set-ready",
                new { participantId = "player:0", isReady = true })).StatusCode);
        // 自分の席を名乗るのは構わない（戦闘が無いので 403 以外で断られる）。
        Assert.NotEqual(HttpStatusCode.Forbidden,
            (await Post(room.Guest, "/runs/current/battle/set-controller",
                new { participantId = "player:1", controllerKind = "Cpu" })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent,
            (await Post(room.Guest, "/runs/current/reward/gold?memberId=player:1")).StatusCode);

        Assert.False(RoomRun.Member(await room.LoadAsync(), "player:0").ActiveReward!.GoldClaimed);
    }

    [Fact]
    public async Task An_account_outside_the_room_cannot_reach_the_run()
    {
        using var app = RoomRun.WithRooms(_factory);
        await RoomRun.StartAsync(app, "acc-host-4", "acc-guest-4");
        var stranger = await RoomRun.ClientAsync(app, "acc-stranger-4", roomSlot: true);

        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync("/api/v1/runs/current")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Post(stranger, "/runs/current/reward/gold")).StatusCode);
    }

    [Fact]
    public async Task The_room_slot_does_not_touch_solo_saves()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "acc-host-5", "acc-guest-5");
        var soloHost = await RoomRun.ClientAsync(app, "acc-host-5", roomSlot: false);

        // 1 人用のランは無いまま。ルームのヘッダを付けた時だけ、ルームのランが見える。
        Assert.Equal(HttpStatusCode.NoContent, (await soloHost.GetAsync("/api/v1/runs/current")).StatusCode);
        (await soloHost.PostAsync("/api/v1/runs/new", content: null)).EnsureSuccessStatusCode();
        var solo = await RoomRun.JsonAsync(await soloHost.GetAsync("/api/v1/runs/current"));
        Assert.Equal(1, solo.GetProperty("run").GetProperty("partyMembers").GetArrayLength());
        Assert.Equal(2, (await room.LoadAsync()).PartyMembers.Length);
        // ルームの枠では、新しいランを始められない。
        Assert.Equal(HttpStatusCode.BadRequest, (await room.Host.PostAsync("/api/v1/runs/new", content: null)).StatusCode);
    }

    [Fact]
    public async Task A_battle_command_without_a_body_is_refused_instead_of_acting_as_the_host()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "acc-host-9", "acc-guest-9");

        // 中身の無い命令は「最初の主人公（ホスト）」の物として扱われるので、ルームでは受け付けない。
        Assert.Equal(HttpStatusCode.BadRequest,
            (await room.Guest.PostAsync("/api/v1/runs/current/battle/use-tactical-skill", content: null)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await room.Guest.PostAsync("/api/v1/runs/current/battle/use-ultimate-skill", content: null)).StatusCode);
    }

    [Fact]
    public async Task Only_the_host_can_abandon_and_tick_the_clock()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "acc-host-6", "acc-guest-6");

        Assert.Equal(HttpStatusCode.Forbidden,
            (await Post(room.Guest, "/runs/current/heartbeat", new { elapsedSeconds = 5 })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await Post(room.Guest, "/runs/current/abandon", new { elapsedSeconds = 0 })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Post(room.Guest, "/runs/current/battle/advance")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent,
            (await Post(room.Host, "/runs/current/heartbeat", new { elapsedSeconds = 5 })).StatusCode);

        Assert.Equal(5, (await room.LoadAsync()).PlaySeconds);
    }

    [Fact]
    public async Task Two_seats_posting_at_once_both_land()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "acc-host-7", "acc-guest-7");
        await room.ChangeAsync(run => RoomRun.ForAll(run, m => m with { ActiveReward = Reward(10) }));
        var before = await room.LoadAsync();

        var responses = await Task.WhenAll(
            Post(room.Host, "/runs/current/reward/gold"),
            Post(room.Guest, "/runs/current/reward/gold"));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.NoContent, r.StatusCode));
        var after = await room.LoadAsync();
        Assert.Equal(RoomRun.Member(before, "player:0").Gold + 10, RoomRun.Member(after, "player:0").Gold);
        Assert.Equal(RoomRun.Member(before, "player:1").Gold + 10, RoomRun.Member(after, "player:1").Gold);
    }

    [Fact]
    public async Task Finishing_a_room_run_records_history_for_every_seat_and_closes_the_room()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "acc-host-8", "acc-guest-8");

        (await Post(room.Host, "/runs/current/abandon", new { elapsedSeconds = 0 })).EnsureSuccessStatusCode();

        foreach (string account in new[] { room.HostId, room.GuestId })
        {
            var client = await RoomRun.ClientAsync(app, account, roomSlot: false);
            var history = await RoomRun.JsonAsync(await client.GetAsync("/api/v1/history"));
            Assert.Equal(1, history.GetArrayLength());
            Assert.Equal(HttpStatusCode.NoContent, (await client.GetAsync("/api/v1/rooms/current")).StatusCode);
        }
        Assert.Null(await room.TryLoadAsync());
        Assert.Null(app.Services.GetRequiredService<RoomService>().FindByCode(room.Code));
        // 閉じた後は、ルームの枠ではランに届かない。
        Assert.Equal(HttpStatusCode.NotFound, (await room.Guest.GetAsync("/api/v1/runs/current")).StatusCode);
    }
}
