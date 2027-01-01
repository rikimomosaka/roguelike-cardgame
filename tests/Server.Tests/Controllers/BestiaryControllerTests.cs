using System;
using System.Collections.Immutable;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Dtos;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public class BestiaryControllerTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _factory;
    public BestiaryControllerTests(TempDataFactory factory) => _factory = factory;

    private static HttpClient WithAccount(HttpClient client, string? id)
    {
        client.DefaultRequestHeaders.Remove("X-Account-Id");
        if (id is not null) client.DefaultRequestHeaders.Add("X-Account-Id", id);
        return client;
    }

    private static async Task EnsureAccountAsync(HttpClient client, string id)
    {
        var res = await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = id });
        if (res.StatusCode != HttpStatusCode.Created && res.StatusCode != HttpStatusCode.Conflict)
            res.EnsureSuccessStatusCode();
    }

    // 確認用: 設定 Bestiary:FullyUnlockedAccountIds に載っているアカウントは、最初から全部開いて見える。
    [Fact]
    public async Task Get_AccountListedAsFullyUnlocked_ShowsEverythingDiscovered()
    {
        _factory.ResetData();
        using var factory = _factory.WithWebHostBuilder(builder =>
            builder.UseSetting("Bestiary:FullyUnlockedAccountIds:0", "open-book"));
        var client = factory.CreateClient();
        await EnsureAccountAsync(client, "open-book");
        await EnsureAccountAsync(client, "closed-book");

        var open = await WithAccount(client, "open-book").GetFromJsonAsync<System.Text.Json.JsonElement>("/api/v1/bestiary");
        Assert.Equal(open.GetProperty("allKnownRelicIds").GetArrayLength(), open.GetProperty("discoveredRelicIds").GetArrayLength());
        Assert.Equal(open.GetProperty("allKnownPotionIds").GetArrayLength(), open.GetProperty("discoveredPotionIds").GetArrayLength());
        Assert.Equal(open.GetProperty("allKnownEnemyIds").GetArrayLength(), open.GetProperty("encounteredEnemyIds").GetArrayLength());
        var discoveredCards = open.GetProperty("discoveredCardBaseIds").EnumerateArray().Select(e => e.GetString()).ToHashSet();
        Assert.All(open.GetProperty("allKnownCardBaseIds").EnumerateArray(), id => Assert.Contains(id.GetString(), discoveredCards));

        // 載っていないアカウントは今までどおり。
        var closed = await WithAccount(client, "closed-book").GetFromJsonAsync<System.Text.Json.JsonElement>("/api/v1/bestiary");
        Assert.Equal(0, closed.GetProperty("discoveredRelicIds").GetArrayLength());
    }

    [Fact]
    public async Task Archived_pool_cards_do_not_reappear_in_bestiary_or_catalog_for_an_old_account()
    {
        _factory.ResetData();
        const string acc = "archive-pool";
        var client = WithAccount(_factory.CreateClient(), acc);
        await EnsureAccountAsync(client, acc);
        var repo = _factory.Services.GetRequiredService<IBestiaryRepository>();
        const string dawn = "universal_legend_golden_dawn";
        var archived = ImmutableHashSet.Create(
            "universal_legend_black_sun", "universal_legend_eternal_ice", "universal_legend_judgement",
            "universal_legend_orrery", "universal_legend_phoenix", "universal_legend_star_forge",
            "universal_legend_timekeeper", "universal_legend_twin_dragons", "universal_legend_world_tree",
            "striker_tsukasa_count_in", "striker_tsukasa_downbeat", "striker_tsukasa_ovation",
            "striker_tsukasa_refrain", "striker_tsukasa_starfall", "striker_tsukasa_syncope",
            "striker_common_ukemi", "striker_common_guard_form", "striker_rare_riptide",
            "striker_rare_tempering", "striker_epic_falling_peak", "striker_epic_iron_vow");
        var seeded = BestiaryState.Empty with { DiscoveredCardBaseIds = archived.Add(dawn) };
        await repo.SaveAsync(acc, seeded, CancellationToken.None);

        var dto = await client.GetFromJsonAsync<BestiaryDto>("/api/v1/bestiary");
        var catalog = await client.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/v1/catalog/cards");
        Assert.Equal([dawn], dto!.DiscoveredCardBaseIds);
        Assert.Equal([dawn], dto.AllKnownCardBaseIds.Where(id => id.StartsWith("universal_legend_", StringComparison.Ordinal)));
        Assert.Equal([dawn], catalog.EnumerateObject().Select(p => p.Name)
            .Where(id => id.StartsWith("universal_legend_", StringComparison.Ordinal)));
        Assert.All(archived, id =>
        {
            Assert.DoesNotContain(id, dto.AllKnownCardBaseIds);
            Assert.False(catalog.TryGetProperty(id, out _));
        });
        Assert.True(seeded.DiscoveredCardBaseIds.SetEquals((await repo.LoadAsync(acc, CancellationToken.None)).DiscoveredCardBaseIds));
    }

    [Fact]
    public async Task Get_WithoutHeader_Returns400()
    {
        _factory.ResetData();
        var client = _factory.CreateClient();
        var resp = await client.GetAsync("/api/v1/bestiary");
        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
    }

    [Fact]
    public async Task Get_UnknownAccount_Returns404()
    {
        _factory.ResetData();
        var client = _factory.CreateClient();
        WithAccount(client, "does-not-exist-" + Guid.NewGuid().ToString("N"));
        var resp = await client.GetAsync("/api/v1/bestiary");
        Assert.Equal(HttpStatusCode.NotFound, resp.StatusCode);
    }

    [Fact]
    public async Task Get_KnownAccount_NoBestiaryFile_Returns200_EmptyDiscovered_WithAllKnown()
    {
        _factory.ResetData();
        const string acc = "bestiary-ctrl-01";
        var client = _factory.CreateClient();
        await EnsureAccountAsync(client, acc);
        WithAccount(client, acc);

        var dto = await client.GetFromJsonAsync<BestiaryDto>("/api/v1/bestiary");
        Assert.NotNull(dto);
        Assert.Empty(dto!.DiscoveredCardBaseIds);
        Assert.NotEmpty(dto.AllKnownCardBaseIds);
        Assert.Equal(new[] { "default", "guardian_mireille", "tactician_yuno", "enhancer_lyra",
            "striker_shion", "guardian_sylvie", "tactician_theo", "enhancer_ceres", "striker_cain", "guardian_baldo", "tactician_arle", "enhancer_lilith" }, dto.PlayerCharacters.Select(c => c.Id));
        var player = Assert.Single(dto.PlayerCharacters, character =>
            character.Id == "default" && character.Kind == "player"
            && character.IsDiscovered && !string.IsNullOrWhiteSpace(character.Name));
        Assert.Equal(70, player.MaxHp); // セラの最大HP（2026-12-02〜）
        Assert.Equal("Striker", player.CharacterClass);
        // 特性の文は効果のデータから作る（TraitEffects）。手書きの文は持たない（2026-12-09〜）。
        Assert.Equal("残光の軌跡", player.TraitName);
        Assert.Equal(string.Empty, player.TraitDescription);
        Assert.False(string.IsNullOrWhiteSpace(player.TraitEffects));
        // 能力値（体力以外）と、キーワード補足用の書式付き特性文が図鑑にも渡る。
        Assert.Equal(3, player.EnergyPerTurn);
        Assert.Equal(5, player.DrawPerTurn);
        Assert.Equal(5, player.Attack);
        Assert.Equal(3, player.Defense);
        Assert.Equal("残光の軌跡", player.TraitName);
        Assert.Contains("[S:afterimage]", player.TraitEffects);
        Assert.Equal("先駆け", player.ClassTraitName);
        Assert.Contains("ゲージ+[N:1]", player.ClassTraitEffects);
        Assert.Equal(10, player.Deck!.Count);
        Assert.Contains("universal_basic_attack", player.Deck);
        Assert.Contains(player.Actions, action => action.Category == "戦技");
        Assert.Contains(player.Actions, action => action.Category == "奥義");
        Assert.False(string.IsNullOrWhiteSpace(player.Description));

        var ally = Assert.Single(dto.AllyCharacters, character =>
            character.Id == "wisp" && character.Name == "ウィスプ"
            && character.Kind == "ally");
        Assert.False(ally.IsDiscovered);
        Assert.Null(ally.CharacterClass);
        Assert.Equal(30, ally.MaxHp);
        Assert.Equal(3, ally.Attack);
        Assert.Equal(3, ally.Defense);
        Assert.True(ally.EnergyPerTurn > 0);
        Assert.True(ally.DrawPerTurn > 0);
        Assert.Null(ally.LifetimeTurns);
        Assert.Equal(4, ally.Actions.Count);
        Assert.Contains(ally.Actions, action =>
            action.Category == "行動カード"
            && action.Name == "鬼火 ×2"
            && action.Description.Contains("[V:A30|")); // 鬼火は A 参照化済み（自身のA×0.3）
        Assert.Empty(ally.SummonCards);
        Assert.DoesNotContain("wisp_will_o_wisp", dto.AllKnownCardBaseIds);
        // 敵専用のカードはカードの一覧に並べない。呪い・基本カードは並べる（画面側で絞り込む）。
        Assert.DoesNotContain(dto.AllKnownCardBaseIds, id => id.StartsWith("enemy_", StringComparison.Ordinal));
        Assert.Contains("curse_brand", dto.AllKnownCardBaseIds);
        Assert.Contains("universal_basic_attack", dto.AllKnownCardBaseIds);
        for (int i = 1; i < dto.AllKnownCardBaseIds.Count; i++)
            Assert.True(string.CompareOrdinal(dto.AllKnownCardBaseIds[i - 1], dto.AllKnownCardBaseIds[i]) <= 0);
    }

    [Fact]
    public async Task Get_InvalidAccountId_Returns400()
    {
        _factory.ResetData();
        var client = _factory.CreateClient();
        WithAccount(client, "has/slash");
        var resp = await client.GetAsync("/api/v1/bestiary");
        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
    }

    [Fact]
    public async Task Get_KnownAccount_WithSeededBestiary_ReturnsDiscoveredIdsSorted()
    {
        _factory.ResetData();
        const string acc = "bestiary-ctrl-seeded";
        var client = _factory.CreateClient();
        await EnsureAccountAsync(client, acc);
        WithAccount(client, acc);

        var repo = _factory.Services.GetRequiredService<IBestiaryRepository>();
        var seeded = new BestiaryState(
            BestiaryState.CurrentSchemaVersion,
            ImmutableHashSet.Create("strike", "defend", "bash"),
            ImmutableHashSet.Create("relic_b", "relic_a"),
            ImmutableHashSet<string>.Empty,
            ImmutableHashSet.Create("enemy_cultist"));
        await repo.SaveAsync(acc, seeded, CancellationToken.None);

        var dto = await client.GetFromJsonAsync<BestiaryDto>("/api/v1/bestiary");
        Assert.NotNull(dto);
        Assert.Equal(BestiaryState.CurrentSchemaVersion, dto!.SchemaVersion);
        Assert.True(dto.DiscoveredCardBaseIds.SequenceEqual(new[] { "bash", "defend", "strike" }));
        Assert.True(dto.DiscoveredRelicIds.SequenceEqual(new[] { "relic_a", "relic_b" }));
        Assert.True(dto.EncounteredEnemyIds.SequenceEqual(new[] { "enemy_cultist" }));
        Assert.Empty(dto.DiscoveredPotionIds);
    }

    [Fact]
    public async Task Get_DiscoveredSummonCard_RevealsReferencedAllyCharacter()
    {
        _factory.ResetData();
        const string acc = "bestiary-ctrl-summon";
        var client = _factory.CreateClient();
        await EnsureAccountAsync(client, acc);
        WithAccount(client, acc);

        var repo = _factory.Services.GetRequiredService<IBestiaryRepository>();
        var seeded = BestiaryState.Empty with
        {
            DiscoveredCardBaseIds = ImmutableHashSet.Create("summon.wisp.r1.c3.hf"),
        };
        await repo.SaveAsync(acc, seeded, CancellationToken.None);

        var dto = await client.GetFromJsonAsync<BestiaryDto>("/api/v1/bestiary");

        var wisp = Assert.Single(dto!.AllyCharacters, character => character.Id == "wisp");
        Assert.True(wisp.IsDiscovered);
    }
}
