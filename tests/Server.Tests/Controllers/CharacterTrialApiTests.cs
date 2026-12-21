using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Tasks;
using RoguelikeCardGame.Server.Tests.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public class CharacterTrialApiTests(TempDataFactory factory) : IClassFixture<TempDataFactory>
{
    [Theory]
    [InlineData("tactician_yuno", "次の一手", "策を巡らす", "二重の備え", 2, 6)]
    [InlineData("tactician_theo", "喝采の輪", "空中継ぎ", "大車輪", 3, 5)]
    [InlineData("enhancer_lilith", "魂の分け前", "惑いの吐息", "魂の簒奪", 3, 5)]
    public async Task Trial_characters_have_a_playable_deck_and_projected_restrictions(
        string id, string trait, string tactical, string ultimate, int cost, int draw)
    {
        factory.ResetData();
        using var client = factory.CreateClient();
        string account = id.Split('_')[1] + "-trial";
        await BattleTestHelpers.EnsureAccountAsync(client, account);
        BattleTestHelpers.WithAccount(client, account);
        var chars = await client.GetFromJsonAsync<JsonElement>("/api/v1/catalog/characters");
        var entry = chars.GetProperty(id);
        Assert.True(entry.GetProperty("playable").GetBoolean());
        Assert.False(chars.GetProperty("enhancer_lyra").GetProperty("playable").GetBoolean());
        Assert.Equal(trait, entry.GetProperty("traitName").GetString());
        Assert.Equal(10, entry.GetProperty("deck").GetArrayLength());
        var skills = entry.GetProperty("skills");
        Assert.Equal(tactical, skills[0].GetProperty("name").GetString());
        Assert.Equal(ultimate, skills[1].GetProperty("name").GetString());
        Assert.Equal(cost, skills[0].GetProperty("comboGaugeCost").GetInt32());
        Assert.Equal(7, skills[1].GetProperty("comboGaugeCost").GetInt32());
        foreach (var skill in skills.EnumerateArray())
        {
            Assert.Equal(1, skill.GetProperty("usesPerTurn").GetInt32());
            Assert.NotEmpty(skill.GetProperty("description").GetString()!);
        }

        await BattleTestHelpers.StartRunAndMoveToEnemyAsync(client, factory.Services, account, [id]);
        var start = await client.PostAsync("/api/v1/runs/current/battle/start", null);
        start.EnsureSuccessStatusCode();
        var result = await start.Content.ReadFromJsonAsync<JsonElement>();
        var state = result.GetProperty("state");
        Assert.Equal(id, state.GetProperty("participants")[0].GetProperty("characterId").GetString());
        Assert.Equal(draw, state.GetProperty("hand").GetArrayLength());
        var reason = state.GetProperty("skillRestrictions").GetProperty("ultimate").GetString();
        Assert.NotEmpty(reason!);
        Assert.Equal(reason, state.GetProperty("participants")[0].GetProperty("skillRestrictions")
            .GetProperty("ultimate").GetString());
    }
}
