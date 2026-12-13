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

    // 2026-12-13: 残光 1 = 8 点の査定に合わせて 3 枚の数値を直した。
    [Fact]
    public void Afterimage_form_blocks_and_grants_one_afterimage_with_momentum_three()
    {
        var card = Catalog.Cards["striker_sera_ext_afterimage_form"];

        Assert.Equal("残像の型", card.Name);
        AssertSharedStrikerSkill(card, cost: 1, CardRarity.Common);
        // 残光は乗勢 3 の時だけ。強化してもブロックが増えるだけで、乗勢の値は変わらない。
        AssertEffects(card.Effects, ("block", 3, null), ("afterimage", 1, 3));
        AssertEffects(card.UpgradedEffects!, ("block", 5, null), ("afterimage", 1, 3));
        Assert.DoesNotContain("exhaust", card.Keywords ?? []);
        Assert.DoesNotContain("exhaust", card.UpgradedKeywords ?? []);
    }

    // 2026-12-13（2 回目）: 朧残光と役割を分けた。月影の呼吸 = 1 回きりの回転（残光 + ドロー、強化後も喪失）。
    [Fact]
    public void Moonshadow_breath_is_a_one_shot_afterimage_that_draws_and_always_exhausts()
    {
        var card = Catalog.Cards["striker_sera_ext_moonshadow_breath"];

        Assert.Equal("月影の呼吸", card.Name);
        AssertSharedStrikerSkill(card, cost: 1, CardRarity.Rare);
        AssertEffects(card.Effects, ("afterimage", 1, null), ("draw", 1, null));
        AssertEffects(card.UpgradedEffects!, ("afterimage", 1, null), ("draw", 2, null));
        // ドローを使い回せないよう、強化後も喪失を残す。
        Assert.Contains("exhaust", card.EffectiveKeywords(upgraded: false)!);
        Assert.Contains("exhaust", card.EffectiveKeywords(upgraded: true)!);
        Assert.Equal(card.Cost, card.UpgradedCost ?? card.Cost);
        // ドローが付くので 1 ターン 1 回。
        Assert.Equal(1, card.EffectiveUsesPerTurn(upgraded: false));
        Assert.Equal(1, card.EffectiveUsesPerTurn(upgraded: true));
    }

    // 朧残光 = 使い回せる守りの残光（喪失なし。ブロックは通常版から付く）。セラの専用。
    [Fact]
    public void Hazy_afterglow_is_a_reusable_block_with_one_afterimage()
    {
        var card = Catalog.Cards["striker_sera_hazy_afterglow"];

        Assert.Equal("朧残光", card.Name);
        Assert.Equal(CardType.Skill, card.CardType);
        Assert.Equal((1, CardRarity.Rare), (card.Cost, card.Rarity));
        Assert.Equal(new[] { "default" }, card.EffectiveEligibleCharacterIds);
        // 自動対戦でセラの 1 位に並んだので、ブロックを 5（強化 8）から下げた（2026-12-13）。
        AssertEffects(card.Effects, ("block", 3, null), ("afterimage", 1, null));
        AssertEffects(card.UpgradedEffects!, ("block", 5, null), ("afterimage", 1, null));
        Assert.DoesNotContain("exhaust", card.EffectiveKeywords(upgraded: false) ?? []);
        Assert.DoesNotContain("exhaust", card.EffectiveKeywords(upgraded: true) ?? []);
        Assert.Equal(card.Cost, card.UpgradedCost ?? card.Cost);
        Assert.Equal(0, card.EffectiveUsesPerTurn(upgraded: false));
        Assert.Equal(0, card.EffectiveUsesPerTurn(upgraded: true));
    }

    [Fact]
    public void Afterglow_link_blocks_and_grants_two_afterimage_without_drawing()
    {
        var card = Catalog.Cards["striker_sera_ext_afterglow_link"];

        Assert.Equal("残光連携", card.Name);
        AssertSharedStrikerSkill(card, cost: 2, CardRarity.Epic);
        AssertEffects(card.Effects, ("block", 4, null), ("afterimage", 2, null));
        AssertEffects(card.UpgradedEffects!, ("block", 6, null), ("afterimage", 2, null));
        // ドローが無いので 1 ターン 1 回の制限も無い。
        Assert.Equal(0, card.EffectiveUsesPerTurn(upgraded: false));
        Assert.Equal(0, card.EffectiveUsesPerTurn(upgraded: true));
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

    /// <summary>効果の並び・数・乗勢の値（無ければ null）。残光は buff の name、それ以外は action で見る。</summary>
    private static void AssertEffects(
        IReadOnlyList<CardEffect> effects, params (string Kind, int Amount, int? Momentum)[] expected)
    {
        var actual = effects
            .Select(effect => (
                Kind: effect.Action == "buff" ? effect.Name! : effect.Action,
                effect.Amount,
                Momentum: effect.MaxComboMin))
            .ToArray();

        Assert.Equal(expected, actual);
        Assert.All(effects, effect => Assert.Equal(EffectScope.Self, effect.Scope));
    }
}
