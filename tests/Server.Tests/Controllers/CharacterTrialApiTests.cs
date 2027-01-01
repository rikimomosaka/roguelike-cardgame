using System.Linq;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Tasks;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Server.Tests.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public class CharacterTrialApiTests(TempDataFactory factory) : IClassFixture<TempDataFactory>
{
    [Fact]
    public void Ceres_is_visible_but_unplayable_in_striker_only_builds()
    {
        var hero = RoguelikeCardGame.Core.Data.EmbeddedDataLoader.LoadCatalog().Characters["enhancer_ceres"];
        Assert.False(hero.Hidden);
        Assert.False(new RoguelikeCardGame.Server.Services.CharacterAvailability(["Striker"]).IsPlayable(hero));
    }

    [Theory]
    [InlineData("enhancer_ceres")]
    [InlineData("guardian_mireille")]
    [InlineData("enhancer_lyra")]
    public async Task Trial_character_can_claim_a_class_reward_after_victory(string id)
    {
        factory.ResetData();
        using var client = factory.CreateClient();
        string account = id.Split('_')[1] + "-reward";
        await BattleTestHelpers.EnsureAccountAsync(client, account);
        BattleTestHelpers.WithAccount(client, account);
        await BattleTestHelpers.StartRunAndMoveToEnemyAsync(client, factory.Services, account, [id]);
        (await client.PostAsJsonAsync("/api/v1/runs/current/battle/win", new { elapsedSeconds = 0 })).EnsureSuccessStatusCode();
        var before = await client.GetFromJsonAsync<JsonElement>("/api/v1/runs/current");
        var choices = before.GetProperty("run").GetProperty("activeReward").GetProperty("cardChoices");
        Assert.Equal(3, choices.GetArrayLength());
        var data = RoguelikeCardGame.Core.Data.EmbeddedDataLoader.LoadCatalog();
        foreach (var choice in choices.EnumerateArray())
            Assert.True(RoguelikeCardGame.Core.Data.CardPoolRules.IsClassRewardFor(
                data.Cards[choice.GetString()!], data.Characters[id]));
        var cardId = choices[0].GetString();
        (await client.PostAsJsonAsync("/api/v1/runs/current/reward/card", new { cardId })).EnsureSuccessStatusCode();
        var after = await client.GetFromJsonAsync<JsonElement>("/api/v1/runs/current");
        var deck = after.GetProperty("run").GetProperty("deck");
        Assert.Equal(11, deck.GetArrayLength());
        Assert.Equal(cardId, deck[10].GetProperty("id").GetString());
    }

    [Theory]
    [InlineData("tactician_yuno", "次の一手", "策を巡らす", "二重の備え", 2, 6)]
    [InlineData("guardian_baldo", "闘魂", "捨て身の構え", "不屈の連撃", 4, 5, 10)]
    [InlineData("tactician_theo", "喝采の輪", "空中継ぎ", "大車輪", 3, 6, 8)]
    [InlineData("guardian_mireille", "積層装甲", "守護配置", "鉄壁反攻", 3, 5, 6)]
    [InlineData("enhancer_lyra", "調和", "治癒の音色", "生命交響曲", 2, 5, 8)]
    [InlineData("enhancer_ceres", "暁の祝福", "救いの灯", "白百合の奇跡", 3, 5)]
    [InlineData("enhancer_lilith", "魂の分け前", "惑いの吐息", "魂の簒奪", 3, 5)]
    public async Task Trial_characters_have_a_playable_deck_and_projected_restrictions(
        string id, string trait, string tactical, string ultimate, int cost, int draw, int ultimateCost = 7)
    {
        factory.ResetData();
        using var client = factory.CreateClient();
        string account = id.Split('_')[1] + "-trial";
        await BattleTestHelpers.EnsureAccountAsync(client, account);
        BattleTestHelpers.WithAccount(client, account);
        var chars = await client.GetFromJsonAsync<JsonElement>("/api/v1/catalog/characters");
        var entry = chars.GetProperty(id);
        Assert.True(entry.GetProperty("playable").GetBoolean());
        Assert.Equal(trait, entry.GetProperty("traitName").GetString());
        Assert.Equal(10, entry.GetProperty("deck").GetArrayLength());
        var skills = entry.GetProperty("skills");
        Assert.Equal(tactical, skills[0].GetProperty("name").GetString());
        Assert.Equal(ultimate, skills[1].GetProperty("name").GetString());
        Assert.Equal(cost, skills[0].GetProperty("comboGaugeCost").GetInt32());
        Assert.Equal(ultimateCost, skills[1].GetProperty("comboGaugeCost").GetInt32());
        if (id == "enhancer_ceres")
        {
            var text = skills[1].GetProperty("description").GetString()!;
            Assert.Matches(@"(?s)\[S:healingLight\]\[N:1\].*\[N:9\].*\[S:regeneration\]\[N:3\]", text);
        }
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
        // 序盤の編成によっては、登場時からリリスが奪えるバフを持っている。
        var target = state.GetProperty("targetEnemyIndex");
        var statuses = state.GetProperty("enemies")[target.ValueKind == JsonValueKind.Null ? 0 : target.GetInt32()]
            .GetProperty("statuses");
        bool canSteal = id == "enhancer_lilith" && StatusDefinition.All.Any(status =>
            status.Kind == StatusKind.Buff && statuses.TryGetProperty(status.Id, out var value) && value.GetInt32() > 0);
        if (canSteal || id is "guardian_baldo" or "enhancer_ceres" or "guardian_mireille" or "enhancer_lyra")
        {
            Assert.Equal(JsonValueKind.Null, state.GetProperty("skillRestrictions").ValueKind);
            Assert.Equal(JsonValueKind.Null, state.GetProperty("participants")[0].GetProperty("skillRestrictions").ValueKind);
            return;
        }
        var reason = state.GetProperty("skillRestrictions").GetProperty("ultimate").GetString();
        Assert.NotEmpty(reason!);
        Assert.Equal(reason, state.GetProperty("participants")[0].GetProperty("skillRestrictions")
            .GetProperty("ultimate").GetString());
    }
}
