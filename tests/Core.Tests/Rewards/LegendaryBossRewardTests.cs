using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Rewards;

/// <summary>ボスを倒した報酬に、低い確率でレジェンダリーが出る（2026-12-06〜）。</summary>
public class LegendaryBossRewardTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    private static RunState RunAs(string characterId) =>
        RunState.NewSoloRun(
            Catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 12, 6, 0, 0, 0, TimeSpan.Zero)) with { CharacterId = characterId };

    private static List<ImmutableArray<string>> Roll(string characterId, int act, EnemyTier tier, int runs, RewardTable? table = null)
    {
        var rt = table ?? Catalog.RewardTables[$"act{act}"];
        var run = RunAs(characterId);
        var results = new List<ImmutableArray<string>>(runs);
        for (ulong seed = 1; seed <= (ulong)runs; seed++)
        {
            var (reward, _) = RewardGenerator.Generate(
                new RewardContext.FromEnemy(new EnemyPool(act, tier)),
                new RewardRngState(0, 0), ImmutableArray<string>.Empty, rt, Catalog, new SequentialRng(seed), run);
            results.Add(reward.CardChoices);
        }
        return results;
    }

    private static bool IsLegendary(string id) => Catalog.Cards[id].Rarity == CardRarity.Legendary;

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    public void Every_act_boss_table_rolls_legendaries_at_five_percent_per_slot(int act)
    {
        var table = Catalog.RewardTables[$"act{act}"];
        Assert.Equal(5, table.Pools[EnemyTier.Boss].LegendaryPercent);
        Assert.Equal(0, table.Pools[EnemyTier.Weak].LegendaryPercent);
        Assert.Equal(0, table.Pools[EnemyTier.Strong].LegendaryPercent);
        Assert.Equal(0, table.Pools[EnemyTier.Elite].LegendaryPercent);
    }

    [Theory]
    [InlineData("default", "striker_sera_legend_crimson_heaven")]
    [InlineData("striker_shion", "striker_shion_legend_two_heavens")]
    [InlineData("striker_cain", "striker_cain_legend_final_guillotine")]
    public void Boss_rewards_offer_only_the_class_universal_and_own_legendaries(string characterId, string ownLegendary)
    {
        var allowed = new HashSet<string> { "striker_legend_peerless", "universal_legend_golden_dawn", ownLegendary };

        var rolls = Roll(characterId, 1, EnemyTier.Boss, 3000);
        var seen = rolls.SelectMany(r => r).Where(IsLegendary).ToHashSet();

        Assert.Equal(allowed.OrderBy(x => x), seen.OrderBy(x => x));
        // 5% × 3 枠なので、1 回の報酬に 1 枚以上出るのは約 14%。
        int withLegendary = rolls.Count(r => r.Any(IsLegendary));
        Assert.InRange(withLegendary, 3000 * 10 / 100, 3000 * 19 / 100);
        // 残りの枠は今までどおりエピック。同じカードは 2 枚出ない。
        Assert.All(rolls, r =>
        {
            Assert.Equal(3, r.Length);
            Assert.Equal(r.Length, r.Distinct().Count());
            Assert.All(r, id => Assert.True(IsLegendary(id) || Catalog.Cards[id].Rarity == CardRarity.Epic));
        });
    }

    [Theory]
    [InlineData(EnemyTier.Weak)]
    [InlineData(EnemyTier.Strong)]
    [InlineData(EnemyTier.Elite)]
    public void Other_battles_never_offer_legendaries(EnemyTier tier)
    {
        Assert.DoesNotContain(Roll("striker_cain", 1, tier, 500).SelectMany(r => r), IsLegendary);
    }

    [Fact]
    public void Legendary_percent_100_fills_the_slots_with_legendaries_then_falls_back_to_the_normal_roll()
    {
        var baseTable = Catalog.RewardTables["act1"];
        var pools = baseTable.Pools.ToDictionary(p => p.Key, p => p.Value);
        pools[EnemyTier.Boss] = pools[EnemyTier.Boss] with { LegendaryPercent = 100 };
        var table = baseTable with { Pools = pools };

        // カインの候補はちょうど 3 枚。
        Assert.All(Roll("striker_cain", 1, EnemyTier.Boss, 20, table), r =>
            Assert.Equal(
                new[] { "striker_cain_legend_final_guillotine", "striker_legend_peerless", "universal_legend_golden_dawn" },
                r.OrderBy(x => x, StringComparer.Ordinal)));
    }

    [Fact]
    public void Legendaries_stay_out_of_the_normal_reward_pools()
    {
        var legendaries = Catalog.Cards.Values.Where(c => c.Rarity == CardRarity.Legendary).ToList();
        Assert.Equal(8, legendaries.Count);
        Assert.All(legendaries, card =>
        {
            Assert.Equal(new[] { CardPoolKind.Legend }, card.EffectivePoolKinds);
            Assert.All(Catalog.Characters.Values, character =>
            {
                Assert.False(CardPoolRules.IsClassRewardFor(card, character));
                Assert.False(CardPoolRules.IsUniversalRewardFor(card, character));
            });
        });
    }

    [Fact]
    public void Cain_legendary_grants_execution_and_scales_with_exiled_cards()
    {
        var card = Catalog.Cards["striker_cain_legend_final_guillotine"];
        Assert.Equal(CardType.Attack, card.CardType);
        Assert.Equal(3, card.Cost);
        Assert.Equal(new[] { "striker_cain" }, card.EffectiveEligibleCharacterIds);
        Assert.Contains(card.Effects, e => e.Action == "buff");
        Assert.Contains(card.Effects, e => e.Action == "attack" && e.AmountSource == "exhaustPileCount");
    }
}
