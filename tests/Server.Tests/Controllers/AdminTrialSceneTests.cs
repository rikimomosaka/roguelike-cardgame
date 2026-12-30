using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>試し戦闘の「場面へ飛ぶ」（開発用）。ターン・HP・敵のゲージ・編成の抽選と、保存しないこと。</summary>
public class AdminTrialSceneTests
{
    private static TrialRequest Scene(string? encounter, TrialScene scene, params TrialStep[] steps) =>
        new([], new(), steps, Encounter: encounter, Scene: scene);

    private static async Task<JsonElement> Post(HttpClient client, TrialRequest request)
    {
        var response = await client.PostAsJsonAsync("/api/v1/admin/trial", request);
        var json = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, json[..Math.Min(600, json.Length)]);
        return JsonDocument.Parse(json).RootElement;
    }

    private static async Task<string> Refused(HttpClient client, TrialRequest request)
    {
        var response = await client.PostAsJsonAsync("/api/v1/admin/trial", request);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString()!;
    }

    private static JsonElement State(JsonElement result) => result.GetProperty("battle").GetProperty("state");
    private static JsonElement Hero(JsonElement result) =>
        State(result).GetProperty("allies").EnumerateArray().First(a => a.GetProperty("definitionId").GetString() == "hero");

    private static JsonElement Ultimate(JsonElement result) =>
        State(result).GetProperty("enemies")[0].GetProperty("ultimateSkill");

    // 保存先にあるファイル（アカウントと管理の登録を含む）。試遊の前後で 1 つも増えも変わりもしない。
    private static Dictionary<string, DateTime> Files(AdminHost host) =>
        Directory.EnumerateFiles(host.DataRoot, "*", SearchOption.AllDirectories)
            .ToDictionary(p => p, File.GetLastWriteTimeUtc);

    [Fact]
    public async Task JumpsToTurnWithHpAndLeavesNothingSaved()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var before = Files(host);
        var scene = new TrialScene(Turn: 3, Hp: 5000, MaxHp: 9000);
        var result = await Post(client, Scene("enc_b_oaths", scene));
        Assert.Equal(3, State(result).GetProperty("turn").GetInt32());
        Assert.Equal("PlayerInput", State(result).GetProperty("phase").GetString());
        Assert.Equal(5000, Hero(result).GetProperty("currentHp").GetInt32());
        Assert.Equal(9000, Hero(result).GetProperty("maxHp").GetInt32());
        Assert.Equal("enc_b_oaths", result.GetProperty("actualEncounter").GetString());

        // 着いた後の操作も、同じ場面から再生する。
        var next = await Post(client, Scene("enc_b_oaths", scene, new TrialStep("end-turn")));
        Assert.Equal(4, State(next).GetProperty("turn").GetInt32());

        Assert.Equal(HttpStatusCode.NoContent, (await client.GetAsync("/api/v1/runs/current")).StatusCode);
        Assert.Equal(before, Files(host));
    }

    [Fact]
    public async Task ReachesPeriodicBossSkillByPlayingTheTurns()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        // 終焉の王の「終焉の九刻」は 10 ターンごと。9 ターン目にはまだ予約せず、10 ターン目の始まりに予約する。
        var nine = await Post(client, Scene("enc_b_act3_boss", new TrialScene(Turn: 9, Hp: 99999)));
        Assert.Equal(9, State(nine).GetProperty("turn").GetInt32());
        Assert.Equal(99999, Hero(nine).GetProperty("currentHp").GetInt32());
        Assert.Equal("終焉の九刻", Ultimate(nine).GetProperty("name").GetString());
        Assert.False(Ultimate(nine).GetProperty("planned").GetBoolean());
        Assert.Equal(1, Ultimate(nine).GetProperty("turnsRemaining").GetInt32());
        var ten = await Post(client, Scene("enc_b_act3_boss", new TrialScene(Turn: 9, Hp: 99999), new TrialStep("end-turn")));
        Assert.Equal(10, State(ten).GetProperty("turn").GetInt32());
        Assert.True(Ultimate(ten).GetProperty("planned").GetBoolean());
    }

    [Fact]
    public async Task EnemyGaugeIsSetBeforeTheTargetTurnPlan()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        // 三誓の輪獅子の「三重の誓約」はゲージ 8 で使う。2 ターン目の行動予約の前に 8 を入れると、2 ターン目に予約する。
        var plain = await Post(client, Scene("enc_b_oaths", new TrialScene(Turn: 2, Hp: 9999)));
        Assert.False(Ultimate(plain).GetProperty("planned").GetBoolean());
        var charged = await Post(client, Scene("enc_b_oaths", new TrialScene(Turn: 2, Hp: 9999, EnemyGauge: 8)));
        Assert.Equal(2, State(charged).GetProperty("turn").GetInt32());
        Assert.Equal("三重の誓約", Ultimate(charged).GetProperty("name").GetString());
        Assert.True(Ultimate(charged).GetProperty("planned").GetBoolean());
    }

    [Fact]
    public async Task DrawsTheEncounterFromTheSeededQueue()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var result = await Post(client, Scene(null, new TrialScene(Draw: "Late", Act: 1)));
        var id = result.GetProperty("actualEncounter").GetString()!;
        var encounter = host.Services.GetRequiredService<DataCatalogProvider>().Current.Encounters[id];
        Assert.Equal(new EncounterPool(1, EncounterGroup.Late), encounter.Pool);
        Assert.Equal(1, State(result).GetProperty("turn").GetInt32());
        // 同じシードなら同じ編成。
        var again = await Post(client, Scene(null, new TrialScene(Draw: "Late", Act: 1)));
        Assert.Equal(id, again.GetProperty("actualEncounter").GetString());
    }

    [Fact]
    public async Task ExplainsWhyTheSceneCannotBeReached()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        Assert.Contains("1〜30", await Refused(client, Scene("enc_b_oaths", new TrialScene(Turn: 31))));
        Assert.Contains("0〜10", await Refused(client, Scene("enc_b_oaths", new TrialScene(EnemyGauge: 11))));
        Assert.Contains("主人公が倒れた", await Refused(client, Scene("enc_b_act3_boss", new TrialScene(Turn: 5, Hp: 1, MaxHp: 1))));
        Assert.Contains("戦闘から始める", await Refused(client,
            new TrialRequest([], new(), [], Event: "any", Scene: new TrialScene(Turn: 2))));
    }

    [Theory]
    [InlineData("Share")]
    [InlineData("Production")]
    public async Task ClosedWhereAdminIsNotSupported(string environment)
    {
        using var host = new AdminHost(environment);
        using var client = host.CreateClient();
        client.DefaultRequestHeaders.Add("Origin", "http://127.0.0.1:5174");
        var response = await client.PostAsJsonAsync("/api/v1/admin/trial",
            Scene("enc_b_act3_boss", new TrialScene(Turn: 9, Hp: 99999)));
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.False(host.Services.GetRequiredService<AdminAccess>().Supported);
    }
}
