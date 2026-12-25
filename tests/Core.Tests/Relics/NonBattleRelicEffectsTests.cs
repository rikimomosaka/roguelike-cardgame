using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Relics;

public class NonBattleRelicEffectsTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    private static RunState Sample(int hp = 50, int maxHp = 80, int gold = 1000) =>
        RunState.NewSoloRun(
            Catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new System.DateTimeOffset(2026, 4, 22, 0, 0, 0, System.TimeSpan.Zero)
        ) with { CurrentHp = hp, MaxHp = maxHp, Gold = gold };

    [Fact]
    public void ApplyOnPickup_ExtraMaxHp_IncreasesMaxHpAndCurrentHp()
    {
        var s0 = Sample(hp: 50, maxHp: 80);
        var s1 = NonBattleRelicEffects.ApplyOnPickup(s0, "extra_max_hp", Catalog);
        Assert.Equal(87, s1.MaxHp);
        Assert.Equal(57, s1.CurrentHp);
    }

    [Fact]
    public void ApplyOnPickup_CoinPurse_AddsGold()
    {
        var s0 = Sample(gold: 1000);
        var s1 = NonBattleRelicEffects.ApplyOnPickup(s0, "coin_purse", Catalog);
        Assert.Equal(1500, s1.Gold);
    }

    [Fact]
    public void ApplyOnPickup_NonOnPickupTriggerEffect_NoOp()
    {
        var s0 = Sample(gold: 1000);
        var fake = BuildCatalogWithFakeRelic(
            id: "fake_tile",
            effects: new[] { new CardEffect(
                "gainGold", EffectScope.Self, null, 50, Trigger: "OnMapTileResolved") });
        var s1 = NonBattleRelicEffects.ApplyOnPickup(s0, "fake_tile", fake);
        Assert.Equal(1000, s1.Gold);
    }

    [Fact]
    public void ApplyOnMapTileResolved_TravelerBoots_GrantsFiftyGoldPerTile()
    {
        var s0 = Sample(gold: 10) with { Relics = new List<string> { "traveler_boots" } };
        var s1 = NonBattleRelicEffects.ApplyOnMapTileResolved(s0, Catalog);
        Assert.Equal(60, s1.Gold);
    }

    [Fact]
    public void ApplyOnMapTileResolved_NoMatchingRelic_NoOp()
    {
        var s0 = Sample(gold: 10);
        var s1 = NonBattleRelicEffects.ApplyOnMapTileResolved(s0, Catalog);
        Assert.Equal(10, s1.Gold);
    }

    [Fact]
    public void ApplyPassiveRestHealBonus_WarmBlanket_AddsTen()
    {
        var s0 = Sample() with { Relics = new List<string> { "warm_blanket" } };
        int bonus = PassiveModifiers.ApplyPassiveRestHealBonus(0, s0, Catalog);
        Assert.Equal(10, bonus);
    }

    [Fact]
    public void ApplyPassiveRestHealBonus_NoRelic_ReturnsBase()
    {
        var s0 = Sample();
        int bonus = PassiveModifiers.ApplyPassiveRestHealBonus(5, s0, Catalog);
        Assert.Equal(5, bonus);
    }

    [Fact]
    public void ApplyOnPickup_NotImplementedRelic_NoOp()
    {
        var s0 = Sample(gold: 1000);
        var fake = BuildCatalogWithFakeRelic(
            id: "fake_unimpl_pickup",
            effects: new[] { new CardEffect(
                "gainGold", EffectScope.Self, null, 50, Trigger: "OnPickup") },
            implemented: false);
        var s1 = NonBattleRelicEffects.ApplyOnPickup(s0, "fake_unimpl_pickup", fake);
        Assert.Equal(1000, s1.Gold);
    }

    [Fact]
    public void ApplyOnMapTileResolved_NotImplementedRelic_NoOp()
    {
        var s0 = Sample(gold: 10) with { Relics = new List<string> { "fake_unimpl_tile" } };
        var fake = BuildCatalogWithFakeRelic(
            id: "fake_unimpl_tile",
            effects: new[] { new CardEffect(
                "gainGold", EffectScope.Self, null, 1, Trigger: "OnMapTileResolved") },
            implemented: false);
        var s1 = NonBattleRelicEffects.ApplyOnMapTileResolved(s0, fake);
        Assert.Equal(10, s1.Gold);
    }

    [Fact]
    public void ApplyPassiveRestHealBonus_NotImplementedRelic_NoOp()
    {
        var s0 = Sample() with { Relics = new List<string> { "fake_unimpl_passive" } };
        var fake = BuildCatalogWithFakeRelic(
            id: "fake_unimpl_passive",
            effects: new[] { new CardEffect(
                "restHealBonus", EffectScope.Self, null, 10, Trigger: "Passive") },
            implemented: false);
        int bonus = PassiveModifiers.ApplyPassiveRestHealBonus(0, s0, fake);
        Assert.Equal(0, bonus);
    }

    [Fact]
    public void ApplyOnPickup_MultipleEffectsWithMixedTriggers_AppliesOnlyOnPickup()
    {
        // Phase 10.5.L1.5: 1 個の relic に複数 trigger の effect を持たせられる
        var s0 = Sample(hp: 50, maxHp: 80, gold: 0);
        var fake = BuildCatalogWithFakeRelic(
            id: "fake_multi",
            effects: new[]
            {
                new CardEffect("gainMaxHp", EffectScope.Self, null, 5, Trigger: "OnPickup"),
                new CardEffect("gainGold",  EffectScope.Self, null, 99, Trigger: "OnMapTileResolved"),
            });
        var s1 = NonBattleRelicEffects.ApplyOnPickup(s0, "fake_multi", fake);
        Assert.Equal(85, s1.MaxHp);
        Assert.Equal(55, s1.CurrentHp);
        Assert.Equal(0, s1.Gold);
    }

    // Phase 10.6.A Task 1: run-flow trigger メソッド追加テスト

    [Fact]
    public void ApplyOnEnterShop_GainGoldEffect_AddsGold()
    {
        var fake = BuildCatalogWithFakeRelic(
            id: "fake_shop",
            effects: new[] { new CardEffect(
                "gainGold", EffectScope.Self, null, 5, Trigger: "OnEnterShop") });
        var s0 = Sample(gold: 100) with { Relics = new List<string> { "fake_shop" } };
        var s1 = NonBattleRelicEffects.ApplyOnEnterShop(s0, fake);
        Assert.Equal(105, s1.Gold);
    }

    [Fact]
    public void ApplyOnEnterShop_ImplementedFalseRelic_NoOp()
    {
        var fake = BuildCatalogWithFakeRelic(
            id: "fake_shop_unimpl",
            effects: new[] { new CardEffect(
                "gainGold", EffectScope.Self, null, 5, Trigger: "OnEnterShop") },
            implemented: false);
        var s0 = Sample(gold: 100) with { Relics = new List<string> { "fake_shop_unimpl" } };
        var s1 = NonBattleRelicEffects.ApplyOnEnterShop(s0, fake);
        Assert.Equal(100, s1.Gold);
    }

    [Fact]
    public void ApplyOnEnterRestSite_HealHpEffect_HealsCurrentHpClampedByMaxHp()
    {
        var fake = BuildCatalogWithFakeRelic(
            id: "fake_rest_site",
            effects: new[] { new CardEffect(
                "healHp", EffectScope.Self, null, 30, Trigger: "OnEnterRestSite") });
        var s0 = Sample(hp: 60, maxHp: 80) with { Relics = new List<string> { "fake_rest_site" } };
        var s1 = NonBattleRelicEffects.ApplyOnEnterRestSite(s0, fake);
        Assert.Equal(80, s1.CurrentHp); // clamped to max
    }

    [Fact]
    public void ApplyOnRest_GainMaxHpEffect_IncreasesMaxAndCurrentHp()
    {
        var fake = BuildCatalogWithFakeRelic(
            id: "fake_rest",
            effects: new[] { new CardEffect(
                "gainMaxHp", EffectScope.Self, null, 1, Trigger: "OnRest") });
        var s0 = Sample(hp: 50, maxHp: 80) with { Relics = new List<string> { "fake_rest" } };
        var s1 = NonBattleRelicEffects.ApplyOnRest(s0, fake);
        Assert.Equal(81, s1.MaxHp);
        Assert.Equal(51, s1.CurrentHp);
    }

    [Fact]
    public void ApplyOnRewardGenerated_GainGoldEffect_GrantsBonus()
    {
        var fake = BuildCatalogWithFakeRelic(
            id: "fake_reward",
            effects: new[] { new CardEffect(
                "gainGold", EffectScope.Self, null, 3, Trigger: "OnRewardGenerated") });
        var s0 = Sample(gold: 50) with { Relics = new List<string> { "fake_reward" } };
        var s1 = NonBattleRelicEffects.ApplyOnRewardGenerated(s0, fake);
        Assert.Equal(53, s1.Gold);
    }

    [Fact]
    public void ApplyOnCardAddedToDeck_GainGoldEffect_GrantsBonus()
    {
        var fake = BuildCatalogWithFakeRelic(
            id: "fake_card_added",
            effects: new[] { new CardEffect(
                "gainGold", EffectScope.Self, null, 2, Trigger: "OnCardAddedToDeck") });
        var s0 = Sample(gold: 10) with { Relics = new List<string> { "fake_card_added" } };
        var s1 = NonBattleRelicEffects.ApplyOnCardAddedToDeck(s0, fake);
        Assert.Equal(12, s1.Gold);
    }

    [Fact]
    public void ApplyOnRest_NonOnRestTriggerEffect_NoOp()
    {
        var fake = BuildCatalogWithFakeRelic(
            id: "fake_other",
            effects: new[] { new CardEffect(
                "gainMaxHp", EffectScope.Self, null, 5, Trigger: "OnPickup") });
        var s0 = Sample(hp: 50, maxHp: 80) with { Relics = new List<string> { "fake_other" } };
        var s1 = NonBattleRelicEffects.ApplyOnRest(s0, fake);
        Assert.Equal(80, s1.MaxHp);
        Assert.Equal(50, s1.CurrentHp);
    }

    private static DataCatalog BuildCatalogWithFakeRelic(
        string id,
        IReadOnlyList<CardEffect> effects,
        bool implemented = true) =>
        RelicCatalogTestHelpers.BuildCatalogWithFakeRelic(Catalog, id, effects, implemented);
}
