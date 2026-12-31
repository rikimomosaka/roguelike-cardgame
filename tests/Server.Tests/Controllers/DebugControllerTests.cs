using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services.Rooms;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>開発用の層スキップと、閉鎖済みのデバッグ API の統合テスト。</summary>
public class DebugControllerTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _fx;
    public DebugControllerTests(TempDataFactory fx) => _fx = fx;

    // ─── helpers ─────────────────────────────────────────────────────────────

    private static void WithAccount(HttpClient client, string id)
    {
        client.DefaultRequestHeaders.Remove("X-Account-Id");
        client.DefaultRequestHeaders.Add("X-Account-Id", id);
    }

    private static async Task EnsureAccountAsync(HttpClient client, string id)
    {
        var r = await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = id });
        if (r.StatusCode != HttpStatusCode.Created && r.StatusCode != HttpStatusCode.Conflict)
            r.EnsureSuccessStatusCode();
    }

    private static async Task StartRunAsync(HttpClient client)
        => (await client.PostAsync("/api/v1/runs/new", null)).EnsureSuccessStatusCode();

    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private static async Task<RunSnapshotDto?> GetCurrentAsync(HttpClient client)
    {
        var r = await client.GetAsync("/api/v1/runs/current");
        if (r.StatusCode == HttpStatusCode.NoContent) return null;
        r.EnsureSuccessStatusCode();
        return await r.Content.ReadFromJsonAsync<RunSnapshotDto>(JsonOpts);
    }

    // ─── tests ───────────────────────────────────────────────────────────────

    private const string SkipAct = "/api/v1/debug/skip-act";

    [Theory]
    [InlineData("Production")]
    [InlineData("Share")]
    [InlineData("E2E")]
    public async Task SkipAct_OutsideDevelopment_NotFound(string environment)
    {
        _fx.ResetData();
        using var app = _fx.WithWebHostBuilder(builder => builder.UseEnvironment(environment));
        using var client = await RoomRun.ClientAsync(app, "skip-closed", roomSlot: false);
        await StartRunAsync(client);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsync(SkipAct, null)).StatusCode);
        Assert.Equal(1, (await GetCurrentAsync(client))!.Run.CurrentAct);
    }

    [Fact]
    public async Task SkipAct_RequiresAccountAndActiveRun()
    {
        _fx.ResetData();
        using var client = _fx.CreateClient();
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync(SkipAct, null)).StatusCode);
        await EnsureAccountAsync(client, "skip-empty");
        WithAccount(client, "skip-empty");
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync(SkipAct, null)).StatusCode);
        Assert.Null(await GetCurrentAsync(client));
    }

    [Theory]
    [InlineData(58)]
    [InlineData(59)]
    public async Task SkipAct_HealsAndSavesNextStart_WithoutBossOrClear(int seed)
    {
        const string id = "skip-start";
        _fx.ResetData();
        using var client = await RoomRun.ClientAsync(_fx, id, roomSlot: false);
        await StartRunAsync(client);
        var saves = _fx.Services.GetRequiredService<ISaveRepository>();
        var state = (await saves.TryLoadAsync(id, CancellationToken.None))!;
        await saves.SaveAsync(id, state with { RngSeed = (ulong)seed, CurrentHp = 1 }, CancellationToken.None);

        var response = await client.PostAsync(SkipAct, null);
        response.EnsureSuccessStatusCode();
        var snapshot = (await response.Content.ReadFromJsonAsync<RunSnapshotDto>(JsonOpts))!;
        var run = snapshot.Run;
        Assert.Equal(2, run.CurrentAct);
        Assert.Equal("kyoshoku", snapshot.Map.PatternId);
        Assert.Equal(snapshot.Map.StartNodeId, run.CurrentNodeId);
        Assert.Empty(run.VisitedNodeIds);
        Assert.Empty(run.UnknownResolutions);
        Assert.Equal(state.MaxHp, run.CurrentHp);
        Assert.Equal(state.Gold, run.Gold);
        Assert.Null(run.ActiveBattle);
        Assert.Null(run.ActiveReward);
        Assert.Null(run.ActiveMerchant);
        Assert.Null(run.ActiveEvent);
        Assert.False(run.ActiveRestPending);
        Assert.Null(run.ActiveActStartRelicChoice);

        var saved = (await saves.TryLoadAsync(id, CancellationToken.None))!;
        Assert.Equal(2, saved.CurrentAct);
        Assert.Equal("kyoshoku", saved.SecondActPatternId);
        Assert.Equal(RunProgress.InProgress, saved.Progress);
        Assert.Empty(saved.JourneyLog);
        Assert.Empty(saved.RewardLog);
        Assert.Empty(saved.BattleLog);
        Assert.NotEmpty(saved.EncounterQueueEarly);
        Assert.All(saved.EncounterQueueEarly, encounter => Assert.StartsWith("enc_city_", encounter));
        Assert.Empty(await _fx.Services.GetRequiredService<IHistoryRepository>().ListAsync(id, CancellationToken.None));
        (await client.PostAsync("/api/v1/act-start/enter", null)).EnsureSuccessStatusCode();
        Assert.NotNull((await GetCurrentAsync(client))!.Run.ActiveActStartRelicChoice);
    }

    [Fact]
    public async Task SkipAct_FromVisitedNode_KeepsJourneyAndStopsAtFinalAct()
    {
        const string id = "skip-final";
        _fx.ResetData();
        using var client = await RoomRun.ClientAsync(_fx, id, roomSlot: false);
        await BattleTestHelpers.StartRunAndMoveToEnemyAsync(client, _fx.Services, id);
        (await client.PostAsJsonAsync("/api/v1/runs/current/battle/win", new { elapsedSeconds = 0 })).EnsureSuccessStatusCode();
        (await client.PostAsJsonAsync("/api/v1/runs/current/reward/proceed", new RewardProceedRequestDto(0))).EnsureSuccessStatusCode();
        var visited = (await GetCurrentAsync(client))!.Run.VisitedNodeIds;
        Assert.NotEmpty(visited);
        (await client.PostAsync(SkipAct, null)).EnsureSuccessStatusCode();
        (await client.PostAsync(SkipAct, null)).EnsureSuccessStatusCode();
        var saves = _fx.Services.GetRequiredService<ISaveRepository>();
        var final = (await saves.TryLoadAsync(id, CancellationToken.None))!;
        Assert.Equal(3, final.CurrentAct);
        Assert.Null(final.SecondActPatternId);
        Assert.Empty(final.NodeFields);
        Assert.Equal(visited, final.JourneyLog.Select(e => e.NodeId));
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync(SkipAct, null)).StatusCode);
        Assert.Equal(RunStateSerializer.Serialize(final),
            RunStateSerializer.Serialize((await saves.TryLoadAsync(id, CancellationToken.None))!));
    }

    [Theory]
    [InlineData("battle")]
    [InlineData("reward")]
    [InlineData("merchant")]
    [InlineData("event")]
    [InlineData("rest")]
    [InlineData("relic")]
    public async Task SkipAct_DuringScene_ConflictAndNoChange(string scene)
    {
        const string id = "skip-scene";
        _fx.ResetData();
        using var client = await RoomRun.ClientAsync(_fx, id, roomSlot: false);
        await StartRunAsync(client);
        var saves = _fx.Services.GetRequiredService<ISaveRepository>();
        var data = _fx.Services.GetRequiredService<DataCatalog>();
        var state = (await saves.TryLoadAsync(id, CancellationToken.None))!;
        var pending = scene switch
        {
            "battle" => BattlePlaceholder.StartEncounter(state, state.EncounterQueueEarly[0], data),
            "reward" => state with { ActiveReward = new RewardState(5, false, null, true, [], CardRewardStatus.Claimed) },
            "merchant" => state with { ActiveMerchant = new MerchantInventory([], [], [], false, 500) },
            "event" => state with { ActiveEvent = new EventInstance("test_event", []) },
            "rest" => state with { ActiveRestPending = true },
            "relic" => state with { ActiveActStartRelicChoice = new ActStartRelicChoice([.. data.ActStartRelicPools![1].Take(3)]) },
            _ => throw new System.ArgumentException(scene),
        };
        await saves.SaveAsync(id, pending, CancellationToken.None);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync(SkipAct, null)).StatusCode);
        Assert.Equal(RunStateSerializer.Serialize(pending),
            RunStateSerializer.Serialize((await saves.TryLoadAsync(id, CancellationToken.None))!));
    }

    [Fact]
    public async Task SkipAct_RoomHostOnly_WaitsForGuestAndClearsOldVotes()
    {
        using var app = RoomRun.WithRooms(_fx);
        var room = await RoomRun.StartAsync(app, "skip-host", "skip-guest");
        var rooms = app.Services.GetRequiredService<RoomService>();
        rooms.ToggleDestinationVote(room.Code, "player:0", 1);
        await room.ChangeAsync(run => RunPartyAccess.CommitRootToMember(
            RunPartyAccess.ProjectMemberToRoot(run, "player:1") with { ActiveRestPending = true }, "player:1"));
        var before = await room.LoadAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await room.Guest.PostAsync(SkipAct, null)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await room.Host.PostAsync(SkipAct, null)).StatusCode);
        Assert.Equal(RunStateSerializer.Serialize(before), RunStateSerializer.Serialize(await room.LoadAsync()));
        Assert.NotEmpty(rooms.DestinationVotes(room.Code));

        await room.ChangeAsync(run => RoomRun.ForAll(run, m => m with { ActiveRestPending = false, CurrentHp = 1 }));
        (await room.Host.PostAsync(SkipAct, null)).EnsureSuccessStatusCode();
        var snapshot = (await GetCurrentAsync(room.Guest))!;
        Assert.Equal("kyoshoku", snapshot.Map.PatternId);
        var guest = snapshot.Run;
        Assert.Equal(2, guest.CurrentAct);
        Assert.Empty(guest.Room!.DestinationVotes);
        Assert.All(guest.PartyMembers, member => Assert.Equal(member.MaxHp, member.CurrentHp));
    }

    [Fact]
    public async Task Damage_Refused()
    {
        _fx.ResetData();
        var client = _fx.CreateClient();
        await EnsureAccountAsync(client, "debug-a");
        WithAccount(client, "debug-a");
        await StartRunAsync(client);

        var before = await GetCurrentAsync(client);
        var resp = await client.PostAsJsonAsync("/api/v1/debug/damage",
            new DebugDamageRequestDto(Amount: 10));
        Assert.Equal(HttpStatusCode.NotFound, resp.StatusCode);
        var after = await GetCurrentAsync(client);

        Assert.Equal(before!.Run.CurrentHp, after!.Run.CurrentHp);
    }

    [Fact]
    public async Task Damage_CannotDeleteCurrent()
    {
        _fx.ResetData();
        var client = _fx.CreateClient();
        await EnsureAccountAsync(client, "debug-b");
        WithAccount(client, "debug-b");
        await StartRunAsync(client);

        var resp = await client.PostAsJsonAsync("/api/v1/debug/damage",
            new DebugDamageRequestDto(Amount: 9999));
        Assert.Equal(HttpStatusCode.NotFound, resp.StatusCode);

        Assert.NotNull(await GetCurrentAsync(client));
    }
}
