using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Rewards;

public class RewardApplierBestiaryTests
{
    private static readonly DataCatalog Cat = EmbeddedDataLoader.LoadCatalog();

    [Fact]
    public void ApplyPotion_TracksPotion()
    {
        var s = TestRunStates.FreshDefault(Cat) with
        {
            Backpack = BackpackState.FromItems(["", "", ""]),
            ActiveReward = new RewardState(
                Gold: 0, GoldClaimed: true,
                PotionId: "fire_potion", PotionClaimed: false,
                CardChoices: ImmutableArray<string>.Empty,
                CardStatus: CardRewardStatus.Claimed),
        };
        var after = RewardApplier.ApplyPotion(s, Cat);
        Assert.Empty(after.AcquiredPotionIds);
        after = BackpackActions.Move(after, 1, new(0, 0));
        Assert.Empty(after.AcquiredPotionIds);
        after = BackpackActions.Close(after, [], null);
        Assert.Contains("fire_potion", after.AcquiredPotionIds);
    }

    [Fact]
    public void ClaimRelic_TracksRelic()
    {
        var relicId = RelicPoolHelper.GetNormalAcquisitionRelics(Cat).First().Id;
        var s = TestRunStates.FreshDefault(Cat) with
        {
            ActiveReward = new RewardState(
                Gold: 0, GoldClaimed: true,
                PotionId: null, PotionClaimed: true,
                CardChoices: ImmutableArray<string>.Empty,
                CardStatus: CardRewardStatus.Claimed,
                RelicId: relicId,
                RelicClaimed: false),
        };
        var after = RewardApplier.ClaimRelic(s, Cat);
        Assert.Contains(relicId, after.AcquiredRelicIds);
    }
}
