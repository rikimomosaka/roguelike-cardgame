using System.Text.Json;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Tests.Data;

public class AuthoringInventoryTests
{
    private static readonly DataCatalog Basis = EmbeddedDataLoader.LoadCatalog();
    private const string Heal = """{"action":"heal","scope":"single","side":"ally","amount":5}""";
    private static DefinitionEdit Item(string shape, string effects = Heal, string extra = "") =>
        new("potions", "new_item", $$"""
          {"id":"new_item","name":"試作品","rarity":1,"shape":"{{shape}}","effects":[{{effects}}]{{extra}}}
          """);

    [Theory]
    [InlineData(".#/#.")]
    [InlineData("##/#")]
    [InlineData(".#/..")]
    [InlineData("##########")]
    [InlineData(".")]
    public void RejectsDisconnectedRaggedPaddedOrOversizedShapes(string shape) =>
        Assert.Throws<DataCatalogException>(() => AuthoringCandidate.Create(Basis, [Item(shape)], false));

    [Fact]
    public void CanAuthorEveryRuntimeStatusForBothKindsOfInventory()
    {
        var changes = StatusDefinition.All.Select(status => new
        {
            action = status.Kind == StatusKind.Buff ? "buff" : "debuff",
            name = status.Id, amount = 1, scope = "single", side = "ally"
        });
        var potion = Item("#", string.Join(",", changes.Select(c =>
            JsonSerializer.Serialize(new { c.action, c.name, c.amount, c.scope, c.side, battleOnly = true }))));
        var relic = new DefinitionEdit("relics", "test_ring", JsonSerializer.Serialize(new
        {
            id = "test_ring", name = "試作指輪", activeVersion = "v1",
            versions = new[] { new { version = "v1", spec = new { rarity = 1,
                effects = changes.Select(c => new { c.action, c.name, c.amount, c.scope, c.side, trigger = "OnBattleStart" })
            } } }
        }));
        var data = AuthoringCandidate.Create(Basis, [potion, relic], false);
        var expected = StatusDefinition.All.Select(s => s.Id).ToArray();
        Assert.Equal(expected, data.Relics[relic.Id].Effects.SelectMany(e => e.EffectiveStatusChanges()).Select(s => s.Name));
        Assert.Equal(expected, data.Potions[potion.Id].Effects.SelectMany(e => e.EffectiveStatusChanges()).Select(s => s.Name));
    }

    [Fact]
    public void ExtraEffectMustWorkOutsideBattleAndShareTheSameSelectedTarget()
    {
        const string attack = """{"action":"attack","scope":"single","side":"enemy","amount":2,"battleOnly":true}""";
        const string block = """{"action":"block","scope":"single","side":"ally","amount":1}""";
        foreach (var effects in new[] { Heal + "," + attack, block, "" })
            Assert.Throws<DataCatalogException>(() => AuthoringCandidate.Create(Basis, [Item("#", effects)], false));
        var data = AuthoringCandidate.Create(Basis, [Item("#", attack, ",\"isPotion\":false")], false);
        Assert.False(data.Potions["new_item"].IsPotion);
        Assert.False(data.Potions["new_item"].IsUsableOutsideBattle);
        Assert.DoesNotContain("new_item", Basis.Potions.Keys);
    }

    [Fact]
    public void ChecksReferencesInExplicitUpgradeAndUnusedVersion()
    {
        var potion = Item("#", extra: """
            ,"upgradedEffects":[{"action":"heal","scope":"single","side":"ally","amount":1},
            {"action":"summon","scope":"self","amount":1,"unitId":"missing_unit","battleOnly":true}]
            """);
        var relic = new DefinitionEdit("relics", "ring", """
            {"id":"ring","name":"指輪","activeVersion":"v2","versions":[
              {"version":"v1","spec":{"rarity":1,"effects":[
                {"trigger":"OnTurnStart","action":"summon","unitId":"missing_unit","scope":"self","amount":1}]}},
              {"version":"v2","spec":{"rarity":1,"effects":[
                {"trigger":"OnPickup","action":"gainGold","scope":"self","amount":10}]}}]}
            """);
        foreach (var edit in new[] { potion, relic })
            Assert.Contains("missing_unit", Assert.Throws<DataCatalogException>(
                () => AuthoringCandidate.Create(Basis, [edit], true)).Message);
    }

    [Theory]
    [InlineData(2, "\"act1_start_08\",\"act1_start_09\",\"act1_start_10\"")]
    [InlineData(1, "\"act1_start_08\",\"act1_start_09\"")]
    [InlineData(1, "\"act1_start_08\",\"act1_start_09\",\"act1_start_08\"")]
    [InlineData(1, "\"act1_start_08\",\"act1_start_09\",\"missing\"")]
    public void StartPoolNeedsThreeDistinctAvailableChoicesForTheRightAct(int act, string ids)
    {
        var edit = new DefinitionEdit(AuthoringCandidate.StartingPools, "act1",
            $$"""{"act":{{act}},"relicIds":[{{ids}}]}""");
        Assert.Throws<DataCatalogException>(() => AuthoringCandidate.Create(Basis, [edit], false));
    }
}
