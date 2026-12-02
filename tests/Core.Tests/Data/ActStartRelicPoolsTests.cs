using System.Linq;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Tests.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Data;

public class ActStartRelicPoolsTests
{
    [Fact]
    public void LoadCatalog_ExposesActStartRelicPools_ForAllActs()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        Assert.NotNull(cat.ActStartRelicPools);
        // 第1層は攻撃・防御・最大HP のレリック 5 種、エナジー・ドローの 4 種は第2層（2026-12-02〜）。
        Assert.Equal(5, cat.ActStartRelicPools![1].Length);
        Assert.Equal(9, cat.ActStartRelicPools[2].Length);
        Assert.Equal(5, cat.ActStartRelicPools[3].Length);
    }

    [Fact]
    public void Act1_start_relics_are_rare_and_change_stats()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        // 第1層はエナジー・ドローを変えない（極端で序盤が遊びづらいので第2層へ回した）。
        var statActions = new[] { "attackPowerBonus", "defensePowerBonus", "gainMaxHp" };
        foreach (var id in cat.ActStartRelicPools![1])
        {
            var relic = cat.Relics[id];
            Assert.Equal(RoguelikeCardGame.Core.Cards.CardRarity.Rare, relic.Rarity);
            Assert.All(relic.Effects, effect => Assert.Contains(effect.Action, statActions));
        }
    }

    [Fact]
    public void Act1_start_relics_are_small_stat_changes_and_energy_draw_relics_move_to_act2()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        string Describe(string id) => string.Join(",", cat.Relics[id].Effects.Select(e => $"{e.Action}{e.Amount:+0;-0}"));
        Assert.Equal(new[]
        {
            "gainMaxHp+10",
            "attackPowerBonus+2,defensePowerBonus-1",
            "defensePowerBonus+2,attackPowerBonus-1",
            "attackPowerBonus+1",
            "defensePowerBonus+1",
        }, cat.ActStartRelicPools![1].Select(Describe).ToArray());
        foreach (var id in new[] { "act1_start_03", "act1_start_04", "act1_start_06", "act1_start_07" })
            Assert.Contains(id, cat.ActStartRelicPools[2]);
    }

    [Fact]
    public void AllActStartRelics_AreDefinedInCatalog()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        foreach (var pool in cat.ActStartRelicPools!.Values)
            foreach (var id in pool)
                Assert.True(cat.Relics.ContainsKey(id), $"Relic '{id}' not found");
    }

    [Fact]
    public void LoadCatalog_RejectsUnknownActStartRelicId()
    {
        var exception = Assert.Throws<DataCatalogException>(() =>
            LoadWithPool("""{"act":1,"relicIds":["relic_a","relic_b","missing"]}"""));

        Assert.Contains("missing", exception.Message);
    }

    [Fact]
    public void LoadCatalog_RejectsDuplicateOrInsufficientActStartPool()
    {
        Assert.Throws<DataCatalogException>(() =>
            LoadWithPool("""{"act":1,"relicIds":["relic_a","relic_a","relic_b"]}"""));
        Assert.Throws<DataCatalogException>(() =>
            LoadWithPool("""{"act":1,"relicIds":["relic_a","relic_b"]}"""));
    }

    private static DataCatalog LoadWithPool(string poolJson)
    {
        var relicA = JsonFixtures.BurningBloodJson.Replace("burning_blood", "relic_a");
        var relicB = JsonFixtures.BurningBloodJson.Replace("burning_blood", "relic_b");
        var relicC = JsonFixtures.BurningBloodJson.Replace("burning_blood", "relic_c");
        return DataCatalog.LoadFromStrings(
            cards: System.Array.Empty<string>(),
            relics: new[] { relicA, relicB, relicC },
            potions: System.Array.Empty<string>(),
            enemies: System.Array.Empty<string>(),
            encounters: System.Array.Empty<string>(),
            rewardTables: System.Array.Empty<string>(),
            characters: System.Array.Empty<string>(),
            actStartRelicPools: new[] { poolJson });
    }
}
