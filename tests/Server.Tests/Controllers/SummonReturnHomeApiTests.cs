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
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Server.Abstractions;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>層をクリアした所で帰る（途中帰還）と、持ち帰ったサモンカードのコレクション。</summary>
public sealed class SummonReturnHomeApiTests : IClassFixture<TempDataFactory>
{
    private const string HurtWorm = "summon.jaw_worm.r2.c1.h7.own_strength_1";
    private const string FullWorm = "summon.jaw_worm.r2.c1.hf.own_strength_1";

    private readonly TempDataFactory _factory;
    public SummonReturnHomeApiTests(TempDataFactory factory) => _factory = factory;

    private ISaveRepository Saves => _factory.Services.GetRequiredService<ISaveRepository>();

    /// <summary>サモンカードを 2 枚持ち、報酬画面（ボスの物かどうかは引数）が出ているラン。</summary>
    private async Task<HttpClient> StartWithRewardAsync(string accountId, bool bossReward)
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
            IsBossReward: bossReward);
        await Saves.SaveAsync(accountId, run with
        {
            ActiveReward = reward,
            Deck = run.Deck.Add(new CardInstance(HurtWorm)).Add(new CardInstance(HurtWorm)),
        }, CancellationToken.None);
        return client;
    }

    private static async Task<string[]> CollectionAsync(HttpClient client)
    {
        var body = await (await client.GetAsync("/api/v1/bestiary")).Content.ReadFromJsonAsync<JsonElement>();
        return body.GetProperty("summonCollection").EnumerateArray().Select(e => e.GetString()!).ToArray();
    }

    [Fact]
    public async Task Returning_home_after_a_boss_ends_the_run_and_keeps_the_summon_cards()
    {
        var client = await StartWithRewardAsync("return-home-1", bossReward: true);

        var response = await client.PostAsJsonAsync("/api/v1/runs/current/return-home", new { elapsedSeconds = 0 });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var result = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Returned", result.GetProperty("outcome").GetString());
        // 同じ物も 1 枚ずつ。HP は満タンに戻る。
        Assert.Equal(new[] { FullWorm, FullWorm },
            result.GetProperty("broughtBackSummonCardIds").EnumerateArray().Select(e => e.GetString()).ToArray());
        Assert.Equal(new[] { FullWorm, FullWorm }, await CollectionAsync(client));
        Assert.Null(await Saves.TryLoadAsync("return-home-1", CancellationToken.None));
    }

    [Fact]
    public async Task Cannot_return_home_in_the_middle_of_an_act()
    {
        var client = await StartWithRewardAsync("return-home-2", bossReward: false);

        var response = await client.PostAsJsonAsync("/api/v1/runs/current/return-home", new { elapsedSeconds = 0 });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.NotNull(await Saves.TryLoadAsync("return-home-2", CancellationToken.None));
    }

    [Fact]
    public async Task Giving_up_brings_nothing_home()
    {
        var client = await StartWithRewardAsync("return-home-3", bossReward: true);

        (await client.PostAsJsonAsync("/api/v1/runs/current/abandon", new { elapsedSeconds = 0 }))
            .EnsureSuccessStatusCode();

        Assert.Empty(await CollectionAsync(client));
    }
}
