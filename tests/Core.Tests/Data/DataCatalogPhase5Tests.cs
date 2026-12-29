using System.Linq;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Battle.Definitions;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Data;

public class DataCatalogPhase5Tests
{
    private static DataCatalog Load() => EmbeddedDataLoader.LoadCatalog();

    [Fact]
    public void Loads_DefaultCharacter()
    {
        var cat = Load();
        Assert.True(cat.TryGetCharacter("default", out var ch));
        Assert.Equal(70, ch!.MaxHp); // 2026-12-02 に 80 → 70
        Assert.All(cat.Characters.Values, c => Assert.Equal(1000, c.StartingGold));
        Assert.Equal(3, ch.PotionSlotCount);
        Assert.Equal(10, ch.Deck.Count);
    }

    [Fact]
    public void Loads_Act1RewardTable()
    {
        var cat = Load();
        Assert.True(cat.TryGetRewardTable("act1", out var rt));
        Assert.Equal(100, rt!.Pools[EncounterGroup.Elite].PotionBasePercent);
        Assert.Equal(0, rt.Pools[EncounterGroup.Boss].PotionBasePercent);
        Assert.Equal(100, rt.Pools[EncounterGroup.Early].GoldMin);
        Assert.Equal(150, rt.Pools[EncounterGroup.Late].GoldMin);
    }

    [Fact]
    public void Encounters_AllReferencedEnemiesExist()
    {
        var cat = Load();
        Assert.NotEmpty(cat.Encounters);
        foreach (var enc in cat.Encounters.Values)
            foreach (var eid in enc.EnemyIds)
                Assert.True(cat.Enemies.ContainsKey(eid),
                    $"encounter {enc.Id} references missing enemy {eid}");
    }

    [Fact]
    public void Encounters_CoverAllFourTiers()
    {
        var cat = Load();
        Assert.Contains(cat.Encounters.Values, e => e.Pool.Tier == EncounterGroup.Early);
        Assert.Contains(cat.Encounters.Values, e => e.Pool.Tier == EncounterGroup.Late);
        Assert.Contains(cat.Encounters.Values, e => e.Pool.Tier == EncounterGroup.Elite);
        Assert.Contains(cat.Encounters.Values, e => e.Pool.Tier == EncounterGroup.Boss);
    }

    [Fact]
    public void RewardCards_Exist_ForAllThreeRarities()
    {
        var cat = Load();
        int common = cat.Cards.Values.Count(c =>
            CardPoolRules.IsReward(c) && c.Rarity == RoguelikeCardGame.Core.Cards.CardRarity.Common);
        int rare = cat.Cards.Values.Count(c =>
            CardPoolRules.IsReward(c) && c.Rarity == RoguelikeCardGame.Core.Cards.CardRarity.Rare);
        int epic = cat.Cards.Values.Count(c =>
            CardPoolRules.IsReward(c) && c.Rarity == RoguelikeCardGame.Core.Cards.CardRarity.Epic);
        // 4クラス × 24（汎用11＋共有7＋専用2×3）＋ ユニバーサル10。
        Assert.Equal(106, common);
        Assert.Equal(106, rare);
        Assert.Equal(106, epic);
    }

    [Fact]
    public void EnemyDefinitions_AreCardControlledWithStats()
    {
        var cat = Load();
        foreach (var e in cat.Enemies.Values)
        {
            Assert.True(e.IsCardControlled, e.Id);
            Assert.True(e.Attack > 0, e.Id);
            Assert.InRange(e.EffectiveDeck.Sum(entry => entry.Count), 10, 20);
        }
    }
}
