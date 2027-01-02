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
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Cards;
using Microsoft.AspNetCore.Hosting;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Tests.Fixtures;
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
    public async Task Auto_records_tactical_real_recipe_and_dose_on_a_safe_turn()
    {
        factory.ResetData();
        using var client = factory.CreateClient();
        const string account = "arle-auto-brew";
        await BattleTestHelpers.EnsureAccountAsync(client, account);
        BattleTestHelpers.WithAccount(client, account);
        await BattleTestHelpers.StartRunAndMoveToEnemyAsync(client, factory.Services, account, [Alchemy.Character]);
        (await client.PostAsync(Battle + "/start", null)).EnsureSuccessStatusCode();
        var store = factory.Services.GetRequiredService<BattleSessionStore>();
        Assert.True(store.TryGet(account, out var session));
        var s = session.State;
        var bag = s.Backpack.Receive(Alchemy.Medicines[Alchemy.Spark], Receipt.Stored, brewed: true)
            .Move(s.Backpack.NextId, new PackPosition(0, 0));
        var owner = s.Participants[0] with { Hand = [], ComboGauge = 2, Energy = 0, Backpack = bag };
        s = BattleParticipantAccess.Replace(s, owner);
        store.Set(account, session with
        {
            State = s with { Enemies = [.. s.Enemies.Select(e => e with { PlannedEffects = [] })] },
        });

        var response = await client.PostAsJsonAsync(Battle + "/auto-play",
            new { participantId = owner.ParticipantId, commandId = "auto-brew" });
        response.EnsureSuccessStatusCode();
        var entries = (await response.Content.ReadFromJsonAsync<BattleActionResponseDto>(JsonOpts))!.AutoEntries!;
        var skill = Assert.Single(entries, e => e.Kind == "useCharacterSkill");
        var mix = Assert.Single(entries, e => e.Kind == "backpack");
        var use = Assert.Single(entries, e => e.Kind == "usePotion");
        Assert.Equal("tactical", skill.Ability!.DefinitionId);
        Assert.Contains(skill.Effects, e => e.Kind == "UseCharacterSkill" && !string.IsNullOrEmpty(e.Description) && e.Description != "tactical");
        Assert.Equal(skill.RevisionAfter, mix.RevisionBefore);
        Assert.Equal(skill.StateAfter!.Backpack.Items, mix.StateBefore!.Backpack.Items);
        var trial = Assert.Single(mix.StateBefore.Backpack.Items, i => i.Id == bag.NextId);
        var product = Assert.Single(mix.StateAfter!.Backpack.Items);
        Assert.Equal(trial.DefinitionId == Alchemy.Spark ? Alchemy.Blaze : Alchemy.Star, product.DefinitionId);
        Assert.Equal(mix.RevisionAfter, use.RevisionBefore);
        Assert.Equal(product.DefinitionId, use.Ability!.DefinitionId);
        Assert.Empty(use.StateAfter!.Backpack.Items);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Cpu_draw_and_use_are_two_replayable_commands_and_retry_is_idempotent(bool auto)
    {
        factory.ResetData();
        using var party = factory.WithWebHostBuilder(b => b.UseSetting("Party:MaxMembers", "2"));
        using var client = party.CreateClient();
        const string account = "arle-cpu";
        await BattleTestHelpers.EnsureAccountAsync(client, account);
        BattleTestHelpers.WithAccount(client, account);
        await BattleTestHelpers.StartRunAndMoveToEnemyAsync(client, party.Services, account, [Alchemy.Character, "default"]);
        (await client.PostAsync(Battle + "/start", null)).EnsureSuccessStatusCode();
        var store = party.Services.GetRequiredService<BattleSessionStore>();
        Assert.True(store.TryGet(account, out var session));
        var s = session.State;
        var bag = BackpackState.FromItems([Alchemy.Dawn, Alchemy.Dawn]);
        var owner = s.Participants[0] with
        {
            Hand = [], Energy = 0, ComboGauge = 0, AlchemyPool = ["block_potion"],
            Backpack = bag with { Items = [.. bag.Items.Select(i => i with { Brewed = true })] },
        };
        // 暁光2本を直接使うだけでは防げない3ヒットにする（合計12）。
        var hit = new PlannedCardEffect(new CardEffect("attack", EffectScope.Single, EffectSide.Enemy, 4),
            CombatSource.Unattributed);
        s = BattleParticipantAccess.Replace(s, owner);
        s = s with { Enemies = [.. s.Enemies.Select((e, i) => e with { PlannedEffects = i == 0 ? [hit, hit, hit] : [] })] };
        store.Set(account, session with { State = s });
        var path = Battle + (auto ? "/auto-play" : "/set-controller");
        var body = new { participantId = owner.ParticipantId, controllerKind = "Cpu", commandId = "cpu-mix" };
        async Task<BattleActionResponseDto> Send()
        {
            var response = await client.PostAsJsonAsync(path, body);
            Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
            return (await response.Content.ReadFromJsonAsync<BattleActionResponseDto>(JsonOpts))!;
        }

        var first = await Send();
        var replayPath = Battle + "/replay?afterSequence=" + session.ActionJournal.LastSequence;
        var replay = (await client.GetFromJsonAsync<BattleReplayDto>(replayPath, JsonOpts))!;
        var mix = Assert.Single(replay.Entries, e => e.Kind == "backpack");
        var use = Assert.Single(replay.Entries, e => e.Kind == "usePotion");
        Assert.Null(mix.Ability);
        Assert.Empty(mix.Effects);
        Assert.Equal(owner.ParticipantId, mix.ParticipantId);
        Assert.Equal(s.ActionRevision + (auto ? 0 : 1), mix.RevisionBefore); // 操作権切替は独立した1操作
        Assert.Equal(mix.RevisionBefore + 1, mix.RevisionAfter);
        Assert.Equal(mix.RevisionAfter, use.RevisionBefore);
        Assert.Equal(use.RevisionBefore + 1, use.RevisionAfter);
        Assert.Equal("block_potion", use.Ability!.DefinitionId);
        Assert.All(mix.StateBefore!.Backpack.Items, i => Assert.Equal(Alchemy.Dawn, i.DefinitionId));
        Assert.Equal(2, mix.StateAfter!.Backpack.Items.Count);
        Assert.All(mix.StateAfter.Backpack.Items, i => Assert.Equal("block_potion", i.DefinitionId));
        Assert.Equal(mix.StateAfter.Backpack.Items, use.StateBefore!.Backpack.Items);
        Assert.Single(use.StateAfter!.Backpack.Items);
        var retry = await Send();
        Assert.Equal(first.State.ActionRevision, retry.State.ActionRevision);
        if (auto)
        {
            Assert.Contains(first.AutoEntries!, e => e.EntryId == mix.EntryId);
            Assert.Contains(first.AutoEntries!, e => e.EntryId == use.EntryId);
            Assert.Equal(first.AutoEntries!.Select(e => e.EntryId), retry.AutoEntries!.Select(e => e.EntryId));
        }
        var conflict = await client.PostAsJsonAsync(path, body with { participantId = "player:1" });
        Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);
        var again = (await client.GetFromJsonAsync<BattleReplayDto>(replayPath, JsonOpts))!;
        Assert.Equal(replay.LatestSequence, again.LatestSequence);
        Assert.Equal(replay.Entries.Select(e => e.EntryId), again.Entries.Select(e => e.EntryId));
    }

    [Fact]
    public async Task Victory_saves_overflow_for_sorting_before_rewards()
    {
        factory.ResetData();
        const string account = "arle-overflow";
        using var client = factory.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, account);
        BattleTestHelpers.WithAccount(client, account);
        await BattleTestHelpers.StartRunAndMoveToEnemyAsync(client, factory.Services, account, [Alchemy.Character]);
        var saves = factory.Services.GetRequiredService<ISaveRepository>();
        var run = (await saves.TryLoadAsync(account, CancellationToken.None))!;
        var prepared = run with { Backpack = BackpackState.FromItems(["health_potion"]) };
        await saves.SaveAsync(account, RunPartyAccess.CommitRootToMember(prepared,
            RunPartyAccess.EffectiveHostMemberId(run)), CancellationToken.None);

        (await client.PostAsync(Battle + "/start", null)).EnsureSuccessStatusCode();
        (await client.PostAsJsonAsync(Battle + "/backpack", new
        {
            action = "move", itemId = 1, position = new PackPosition(0, 2), commandId = "lift",
        })).EnsureSuccessStatusCode();
        BattleControllerFixtures.ForceSessionVictory(factory.Services, account);
        (await client.PostAsync(Battle + "/finalize", null)).EnsureSuccessStatusCode();

        var saved = (await saves.TryLoadAsync(account, CancellationToken.None))!;
        Assert.NotNull(saved.ActiveReward);
        Assert.Equal(3, saved.Backpack.Height);
        Assert.True(saved.Backpack.NeedsSorting);
        var outside = Assert.Single(saved.Backpack.Items);
        Assert.Equal(Receipt.Stored, outside.Origin);
        Assert.Null(outside.Position);
        Assert.Equal("health_potion", outside.DefinitionId);
        (await client.PostAsJsonAsync("/api/v1/runs/current/backpack", new
        {
            action = "move", itemId = outside.Id, position = new PackPosition(1, 0),
        })).EnsureSuccessStatusCode();
        var sorted = (await saves.TryLoadAsync(account, CancellationToken.None))!;
        Assert.False(sorted.Backpack.NeedsSorting);
        Assert.Equal(new PackPosition(1, 0), Assert.Single(sorted.Backpack.Items).Position);
    }

    [Fact]
    public async Task Trial_character_can_start_mix_and_use_a_potion()
    {
        factory.ResetData();
        const string account = "arle-trial";
        var client = factory.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, account);
        BattleTestHelpers.WithAccount(client, account);
        var chars = await client.GetFromJsonAsync<JsonElement>("/api/v1/catalog/characters");
        var arle = chars.GetProperty(Alchemy.Character);
        Assert.True(arle.GetProperty("playable").GetBoolean());
        var description = arle.GetProperty("traitEffects").GetString();
        Assert.Contains("戦闘開始時、自身のバックパックを戦闘終了まで上に[N:1]行拡張する。", description);
        Assert.Contains("「[K:brewed]」を持つ消耗品", description);
        var tactical = arle.GetProperty("skills").EnumerateArray().Single(s => s.GetProperty("id").GetString() == "tactical");
        Assert.Equal(2, tactical.GetProperty("comboGaugeCost").GetInt32());
        Assert.Equal(2, tactical.GetProperty("usesPerTurn").GetInt32());
        var potions = await client.GetFromJsonAsync<JsonElement>("/api/v1/catalog/potions");
        Assert.Equal(10, potions.EnumerateObject().Count(p => p.Name.StartsWith("arle_")));
        Assert.Contains("vigor", potions.GetProperty(Alchemy.Star).GetProperty("description").GetString());
        Assert.Equal("[K:battleOnly]\n味方単体に[S:strength][N:1]・[S:sparkRecoil][N:1]を付与。",
            potions.GetProperty(Alchemy.Spark).GetProperty("description").GetString());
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
        Assert.Empty(state.Backpack.Items);
        Assert.Equal(4, state.Backpack.Height);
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
