using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Data;

/// <summary>
/// 残光を得るカードの決まり（2026-12-12〜）: アタックで残光を得られるのはレジェンダリーだけ。
/// それ以外はスキル・アーツで得る（docs/current-card-value-baseline.md）。
/// </summary>
public class AfterimageCardDesignTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    [Fact]
    public void Only_legendary_attacks_grant_afterimage()
    {
        var offenders = Catalog.Cards.Values
            .Where(card => card.CardType == CardType.Attack && card.Rarity != CardRarity.Legendary)
            .Where(card => GrantsAfterimage(card.Effects) || GrantsAfterimage(card.UpgradedEffects))
            .Select(card => card.Id)
            .OrderBy(id => id, System.StringComparer.Ordinal)
            .ToArray();

        Assert.Empty(offenders);
    }

    [Fact]
    public void Crimson_heaven_keeps_its_afterimage()
    {
        var card = Catalog.Cards["striker_sera_legend_crimson_heaven"];

        Assert.Equal(CardType.Attack, card.CardType);
        Assert.Equal(CardRarity.Legendary, card.Rarity);
        Assert.True(GrantsAfterimage(card.Effects));
    }

    [Theory]
    // カード, 強化, 素のアタック, 乗勢の値, 追撃
    [InlineData("striker_sera_ext_afterglow_flash", false, 5, 3, 4)]
    [InlineData("striker_sera_ext_afterglow_flash", true, 6, 2, 4)]
    [InlineData("striker_sera_ext_radiant_flash", false, 17, 3, 3)]
    [InlineData("striker_sera_ext_radiant_flash", true, 21, 2, 3)]
    public void Afterglow_attacks_follow_up_with_momentum_instead_of_afterimage(
        string cardId, bool upgraded, int baseAttack, int momentum, int followUp)
    {
        var card = Catalog.Cards[cardId];
        var effects = upgraded ? card.UpgradedEffects! : card.Effects;

        Assert.Equal(CardType.Attack, card.CardType);
        Assert.Equal(2, effects.Count);
        AssertSingleAttack(effects[0], baseAttack, momentum: null);
        AssertSingleAttack(effects[1], followUp, momentum);
    }

    [Fact]
    public void Afterglow_attacks_keep_cost_and_rarity()
    {
        var flash = Catalog.Cards["striker_sera_ext_afterglow_flash"];
        var radiant = Catalog.Cards["striker_sera_ext_radiant_flash"];

        Assert.Equal((1, CardRarity.Common), (flash.Cost, flash.Rarity));
        Assert.Equal((2, CardRarity.Epic), (radiant.Cost, radiant.Rarity));
    }

    [Fact]
    public void Afterimage_form_blocks_and_grants_one_afterimage()
    {
        var card = Catalog.Cards["striker_sera_ext_afterimage_form"];

        Assert.Equal("残像の型", card.Name);
        AssertSharedStrikerSkill(card, cost: 1, CardRarity.Common);
        AssertEffects(card.Effects, ("block", 2), ("afterimage", 1));
        AssertEffects(card.UpgradedEffects!, ("block", 4), ("afterimage", 1));
        Assert.DoesNotContain("exhaust", card.Keywords ?? []);
    }

    [Fact]
    public void Moonshadow_breath_is_a_free_exhausting_afterimage_that_draws_when_upgraded()
    {
        var card = Catalog.Cards["striker_sera_ext_moonshadow_breath"];

        Assert.Equal("月影の呼吸", card.Name);
        AssertSharedStrikerSkill(card, cost: 0, CardRarity.Rare);
        AssertEffects(card.Effects, ("afterimage", 1));
        AssertEffects(card.UpgradedEffects!, ("afterimage", 1), ("draw", 1));
        Assert.Contains("exhaust", card.Keywords!);
        Assert.Contains("exhaust", card.UpgradedKeywords!);
        // ドローが付くのは強化後だけ。ドローの付く版は 1 ターン 1 回。
        Assert.Equal(1, card.EffectiveUsesPerTurn(upgraded: true));
    }

    [Fact]
    public void Afterglow_link_blocks_draws_and_grants_two_afterimage()
    {
        var card = Catalog.Cards["striker_sera_ext_afterglow_link"];

        Assert.Equal("残光連携", card.Name);
        AssertSharedStrikerSkill(card, cost: 2, CardRarity.Epic);
        AssertEffects(card.Effects, ("block", 6), ("draw", 1), ("afterimage", 2));
        AssertEffects(card.UpgradedEffects!, ("block", 8), ("draw", 1), ("afterimage", 2));
        Assert.Equal(1, card.EffectiveUsesPerTurn(upgraded: false));
        Assert.Equal(1, card.EffectiveUsesPerTurn(upgraded: true));
    }

    private static bool GrantsAfterimage(IReadOnlyList<CardEffect>? effects) =>
        effects is not null && effects.Any(GrantsAfterimage);

    /// <summary>残光の書き方は 2 通り（name と statusChanges）。刻印する効果の中も見る。</summary>
    private static bool GrantsAfterimage(CardEffect effect) =>
        effect.Name == "afterimage"
        || (effect.StatusChanges?.Any(change => change.Name == "afterimage") ?? false)
        || (effect.AugmentEffect is not null && GrantsAfterimage(effect.AugmentEffect));

    private static void AssertSingleAttack(CardEffect effect, int amount, int? momentum)
    {
        Assert.Equal("attack", effect.Action);
        Assert.Equal(EffectScope.Single, effect.Scope);
        Assert.Equal(EffectSide.Enemy, effect.Side);
        Assert.Equal(amount, effect.Amount);
        Assert.Equal(momentum, effect.MaxComboMin);
    }

    /// <summary>残光閃・光芒一閃と同じ枠（ストライカーなら誰の報酬にも出る）のスキルであること。</summary>
    private static void AssertSharedStrikerSkill(CardDefinition card, int cost, CardRarity rarity)
    {
        var flash = Catalog.Cards["striker_sera_ext_afterglow_flash"];

        Assert.Equal(CardType.Skill, card.CardType);
        Assert.Equal(cost, card.Cost);
        Assert.Equal(rarity, card.Rarity);
        Assert.Equal(CardPoolClass.Striker, card.PoolClass);
        Assert.True(CardPoolRules.IsReward(card));
        Assert.Equal(flash.EffectiveEligibleCharacterIds, card.EffectiveEligibleCharacterIds);
        Assert.NotNull(card.Code);
        Assert.Equal(flash.Code![..3], card.Code![..3]);
        Assert.True(card.IsUpgradable);
    }

    /// <summary>効果の並びと数。残光は buff の name、それ以外は action で見る。条件つき（乗勢など）は無いこと。</summary>
    private static void AssertEffects(IReadOnlyList<CardEffect> effects, params (string Kind, int Amount)[] expected)
    {
        var actual = effects
            .Select(effect => (Kind: effect.Action == "buff" ? effect.Name! : effect.Action, effect.Amount))
            .ToArray();

        Assert.Equal(expected, actual);
        Assert.All(effects, effect => Assert.Null(effect.MaxComboMin));
    }
}
