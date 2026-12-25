using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Merchant;

public class MerchantInventoryGeneratorTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    private static RunState Base() =>
        RunState.NewSoloRun(
            Catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 4, 22, 0, 0, 0, TimeSpan.Zero));

    [Fact]
    public void Generate_Yields5Cards2Relics3Potions_AllUnsold()
    {
        var inv = MerchantInventoryGenerator.Generate(
            Catalog, Catalog.MerchantPrices!, Base(), new SequentialRng(1UL));
        Assert.Equal(5, inv.Cards.Length);
        Assert.Equal(2, inv.Relics.Length);
        Assert.Equal(3, inv.Potions.Length);
        Assert.All(inv.Cards.Concat(inv.Relics).Concat(inv.Potions), o => Assert.False(o.Sold));
        Assert.False(inv.DiscardSlotUsed);
        Assert.Equal(500, inv.DiscardPrice);
    }

    private sealed class EdgeRng(bool high) : IRng
    {
        public int NextInt(int minInclusive, int maxExclusive) => high ? maxExclusive - 1 : minInclusive;
        public double NextDouble() => throw new NotSupportedException();
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Discard_PriceIncreasesOnlyAfterUse_EvenAcrossSaves(bool high)
    {
        var state = Base() with { Gold = 2250, Relics = new[] { "merchant_scale" } };
        foreach (int price in new[] { 500, 750, 1000 })
        {
            var inv = MerchantInventoryGenerator.Generate(Catalog, Catalog.MerchantPrices!, state, new EdgeRng(high));
            Assert.Equal(price, inv.DiscardPrice);
            var after = MerchantActions.DiscardCard(state with { ActiveMerchant = inv }, 0, Catalog);
            Assert.Equal(state.Gold - price, after.Gold);
            state = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(after));
            Assert.True(state.ActiveMerchant!.DiscardSlotUsed);
            Assert.Equal(price, state.ActiveMerchant.DiscardPrice);
            Assert.Throws<InvalidOperationException>(() => MerchantActions.DiscardCard(state, 0, Catalog));
        }
        Assert.Equal(3, state.DiscardUsesSoFar);
        Assert.Equal(0, state.Gold);
    }

    [Fact]
    public void Discard_RespectsAlreadyQuotedPriceUntilNextShop()
    {
        var inv = MerchantInventoryGenerator.Generate(Catalog, Catalog.MerchantPrices!, Base(), new EdgeRng(false));
        var quoted = Base() with { ActiveMerchant = inv with { DiscardPrice = 570 } };
        var resumed = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(quoted));
        var after = MerchantActions.DiscardCard(resumed, 0, Catalog);
        Assert.Equal(quoted.Gold - 570, after.Gold);
        var next = MerchantInventoryGenerator.Generate(Catalog, Catalog.MerchantPrices!, after, new EdgeRng(true));
        Assert.Equal(750, next.DiscardPrice);
    }

    [Fact]
    public void Generate_AllProductsVaryWithinRarityBandAndRoundToTens()
    {
        var prices = Catalog.MerchantPrices!;
        var rarities = new[] { CardRarity.Common, CardRarity.Rare, CardRarity.Epic };
        Assert.Equal(new[] { 500, 800, 1500 }, rarities.Select(r => prices.Cards[r]));
        Assert.Equal(new[] { 1000, 1400, 1800 }, rarities.Select(r => prices.Relics[r]));
        Assert.Equal(new[] { 500, 750, 1000 }, rarities.Select(r => prices.Potions[r]));
        var variations = new HashSet<(string kind, int sign)>();
        void Check(string kind, int price, int basis)
        {
            Assert.InRange(price, basis * 8 / 10, basis * 12 / 10);
            Assert.Equal(0, price % 10);
            variations.Add((kind, Math.Sign(price - basis)));
        }
        for (ulong seed = 1; seed <= 32; seed++)
        {
            var inv = MerchantInventoryGenerator.Generate(Catalog, prices, Base(), new SequentialRng(seed));
            foreach (var o in inv.Cards) Check(o.Kind, o.Price, prices.Cards[Catalog.Cards[o.Id].Rarity]);
            foreach (var o in inv.Relics) Check(o.Kind, o.Price, prices.Relics[Catalog.Relics[o.Id].Rarity]);
            foreach (var o in inv.Potions)
            {
                var item = Catalog.Potions[o.Id];
                Check(item.IsPotion ? "potion" : "consumable", o.Price, prices.Potions[item.Rarity]);
            }
            Assert.Equal(500, inv.DiscardPrice);
        }
        foreach (var kind in new[] { "card", "relic", "potion", "consumable" })
        {
            Assert.Contains((kind, -1), variations);
            Assert.Contains((kind, 1), variations);
        }
    }

    [Fact]
    public void Generate_UniqueIdsWithinCategory()
    {
        var inv = MerchantInventoryGenerator.Generate(
            Catalog, Catalog.MerchantPrices!, Base(), new SequentialRng(3UL));
        Assert.Equal(inv.Cards.Length, inv.Cards.Select(c => c.Id).Distinct().Count());
        Assert.Equal(inv.Relics.Length, inv.Relics.Select(r => r.Id).Distinct().Count());
    }

    [Fact]
    public void Generate_ExcludesOwnedRelics()
    {
        var s = Base() with
        {
            Relics = Catalog.Relics.Keys.Take(Catalog.Relics.Count - 1).ToList()
        };
        var inv = MerchantInventoryGenerator.Generate(
            Catalog, Catalog.MerchantPrices!, s, new SequentialRng(4UL));
        foreach (var offer in inv.Relics)
            Assert.DoesNotContain(offer.Id, s.Relics);
    }

    [Fact]
    public void Generate_ExcludesRelicsReservedByEveryActStartPool()
    {
        var prices = Catalog.MerchantPrices!;
        var reserved = RelicPoolHelper.GetActStartReservedIds(Catalog);
        var eligibleNormal = RelicPoolHelper.GetNormalAcquisitionRelics(Catalog)
            .Where(relic => prices.Relics.ContainsKey(relic.Rarity))
            .ToArray();
        var onlyUnownedNormal = eligibleNormal.Take(2).Select(relic => relic.Id).ToArray();
        var s = Base() with
        {
            Relics = eligibleNormal.Skip(2).Select(relic => relic.Id).ToArray(),
        };

        var inv = MerchantInventoryGenerator.Generate(
            Catalog, prices, s, new SequentialRng(17UL));

        Assert.Equal(2, inv.Relics.Length);
        Assert.All(inv.Relics, offer => Assert.DoesNotContain(offer.Id, reserved));
        Assert.Equal(
            onlyUnownedNormal.OrderBy(id => id),
            inv.Relics.Select(offer => offer.Id).OrderBy(id => id));
    }

    [Fact]
    public void Generate_Deterministic_SameSeedSameOutput()
    {
        var a = MerchantInventoryGenerator.Generate(
            Catalog, Catalog.MerchantPrices!, Base(), new SequentialRng(99UL));
        var b = MerchantInventoryGenerator.Generate(
            Catalog, Catalog.MerchantPrices!, Base(), new SequentialRng(99UL));
        var run = MerchantActions.Leave(Base() with { ActiveMerchant = a });
        var saved = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(run)).ActiveMerchant!;
        foreach (var inv in new[] { b, saved })
        {
            Assert.Equal(a.Cards.ToArray(), inv.Cards.ToArray());
            Assert.Equal(a.Relics.ToArray(), inv.Relics.ToArray());
            Assert.Equal(a.Potions.ToArray(), inv.Potions.ToArray());
            Assert.Equal(a.DiscardPrice, inv.DiscardPrice);
        }
    }

    /// <summary>
    /// Token rarity (=5) のカードは reward_ プレフィックスを持っていても
    /// 商人の在庫に並ばない。MerchantPrices.Cards に Token 価格は無いので
    /// `prices.Cards.ContainsKey(c.Rarity)` でも除外されるが、明示的な
    /// 防御フィルタで意図を明確化する (Phase 10.5.G)。
    /// </summary>
    [Fact]
    public void Generate_ExcludesTokenRarityCardsFromMerchantInventory()
    {
        var tokenCard = new CardDefinition(
            Id: "reward_token_test",
            Name: "テストトークン",
            DisplayName: null,
            Rarity: CardRarity.Token,
            CardType: CardType.Status,
            Cost: null,
            UpgradedCost: null,
            Effects: System.Array.Empty<CardEffect>(),
            UpgradedEffects: null,
            Keywords: null,
            PoolClass: CardPoolClass.Striker,
            PoolKinds: new[] { CardPoolKind.Reward });
        var augmentedCards = Catalog.Cards
            .Concat(new[] { new KeyValuePair<string, CardDefinition>(tokenCard.Id, tokenCard) })
            .ToDictionary(kv => kv.Key, kv => kv.Value);
        var augmented = Catalog with { Cards = augmentedCards };
        for (ulong seed = 1; seed < 30; seed++)
        {
            var inv = MerchantInventoryGenerator.Generate(
                augmented, augmented.MerchantPrices!, Base(), new SequentialRng(seed));
            Assert.DoesNotContain("reward_token_test", inv.Cards.Select(o => o.Id));
        }
    }

    [Fact]
    public void Generate_CardSlotsAreThreeClassRewardsThenTwoUniversalRewards()
    {
        var cards = new[]
        {
            PoolCard("class_1", CardPoolClass.Striker),
            PoolCard("class_2", CardPoolClass.Striker),
            PoolCard("class_3", CardPoolClass.Striker),
            PoolCard("universal_1", CardPoolClass.Universal),
            PoolCard("universal_2", CardPoolClass.Universal),
            PoolCard("wrong_class", CardPoolClass.Guardian),
            PoolCard("reward_external", null, Array.Empty<CardPoolKind>()),
            PoolCard("restricted", CardPoolClass.Striker, eligibleCharacterIds: new[] { "another_character" }),
        };
        var catalog = Catalog with
        {
            Cards = cards.ToDictionary(card => card.Id, StringComparer.Ordinal),
        };

        var inventory = MerchantInventoryGenerator.Generate(
            catalog, catalog.MerchantPrices!, Base(), new SequentialRng(21UL));

        Assert.Equal(5, inventory.Cards.Length);
        Assert.All(inventory.Cards.Take(3), offer =>
            Assert.Equal(CardPoolClass.Striker, catalog.Cards[offer.Id].PoolClass));
        Assert.All(inventory.Cards.Skip(3), offer =>
            Assert.Equal(CardPoolClass.Universal, catalog.Cards[offer.Id].PoolClass));
    }

    [Fact]
    public void Generate_DoesNotCrossFillCardSlotsWhenOnePoolIsShort()
    {
        var cards = new[]
        {
            PoolCard("class_only", CardPoolClass.Striker),
            PoolCard("universal_1", CardPoolClass.Universal),
            PoolCard("universal_2", CardPoolClass.Universal),
            PoolCard("universal_3", CardPoolClass.Universal),
            PoolCard("universal_4", CardPoolClass.Universal),
        };
        var catalog = Catalog with
        {
            Cards = cards.ToDictionary(card => card.Id, StringComparer.Ordinal),
        };

        var inventory = MerchantInventoryGenerator.Generate(
            catalog, catalog.MerchantPrices!, Base(), new SequentialRng(22UL));

        Assert.Equal(3, inventory.Cards.Length);
        Assert.Single(inventory.Cards.Where(offer => offer.Id == "class_only"));
        Assert.Equal(2, inventory.Cards.Count(offer => offer.Id.StartsWith("universal_", StringComparison.Ordinal)));
    }

    private static CardDefinition PoolCard(
        string id,
        CardPoolClass? poolClass,
        IReadOnlyList<CardPoolKind>? poolKinds = null,
        IReadOnlyList<string>? eligibleCharacterIds = null) =>
        new(
            Id: id,
            Name: id,
            DisplayName: null,
            Rarity: CardRarity.Common,
            CardType: CardType.Skill,
            Cost: 1,
            UpgradedCost: null,
            Effects: Array.Empty<CardEffect>(),
            UpgradedEffects: null,
            Keywords: null,
            PoolClass: poolClass,
            PoolKinds: poolKinds ?? new[] { CardPoolKind.Reward },
            EligibleCharacterIds: eligibleCharacterIds);

    // ---- Phase 10.6.B T4: shopPriceMultiplier helpers ----

    /// <summary>
    /// フェイクレリックを所持した RunState を生成する。
    /// Relics リストに relicId を追加するだけ。ベース状態は Base() に準ずる。
    /// </summary>
    private static RunState MakeRunStateWithRelics(DataCatalog catalog, string relicId) =>
        RunState.NewSoloRun(
            catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 4, 22, 0, 0, 0, TimeSpan.Zero))
        with { Relics = new[] { relicId } };

    /// <summary>
    /// 全レアリティ → <paramref name="perItem"/> gold、DiscardSlotPrice = <paramref name="discardSlot"/> の
    /// フラットな MerchantPrices を生成する。
    /// </summary>
    private static MerchantPrices MakeFlatMerchantPrices(int perItem, int discardSlot)
    {
        var rarities = new[] {
            CardRarity.Promo, CardRarity.Common, CardRarity.Rare,
            CardRarity.Epic, CardRarity.Legendary
        };
        var dict = rarities.ToImmutableDictionary(r => r, _ => perItem);
        return new MerchantPrices(
            Cards:  dict,
            Relics: dict,
            Potions: dict,
            DiscardSlotPrice: discardSlot);
    }

    // ---- Phase 10.6.B T4: shopPriceMultiplier tests ----

    [Fact]
    public void Generate_WithShopPriceMultiplier_DiscountsOnlyProducts()
    {
        var fake = RelicCatalogTestHelpers.BuildCatalogWithFakeRelic(Catalog,
            "loyalty",
            new[] { new CardEffect("shopPriceMultiplier", EffectScope.Self, null, -20, Trigger: "Passive") });
        var s = MakeRunStateWithRelics(fake, "loyalty");
        var prices = MakeFlatMerchantPrices(perItem: 1000, discardSlot: 500);
        var inv = MerchantInventoryGenerator.Generate(fake, prices, s, new EdgeRng(false));

        foreach (var offer in inv.Cards)   Assert.Equal(640, offer.Price);
        foreach (var offer in inv.Relics)  Assert.Equal(640, offer.Price);
        foreach (var offer in inv.Potions) Assert.Equal(640, offer.Price);
        Assert.Equal(500, inv.DiscardPrice);
    }

    [Fact]
    public void Generate_WithExtremeNegativeMultiplier_FloorPriceAtTen()
    {
        var fake = RelicCatalogTestHelpers.BuildCatalogWithFakeRelic(Catalog,
            "extreme",
            new[] { new CardEffect("shopPriceMultiplier", EffectScope.Self, null, -200, Trigger: "Passive") });
        var s = MakeRunStateWithRelics(fake, "extreme");
        var prices = MakeFlatMerchantPrices(perItem: 1000, discardSlot: 500);

        var inv = MerchantInventoryGenerator.Generate(fake, prices, s, new EdgeRng(true));

        foreach (var offer in inv.Cards)   Assert.Equal(10, offer.Price);
        foreach (var offer in inv.Relics)  Assert.Equal(10, offer.Price);
        foreach (var offer in inv.Potions) Assert.Equal(10, offer.Price);
        Assert.Equal(500, inv.DiscardPrice);
    }

    [Fact]
    public void Generate_WithPositiveMultiplier_IncreasesPrice()
    {
        var fake = RelicCatalogTestHelpers.BuildCatalogWithFakeRelic(Catalog,
            "cursed_premium",
            new[] { new CardEffect("shopPriceMultiplier", EffectScope.Self, null, 30, Trigger: "Passive") });
        var s = MakeRunStateWithRelics(fake, "cursed_premium");
        var prices = MakeFlatMerchantPrices(perItem: 1000, discardSlot: 500);

        var inv = MerchantInventoryGenerator.Generate(fake, prices, s, new EdgeRng(true));

        foreach (var offer in inv.Cards)   Assert.Equal(1560, offer.Price);
        foreach (var offer in inv.Relics)  Assert.Equal(1560, offer.Price);
        foreach (var offer in inv.Potions) Assert.Equal(1560, offer.Price);
        Assert.Equal(500, inv.DiscardPrice);
    }
}
