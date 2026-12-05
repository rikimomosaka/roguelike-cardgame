using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>チュートリアルの戦闘は別の保存先で、既存の戦闘 API をそのまま使う（通常のランに触れない）。</summary>
public class TutorialControllerTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _factory;

    public TutorialControllerTests(TempDataFactory factory) => _factory = factory;

    private async Task<HttpClient> ClientForAsync(string id)
    {
        var client = _factory.CreateClient();
        var res = await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = id });
        if (res.StatusCode != HttpStatusCode.Created && res.StatusCode != HttpStatusCode.Conflict)
            res.EnsureSuccessStatusCode();
        client.DefaultRequestHeaders.Add("X-Account-Id", id);
        return client;
    }

    private static HttpRequestMessage Tutorial(HttpMethod method, string path, object? body = null)
    {
        var request = new HttpRequestMessage(method, path)
        {
            Content = body is null ? null : JsonContent.Create(body),
        };
        request.Headers.Add(RunSlots.Header, RunSlots.Tutorial);
        return request;
    }

    [Fact]
    public async Task Tutorial_battle_uses_its_own_slot_and_fixed_draw_order()
    {
        _factory.ResetData();
        var client = await ClientForAsync("tutorial-a");
        // 通常のランを持っている人でも、チュートリアルはそのランに触れない。
        (await client.PostAsync("/api/v1/runs/new", content: null)).EnsureSuccessStatusCode();
        var saves = _factory.Services.GetRequiredService<ISaveRepository>();
        var before = await saves.TryLoadAsync("tutorial-a", CancellationToken.None);

        var started = await client.PostAsync("/api/v1/tutorial/start", content: null);
        started.EnsureSuccessStatusCode();
        var snapshot = await started.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("tutorial_tsukasa", snapshot.GetProperty("run").GetProperty("characterId").GetString());

        var battle = await client.SendAsync(Tutorial(HttpMethod.Post, "/api/v1/runs/current/battle/start", new { }));
        battle.EnsureSuccessStatusCode();
        var body = await battle.Content.ReadFromJsonAsync<JsonElement>();
        var hand = body.GetProperty("state").GetProperty("hand").EnumerateArray()
            .Select(card => card.GetProperty("cardDefinitionId").GetString())
            .ToArray();
        Assert.Equal(
            new[] { "universal_common_jab", "universal_basic_attack", "universal_common_heavy_strike", "universal_basic_defense", "universal_basic_defense" },
            hand);

        // チュートリアルの戦闘は finalize しない。
        var finalize = await client.SendAsync(Tutorial(HttpMethod.Post, "/api/v1/runs/current/battle/finalize"));
        Assert.Equal(HttpStatusCode.Conflict, finalize.StatusCode);

        var after = await saves.TryLoadAsync("tutorial-a", CancellationToken.None);
        Assert.Equal(before!.RunId, after!.RunId);
        Assert.Null(after.ActiveBattle);
        Assert.NotNull(await saves.TryLoadAsync(RunSlots.TutorialKey("tutorial-a"), CancellationToken.None));

        (await client.PostAsync("/api/v1/tutorial/finish", content: null)).EnsureSuccessStatusCode();
        Assert.Null(await saves.TryLoadAsync(RunSlots.TutorialKey("tutorial-a"), CancellationToken.None));
        var gone = await client.SendAsync(Tutorial(HttpMethod.Get, "/api/v1/runs/current/battle"));
        Assert.Equal(HttpStatusCode.NotFound, gone.StatusCode);
    }

    [Fact]
    public async Task Status_tracks_offer_and_completion_only_after_a_win()
    {
        _factory.ResetData();
        var client = await ClientForAsync("tutorial-c");

        async Task<(bool offered, bool completed)> StatusAsync()
        {
            var json = await client.GetFromJsonAsync<JsonElement>("/api/v1/tutorial/status");
            return (json.GetProperty("offered").GetBoolean(), json.GetProperty("completed").GetBoolean());
        }

        // 初回: まだ聞いていない。
        Assert.Equal((false, false), await StatusAsync());
        // 「大丈夫」と答えたら、もう聞かない（済みではない）。
        (await client.PostAsync("/api/v1/tutorial/decline", content: null)).EnsureSuccessStatusCode();
        Assert.Equal((true, false), await StatusAsync());

        // 勝たずに completed を送っても済みにしない（途中でやめた時）。
        (await client.PostAsync("/api/v1/tutorial/start", content: null)).EnsureSuccessStatusCode();
        (await client.SendAsync(Tutorial(HttpMethod.Post, "/api/v1/runs/current/battle/start", new { }))).EnsureSuccessStatusCode();
        (await client.PostAsJsonAsync("/api/v1/tutorial/finish", new { completed = true })).EnsureSuccessStatusCode();
        Assert.Equal((true, false), await StatusAsync());

        // 勝った後に終えたら済み。
        (await client.PostAsync("/api/v1/tutorial/start", content: null)).EnsureSuccessStatusCode();
        (await client.SendAsync(Tutorial(HttpMethod.Post, "/api/v1/runs/current/battle/start", new { }))).EnsureSuccessStatusCode();
        var sessions = _factory.Services.GetRequiredService<BattleSessionStore>();
        var key = RunSlots.TutorialKey("tutorial-c");
        Assert.True(sessions.TryGet(key, out var session));
        sessions.Set(key, session with
        {
            State = session.State with { Outcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory },
        });
        (await client.PostAsJsonAsync("/api/v1/tutorial/finish", new { completed = true })).EnsureSuccessStatusCode();
        Assert.Equal((true, true), await StatusAsync());
    }

    [Fact]
    public async Task Starting_the_tutorial_counts_as_answering_the_offer()
    {
        _factory.ResetData();
        var client = await ClientForAsync("tutorial-d");
        (await client.PostAsync("/api/v1/tutorial/start", content: null)).EnsureSuccessStatusCode();
        var json = await client.GetFromJsonAsync<JsonElement>("/api/v1/tutorial/status");
        Assert.True(json.GetProperty("offered").GetBoolean());
        Assert.False(json.GetProperty("completed").GetBoolean());
    }

    [Fact]
    public async Task Unknown_slot_is_rejected()
    {
        _factory.ResetData();
        var client = await ClientForAsync("tutorial-b");
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/runs/current/battle");
        request.Headers.Add(RunSlots.Header, "other");
        var res = await client.SendAsync(request);
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }
}
