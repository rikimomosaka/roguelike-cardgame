using System.Linq;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Tests.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public class GuardianTrialApiTests(TempDataFactory factory) : IClassFixture<TempDataFactory>
{
    [Fact]
    public async Task Sylvie_auto_replays_defense_then_only_the_two_missing_points()
    {
        const string account = "sylvie-auto";
        const string battle = "/api/v1/runs/current/battle";
        factory.ResetData();
        using var client = factory.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, account);
        BattleTestHelpers.WithAccount(client, account);
        await BattleTestHelpers.StartRunAndMoveToEnemyAsync(client, factory.Services, account, ["guardian_sylvie"]);
        (await client.PostAsync(battle + "/start", null)).EnsureSuccessStatusCode();
        var store = factory.Services.GetRequiredService<BattleSessionStore>();
        Assert.True(store.TryGet(account, out var session));
        var owner = session.State.Participants[0] with
        {
            Hand = [new BattleCardInstance("def", "universal_basic_defense", false, null)],
            ComboGauge = 10,
        };
        var s = BattleParticipantAccess.Replace(session.State, owner);
        var hit = new PlannedCardEffect(new CardEffect("attack", EffectScope.Single, EffectSide.Enemy, s.Allies[0].DefensePower + 2),
            CombatSource.Unattributed);
        store.Set(account, session with
        {
            State = s with { Enemies = [.. s.Enemies.Select((e, i) => e with { PlannedEffects = i == 0 ? [hit, hit] : [] })] },
        });
        var response = await client.PostAsJsonAsync(battle + "/auto-play",
            new { participantId = owner.ParticipantId, commandId = "auto-guard" });
        response.EnsureSuccessStatusCode();
        var result = await response.Content.ReadFromJsonAsync<JsonElement>();
        var actions = result.GetProperty("autoEntries");
        Assert.Equal(["playCard", "useCharacterSkill", "useCharacterSkill", "ready"],
            actions.EnumerateArray().Select(e => e.GetProperty("kind").GetString()));
        foreach (var index in new[] { 1, 2 })
            Assert.Equal("tactical", actions[index].GetProperty("ability").GetProperty("definitionId").GetString());
        Assert.Equal(8, actions[2].GetProperty("stateAfter").GetProperty("comboGauge").GetInt32());
        Assert.Equal(2, result.GetProperty("steps").EnumerateArray().Count(step =>
            step.GetProperty("event").TryGetProperty("blockImpact", out var impact)
            && impact.ValueKind == JsonValueKind.Object && impact.GetProperty("kind").GetString() == "JustGuard"));
    }

    [Theory]
    [InlineData("guardian_sylvie", "ジャストガード", false)]
    [InlineData("guardian_baldo", "HPにダメージを受けた時", true)]
    public async Task Trial_guardians_can_start_a_battle(string id, string trigger, bool baldo)
    {
        factory.ResetData();
        using var client = factory.CreateClient();
        string account = baldo ? "baldo-trial" : "sylvie-trial";
        await BattleTestHelpers.EnsureAccountAsync(client, account);
        BattleTestHelpers.WithAccount(client, account);
        var chars = await client.GetFromJsonAsync<JsonElement>("/api/v1/catalog/characters");
        var entry = chars.GetProperty(id);
        Assert.True(entry.GetProperty("playable").GetBoolean());
        Assert.True(chars.GetProperty("guardian_mireille").GetProperty("playable").GetBoolean());
        Assert.Contains(trigger, entry.GetProperty("traitEffects").GetString());
        Assert.Equal(10, entry.GetProperty("deck").GetArrayLength());
        var skills = entry.GetProperty("skills");
        Assert.False(skills[0].GetProperty("requiresBlock").GetBoolean());
        Assert.Contains(baldo ? "自身の攻勢の数" : "自身に[S:mikiri][N:6]を付与。", skills[1].GetProperty("description").GetString());

        if (!baldo)
        {
            Assert.Contains("消費しない", entry.GetProperty("traitEffects").GetString());
            Assert.Equal(1, skills[0].GetProperty("comboGaugeCost").GetInt32());
            Assert.Equal(0, skills[0].GetProperty("usesPerTurn").GetInt32());
            Assert.Equal(6, skills[1].GetProperty("comboGaugeCost").GetInt32());
            Assert.Equal(1, skills[1].GetProperty("usesPerTurn").GetInt32());
        }

        await BattleTestHelpers.StartRunAndMoveToEnemyAsync(client, factory.Services, account, [id]);
        var start = await client.PostAsync("/api/v1/runs/current/battle/start", null);
        start.EnsureSuccessStatusCode();
        var result = await start.Content.ReadFromJsonAsync<JsonElement>();
        var state = result.GetProperty("state");
        Assert.Equal(id, state.GetProperty("participants")[0].GetProperty("characterId").GetString());
        Assert.Equal(5, state.GetProperty("hand").GetArrayLength());
    }
}
