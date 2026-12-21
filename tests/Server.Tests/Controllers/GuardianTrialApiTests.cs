using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Tasks;
using RoguelikeCardGame.Server.Tests.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public class GuardianTrialApiTests(TempDataFactory factory) : IClassFixture<TempDataFactory>
{
    [Theory]
    [InlineData("guardian_sylvie", "完全防御", false)]
    [InlineData("guardian_baldo", "HPが減るたび", true)]
    public async Task Trial_guardians_can_start_a_battle(string id, string trigger, bool needsBlock)
    {
        factory.ResetData();
        using var client = factory.CreateClient();
        string account = needsBlock ? "baldo-trial" : "sylvie-trial";
        await BattleTestHelpers.EnsureAccountAsync(client, account);
        BattleTestHelpers.WithAccount(client, account);
        var chars = await client.GetFromJsonAsync<JsonElement>("/api/v1/catalog/characters");
        var entry = chars.GetProperty(id);
        Assert.True(entry.GetProperty("playable").GetBoolean());
        Assert.False(chars.GetProperty("guardian_mireille").GetProperty("playable").GetBoolean());
        Assert.Contains(trigger, entry.GetProperty("traitEffects").GetString());
        Assert.Equal(10, entry.GetProperty("deck").GetArrayLength());
        var skills = entry.GetProperty("skills");
        Assert.Equal(needsBlock, skills[0].GetProperty("requiresBlock").GetBoolean());
        Assert.Contains(needsBlock ? "失ったHP" : "最大[N:14]", skills[1].GetProperty("description").GetString());

        await BattleTestHelpers.StartRunAndMoveToEnemyAsync(client, factory.Services, account, [id]);
        var start = await client.PostAsync("/api/v1/runs/current/battle/start", null);
        start.EnsureSuccessStatusCode();
        var result = await start.Content.ReadFromJsonAsync<JsonElement>();
        var state = result.GetProperty("state");
        Assert.Equal(id, state.GetProperty("participants")[0].GetProperty("characterId").GetString());
        Assert.Equal(5, state.GetProperty("hand").GetArrayLength());
    }
}
