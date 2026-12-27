using System.Collections.Immutable;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public class PotionDiscardTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _factory;
    public PotionDiscardTests(TempDataFactory f) => _factory = f;

    private async Task<HttpClient> StartRunAsync(string accountId)
    {
        _factory.ResetData();
        var client = _factory.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, accountId);
        BattleTestHelpers.WithAccount(client, accountId);
        (await client.PostAsync("/api/v1/runs/new", content: null)).EnsureSuccessStatusCode();
        return client;
    }

    private async Task OverwritePotionsAsync(string accountId, ImmutableArray<string> potions)
    {
        var repo = _factory.Services.GetRequiredService<ISaveRepository>();
        var s = await repo.TryLoadAsync(accountId, CancellationToken.None);
        Assert.NotNull(s);
        await repo.SaveAsync(accountId, s! with { Backpack = Core.BackpackState.FromItems(potions) }, CancellationToken.None);
    }

    [Fact]
    public async Task UnknownItem_ReturnsConflict()
    {
        var client = await StartRunAsync("alice");
        await OverwritePotionsAsync("alice", ["health_potion"]);
        var res = await client.PostAsJsonAsync(Path, new { action = "move", itemId = 99 });
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    private const string Path = "/api/v1/runs/current/backpack";

    [Fact]
    public async Task BulkRewardAutoStoresAndCommitsOnlyOnce()
    {
        using var client = await StartRunAsync("bulk-fit");
        var repo = _factory.Services.GetRequiredService<ISaveRepository>();
        var run = (await repo.TryLoadAsync("bulk-fit", default))! with
        {
            ActiveReward = new(0, true, "fire_potion", false, [], Core.Rewards.CardRewardStatus.Claimed),
        };
        await repo.SaveAsync("bulk-fit", run, default);
        const string claim = "/api/v1/runs/current/reward/potion?autoOnly=true";
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync(claim, null)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync(claim, null)).StatusCode);
        var after = (await repo.TryLoadAsync("bulk-fit", default))!;
        Assert.True(after.ActiveReward!.PotionClaimed);
        Assert.False(after.Backpack.NeedsSorting);
        Assert.Equal(new Core.PackPosition(0, 0), Assert.Single(after.Backpack.Items).Position);
        Assert.Contains("fire_potion", after.AcquiredPotionIds);
    }

    [Fact]
    public async Task BulkRewardSkipsUnplaceableBottleButIndividualClaimStillAllowsSorting()
    {
        using var client = await StartRunAsync("bulk");
        var repo = _factory.Services.GetRequiredService<ISaveRepository>();
        var run = (await repo.TryLoadAsync("bulk", default))! with
        {
            Backpack = Core.BackpackState.FromItems(["health_potion", "health_potion", "health_potion"]),
            ActiveReward = new(200, false, "fire_potion", false, [], Core.Rewards.CardRewardStatus.Claimed),
        };
        await repo.SaveAsync("bulk", run, default);
        const string reward = "/api/v1/runs/current/reward/";
        (await client.PostAsync(reward + "gold", null)).EnsureSuccessStatusCode();
        var skip = await client.PostAsync(reward + "potion?autoOnly=true", null);
        Assert.True((await skip.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("skipped").GetBoolean());
        var after = (await repo.TryLoadAsync("bulk", default))!;
        Assert.Equal(run.Gold + 200, after.Gold);
        Assert.False(after.ActiveReward!.PotionClaimed);
        Assert.False(after.Backpack.NeedsSorting);
        Assert.Equal(4, after.Backpack.NextId);
        Assert.Empty(after.AcquiredPotionIds);

        (await client.PostAsync(reward + "potion", null)).EnsureSuccessStatusCode();
        Assert.Null((await repo.TryLoadAsync("bulk", default))!.Backpack.Get(4).Position);
        (await client.PostAsJsonAsync(Path, new { action = "close", confirmed = new[] { 4 } })).EnsureSuccessStatusCode();
        var closed = (await repo.TryLoadAsync("bulk", default))!;
        Assert.False(closed.ActiveReward!.PotionClaimed);
        Assert.False(closed.Backpack.NeedsSorting);
        (await client.PostAsJsonAsync(reward + "proceed", new { elapsedSeconds = 0 })).EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task MerchantChecksShapeAndConfirmationBeforeCharging()
    {
        using var client = await StartRunAsync("shop");
        var repo = _factory.Services.GetRequiredService<ISaveRepository>();
        var run = (await repo.TryLoadAsync("shop", default))! with
        {
            Backpack = Core.BackpackState.FromItems(["health_potion", "health_potion", "health_potion"]),
            ActiveMerchant = new([], [], [new("potion", "ward_token", 430, false),
                new("potion", "fire_potion", 520, false)], false, 500),
            Gold = 1000,
        };
        await repo.SaveAsync("shop", run, default);
        const string buy = "/api/v1/merchant/buy";
        (await client.PostAsJsonAsync(buy, new { kind = "potion", id = "ward_token" })).EnsureSuccessStatusCode();
        var refused = await client.PostAsJsonAsync(buy, new { kind = "potion", id = "fire_potion" });
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        var problem = await refused.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("バックパックがいっぱいですが購入しますか？", problem.GetProperty("title").GetString());
        var after = (await repo.TryLoadAsync("shop", default))!;
        Assert.False(after.Backpack.NeedsSorting);
        Assert.Equal(new Core.PackPosition(0, 2), after.Backpack.Get(4).Position);
        Assert.Contains("ward_token", after.AcquiredPotionIds);
        Assert.Equal(570, after.Gold);
        Assert.False(after.ActiveMerchant!.Potions[1].Sold);

        (await client.PostAsJsonAsync(buy, new { kind = "potion", id = "fire_potion", confirmFull = true })).EnsureSuccessStatusCode();
        var paid = (await repo.TryLoadAsync("shop", default))!;
        Assert.Null(paid.Backpack.Get(5).Position);
        Assert.Equal(Core.Receipt.Purchased, paid.Backpack.Get(5).Origin);
        Assert.True(paid.ActiveMerchant!.Potions[1].Sold);
        Assert.Equal(50, paid.Gold);
        (await client.PostAsJsonAsync(Path, new { action = "close", confirmed = new[] { 5 } })).EnsureSuccessStatusCode();
        var closed = (await repo.TryLoadAsync("shop", default))!;
        Assert.Equal(50, closed.Gold);
        Assert.True(closed.ActiveMerchant!.Potions[1].Sold);
        Assert.False(closed.Backpack.NeedsSorting);
    }

    [Fact]
    public async Task DiscardRequiresExactConfirmationAndSurvivesReload()
    {
        var client = await StartRunAsync("carol");
        await OverwritePotionsAsync("carol", ["health_potion", "health_potion"]);
        (await client.PostAsJsonAsync(Path, new { action = "move", itemId = 1 })).EnsureSuccessStatusCode();
        var wrong = await client.PostAsJsonAsync(Path, new { action = "close", confirmed = new[] { 2 } });
        Assert.Equal(HttpStatusCode.Conflict, wrong.StatusCode);
        (await client.PostAsJsonAsync(Path, new { action = "close", confirmed = new[] { 1 } })).EnsureSuccessStatusCode();
        var repo = _factory.Services.GetRequiredService<ISaveRepository>();
        var updated = await repo.TryLoadAsync("carol", CancellationToken.None);
        Assert.Equal(2, Assert.Single(updated!.Backpack.Items).Id);
    }

    [Fact]
    public async Task ActiveBattleBlocksAllRunEdits()
    {
        var (client, _) = await Fixtures.BattleControllerFixtures.SetupRunWithPotionAsync(_factory, potionId: "health_potion");
        foreach (var action in new[] { "use", "move", "close", "chooseCard" })
            Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(Path, new { action, itemId = 1 })).StatusCode);
    }

    [Fact]
    public async Task PotionUse_HealthPotion_HealsAndConsumesSlot()
    {
        var client = await StartRunAsync("erin");
        var repo = _factory.Services.GetRequiredService<ISaveRepository>();
        var state = await repo.TryLoadAsync("erin", CancellationToken.None);
        Assert.NotNull(state);
        await repo.SaveAsync("erin", state! with
        {
            CurrentHp = 40,
            Backpack = Core.BackpackState.FromItems(["health_potion", "", ""]),
        }, CancellationToken.None);

        var response = await client.PostAsJsonAsync(
            Path, new { action = "use", itemId = 1 });

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var updated = await repo.TryLoadAsync("erin", CancellationToken.None);
        Assert.NotNull(updated);
        Assert.Equal(55, updated!.CurrentHp);
        Assert.Empty(updated.Backpack.Items);
    }

    [Fact]
    public async Task PotionUse_BattleOnlyPotion_ReturnsConflictAndKeepsSlot()
    {
        var client = await StartRunAsync("frank");
        await OverwritePotionsAsync("frank", ImmutableArray.Create("fire_potion", "", ""));

        var response = await client.PostAsJsonAsync(
            Path, new { action = "use", itemId = 1 });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var repo = _factory.Services.GetRequiredService<ISaveRepository>();
        var updated = await repo.TryLoadAsync("frank", CancellationToken.None);
        Assert.NotNull(updated);
        Assert.Equal("fire_potion", updated!.Backpack.Get(1).DefinitionId);
    }

    [Fact]
    public async Task PotionUse_NewOutsideItem_RecordsAcquisition()
    {
        var client = await StartRunAsync("grace");
        var repo = _factory.Services.GetRequiredService<ISaveRepository>();
        var state = await repo.TryLoadAsync("grace", CancellationToken.None);
        Assert.NotNull(state);
        await repo.SaveAsync("grace", state! with
        {
            CurrentHp = 20,
            Backpack = Core.BackpackState.Empty.Receive("health_potion", "#/#", true, Core.Receipt.Merchant),
        }, CancellationToken.None);

        var response = await client.PostAsJsonAsync(
            Path, new { action = "use", itemId = 1 });

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var updated = await repo.TryLoadAsync("grace", CancellationToken.None);
        Assert.Equal(35, updated!.CurrentHp);
        Assert.Empty(updated.Backpack.Items);
        Assert.Contains("health_potion", updated.AcquiredPotionIds);
    }
}
