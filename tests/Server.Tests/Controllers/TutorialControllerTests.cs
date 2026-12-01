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
            new[] { "universal_common_jab", "striker_basic_attack", "universal_common_heavy_strike", "striker_basic_defense", "striker_basic_defense" },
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
