using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>カードのテストプレイ（開発用）: 設定で有効にした時だけ、決めたキャラクターと初期デッキでランを始められる。</summary>
public class PlaytestRunTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _factory;
    public PlaytestRunTests(TempDataFactory factory) => _factory = factory;

    private static async Task<HttpClient> ClientForAsync(HttpClient client, string id)
    {
        var res = await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = id });
        if (res.StatusCode != HttpStatusCode.Created && res.StatusCode != HttpStatusCode.Conflict)
            res.EnsureSuccessStatusCode();
        client.DefaultRequestHeaders.Remove("X-Account-Id");
        client.DefaultRequestHeaders.Add("X-Account-Id", id);
        return client;
    }

    [Fact]
    public async Task Playtest_DisabledByDefault_IsNotOfferedAndCannotStart()
    {
        _factory.ResetData();
        using var factory = _factory.WithWebHostBuilder(builder => builder.UseSetting("Playtest:Enabled", "false"));
        var client = await ClientForAsync(factory.CreateClient(), "playtest-off");

        var info = await client.GetFromJsonAsync<JsonElement>("/api/v1/runs/playtest");
        Assert.False(info.GetProperty("enabled").GetBoolean());
        var start = await client.PostAsync("/api/v1/runs/playtest", null);
        Assert.Equal(HttpStatusCode.NotFound, start.StatusCode);
    }

    [Fact]
    public async Task Playtest_Enabled_StartsARunAsTsukasaWithHerDeckAndEveryLegendaryCard()
    {
        _factory.ResetData();
        using var factory = _factory.WithWebHostBuilder(builder => builder
            .UseSetting("Playtest:Enabled", "true")
            .UseSetting("Playtest:AccountIds:0", "playtest-on")
            .UseSetting("Playtest:CharacterId", "tutorial_tsukasa")
            .UseSetting("Playtest:Deck:0", "@character")
            .UseSetting("Playtest:Deck:1", "@legendary"));
        var client = await ClientForAsync(factory.CreateClient(), "playtest-on");

        var info = await client.GetFromJsonAsync<JsonElement>("/api/v1/runs/playtest");
        Assert.True(info.GetProperty("enabled").GetBoolean());
        Assert.Equal("tutorial_tsukasa", info.GetProperty("characterId").GetString());

        var start = await client.PostAsync("/api/v1/runs/playtest", null);
        start.EnsureSuccessStatusCode();
        var snapshot = await start.Content.ReadFromJsonAsync<JsonElement>();
        var run = snapshot.GetProperty("run");
        Assert.Equal("tutorial_tsukasa", run.GetProperty("characterId").GetString());
        var deck = run.GetProperty("deck").EnumerateArray().Select(card => card.GetProperty("id").GetString()).ToList();
        // つかさの初期デッキに、他クラス・専用を含む全レジェンダリーが 1 枚ずつ入る。
        Assert.Contains("universal_basic_attack", deck);
        var legends = EmbeddedDataLoader.LoadCatalog().Cards.Values
            .Where(card => card.Rarity == CardRarity.Legendary && !card.IsEnemyCard)
            .Select(card => card.Id).ToArray();
        Assert.Equal(17, legends.Length);
        foreach (var legendary in legends)
            Assert.Single(deck, id => id == legendary);

        // 保存されていて、続きから遊べる。もう一度始めると最初からになる（進行中のランを上書きする）。
        var current = await client.GetFromJsonAsync<JsonElement>("/api/v1/runs/current");
        Assert.Equal(deck.Count, current.GetProperty("run").GetProperty("deck").GetArrayLength());
        (await client.PostAsync("/api/v1/runs/playtest", null)).EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task Playtest_SummonDropPercent_MarksOnlyThePlaytestRun()
    {
        _factory.ResetData();
        using var factory = _factory.WithWebHostBuilder(builder => builder
            .UseSetting("Playtest:Enabled", "true")
            .UseSetting("Playtest:AccountIds:0", "playtest-drop")
            .UseSetting("Playtest:SummonDropPercent", "100"));
        var client = await ClientForAsync(factory.CreateClient(), "playtest-drop");
        var saves = factory.Services.GetRequiredService<RoguelikeCardGame.Server.Abstractions.ISaveRepository>();

        // テストプレイで始めたランにだけ、サモンカードが必ず落ちる印が付く。
        (await client.PostAsync("/api/v1/runs/playtest", null)).EnsureSuccessStatusCode();
        Assert.Equal(100, (await saves.TryLoadAsync("playtest-drop", default))!.SummonDropPercentOverride);

        // 同じサーバーでも、ふつうに始めたランには付かない。
        (await client.PostAsync("/api/v1/runs/new?force=true", content: null)).EnsureSuccessStatusCode();
        Assert.Null((await saves.TryLoadAsync("playtest-drop", default))!.SummonDropPercentOverride);
    }

    [Fact]
    public async Task Playtest_Enabled_IsOnlyForTheListedAccounts()
    {
        _factory.ResetData();
        using var factory = _factory.WithWebHostBuilder(builder => builder
            .UseSetting("Playtest:Enabled", "true")
            .UseSetting("Playtest:AccountIds:0", "playtest-owner"));
        // 設定に載っていないアカウントには入口を出さず、始めることもできない。
        var other = await ClientForAsync(factory.CreateClient(), "playtest-friend");
        var info = await other.GetFromJsonAsync<JsonElement>("/api/v1/runs/playtest");
        Assert.False(info.GetProperty("enabled").GetBoolean());
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsync("/api/v1/runs/playtest", null)).StatusCode);

        // 載っているアカウント（大文字小文字は区別しない）は使える。
        var owner = await ClientForAsync(factory.CreateClient(), "Playtest-Owner");
        var ownerInfo = await owner.GetFromJsonAsync<JsonElement>("/api/v1/runs/playtest");
        Assert.True(ownerInfo.GetProperty("enabled").GetBoolean());
    }

    [Fact]
    public async Task Development_shows_the_same_twelve_playable_heroes_in_both_lists_and_starts_each_run()
    {
        _factory.ResetData();
        using var client = await ClientForAsync(_factory.CreateClient(), "dev-roster");
        var characters = await client.GetFromJsonAsync<JsonElement>("/api/v1/catalog/characters");
        var bestiary = await client.GetFromJsonAsync<JsonElement>("/api/v1/bestiary");
        var entries = characters.EnumerateObject().Where(c => !c.Value.GetProperty("hidden").GetBoolean()).ToArray();
        var listed = bestiary.GetProperty("playerCharacters").EnumerateArray().ToArray();
        Assert.Equal(12, entries.Length);
        Assert.Equal(entries.Select(c => c.Name), listed.Select(c => c.GetProperty("id").GetString()));
        foreach (var hero in entries.Select(c => c.Value).Concat(listed))
        {
            Assert.True(hero.GetProperty("playable").GetBoolean());
            Assert.Equal(10, hero.GetProperty("deck").GetArrayLength());
        }
        foreach (var entry in entries)
            (await client.PostAsJsonAsync("/api/v1/runs/new?force=true", new { characterIds = new[] { entry.Name } }))
                .EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task Development_can_start_a_legacy_run_and_resume_it()
    {
        _factory.ResetData();
        using var factory = _factory.WithWebHostBuilder(builder => builder
            .UseEnvironment("E2E").UseSetting("Run:FirstActPattern", "legacy"));
        using var client = await ClientForAsync(factory.CreateClient(), "legacy-pick");
        (await client.PostAsync("/api/v1/runs/new", null)).EnsureSuccessStatusCode();
        var snapshot = await client.GetFromJsonAsync<JsonElement>("/api/v1/runs/current");
        Assert.Equal("legacy", snapshot.GetProperty("run").GetProperty("firstAct").GetProperty("id").GetString());
    }

    [Fact]
    public async Task Share_OnlyOffersThreeStrikers_ForSoloAndRooms()
    {
        _factory.ResetData();
        // TempDataFactory が閉じるルームだけ開け、キャラは実際の Share 設定を使う。
        using var factory = _factory.WithWebHostBuilder(builder => builder
            .UseEnvironment("Share").UseSetting("Rooms:Enabled", "true").UseSetting("Run:FirstActPattern", "legacy"));
        using var client = await ClientForAsync(factory.CreateClient(), "share-pick");
        var characters = await client.GetFromJsonAsync<JsonElement>("/api/v1/catalog/characters");
        string[] strikers = ["default", "striker_shion", "striker_cain"];
        Assert.Equal(strikers, characters.EnumerateObject()
            .Where(c => !c.Value.GetProperty("hidden").GetBoolean() && c.Value.GetProperty("playable").GetBoolean())
            .Select(c => c.Name));

        (await client.PostAsync("/api/v1/rooms", null)).EnsureSuccessStatusCode();
        foreach (var id in characters.EnumerateObject().Select(c => c.Name).Append("enhancer_ceres").Distinct())
        {
            if (strikers.Contains(id)) continue;
            if (characters.TryGetProperty(id, out var hero) && !hero.GetProperty("hidden").GetBoolean())
                Assert.Equal(0, hero.GetProperty("deck").GetArrayLength());
            var solo = await client.PostAsJsonAsync("/api/v1/runs/new", new { characterIds = new[] { id } });
            Assert.Equal(HttpStatusCode.BadRequest, solo.StatusCode);
            var room = await client.PostAsJsonAsync("/api/v1/rooms/current/character", new { characterId = id });
            Assert.Equal(HttpStatusCode.BadRequest, room.StatusCode);
        }
        foreach (var id in strikers)
        {
            (await client.PostAsJsonAsync("/api/v1/rooms/current/character", new { characterId = id })).EnsureSuccessStatusCode();
            using var response = await client.PostAsJsonAsync("/api/v1/runs/new?force=true", new { characterIds = new[] { id } });
            response.EnsureSuccessStatusCode();
            var snapshot = await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("wa-forest-shrine", snapshot.GetProperty("run").GetProperty("firstAct").GetProperty("id").GetString());
        }
    }

    // 準備中のキャラ（設定 Characters:PlayableClasses に無いクラス）: 一覧には出るが、選べず、初期デッキも渡さない。
    [Fact]
    public async Task UnreleasedClassCharacters_AreListedButCannotBePickedAndHideTheirDeck()
    {
        _factory.ResetData();
        using var factory = _factory.WithWebHostBuilder(builder => builder
            .UseEnvironment("Share"));
        var client = await ClientForAsync(factory.CreateClient(), "unreleased-pick");

        var characters = await client.GetFromJsonAsync<JsonElement>("/api/v1/catalog/characters");
        var guardian = characters.GetProperty("guardian_mireille");
        Assert.False(guardian.GetProperty("playable").GetBoolean());
        Assert.Equal(0, guardian.GetProperty("deck").GetArrayLength());
        var striker = characters.GetProperty("striker_shion");
        Assert.True(striker.GetProperty("playable").GetBoolean());
        Assert.NotEqual(0, striker.GetProperty("deck").GetArrayLength());

        var bestiary = await client.GetFromJsonAsync<JsonElement>("/api/v1/bestiary");
        var listed = bestiary.GetProperty("playerCharacters").EnumerateArray()
            .Single(character => character.GetProperty("id").GetString() == "guardian_mireille");
        Assert.False(listed.GetProperty("playable").GetBoolean());
        Assert.Equal(0, listed.GetProperty("deck").GetArrayLength());

        var blocked = await client.PostAsJsonAsync("/api/v1/runs/new", new { characterIds = new[] { "guardian_mireille" } });
        Assert.Equal(HttpStatusCode.BadRequest, blocked.StatusCode);
        var allowed = await client.PostAsJsonAsync("/api/v1/runs/new", new { characterIds = new[] { "striker_shion" } });
        allowed.EnsureSuccessStatusCode();
    }
}
