using System.Collections.Generic;
using System.Collections.Immutable;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Rewards;

public class RewardApplierTests
{
    private static readonly DataCatalog Cat = EmbeddedDataLoader.LoadCatalog();
    private const string ChoiceOne = "striker_common_step_in";
    private const string ChoiceTwo = "striker_common_chain_fang";
    private const string ChoiceThree = "striker_common_rising_break";

    private static DataCatalog BuildCatalogWithFakeRelic(
        string id,
        IReadOnlyList<CardEffect> effects,
        bool implemented = true) =>
        RelicCatalogTestHelpers.BuildCatalogWithFakeRelic(Cat, id, effects, implemented);

    private static RunState StateWithReward(RewardState r)
    {
        return TestRunStates.FreshDefault(Cat) with { ActiveReward = r };
    }

    [Fact]
    public void RewardDestinationCanChangeBeforeCloseWithoutRollingBackOtherItems()
    {
        var state = StateWithReward(new RewardState(0, true, null, true,
            [ChoiceOne, ChoiceTwo], CardRewardStatus.Pending)) with
        {
            Backpack = BackpackState.FromItems(["health_potion"]),
        };
        var staged = BackpackActions.ChooseCard(state, ChoiceOne, Cat);
        Assert.Throws<InvalidOperationException>(() => RewardApplier.PickCard(staged, ChoiceTwo, Cat));
        Assert.Throws<InvalidOperationException>(() => RewardApplier.Proceed(staged));
        var moved = BackpackActions.Move(BackpackActions.Move(staged, 1, new(2, 0)), 2, new(0, 0));
        var restored = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(moved));
        var retry = BackpackActions.Reselect(restored, 2);
        Assert.Equal(new PackPosition(2, 0), retry.Backpack.Get(1).Position);
        Assert.Single(retry.Backpack.Items);
        Assert.Equal(ChoiceTwo, RewardApplier.PickCard(retry, ChoiceTwo, Cat).Deck.Last().Id);

