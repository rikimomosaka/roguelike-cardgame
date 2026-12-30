using System.Linq;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Data;

/// <summary>
/// 終撃つき・除外の数で伸びるフィニッシュ札の火力。
/// 終撃は査定で 0 点のままなので、カードごとの火力で予算に近づける（docs/current-card-value-baseline.md）。
/// </summary>
public class FinisherCardPowerTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    [Theory]
    // カード, 強化, 書いてある数のアタック（並び順）
    [InlineData("striker_basic_finishing_slash", false, new[] { 15, 6 })]   // 決着斬り（乗勢 4 で追撃）
    [InlineData("striker_basic_finishing_slash", true, new[] { 18, 8 })]
    [InlineData("striker_basic_kesa_slash", false, new[] { 15 })]
    [InlineData("striker_basic_kesa_slash", true, new[] { 19 })]
    [InlineData("striker_basic_twin_palm", false, new[] { 8, 8 })]          // 双掌打（前は 6×2）
    [InlineData("striker_basic_twin_palm", true, new[] { 11, 11 })]         // （前は 8×2）
    [InlineData("striker_sera_ext_blade_gale", false, new[] { 11 })]        // 刃風
    [InlineData("striker_sera_ext_blade_gale", true, new[] { 14 })]         // （前は 10）
    [InlineData("striker_basic_beheading", false, new[] { 12 })]            // 断頭（前は 10）
    [InlineData("striker_basic_beheading", true, new[] { 16 })]             // （前は 13）
    [InlineData("striker_cain_condemnation", false, new[] { 24 })]          // 断罪（前は 20）
    [InlineData("striker_cain_condemnation", true, new[] { 31 })]           // （前は 26）
    [InlineData("striker_cain_ext_funeral_march", false, new[] { 11 })]     // 葬送
    [InlineData("striker_cain_ext_funeral_march", true, new[] { 14 })]      // （前は 9）
    public void Fixed_attack_amounts(string cardId, bool upgraded, int[] expected)
    {
        var card = Catalog.Cards[cardId];
        var effects = upgraded ? card.UpgradedEffects! : card.Effects;

        var fixedAttacks = effects
            .Where(effect => effect.Action == "attack" && effect.AmountSource is null)
            .Select(effect => effect.Amount)
            .ToArray();

        Assert.Equal(expected, fixedAttacks);
    }

    [Fact]
    public void Finishing_slash_keeps_its_second_hit_behind_momentum_four()
    {
        var card = Catalog.Cards["striker_basic_finishing_slash"];

        Assert.Equal(new int?[] { null, 4 }, card.Effects.Select(effect => effect.MaxComboMin).ToArray());
        Assert.Equal(new int?[] { null, 4 }, card.UpgradedEffects!.Select(effect => effect.MaxComboMin).ToArray());
    }

    [Theory]
    // 除外の数で伸びる分（倍率）は変えていない。
    [InlineData("striker_basic_beheading", 100)]
    [InlineData("striker_cain_condemnation", 300)]
    [InlineData("striker_cain_ext_funeral_march", 200)]
    public void The_part_that_grows_with_the_exhaust_pile_is_unchanged(string cardId, int scalePercent)
    {
        var card = Catalog.Cards[cardId];

        foreach (var effects in new[] { card.Effects, card.UpgradedEffects! })
        {
            var scaling = Assert.Single(effects, effect => effect.AmountSource == "exhaustPileCount");
            Assert.Equal(scalePercent, scaling.AmountScalePercent ?? 100);
        }
    }

    [Fact]
    public void Costs_and_rarities_are_unchanged()
    {
        (string Id, int Cost, CardRarity Rarity)[] expected =
        {
            ("striker_basic_finishing_slash", 3, CardRarity.Common),
            ("striker_basic_twin_palm", 3, CardRarity.Common),
            ("striker_sera_ext_blade_gale", 2, CardRarity.Rare),
            ("striker_basic_beheading", 2, CardRarity.Common),
            ("striker_cain_condemnation", 3, CardRarity.Epic),
            ("striker_cain_ext_funeral_march", 2, CardRarity.Epic),
        };

        foreach (var (id, cost, rarity) in expected)
        {
            var card = Catalog.Cards[id];
            Assert.Equal((cost, rarity), (card.Cost ?? -1, card.Rarity));
            Assert.Null(card.UpgradedCost);
        }
    }
}
