using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public class RewardEndpointsTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _factory;
    public RewardEndpointsTests(TempDataFactory f) => _factory = f;

    // Shared setup helper: creates account, starts run, moves to Enemy, wins battle => ActiveReward ready.
    private async Task<System.Net.Http.HttpClient> ClientWithActiveRewardAsync(string accountId)
    {
        _factory.ResetData();
        var client = _factory.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, accountId);
        BattleTestHelpers.WithAccount(client, accountId);
        await BattleTestHelpers.StartRunAndMoveToEnemyAsync(
            client, _factory.Services, accountId);
        var win = await client.PostAsJsonAsync("/api/v1/runs/current/battle/win", new { elapsedSeconds = 0 });
        win.EnsureSuccessStatusCode();
        return client;
    }

    private static async Task<JsonDocument> GetSnapshotAsync(System.Net.Http.HttpClient client)
    {
        var r = await client.GetAsync("/api/v1/runs/current");
        return JsonDocument.Parse(await r.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task RewardGold_Claims()
    {
        var client = await ClientWithActiveRewardAsync("alice");
        var before = await GetSnapshotAsync(client);
        int beforeGold = before.RootElement.GetProperty("run").GetProperty("gold").GetInt32();
        int rewardGold = before.RootElement.GetProperty("run").GetProperty("activeReward").GetProperty("gold").GetInt32();

        var res = await client.PostAsync("/api/v1/runs/current/reward/gold", null);
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);

        var after = await GetSnapshotAsync(client);
        Assert.Equal(beforeGold + rewardGold, after.RootElement.GetProperty("run").GetProperty("gold").GetInt32());
        Assert.True(after.RootElement.GetProperty("run").GetProperty("activeReward").GetProperty("goldClaimed").GetBoolean());
    }

    [Fact]
    public async Task RewardGold_Twice_Returns409()
    {
        var client = await ClientWithActiveRewardAsync("bob");
        (await client.PostAsync("/api/v1/runs/current/reward/gold", null)).EnsureSuccessStatusCode();
        var res = await client.PostAsync("/api/v1/runs/current/reward/gold", null);
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task RewardPotion_WithEmptySlot_Claims_OrSkipsIfNoPotion()
    {
        var client = await ClientWithActiveRewardAsync("carol");
        var snap = await GetSnapshotAsync(client);
        var potionIdEl = snap.RootElement.GetProperty("run").GetProperty("activeReward").GetProperty("potionId");
        if (potionIdEl.ValueKind == JsonValueKind.Null)
        {
            // No potion drop — endpoint should 409 (no potion to claim).
            var res = await client.PostAsync("/api/v1/runs/current/reward/potion", null);
            Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
            return;
        }
        var ok = await client.PostAsync("/api/v1/runs/current/reward/potion", null);
        Assert.Equal(HttpStatusCode.NoContent, ok.StatusCode);
        var after = await GetSnapshotAsync(client);
        Assert.True(after.RootElement.GetProperty("run").GetProperty("activeReward").GetProperty("potionClaimed").GetBoolean());
    }

    [Fact]
    public async Task RewardCard_Skip_MarksSkipped()
    {
        var client = await ClientWithActiveRewardAsync("dave");
        var res = await client.PostAsJsonAsync("/api/v1/runs/current/reward/card", new { skip = true });
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var after = await GetSnapshotAsync(client);
        Assert.Equal("Skipped", after.RootElement.GetProperty("run").GetProperty("activeReward").GetProperty("cardStatus").GetString());
    }

    [Fact]
    public async Task RewardCard_Pick_AddsToDeck_AndBlocksRepeat()
    {
        var client = await ClientWithActiveRewardAsync("eve");
        var snap = await GetSnapshotAsync(client);
        string choice = snap.RootElement.GetProperty("run").GetProperty("activeReward")
            .GetProperty("cardChoices")[0].GetString()!;
        var deckBefore = new System.Collections.Generic.List<string>();
        foreach (var c in snap.RootElement.GetProperty("run").GetProperty("deck").EnumerateArray()) deckBefore.Add(c.GetProperty("id").GetString()!);

        var pick = await client.PostAsJsonAsync("/api/v1/runs/current/reward/card", new { cardId = choice });
        Assert.Equal(HttpStatusCode.NoContent, pick.StatusCode);

        var after = await GetSnapshotAsync(client);
        var deckAfter = new System.Collections.Generic.List<string>();
        foreach (var c in after.RootElement.GetProperty("run").GetProperty("deck").EnumerateArray()) deckAfter.Add(c.GetProperty("id").GetString()!);
        Assert.Equal(deckBefore.Count + 1, deckAfter.Count);
        Assert.Contains(choice, deckAfter);

        // Repeat blocked (card already resolved).
        var second = await client.PostAsJsonAsync("/api/v1/runs/current/reward/card", new { cardId = choice });
        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
    }

    [Fact]
    public async Task RewardCard_BothCardIdAndSkip_Returns400()
    {
        var client = await ClientWithActiveRewardAsync("frank");
        var res = await client.PostAsJsonAsync("/api/v1/runs/current/reward/card",
            new { cardId = "reward_common_01", skip = true });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task RewardCard_NeitherCardIdNorSkip_Returns400()
    {
        var client = await ClientWithActiveRewardAsync("grace");
        var res = await client.PostAsJsonAsync("/api/v1/runs/current/reward/card", new { });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task RewardCard_UnknownCardId_Returns400()
    {
        var client = await ClientWithActiveRewardAsync("henry");
        var res = await client.PostAsJsonAsync("/api/v1/runs/current/reward/card",
            new { cardId = "reward_common_99_nonexistent" });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task RewardProceed_IncompleteRewards_StillSucceeds()
    {
        // Phase 5 UX: Proceed always succeeds so the player can dismiss the popup
        // without being forced to claim gold/potion/card first.
        var client = await ClientWithActiveRewardAsync("ivan");
        var res = await client.PostAsJsonAsync("/api/v1/runs/current/reward/proceed", new { elapsedSeconds = 0 });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        // Response body is the updated snapshot with activeReward cleared.
        var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        Assert.Equal(JsonValueKind.Null, doc.RootElement.GetProperty("run").GetProperty("activeReward").ValueKind);

        var after = await GetSnapshotAsync(client);
        Assert.Equal(JsonValueKind.Null, after.RootElement.GetProperty("run").GetProperty("activeReward").ValueKind);
    }

    [Fact]
    public async Task RewardProceed_AllDone_ClearsReward_AndAllowsNextMove()
    {
        var client = await ClientWithActiveRewardAsync("jane");
        // Claim gold
        (await client.PostAsync("/api/v1/runs/current/reward/gold", null)).EnsureSuccessStatusCode();
        // Claim potion if present
        var snap = await GetSnapshotAsync(client);
        var potionEl = snap.RootElement.GetProperty("run").GetProperty("activeReward").GetProperty("potionId");
        if (potionEl.ValueKind != JsonValueKind.Null)
        {
            (await client.PostAsync("/api/v1/runs/current/reward/potion", null)).EnsureSuccessStatusCode();
                    await BattleTestHelpers.CloseRewardItemAsync(client);
        }
        // Skip card
        (await client.PostAsJsonAsync("/api/v1/runs/current/reward/card", new { skip = true })).EnsureSuccessStatusCode();

        var proceed = await client.PostAsJsonAsync("/api/v1/runs/current/reward/proceed", new { elapsedSeconds = 1 });
        Assert.Equal(HttpStatusCode.OK, proceed.StatusCode);

        var after = await GetSnapshotAsync(client);
        Assert.Equal(JsonValueKind.Null, after.RootElement.GetProperty("run").GetProperty("activeReward").ValueKind);
    }

    [Fact]
    public async Task PostClaimRelic_NoActiveReward_Returns409()
    {
        _factory.ResetData();
        var client = _factory.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, "claim-relic-empty");
        BattleTestHelpers.WithAccount(client, "claim-relic-empty");
        (await client.PostAsync("/api/v1/runs/new", null)).EnsureSuccessStatusCode();

        var res = await client.PostAsync("/api/v1/runs/current/reward/claim-relic", null);
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task PostClaimRelic_NoRelicOnReward_Returns409()
    {
        // Enemy battle reward never has a relic (RelicId == null).
        var client = await ClientWithActiveRewardAsync("claim-relic-no-relic");
        var res = await client.PostAsync("/api/v1/runs/current/reward/claim-relic", null);
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task PostClaimRelic_WithActiveRewardRelic_Returns204AndAddsToInventory()
    {
        // Inject a reward with RelicId via ISaveRepository (Treasure tile unreachable in seed 58).
        var client = await ClientWithActiveRewardAsync("claim-relic-success");

        var repo = _factory.Services.GetRequiredService<RoguelikeCardGame.Server.Abstractions.ISaveRepository>();
        var s = (await repo.TryLoadAsync("claim-relic-success", System.Threading.CancellationToken.None))!;
        Assert.NotNull(s.ActiveReward);
        var rewardWithRelic = s.ActiveReward! with { RelicId = "extra_max_hp", RelicClaimed = false };
        await repo.SaveAsync("claim-relic-success", s with { ActiveReward = rewardWithRelic }, System.Threading.CancellationToken.None);

        int beforeMaxHp = s.MaxHp;
        int beforeCurrentHp = s.CurrentHp;

        var res = await client.PostAsync("/api/v1/runs/current/reward/claim-relic", null);
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);

        var after = (await repo.TryLoadAsync("claim-relic-success", System.Threading.CancellationToken.None))!;
        Assert.Contains("extra_max_hp", after.Relics);
        Assert.True(after.ActiveReward!.RelicClaimed);
        // OnPickupの最大HP増加は、最大値と現在値の両方へ即時反映する。
        Assert.Equal(beforeMaxHp + 7, after.MaxHp);
        Assert.Equal(beforeCurrentHp + 7, after.CurrentHp);
    }
}
