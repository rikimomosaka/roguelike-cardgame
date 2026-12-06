using System;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>
/// ルームのランの進み方: 行き先は全員が同じマスを選んだ時に進む。イベントは全員が選び終えた時に一斉に確定する。
/// </summary>
public sealed class RoomRunFlowTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _factory;
    public RoomRunFlowTests(TempDataFactory factory) => _factory = factory;

    private static Task<HttpResponseMessage> Post(HttpClient client, string path, object? body = null) =>
        client.PostAsJsonAsync("/api/v1" + path, body ?? new { });

    private static async Task<int[]> NextNodesAsync(HttpClient client)
    {
        var snapshot = await RoomRun.JsonAsync(await client.GetAsync("/api/v1/runs/current"));
        int current = snapshot.GetProperty("run").GetProperty("currentNodeId").GetInt32();
        return snapshot.GetProperty("map").GetProperty("nodes").EnumerateArray()
            .Single(n => n.GetProperty("id").GetInt32() == current)
            .GetProperty("outgoingNodeIds").EnumerateArray().Select(n => n.GetInt32()).ToArray();
    }

    private static JsonElement Votes(JsonElement snapshot) =>
        snapshot.GetProperty("run").GetProperty("room").GetProperty("destinationVotes");

    [Fact]
    public async Task The_snapshot_tells_each_seat_who_they_are()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "flow-host-0", "flow-guest-0");

        var seenByGuest = (await RoomRun.JsonAsync(await room.Guest.GetAsync("/api/v1/runs/current")))
            .GetProperty("run").GetProperty("room");

        Assert.Equal(room.Code, seenByGuest.GetProperty("code").GetString());
        Assert.Equal("player:1", seenByGuest.GetProperty("myMemberId").GetString());
        Assert.Equal(room.HostId, seenByGuest.GetProperty("hostAccountId").GetString());
        Assert.Equal(new[] { room.HostId, room.GuestId },
            seenByGuest.GetProperty("seats").EnumerateArray().Select(s => s.GetProperty("accountId").GetString()));
        Assert.Equal(JsonValueKind.Null, seenByGuest.GetProperty("hostGraceEndsAtUtc").ValueKind);
        // 1 人のランには付かない。
        var solo = await RoomRun.ClientAsync(app, room.HostId, roomSlot: false);
        var soloRun = (await RoomRun.JsonAsync(await solo.PostAsync("/api/v1/runs/new", content: null))).GetProperty("run");
        Assert.True(!soloRun.TryGetProperty("room", out var none) || none.ValueKind == JsonValueKind.Null);
    }

    [Fact]
    public async Task The_party_moves_only_when_every_present_human_picks_the_same_node()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "flow-host-1", "flow-guest-1");
        int start = (await room.LoadAsync()).CurrentNodeId;
        int target = (await NextNodesAsync(room.Host))[0];

        var afterHost = await RoomRun.JsonAsync(await Post(room.Host, "/runs/current/move", new { nodeId = target, elapsedSeconds = 0 }));

        Assert.Equal(start, (await room.LoadAsync()).CurrentNodeId);
        Assert.Equal(target, Votes(afterHost).GetProperty("player:0").GetInt32());
        Assert.False(Votes(afterHost).TryGetProperty("player:1", out _));

        var afterGuest = await RoomRun.JsonAsync(await Post(room.Guest, "/runs/current/move", new { nodeId = target, elapsedSeconds = 0 }));

        Assert.Equal(target, (await room.LoadAsync()).CurrentNodeId);
        Assert.Equal(target, afterGuest.GetProperty("run").GetProperty("currentNodeId").GetInt32());
        Assert.Empty(Votes(afterGuest).EnumerateObject());
    }

    [Fact]
    public async Task A_split_vote_waits_and_pressing_the_same_node_again_withdraws_it()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "flow-host-2", "flow-guest-2");
        int start = (await room.LoadAsync()).CurrentNodeId;
        var next = await NextNodesAsync(room.Host);
        Assert.True(next.Length >= 2, "このテストは、分かれ道のある開始マスが要る");

        await RoomRun.JsonAsync(await Post(room.Host, "/runs/current/move", new { nodeId = next[0], elapsedSeconds = 0 }));
        var split = await RoomRun.JsonAsync(await Post(room.Guest, "/runs/current/move", new { nodeId = next[1], elapsedSeconds = 0 }));
        Assert.Equal(start, (await room.LoadAsync()).CurrentNodeId);
        Assert.Equal(2, Votes(split).EnumerateObject().Count());

        var withdrawn = await RoomRun.JsonAsync(await Post(room.Guest, "/runs/current/move", new { nodeId = next[1], elapsedSeconds = 0 }));
        Assert.False(Votes(withdrawn).TryGetProperty("player:1", out _));
        Assert.Equal(start, (await room.LoadAsync()).CurrentNodeId);
    }

    [Fact]
    public async Task A_node_that_is_not_next_is_refused()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "flow-host-3", "flow-guest-3");
        int start = (await room.LoadAsync()).CurrentNodeId;

        Assert.Equal(HttpStatusCode.BadRequest,
            (await Post(room.Host, "/runs/current/move", new { nodeId = start, elapsedSeconds = 0 })).StatusCode);
    }

    [Fact]
    public async Task A_member_with_something_left_to_choose_cannot_vote()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "flow-host-4", "flow-guest-4");
        int target = (await NextNodesAsync(room.Host))[0];
        var reward = new RewardState(
            Gold: 5, GoldClaimed: false, PotionId: null, PotionClaimed: true,
            CardChoices: System.Collections.Immutable.ImmutableArray<string>.Empty, CardStatus: CardRewardStatus.Claimed);
        await room.ChangeAsync(run => RunPartyAccess.CommitRootToMember(
            RunPartyAccess.ProjectMemberToRoot(run, "player:1") with { ActiveReward = reward }, "player:1"));

        Assert.Equal(HttpStatusCode.Conflict,
            (await Post(room.Guest, "/runs/current/move", new { nodeId = target, elapsedSeconds = 0 })).StatusCode);
        // 選び残しの無いホストは、票を入れられる（まだ進まない）。
        await RoomRun.JsonAsync(await Post(room.Host, "/runs/current/move", new { nodeId = target, elapsedSeconds = 0 }));
        Assert.NotEqual(target, (await room.LoadAsync()).CurrentNodeId);
    }

    private static EventInstance FindEvent(DataCatalog data, bool shared) =>
        data.Events.Values
            .OrderBy(e => e.Id, StringComparer.Ordinal)
            .Select(e => new EventInstance(e.Id, e.Choices))
            .First(e => PartyNodeFlow.IsSharedDecision(e) == shared
                && e.Choices.Length >= 2 && e.Choices.Take(2).All(c => c.Condition is null));

    [Fact]
    public async Task Event_picks_settle_together_and_each_gets_their_own_result()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "flow-host-5", "flow-guest-5");
        var instance = FindEvent(app.Services.GetRequiredService<DataCatalog>(), shared: false);
        await room.ChangeAsync(run => RoomRun.ForAll(run, m => m with { ActiveEvent = instance }));

        var afterHost = await RoomRun.JsonAsync(await Post(room.Host, "/event/choose", new { choiceIndex = 0 }));

        var held = await room.LoadAsync();
        Assert.Null(RoomRun.Member(held, "player:0").ActiveEvent!.ChosenIndex);
        Assert.Equal(0, RoomRun.Member(held, "player:0").ActiveEvent!.VoteIndex);
        // ほかの人から、今の選択が見える。
        var seen = (await RoomRun.JsonAsync(await room.Guest.GetAsync("/api/v1/runs/current")))
            .GetProperty("run").GetProperty("partyMembers").EnumerateArray()
            .Single(m => m.GetProperty("memberId").GetString() == "player:0");
        Assert.Equal(0, seen.GetProperty("activeEvent").GetProperty("voteIndex").GetInt32());
        Assert.Equal(JsonValueKind.Object, afterHost.ValueKind);

        await RoomRun.JsonAsync(await Post(room.Guest, "/event/choose", new { choiceIndex = 1 }));

        var settled = await room.LoadAsync();
        Assert.Equal(0, RoomRun.Member(settled, "player:0").ActiveEvent!.ChosenIndex);
        Assert.Equal(1, RoomRun.Member(settled, "player:1").ActiveEvent!.ChosenIndex);
    }

    [Fact]
    public async Task A_battle_starting_event_is_still_decided_by_vote()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "flow-host-6", "flow-guest-6");
        var instance = FindEvent(app.Services.GetRequiredService<DataCatalog>(), shared: true);
        await room.ChangeAsync(run => RoomRun.ForAll(run, m => m with { ActiveEvent = instance }));

        await RoomRun.JsonAsync(await Post(room.Host, "/event/choose", new { choiceIndex = 0 }));
        Assert.All((await room.LoadAsync()).PartyMembers, m => Assert.Null(m.ActiveEvent!.ChosenIndex));

        // 同数ならホストの票。2 人とも、ホストが選んだ選択肢になる。
        await RoomRun.JsonAsync(await Post(room.Guest, "/event/choose", new { choiceIndex = 1 }));
        var settled = await room.LoadAsync();
        Assert.All(settled.PartyMembers, m => Assert.True(m.ActiveEvent is null || m.ActiveEvent.ChosenIndex == 0));
    }
}
