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
        Assert.Equal(99, ch.StartingGold);
        Assert.Equal(3, ch.PotionSlotCount);
        Assert.Equal(10, ch.Deck.Count);
    }

    [Fact]
    public void Loads_Act1RewardTable()
    {
        var cat = Load();
        Assert.True(cat.TryGetRewardTable("act1", out var rt));
        Assert.Equal(100, rt!.Pools[EnemyTier.Elite].PotionBasePercent);
        Assert.Equal(0, rt.Pools[EnemyTier.Boss].PotionBasePercent);
        Assert.Equal(3, rt.EnemyPoolRouting.WeakRowsThreshold);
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
        Assert.Contains(cat.Encounters.Values, e => e.Pool.Tier == EnemyTier.Weak);
        Assert.Contains(cat.Encounters.Values, e => e.Pool.Tier == EnemyTier.Strong);
        Assert.Contains(cat.Encounters.Values, e => e.Pool.Tier == EnemyTier.Elite);
        Assert.Contains(cat.Encounters.Values, e => e.Pool.Tier == EnemyTier.Boss);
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
        // 位相カード 8 枚（ストライカー・コモン）とストライカーのキャラ別カード 12 枚（各レア度 4 枚）、2026-11-30 追加のユニバーサル 12 枚・ストライカー共有 6 枚（各レア度 6 枚）、2026-12-05 に枠の定数の不足分として足したストライカー 8 枚（コモン 1・レア 5・エピック 2）を含む。
        // 2026-12-06: カインの共有 6 枚・専用 6 枚（各レア度 4 枚）を足した。
        // 2026-12-12: 残光をスキルで得るカード 3 枚（各レア度 1 枚）を足した。
        Assert.Equal(44, common);
        Assert.Equal(40, rare);
        Assert.Equal(37, epic);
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
