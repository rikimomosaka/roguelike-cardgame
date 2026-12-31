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
    [InlineData(0UL, "thunderstorm")]
    [InlineData(1UL, "thunderstorm")]
    [InlineData(2UL, "searchlight")]
    [InlineData(ulong.MaxValue - 1, "searchlight")]
    [InlineData(ulong.MaxValue, "searchlight")]
    public void Act_two_always_enters_the_city_but_fields_still_vary_by_seed(ulong seed, string field)
    {
        var data = EmbeddedDataLoader.LoadCatalog();
        var run = TestRunStates.FreshDefault(data) with { RngSeed = seed };
        var next = ActTransition.AdvanceAct(run, FakeMap(0), FakeMapWithNodes(8), data, new SystemRng(1));
        Assert.Equal("kyoshoku", next.SecondActPatternId);
        Assert.Equal(field, next.FieldAt(1));
        var battle = NodeEffectResolver.Resolve(next with { CurrentNodeId = 1 }, TileKind.Enemy, 0, data, new SystemRng(2));
        Assert.StartsWith("enc_city_", battle.ActiveBattle!.EncounterId);
        Assert.Equal(field, data.Encounters[battle.ActiveBattle.EncounterId].FieldId);
    }

    [Fact]
    public void Act_two_without_city_encounters_keeps_its_saved_queues_when_the_city_becomes_available()
    {
        var data = EmbeddedDataLoader.LoadCatalog();
        var legacy = data with { Encounters = data.Encounters.Where(e => e.Value.FieldId is null).ToDictionary() };
        var old = ActTransition.AdvanceAct(TestRunStates.FreshDefault(legacy),
            FakeMap(0), FakeMapWithNodes(8), legacy, new SystemRng(1));
        Assert.Null(old.SecondActPatternId);
        Assert.Empty(old.NodeFields);
        Assert.Equal("enc_b_act2_boss", Assert.Single(old.EncounterQueueBoss));

        var resumed = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(old));
        Assert.Null(resumed.SecondActPatternId);
        Assert.Empty(resumed.NodeFields);
        Assert.Equal(old.EncounterQueueEarly.AsEnumerable(), resumed.EncounterQueueEarly);
        Assert.Equal(old.EncounterQueueLate.AsEnumerable(), resumed.EncounterQueueLate);
        Assert.Equal(old.EncounterQueueElite.AsEnumerable(), resumed.EncounterQueueElite);
        Assert.Equal(old.EncounterQueueBoss.AsEnumerable(), resumed.EncounterQueueBoss);
        var battle = NodeEffectResolver.Resolve(resumed with { CurrentNodeId = 1 }, TileKind.Enemy, 0, data, new SystemRng(2));
        Assert.Equal(old.EncounterQueueEarly[0], battle.ActiveBattle!.EncounterId);
        Assert.Null(data.Encounters[battle.ActiveBattle.EncounterId].FieldId);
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

        AssertCityQueue(next.EncounterQueueEarly, EncounterGroup.Early);
        AssertCityQueue(next.EncounterQueueLate, EncounterGroup.Late);
        AssertCityQueue(next.EncounterQueueElite, EncounterGroup.Elite);
        AssertCityQueue(next.EncounterQueueBoss, EncounterGroup.Boss);

        void AssertCityQueue(ImmutableArray<string> queue, EncounterGroup group)
        {
            Assert.NotEmpty(queue);
            Assert.All(queue, id =>
            {
                Assert.StartsWith("enc_city_", id);
                Assert.Equal(new EncounterPool(2, group), cat.Encounters[id].Pool);
            });
        }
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
