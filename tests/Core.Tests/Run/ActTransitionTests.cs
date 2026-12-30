using System;
using System.Collections.Immutable;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Run;

public class ActTransitionTests
{
    private static DungeonMap FakeMap(int startNodeId)
        => new DungeonMap(
            StartNodeId: startNodeId,
            BossNodeId: startNodeId + 100,
            Nodes: ImmutableArray.Create(new MapNode(
                Id: startNodeId, Row: 0, Column: 0,
                Kind: TileKind.Start,
                OutgoingNodeIds: ImmutableArray<int>.Empty)));

    private static DungeonMap FakeMapWithNodes(int nodeCount)
    {
        var b = ImmutableArray.CreateBuilder<MapNode>(nodeCount);
        for (int i = 0; i < nodeCount; i++)
            b.Add(new MapNode(Id: i, Row: 0, Column: i,
                Kind: i == 0 ? TileKind.Start : TileKind.Enemy,
                OutgoingNodeIds: ImmutableArray<int>.Empty));
        return new DungeonMap(StartNodeId: 0, BossNodeId: nodeCount - 1, Nodes: b.ToImmutable());
    }

    [Theory]
    [InlineData(1, true)]
    [InlineData(2, false)]
    public void Act_two_keeps_the_city_separate_from_the_legacy_pool(int seed, bool city)
    {
        var data = EmbeddedDataLoader.LoadCatalog();
        var run = TestRunStates.FreshDefault(data) with { RngSeed = (ulong)seed };
        var next = ActTransition.AdvanceAct(run, FakeMap(0), FakeMapWithNodes(8), data, new SystemRng(1));
        Assert.Equal(city, next.SecondActPatternId == "kyoshoku");
        var battle = NodeEffectResolver.Resolve(next, TileKind.Enemy, 1, data, new SystemRng(2));
        Assert.Equal(city, battle.ActiveBattle!.EncounterId.StartsWith("enc_city_"));
    }

    [Fact]
    public void Field_forecast_prevents_a_third_repeat_and_preserves_visited_nodes()
    {
        var data = EmbeddedDataLoader.LoadCatalog();
        var s = ActTransition.AdvanceAct(TestRunStates.FreshDefault(data) with { RngSeed = 1 },
            FakeMap(0), FakeMapWithNodes(5), data, new SystemRng(1));
        for (int id = 1; id <= 3; id++)
        {
            var forecast = s.FieldAt(id);
            s = s with { CurrentNodeId = id, VisitedNodeIds = s.VisitedNodeIds.Add(id) };
            s = BattlePlaceholder.Start(s, new EncounterPool(2, EncounterGroup.Early), data, new SystemRng(id));
            var field = data.Encounters[s.ActiveBattle!.EncounterId].FieldId;
            Assert.Equal(id == 3 ? "searchlight" : "thunderstorm", field);
            Assert.Equal(forecast, field);
            Assert.Equal(field, s.FieldAt(id));
            Assert.Equal("thunderstorm", s.FieldAt(1));
            s = s with { ActiveBattle = null };
        }
    }

