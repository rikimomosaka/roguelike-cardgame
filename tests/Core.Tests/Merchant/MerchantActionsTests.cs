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

    private static RunState BaseWithInventory(int gold = 5000) =>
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
            new MerchantOffer("card", ShopCardId, 500, false)),
        Relics: ImmutableArray.Create(
            new MerchantOffer("relic", "extra_max_hp", 1000, false)),
        Potions: ImmutableArray.Create(
            new MerchantOffer("potion", "health_potion", 500, false)),
        DiscardSlotUsed: false,
        DiscardPrice: 500);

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
            DiscardPrice: 500);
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
        var s0 = BaseWithInventory(5000);
        var s1 = MerchantActions.BuyCard(s0, ShopCardId, Catalog);
        Assert.Equal(4500, s1.Gold);
        Assert.Contains(s1.Deck, c => c.Id == ShopCardId);
        Assert.True(s1.ActiveMerchant!.Cards[0].Sold);
    }

    [Fact]
    public void BuyCard_InsufficientGold_Throws()
    {
        var s0 = BaseWithInventory(300);
        Assert.Throws<InvalidOperationException>(() =>
            MerchantActions.BuyCard(s0, ShopCardId, Catalog));
    }

    [Fact]
    public void BuyCard_AlreadySold_Throws()
    {
        var s0 = BaseWithInventory(5000);
        var s1 = MerchantActions.BuyCard(s0, ShopCardId, Catalog);
        Assert.Throws<InvalidOperationException>(() =>
            MerchantActions.BuyCard(s1, ShopCardId, Catalog));
    }

    [Fact]
    public void BuyCard_UnknownId_Throws()
    {
        var s0 = BaseWithInventory(5000);
        Assert.Throws<ArgumentException>(() =>
            MerchantActions.BuyCard(s0, "no_such_card", Catalog));
    }

    [Fact]
    public void BuyCard_FiresOnCardAddedToDeckTrigger()
    {
        // card_collector relic: OnCardAddedToDeck で gainGold +30
        var fake = BuildCatalogWithFakeRelic(
            id: "card_collector",
            effects: new[] { new CardEffect(
                "gainGold", EffectScope.Self, null, 30, Trigger: "OnCardAddedToDeck") });
        var s0 = MakeBuyCardState(fake, cardId: "universal_basic_attack", price: 500) with
        {
            Gold = 1000,
            Relics = new List<string> { "card_collector" }
        };

        var s1 = MerchantActions.BuyCard(s0, "universal_basic_attack", fake);

        // 1000 - 500 (price) + 30 (relic gainGold on OnCardAddedToDeck) = 530
        Assert.Equal(530, s1.Gold);
        Assert.Contains(s1.Deck, c => c.Id == "universal_basic_attack");
    }

    [Fact]
    public void BuyRelic_AddsRelicDeductsGoldAndAppliesPickupEffect()
    {
        var s0 = BaseWithInventory(5000) with { CurrentHp = 50, MaxHp = 80 };
        var s1 = MerchantActions.BuyRelic(s0, "extra_max_hp", Catalog);
        Assert.Contains("extra_max_hp", s1.Relics);
        Assert.Equal(4000, s1.Gold);
        Assert.Equal(87, s1.MaxHp);
        Assert.Equal(57, s1.CurrentHp);
    }

    [Fact]
    public void BuyRelic_LegacyInventoryWithActStartRelic_RejectsWithoutChangingState()
    {
        var reservedId = Catalog.ActStartRelicPools![2][0];
        var s0 = BaseWithInventory(5000) with
        {
            ActiveMerchant = MakeInventory() with
            {
                Relics = ImmutableArray.Create(
                    new MerchantOffer("relic", reservedId, 1000, false)),
            },
        };

        var ex = Assert.Throws<InvalidOperationException>(() =>
            MerchantActions.BuyRelic(s0, reservedId, Catalog));

        Assert.Contains("Act-start relic", ex.Message);
        Assert.Equal(5000, s0.Gold);
        Assert.DoesNotContain(reservedId, s0.Relics);
        Assert.False(s0.ActiveMerchant!.Relics[0].Sold);
        Assert.Same(s0, MerchantActions.Leave(s0));
    }

    [Fact]
    public void BuyPotion_StoresImmediately()
    {
        var s0 = BaseWithInventory(5000);
        var s1 = MerchantActions.BuyPotion(s0, "health_potion", Catalog);
        Assert.Equal(4500, s1.Gold);
        Assert.Equal("health_potion", s1.Backpack.Items[0].DefinitionId);
        Assert.False(s1.Backpack.NeedsSorting);
        Assert.True(s1.Backpack.IsValid());
        Assert.True(s1.ActiveMerchant!.Potions[0].Sold);
    }

    [Fact]
    public void BuyPotion_WhenFull_RequiresConfirmationAndAllowsDiscardSwapOrUse()
    {
        var full = BaseWithInventory(5000) with { Backpack = BackpackState.FromItems(["a","b","c"]) };
        Assert.Throws<InvalidOperationException>(() => MerchantActions.BuyPotion(full, "health_potion", Catalog));
        var paid = MerchantActions.BuyPotion(full, "health_potion", Catalog, confirmFull: true);
        paid = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(paid));
        Assert.True(paid.ActiveMerchant!.Potions[0].Sold);
        Assert.Equal(full.Gold - 500, paid.Gold);
        Assert.Null(paid.Backpack.Get(4).Position);
        var discarded = BackpackActions.Close(paid, [4], null);
        Assert.Equal(paid.Gold, discarded.Gold);
        Assert.True(discarded.ActiveMerchant!.Potions[0].Sold);
        Assert.Throws<InvalidOperationException>(() => MerchantActions.BuyPotion(discarded, "health_potion", Catalog, true));
        var swapped = BackpackActions.Move(BackpackActions.Move(paid, 2, null), 4, new(1, 0));
        var stored = BackpackActions.Close(swapped, [2], null);
        Assert.False(stored.Backpack.NeedsSorting);
        Assert.True(stored.Backpack.IsValid());
        Assert.Contains("health_potion", stored.AcquiredPotionIds);
        var used = RunPotionActions.UseOutsideBattle(paid, 4, Catalog);
        Assert.Equal(paid.Gold, used.Gold);
        Assert.True(used.ActiveMerchant!.Potions[0].Sold);
    }

    [Fact]
    public void LegacyPendingPurchaseStillRefundsItsSavedPrice()
    {
        var original = BaseWithInventory(5000);
        var shop = original.ActiveMerchant!;
        var pending = original with
        {
            ActiveMerchant = shop with { Potions = [shop.Potions[0] with { Sold = true, Price = 480 }] },
            Backpack = original.Backpack.Receive(Catalog.Potions["health_potion"], Receipt.Merchant),
        };
        var returned = BackpackActions.Close(pending, [1], null);
        Assert.Equal(5480, returned.Gold);
        Assert.False(returned.ActiveMerchant!.Potions[0].Sold);
    }

    [Fact]
    public void Discard_RemovesCardAndMarksSlotUsed()
    {
        var s0 = BaseWithInventory(5000);
        int originalLen = s0.Deck.Length;
        var s1 = MerchantActions.DiscardCard(s0, deckIndex: 0);
        Assert.Equal(originalLen - 1, s1.Deck.Length);
        Assert.Equal(4500, s1.Gold);
        Assert.True(s1.ActiveMerchant!.DiscardSlotUsed);
    }

    [Fact]
    public void Discard_IncrementsDiscardUsesSoFar()
    {
        var s0 = BaseWithInventory(5000);
        Assert.Equal(0, s0.DiscardUsesSoFar);
        var s1 = MerchantActions.DiscardCard(s0, 0);
        Assert.Equal(1, s1.DiscardUsesSoFar);
    }

    [Fact]
    public void Discard_AlreadyUsed_Throws()
    {
        var s0 = BaseWithInventory(5000);
        var s1 = MerchantActions.DiscardCard(s0, 0);
        Assert.Throws<InvalidOperationException>(() =>
            MerchantActions.DiscardCard(s1, 0));
    }

    [Fact]
    public void Discard_InsufficientGold_Throws()
    {
        var s0 = BaseWithInventory(100);
        Assert.Throws<InvalidOperationException>(() =>
            MerchantActions.DiscardCard(s0, 0));
    }

    [Fact]
    public void Leave_IsNoOp_AndPreservesInventory()
    {
        var s0 = BaseWithInventory(5000);
        var s1 = MerchantActions.Leave(s0);
        Assert.Same(s0, s1);
        Assert.NotNull(s1.ActiveMerchant);
    }

    [Fact]
    public void Leave_ThenBuy_Succeeds_BecauseInventoryPersists()
    {
        var s0 = BaseWithInventory(5000);
        var s1 = MerchantActions.Leave(s0);
        var s2 = MerchantActions.BuyCard(s1, ShopCardId, Catalog);
        Assert.Equal(4500, s2.Gold);
        Assert.True(s2.ActiveMerchant!.Cards[0].Sold);
    }
}
