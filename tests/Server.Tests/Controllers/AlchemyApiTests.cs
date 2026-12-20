using System.Linq;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public class AlchemyApiTests(TempDataFactory factory) : IClassFixture<TempDataFactory>
{
    private const string Battle = "/api/v1/runs/current/battle";

    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
    };

    [Fact]
    public async Task Trial_character_can_start_mix_and_use_a_potion()
    {
        factory.ResetData();
        const string account = "arle-trial";
        var client = factory.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, account);
        BattleTestHelpers.WithAccount(client, account);
        var chars = await client.GetFromJsonAsync<JsonElement>("/api/v1/catalog/characters");
        Assert.True(chars.GetProperty(Alchemy.Character).GetProperty("playable").GetBoolean());
        var potions = await client.GetFromJsonAsync<JsonElement>("/api/v1/catalog/potions");
        Assert.Equal(10, potions.EnumerateObject().Count(p => p.Name.StartsWith("arle_")));
        Assert.Contains("vigor", potions.GetProperty(Alchemy.Star).GetProperty("description").GetString());
        var catalog = factory.Services.GetRequiredService<DataCatalog>();
        Assert.DoesNotContain(catalog.Potions.Keys, Alchemy.Medicines.ContainsKey);
        await BattleTestHelpers.StartRunAndMoveToEnemyAsync(client, factory.Services, account, [Alchemy.Character]);
        var repo = factory.Services.GetRequiredService<IBestiaryRepository>();
        await repo.SaveAsync(account, BestiaryState.Empty with
        {
            DiscoveredPotionIds = ["block_potion", "spark_candy"],
        }, CancellationToken.None);
        var start = await client.PostAsync(Battle + "/start", null);
        start.EnsureSuccessStatusCode();
        var state = (await start.Content.ReadFromJsonAsync<BattleActionResponseDto>(JsonOpts))!.State;
        Assert.True(Assert.Single(state.Backpack.Items).Brewed);
        var sessions = factory.Services.GetRequiredService<BattleSessionStore>();
        Assert.True(sessions.TryGet(account, out var session));
        var p = session.State.Participants[0];
        Assert.Equal("block_potion", Assert.Single(p.AlchemyPool));
        var bag = BackpackState.FromItems([Alchemy.Dawn, Alchemy.Dawn], catalog);
        sessions.Set(account, session with
        {
            State = BattleParticipantAccess.Replace(session.State, p with { Backpack = bag }),
        });
        var preview = (await client.GetFromJsonAsync<BattleStateDto>(Battle, JsonOpts))!.Backpack;
        Assert.True(preview.CanDrawPotions);
        Assert.True(preview.Recipes![1][2].Draw);
        var command = new { action = "mix", itemId = 1, secondItemId = 2, commandId = "trial-mix" };
        var result = await client.PostAsJsonAsync(Battle + "/backpack", command);
        result.EnsureSuccessStatusCode();
        var mixed = (await result.Content.ReadFromJsonAsync<BattleActionResponseDto>(JsonOpts))!.State;
        Assert.Equal(state.ActionRevision + 1, mixed.ActionRevision);
        Assert.Equal(state.Energy, mixed.Energy);
        Assert.Empty(mixed.Backpack.Recipes!);
        Assert.All(mixed.Backpack.Items, item =>
        {
            Assert.True(item.Brewed);
            Assert.Equal("block_potion", item.DefinitionId);
        });
        (await client.PostAsJsonAsync(Battle + "/backpack", command)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(Battle + "/backpack",
            new { action = "mix", itemId = 1, secondItemId = 1, commandId = "trial-mix" })).StatusCode);
        var use = await client.PostAsJsonAsync(Battle + "/use-potion",
            new { itemId = 1, potionId = "block_potion", targetAllyIndex = 0 });
        use.EnsureSuccessStatusCode();
        var used = (await use.Content.ReadFromJsonAsync<BattleActionResponseDto>(JsonOpts))!.State;
        Assert.Equal(mixed.Energy + 1, used.Energy);
        Assert.Single(used.Backpack.Items);
    }
}