    [Fact]
    public void AdvanceAct_IncrementsAct_HealsToMax_ResetsVisited()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        var s = TestRunStates.FreshDefault(cat) with
        {
            NormalBattleCount = 3,
            LastNormalNodeId = 3,
            LastNormalEncounterId = "enc_s_river",
            CurrentHp = 10,
            VisitedNodeIds = ImmutableArray.Create(1, 2, 3),
            CurrentNodeId = 3,
            ActiveReward = new RoguelikeCardGame.Core.Rewards.RewardState(
                Gold: 0, GoldClaimed: true, PotionId: null, PotionClaimed: true,
                CardChoices: ImmutableArray<string>.Empty,
                CardStatus: RoguelikeCardGame.Core.Rewards.CardRewardStatus.Skipped),
        };
        var oldMap = FakeMapWithNodes(4);
        var newMap = FakeMap(999);
        var next = ActTransition.AdvanceAct(s, oldMap, newMap, cat, new SystemRng(1));
        Assert.Equal(2, next.CurrentAct);
        Assert.Equal(0, next.NormalBattleCount);
        Assert.Null(next.LastNormalNodeId);
        Assert.Null(next.LastNormalEncounterId);
        var battle = NodeEffectResolver.Resolve(next, TileKind.Enemy, 10, cat, new SystemRng(2));
        Assert.Equal(EncounterGroup.Early, battle.ActiveBattle!.Group);
        Assert.Equal(s.MaxHp, next.CurrentHp);
        Assert.Equal(999, next.CurrentNodeId);
        Assert.Empty(next.VisitedNodeIds);
        Assert.Null(next.ActiveReward);
        Assert.Null(next.ActiveBattle);
        Assert.Null(next.ActiveMerchant);
        Assert.Null(next.ActiveEvent);
        Assert.False(next.ActiveRestPending);
    }

    [Fact]
    public void AdvanceAct_RebuildsEncounterQueuesWithNextActEncounters()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        var s = TestRunStates.FreshDefault(cat);
        var next = ActTransition.AdvanceAct(s, FakeMap(0), FakeMap(999), cat, new SystemRng(1));

        // After AdvanceAct from act 1 to act 2, the boss queue must contain only act 2 bosses,
        // and must not contain any act 1 boss encounter ids.
        Assert.Contains("enc_b_act2_boss", next.EncounterQueueBoss);
        Assert.DoesNotContain("enc_b_guardian", next.EncounterQueueBoss);
        Assert.DoesNotContain("enc_b_six_ghost", next.EncounterQueueBoss);
        Assert.DoesNotContain("enc_b_slime_king", next.EncounterQueueBoss);
    }

    [Fact]
    public void AdvanceAct_PreservesDeckRelicsGold()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        var s = TestRunStates.FreshDefault(cat) with
        {
            Gold = 500,
            Relics = (IReadOnlyList<string>)new[] { "coin_purse" },
            Deck = ImmutableArray.Create(new CardInstance("strike", true)),
        };
        var next = ActTransition.AdvanceAct(s, FakeMap(0), FakeMap(1), cat, new SystemRng(1));
        Assert.Equal(500, next.Gold);
        Assert.Contains("coin_purse", next.Relics);
        Assert.Single(next.Deck);
    }

    [Fact]
    public void AdvanceAct_AppliesProvidedUnknownResolutions()
    {
        // Regression: new act map had UnknownResolutions cleared to Empty on transition,
        // causing Unknown tiles in act 2+ to throw "Unknown tile should be pre-resolved".
        var cat = EmbeddedDataLoader.LoadCatalog();
        var s = TestRunStates.FreshDefault(cat);
        var resolutions = ImmutableDictionary<int, TileKind>.Empty
            .Add(42, TileKind.Enemy)
            .Add(77, TileKind.Merchant);
        var next = ActTransition.AdvanceAct(s, FakeMap(0), FakeMap(999), cat, new SystemRng(1), resolutions);
        Assert.Equal(TileKind.Enemy, next.UnknownResolutions[42]);
        Assert.Equal(TileKind.Merchant, next.UnknownResolutions[77]);
    }

    [Fact]
    public void AdvanceAct_DefaultsUnknownResolutionsToEmpty_WhenNotProvided()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        var s = TestRunStates.FreshDefault(cat);
        var next = ActTransition.AdvanceAct(s, FakeMap(0), FakeMap(999), cat, new SystemRng(1));
        Assert.Empty(next.UnknownResolutions);
    }

    [Fact]
    public void AdvanceAct_FromFinalAct_Throws()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        var state = TestRunStates.FreshDefault(cat) with { CurrentAct = RunConstants.MaxAct };

        Assert.Throws<InvalidOperationException>(() =>
            ActTransition.AdvanceAct(state, FakeMap(0), FakeMap(999), cat, new SystemRng(1)));
    }

    [Fact]
    public void AdvanceAct_AfterRunEnded_Throws()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        var state = TestRunStates.FreshDefault(cat) with { Progress = RunProgress.GameOver };

        Assert.Throws<InvalidOperationException>(() =>
            ActTransition.AdvanceAct(state, FakeMap(0), FakeMap(999), cat, new SystemRng(1)));
    }

    [Fact]
    public void FinishRun_SetsProgress_AndUpdatesSavedAtUtc()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        var s = TestRunStates.FreshDefault(cat);
        var before = s.SavedAtUtc;
        System.Threading.Thread.Sleep(10);
        var next = ActTransition.FinishRun(s, RunProgress.Cleared);
        Assert.Equal(RunProgress.Cleared, next.Progress);
        Assert.True(next.SavedAtUtc > before);
    }

    [Fact]
    public void FinishRun_WhenAlreadyFinished_ThrowsWithoutReclassifyingOutcome()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        var state = TestRunStates.FreshDefault(cat) with { Progress = RunProgress.GameOver };

        Assert.Throws<InvalidOperationException>(
            () => ActTransition.FinishRun(state, RunProgress.Cleared));
        Assert.Equal(RunProgress.GameOver, state.Progress);
    }
}
