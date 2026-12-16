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