        var closed = BackpackActions.Close(restored, [], 2);
        Assert.Equal(CardRewardStatus.Claimed, closed.ActiveReward!.CardStatus);
        Assert.True(closed.Backpack.Get(2).Consumable);
        Assert.Equal(state.Deck.Length, closed.Deck.Length);
        Assert.Throws<InvalidOperationException>(() => BackpackActions.Reselect(closed, 2));
        Assert.Throws<InvalidOperationException>(() => RewardApplier.PickCard(closed, ChoiceTwo, Cat));
    }

    [Fact]
    public void ApplyGold_AddsGoldAndMarksClaimed()
    {
        var s = StateWithReward(new RewardState(15, false, null, true,
            ImmutableArray<string>.Empty, CardRewardStatus.Claimed));
        var next = RewardApplier.ApplyGold(s);
        Assert.Equal(s.Gold + 15, next.Gold);
        Assert.True(next.ActiveReward!.GoldClaimed);
    }

    [Fact]
    public void ApplyPotion_FullBag_StagesOutside()
    {
        var s = StateWithReward(new RewardState(0, true, "health_potion", false,
            ImmutableArray<string>.Empty, CardRewardStatus.Claimed));
        s = s with { Backpack = BackpackState.FromItems(["a", "b", "c"]) };
        Assert.Same(s, RewardApplier.ApplyPotion(s, Cat, autoOnly: true));
        var staged = RewardApplier.ApplyPotion(s, Cat);
        Assert.Null(staged.Backpack.Get(4).Position);
        var skipped = BackpackActions.Close(staged, [4], null);
        Assert.Empty(skipped.AcquiredPotionIds);
        Assert.False(skipped.ActiveReward!.PotionClaimed);
        Assert.Null(RewardApplier.Proceed(skipped).ActiveReward);
        var retry = RewardApplier.ApplyPotion(skipped, Cat);
        Assert.Equal("health_potion", retry.Backpack.Get(5).DefinitionId);
        Assert.Throws<InvalidOperationException>(() => BackpackActions.Close(retry, [4], null));
        var used = RunPotionActions.UseOutsideBattle(retry, 5, Cat);
        Assert.True(used.ActiveReward!.PotionClaimed);
        Assert.Throws<InvalidOperationException>(() => RewardApplier.ApplyPotion(used, Cat));
    }

    [Fact]
    public void DiscardingAutoStoredRewardAfterReloadDoesNotRestoreIt()
    {
        var state = StateWithReward(new RewardState(0, true, "health_potion", false,
            [ChoiceOne], CardRewardStatus.Pending)) with { Backpack = BackpackState.FromItems(["health_potion"]) };
        var staged = RewardApplier.ApplyPotion(state, Cat);
        var moved = BackpackActions.Move(staged, 2, null);
        var outside = BackpackActions.Move(moved, 1, null);
        var restored = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(outside));
        Assert.Throws<InvalidOperationException>(() => BackpackActions.Close(restored, [2], null));
        var saved = BackpackActions.Close(restored, [1, 2], null);
        Assert.Empty(saved.Backpack.Items);
        Assert.Throws<InvalidOperationException>(() => RewardApplier.ApplyPotion(saved, Cat));
        Assert.True(saved.ActiveReward!.PotionClaimed);
        Assert.Contains("health_potion", saved.AcquiredPotionIds);
        var withCard = BackpackActions.ChooseCard(saved, ChoiceOne, Cat);
        var returned = BackpackActions.Close(withCard, [3], 3);
        Assert.Equal(CardRewardStatus.Pending, returned.ActiveReward!.CardStatus);
        Assert.Equal(ChoiceOne, RewardApplier.PickCard(returned, ChoiceOne, Cat).Deck.Last().Id);
    }

    [Fact]
    public void ApplyPotion_EmptySlot_Receives()
    {
        var s = StateWithReward(new RewardState(0, true, "health_potion", false,
            ImmutableArray<string>.Empty, CardRewardStatus.Claimed));
        s = s with { Backpack = BackpackState.FromItems(["a", "", ""]) };
        var next = RewardApplier.ApplyPotion(s, Cat);
        Assert.Equal("health_potion", next.Backpack.Items[1].DefinitionId);
        Assert.Equal(new PackPosition(1, 0), next.Backpack.Get(2).Position);
        Assert.False(next.Backpack.NeedsSorting);
        Assert.True(next.ActiveReward!.PotionClaimed);
    }

    [Fact]
    public void BulkClaimUsesTheActualShapeAndSpaceAfterRelicPickup()
    {
        var bag = BackpackState.FromItems(["a", "b", "c"]);
        var reward = new RewardState(0, true, "ward_token", false, [], CardRewardStatus.Claimed,
            RelicId: "wide_backpack", RelicClaimed: false);
        var run = StateWithReward(reward) with { Backpack = bag };
        var token = RewardApplier.ApplyPotion(run, Cat, autoOnly: true);
        Assert.Equal(new PackPosition(0, 2), token.Backpack.Get(4).Position);
        Assert.True(token.Backpack.IsValid());
        Assert.Contains("ward_token", token.AcquiredPotionIds);

        run = run with { ActiveReward = reward with { PotionId = "fire_potion" } };
        Assert.Same(run, RewardApplier.ApplyPotion(run, Cat, autoOnly: true));
        var expanded = RewardApplier.ClaimRelic(run, Cat);
        var stored = RewardApplier.ApplyPotion(expanded, Cat, autoOnly: true);
        Assert.Equal(new PackPosition(3, 0), stored.Backpack.Get(4).Position);
        Assert.False(stored.Backpack.NeedsSorting);
        Assert.True(stored.Backpack.IsValid());
    }

    [Fact]
    public void PickCard_AddsToDeckAndMarksClaimed()
    {
        var choices = ImmutableArray.Create(ChoiceOne, ChoiceTwo, ChoiceThree);
        var s = StateWithReward(new RewardState(0, true, null, true, choices, CardRewardStatus.Pending));
        var next = RewardApplier.PickCard(s, ChoiceTwo, Cat);
        Assert.Contains(next.Deck, ci => ci.Id == ChoiceTwo);
        Assert.Equal(CardRewardStatus.Claimed, next.ActiveReward!.CardStatus);
    }

    [Fact]
    public void PickCard_UnknownChoice_Throws()
    {
        var choices = ImmutableArray.Create(ChoiceOne);
        var s = StateWithReward(new RewardState(0, true, null, true, choices, CardRewardStatus.Pending));
        Assert.Throws<System.ArgumentException>(() => RewardApplier.PickCard(s, "reward_common_99", Cat));
    }

    [Fact]
    public void Proceed_AllComplete_ClearsActiveReward()
    {
        var s = StateWithReward(new RewardState(0, true, null, true,
            ImmutableArray<string>.Empty, CardRewardStatus.Claimed));
        var next = RewardApplier.Proceed(s);
        Assert.Null(next.ActiveReward);
    }

    [Fact]
    public void Proceed_IncompleteReward_StillClearsActiveReward()
    {
        // Phase 5 UX: Proceed must succeed even when gold/potion/card are unresolved,
        // so the player can always dismiss the reward popup.
        var choices = ImmutableArray.Create(ChoiceOne, ChoiceTwo, ChoiceThree);
        var s = StateWithReward(new RewardState(15, false, "health_potion", false, choices, CardRewardStatus.Pending));
        var next = RewardApplier.Proceed(s);
        Assert.Null(next.ActiveReward);
    }

    [Fact]
    public void PickCard_AfterSkip_AllowsClaim()
    {
        // Phase 5 UX: skipping is reversible until the player moves to the next node.
        var choices = ImmutableArray.Create(ChoiceOne, ChoiceTwo, ChoiceThree);
        var s = StateWithReward(new RewardState(0, true, null, true, choices, CardRewardStatus.Skipped));
        var next = RewardApplier.PickCard(s, ChoiceTwo, Cat);
        Assert.Contains(next.Deck, ci => ci.Id == ChoiceTwo);
        Assert.Equal(CardRewardStatus.Claimed, next.ActiveReward!.CardStatus);
    }

    [Fact]
    public void PickCard_AfterClaim_Throws()
    {
        var choices = ImmutableArray.Create(ChoiceOne, ChoiceTwo, ChoiceThree);
        var s = StateWithReward(new RewardState(0, true, null, true, choices, CardRewardStatus.Claimed));
        Assert.Throws<System.InvalidOperationException>(() => RewardApplier.PickCard(s, ChoiceTwo, Cat));
    }

    [Fact]
    public void Move_UnknownItem_Throws()
    {
        var s = TestRunStates.FreshDefault(Cat) with
        { Backpack = BackpackState.FromItems(["health_potion", "", ""]) };
        Assert.Throws<System.InvalidOperationException>(() => BackpackActions.Move(s, 2, null));
    }

    [Fact]
    public void Close_RemovesConfirmedItemOnly()
    {
        var s = TestRunStates.FreshDefault(Cat) with
        { Backpack = BackpackState.FromItems(["health_potion", "swift_potion", ""]) };
        var next = BackpackActions.Close(BackpackActions.Move(s, 1, null), [1], null);
        Assert.Equal("swift_potion", Assert.Single(next.Backpack.Items).DefinitionId);
    }

    [Fact]
    public void ClaimRelic_AddsRelicToRunStateAndMarksClaimed()
    {
        var s = StateWithReward(new RewardState(
            Gold: 0, GoldClaimed: true,
            PotionId: null, PotionClaimed: true,
            CardChoices: ImmutableArray<string>.Empty,
            CardStatus: CardRewardStatus.Claimed,
            RelicId: "burning_blood",
            RelicClaimed: false));
        var next = RewardApplier.ClaimRelic(s, Cat);
        Assert.Contains("burning_blood", next.Relics);
        Assert.True(next.ActiveReward!.RelicClaimed);
    }

    [Fact]
    public void ClaimRelic_LegacyRewardWithActStartRelic_RejectsButCanBeSkipped()
    {
        var reservedId = Cat.ActStartRelicPools![3][0];
        var s = StateWithReward(new RewardState(
            Gold: 0, GoldClaimed: true,
            PotionId: null, PotionClaimed: true,
            CardChoices: ImmutableArray<string>.Empty,
            CardStatus: CardRewardStatus.Claimed,
            RelicId: reservedId,
            RelicClaimed: false));

        var ex = Assert.Throws<System.InvalidOperationException>(() =>
            RewardApplier.ClaimRelic(s, Cat));

        Assert.Contains("Act-start relic", ex.Message);
        Assert.DoesNotContain(reservedId, s.Relics);
        Assert.False(s.ActiveReward!.RelicClaimed);
        Assert.Null(RewardApplier.Proceed(s).ActiveReward);
    }

    [Fact]
    public void ClaimRelic_AlreadyClaimed_Throws()
    {
        var s = StateWithReward(new RewardState(
            0, true, null, true,
            ImmutableArray<string>.Empty, CardRewardStatus.Claimed,
            RelicId: "burning_blood", RelicClaimed: true));
        Assert.Throws<System.InvalidOperationException>(() => RewardApplier.ClaimRelic(s, Cat));
    }

    [Fact]
    public void ClaimRelic_NoActiveReward_Throws()
    {
        var s = TestRunStates.FreshDefault(Cat);
        Assert.Throws<System.InvalidOperationException>(() => RewardApplier.ClaimRelic(s, Cat));
    }

    [Fact]
    public void ClaimRelic_NoRelicInReward_Throws()
    {
        var s = StateWithReward(new RewardState(
            0, true, null, true,
            ImmutableArray<string>.Empty, CardRewardStatus.Claimed,
            RelicId: null, RelicClaimed: true));
        Assert.Throws<System.InvalidOperationException>(() => RewardApplier.ClaimRelic(s, Cat));
    }

    [Fact]
    public void ClaimRelic_AddsRelicAndClearsRewardState()
    {
        var s0 = StateWithReward(new RewardState(
            0, true, null, true,
            ImmutableArray<string>.Empty, CardRewardStatus.Claimed,
            RelicId: "extra_max_hp", RelicClaimed: false)) with
        { CurrentHp = 50, MaxHp = 80 };
        var s1 = RewardApplier.ClaimRelic(s0, Cat);
        Assert.Contains("extra_max_hp", s1.Relics);
        Assert.True(s1.ActiveReward!.RelicClaimed);
        Assert.Equal(87, s1.MaxHp);
        Assert.Equal(57, s1.CurrentHp);
    }

    [Fact]
    public void PickCard_FiresOnCardAddedToDeckTrigger()
    {
        // OnCardAddedToDeck トリガーを持つレリックが装備されていると
        // PickCard 経由でも gainGold 効果が発火することを確認 (Phase 10.6.A T7)
        var fake = BuildCatalogWithFakeRelic(
            id: "card_collector",
            effects: new[] { new CardEffect(
                "gainGold", EffectScope.Self, null, 3, Trigger: "OnCardAddedToDeck") });
        var choices = ImmutableArray.Create("universal_basic_attack", "universal_basic_defense", "bash");
        var s0 = StateWithReward(new RewardState(0, true, null, true, choices, CardRewardStatus.Pending)) with
        {
            Gold = 50,
            Relics = new List<string> { "card_collector" }
        };

        var s1 = RewardApplier.PickCard(s0, "universal_basic_attack", fake);

        Assert.Equal(53, s1.Gold);  // 50 + 3 (relic gainGold on card added)
        Assert.Contains(s1.Deck, c => c.Id == "universal_basic_attack");
        Assert.Equal(CardRewardStatus.Claimed, s1.ActiveReward!.CardStatus);
    }
}
