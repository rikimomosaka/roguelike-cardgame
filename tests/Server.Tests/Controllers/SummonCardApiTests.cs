using System.Collections.Immutable;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>サモンカード: 報酬の別枠で受け取る API と、画面でカードを組み立てるための材料。</summary>
public sealed class SummonCardApiTests : IClassFixture<TempDataFactory>
{
    private const string Worm = "summon.jaw_worm.r2.c1.hf.own_strength_1";

    private readonly TempDataFactory _factory;
    public SummonCardApiTests(TempDataFactory factory) => _factory = factory;

    private ISaveRepository Saves => _factory.Services.GetRequiredService<ISaveRepository>();
    private DataCatalog Catalog => _factory.Services.GetRequiredService<DataCatalog>();

    private async Task<HttpClient> StartWithRewardAsync(string accountId, string? summonCardId)
    {
        _factory.ResetData();
        var client = _factory.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, accountId);
        BattleTestHelpers.WithAccount(client, accountId);
        (await client.PostAsync("/api/v1/runs/new", content: null)).EnsureSuccessStatusCode();
        await BattleTestHelpers.MarkActStartResolvedForTestAsync(_factory.Services, accountId);
        var run = (await Saves.TryLoadAsync(accountId, CancellationToken.None))!;
        var reward = new RewardState(
            Gold: 0, GoldClaimed: true, PotionId: null, PotionClaimed: true,
            CardChoices: ImmutableArray<string>.Empty, CardStatus: CardRewardStatus.Claimed,
            SummonCardId: summonCardId, SummonCardClaimed: summonCardId is null);
        await Saves.SaveAsync(accountId, run with { ActiveReward = reward }, CancellationToken.None);
        return client;
    }

    [Fact]
    public async Task Snapshot_shows_the_summon_card_of_the_reward()
    {
        var client = await StartWithRewardAsync("summon-api-1", Worm);

        var body = await (await client.GetAsync("/api/v1/runs/current")).Content.ReadFromJsonAsync<JsonElement>();

        var reward = body.GetProperty("run").GetProperty("activeReward");
        Assert.Equal(Worm, reward.GetProperty("summonCardId").GetString());
        Assert.False(reward.GetProperty("summonCardClaimed").GetBoolean());
    }

    [Fact]
    public async Task Claiming_adds_the_card_to_the_deck()
    {
        var client = await StartWithRewardAsync("summon-api-2", Worm);

        var response = await client.PostAsync("/api/v1/runs/current/reward/claim-summon-card", null);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var run = (await Saves.TryLoadAsync("summon-api-2", CancellationToken.None))!;
        Assert.Equal(Worm, run.Deck[^1].Id);
        Assert.True(run.ActiveReward!.SummonCardClaimed);
        // 2 回は受け取れない。
        Assert.Equal(HttpStatusCode.Conflict,
            (await client.PostAsync("/api/v1/runs/current/reward/claim-summon-card", null)).StatusCode);
    }

    [Fact]
    public async Task Nothing_to_claim_without_a_drop()
    {
        var client = await StartWithRewardAsync("summon-api-3", null);

        Assert.Equal(HttpStatusCode.Conflict,
            (await client.PostAsync("/api/v1/runs/current/reward/claim-summon-card", null)).StatusCode);
    }

    [Fact]
    public async Task Reward_can_be_left_without_taking_the_summon_card()
    {
        var client = await StartWithRewardAsync("summon-api-4", Worm);

        (await client.PostAsJsonAsync("/api/v1/runs/current/reward/proceed", new { elapsedSeconds = 0 }))
            .EnsureSuccessStatusCode();

        var run = (await Saves.TryLoadAsync("summon-api-4", CancellationToken.None))!;
        Assert.Null(run.ActiveReward);
        Assert.DoesNotContain(run.Deck, card => card.Id == Worm);
    }

    [Fact]
    public async Task Catalog_gives_the_pieces_that_build_the_same_text_as_the_server()
    {
        var client = _factory.CreateClient();

        var body = await (await client.GetAsync("/api/v1/catalog/summon-cards")).Content.ReadFromJsonAsync<JsonElement>();

        var withRole = Catalog.Enemies.Values.Where(e => e.SummonRole is not null).ToArray();
        Assert.Equal(47, withRole.Length);
        foreach (var enemy in withRole)
        {
            var entry = body.GetProperty("sources").GetProperty(enemy.Id);
            Assert.Equal(enemy.SummonRole, entry.GetProperty("role").GetString());
            Assert.Contains($"({{hp}}/{enemy.Hp})", entry.GetProperty("descriptionTemplate").GetString());
        }
        var source = body.GetProperty("sources").GetProperty("jaw_worm");
        Assert.Equal("ジョウ・ワーム", source.GetProperty("name").GetString());
        int maxHp = Catalog.Enemies["jaw_worm"].Hp;
        Assert.Equal(maxHp, source.GetProperty("hp").GetInt32());
        Assert.True(source.GetProperty("isEnemy").GetBoolean());
        Assert.False(body.GetProperty("sources").GetProperty("wisp").GetProperty("isEnemy").GetBoolean());

        // 画面と同じ組み立て: ひな形の {hp} に今の HP を入れ、追加効果の文を改行で足す。
        foreach (var id in new[] { "summon.jaw_worm.r2.c1.h30.own_strength_1+own_draw_1", "summon.jaw_worm.r1.c1.hf" })
        {
            Assert.True(RoguelikeCardGame.Core.Summons.SummonCardId.TryParse(id, out var spec));
            string built = source.GetProperty("descriptionTemplate").GetString()!
                .Replace("{hp}", (spec.CurrentHp ?? maxHp).ToString());
            foreach (var bonusId in spec.BonusIds)
                built += "\n" + body.GetProperty("bonuses").GetProperty(bonusId).GetString();
            Assert.True(Catalog.TryGetCard(id, out var card));
            Assert.Equal(CardTextFormatter.Format(card, false), built);
        }
        Assert.Equal(Catalog.Summons.Bonuses.Length, body.GetProperty("bonuses").EnumerateObject().Count());
    }

    [Fact]
    public async Task Catalog_tells_the_tier_and_the_base_cost_so_the_drop_reveal_knows_what_was_lucky()
    {
        var client = _factory.CreateClient();

        var body = await (await client.GetAsync("/api/v1/catalog/summon-cards")).Content.ReadFromJsonAsync<JsonElement>();

        foreach (var id in new[] { "jaw_worm", "bandit" })
        {
            var source = body.GetProperty("sources").GetProperty(id);
            Assert.Equal("Normal", source.GetProperty("tier").GetString());
            Assert.Equal(1.33, source.GetProperty("baseCost").GetDouble());
        }
        var boss = body.GetProperty("sources").GetProperty("slime_king");
        Assert.Equal("Boss", boss.GetProperty("tier").GetString());
        Assert.Equal(Catalog.Summons.BaseCostByTier[RoguelikeCardGame.Core.Battle.Definitions.EnemyTier.Boss], boss.GetProperty("baseCost").GetInt32());
        // 敵ではない召喚キャラには段階が無い。
        Assert.Equal(JsonValueKind.Null, body.GetProperty("sources").GetProperty("wisp").GetProperty("tier").ValueKind);
    }

    [Fact]
    public async Task Catalog_tells_what_the_lottery_allows_so_a_fake_out_reveal_only_shows_possible_results()
    {
        var client = _factory.CreateClient();

        var body = await (await client.GetAsync("/api/v1/catalog/summon-cards")).Content.ReadFromJsonAsync<JsonElement>();

        // その敵が落とせる一番低いレアリティ（ボスはエピック以上）。
        var config = Catalog.Summons;
        var boss = body.GetProperty("sources").GetProperty("slime_king");
        Assert.Equal((int)config.MinRarityByTier[RoguelikeCardGame.Core.Battle.Definitions.EnemyTier.Boss], boss.GetProperty("minRarity").GetInt32());
        Assert.Equal(1, body.GetProperty("sources").GetProperty("wisp").GetProperty("minRarity").GetInt32());
        // レアリティごとの追加効果の最大数と、追加効果ごとの最低レアリティ。
        foreach (var (rarity, range) in config.BonusCountByRarity)
            Assert.Equal(range.Max, body.GetProperty("maxBonusCountByRarity").GetProperty(((int)rarity).ToString()).GetInt32());
        foreach (var bonus in config.Bonuses)
            Assert.Equal((int)bonus.MinRarity, body.GetProperty("bonusMinRarity").GetProperty(bonus.Id).GetInt32());
    }
}
