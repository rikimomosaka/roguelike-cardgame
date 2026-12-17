using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Merchant;

public class MerchantActionsTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();
    private const string ShopCardId = "striker_common_step_in";

    private static RunState BaseWithInventory(int gold = 500) =>
        (RunState.NewSoloRun(
            Catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 4, 22, 0, 0, 0, TimeSpan.Zero))
         with { Gold = gold })
        with
        { ActiveMerchant = MakeInventory() };

    private static MerchantInventory MakeInventory() => new(
        Cards: ImmutableArray.Create(
            new MerchantOffer("card", ShopCardId, 50, false)),
        Relics: ImmutableArray.Create(
            new MerchantOffer("relic", "extra_max_hp", 150, false)),
        Potions: ImmutableArray.Create(
            new MerchantOffer("potion", "health_potion", 50, false)),
        DiscardSlotUsed: false,
        DiscardPrice: 75);

    private static DataCatalog BuildCatalogWithFakeRelic(
        string id,
        IReadOnlyList<CardEffect> effects,
        bool implemented = true) =>
        RelicCatalogTestHelpers.BuildCatalogWithFakeRelic(Catalog, id, effects, implemented);

    // MakeBuyCardState: 指定 cardId / price で商人在庫を組み立てた RunState を返す
    private static RunState MakeBuyCardState(DataCatalog catalog, string cardId, int price)
    {
        var inv = new MerchantInventory(
            Cards: ImmutableArray.Create(new MerchantOffer("card", cardId, price, false)),
            Relics: ImmutableArray<MerchantOffer>.Empty,
            Potions: ImmutableArray<MerchantOffer>.Empty,
            DiscardSlotUsed: false,
            DiscardPrice: 75);
        return RunState.NewSoloRun(
            catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 4, 22, 0, 0, 0, TimeSpan.Zero))
            with { ActiveMerchant = inv };
    }

    [Fact]
    public void BuyCard_SufficientGold_AddsCardDeductsGoldMarksSold()
    {
        var s0 = BaseWithInventory(500);
        var s1 = MerchantActions.BuyCard(s0, ShopCardId, Catalog);
        Assert.Equal(450, s1.Gold);
        Assert.Contains(s1.Deck, c => c.Id == ShopCardId);
        Assert.True(s1.ActiveMerchant!.Cards[0].Sold);
    }

    [Fact]
    public void BuyCard_InsufficientGold_Throws()
    {
        var s0 = BaseWithInventory(30);
        Assert.Throws<InvalidOperationException>(() =>
            MerchantActions.BuyCard(s0, ShopCardId, Catalog));
    }

    [Fact]
    public void BuyCard_AlreadySold_Throws()
    {
        var s0 = BaseWithInventory(500);
        var s1 = MerchantActions.BuyCard(s0, ShopCardId, Catalog);
        Assert.Throws<InvalidOperationException>(() =>
            MerchantActions.BuyCard(s1, ShopCardId, Catalog));
    }

    [Fact]
    public void BuyCard_UnknownId_Throws()
    {
        var s0 = BaseWithInventory(500);
        Assert.Throws<ArgumentException>(() =>
            MerchantActions.BuyCard(s0, "no_such_card", Catalog));
    }

    [Fact]
    public void BuyCard_FiresOnCardAddedToDeckTrigger()
    {
        // card_collector relic: OnCardAddedToDeck で gainGold +3
        var fake = BuildCatalogWithFakeRelic(
            id: "card_collector",
            effects: new[] { new CardEffect(
                "gainGold", EffectScope.Self, null, 3, Trigger: "OnCardAddedToDeck") });
        var s0 = MakeBuyCardState(fake, cardId: "universal_basic_attack", price: 50) with
        {
            Gold = 100,
            Relics = new List<string> { "card_collector" }
        };

        var s1 = MerchantActions.BuyCard(s0, "universal_basic_attack", fake);

        // 100 - 50 (price) + 3 (relic gainGold on OnCardAddedToDeck) = 53
        Assert.Equal(53, s1.Gold);
        Assert.Contains(s1.Deck, c => c.Id == "universal_basic_attack");
    }

    [Fact]
    public void BuyRelic_AddsRelicDeductsGoldAndAppliesPickupEffect()
    {
        var s0 = BaseWithInventory(500) with { CurrentHp = 50, MaxHp = 80 };
        var s1 = MerchantActions.BuyRelic(s0, "extra_max_hp", Catalog);
        Assert.Contains("extra_max_hp", s1.Relics);
        Assert.Equal(350, s1.Gold);
        Assert.Equal(87, s1.MaxHp);
        Assert.Equal(57, s1.CurrentHp);
    }

    [Fact]
    public void BuyRelic_LegacyInventoryWithActStartRelic_RejectsWithoutChangingState()
    {
        var reservedId = Catalog.ActStartRelicPools![2][0];
        var s0 = BaseWithInventory(500) with
        {
            ActiveMerchant = MakeInventory() with
            {
                Relics = ImmutableArray.Create(
                    new MerchantOffer("relic", reservedId, 150, false)),
            },
        };

        var ex = Assert.Throws<InvalidOperationException>(() =>
            MerchantActions.BuyRelic(s0, reservedId, Catalog));

        Assert.Contains("Act-start relic", ex.Message);
        Assert.Equal(500, s0.Gold);
        Assert.DoesNotContain(reservedId, s0.Relics);
        Assert.False(s0.ActiveMerchant!.Relics[0].Sold);
        Assert.Same(s0, MerchantActions.Leave(s0));
    }

    [Fact]
    public void BuyPotion_StagesOutside()
    {
        var s0 = BaseWithInventory(500);
        var s1 = MerchantActions.BuyPotion(s0, "health_potion", Catalog);
        Assert.Equal(450, s1.Gold);
        Assert.Equal("health_potion", s1.Backpack.Items[0].DefinitionId);
    }

    [Fact]
    public void BuyPotion_WhenFull_ReturnsUnstoredOfferForRepurchase()
    {
        var full = BaseWithInventory(500) with { Backpack = BackpackState.FromItems(["a","b","c"]) };
        var paid = MerchantActions.BuyPotion(full, "health_potion", Catalog);
        Assert.True(paid.ActiveMerchant!.Potions[0].Sold);
        Assert.True(paid.Gold < full.Gold);
        var returned = BackpackActions.Close(paid, [4], null);
        Assert.Equal(full.Gold, returned.Gold);
        Assert.False(returned.ActiveMerchant!.Potions[0].Sold);
        var retried = MerchantActions.BuyPotion(returned, "health_potion", Catalog);
        var used = RunPotionActions.UseOutsideBattle(retried, 5, Catalog);
        Assert.Equal(paid.Gold, used.Gold);
        Assert.True(used.ActiveMerchant!.Potions[0].Sold);
    }

    [Fact]
    public void Discard_RemovesCardAndMarksSlotUsed()
    {
        var s0 = BaseWithInventory(500);
        int originalLen = s0.Deck.Length;
        var s1 = MerchantActions.DiscardCard(s0, deckIndex: 0);
        Assert.Equal(originalLen - 1, s1.Deck.Length);
        Assert.Equal(425, s1.Gold);
        Assert.True(s1.ActiveMerchant!.DiscardSlotUsed);
    }

    [Fact]
    public void Discard_IncrementsDiscardUsesSoFar()
    {
        var s0 = BaseWithInventory(500);
        Assert.Equal(0, s0.DiscardUsesSoFar);
        var s1 = MerchantActions.DiscardCard(s0, 0);
        Assert.Equal(1, s1.DiscardUsesSoFar);
    }

    [Fact]
    public void Discard_AlreadyUsed_Throws()
    {
        var s0 = BaseWithInventory(500);
        var s1 = MerchantActions.DiscardCard(s0, 0);
        Assert.Throws<InvalidOperationException>(() =>
            MerchantActions.DiscardCard(s1, 0));
    }

    [Fact]
    public void Discard_InsufficientGold_Throws()
    {
        var s0 = BaseWithInventory(10);
        Assert.Throws<InvalidOperationException>(() =>
            MerchantActions.DiscardCard(s0, 0));
    }

    [Fact]
    public void Leave_IsNoOp_AndPreservesInventory()
    {
        var s0 = BaseWithInventory(500);
        var s1 = MerchantActions.Leave(s0);
        Assert.Same(s0, s1);
        Assert.NotNull(s1.ActiveMerchant);
    }

    [Fact]
    public void Leave_ThenBuy_Succeeds_BecauseInventoryPersists()
    {
        var s0 = BaseWithInventory(500);
        var s1 = MerchantActions.Leave(s0);
        var s2 = MerchantActions.BuyCard(s1, ShopCardId, Catalog);
        Assert.Equal(450, s2.Gold);
        Assert.True(s2.ActiveMerchant!.Cards[0].Sold);
    }
}
