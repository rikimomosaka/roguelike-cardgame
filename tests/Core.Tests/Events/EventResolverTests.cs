using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Events;

public class EventResolverTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    private static RunState Base(int hp = 50, int maxHp = 80, int gold = 100) =>
        RunState.NewSoloRun(
            Catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 4, 22, 0, 0, 0, TimeSpan.Zero)
        ) with { CurrentHp = hp, MaxHp = maxHp, Gold = gold };

    private static EventInstance MakeInstance(params EventChoice[] choices) =>
        new("test", ImmutableArray.Create(choices));

    [Fact]
    public void ApplyChoice_GainGold_IncreasesGold()
    {
        var inst = MakeInstance(new EventChoice("gain",
            null, ImmutableArray.Create<EventEffect>(new EventEffect.GainGold(30))));
        var s0 = Base(gold: 100) with { ActiveEvent = inst };
        var s1 = EventResolver.ApplyChoice(s0, 0, Catalog, new SequentialRng(1UL));
        Assert.Equal(130, s1.Gold);
        Assert.NotNull(s1.ActiveEvent);
        Assert.Equal(0, s1.ActiveEvent!.ChosenIndex);
    }

    [Fact]
    public void ApplyChoice_PayGold_ReducesGold()
    {
        var inst = MakeInstance(new EventChoice("pay",
            null, ImmutableArray.Create<EventEffect>(new EventEffect.PayGold(30))));
        var s0 = Base(gold: 100) with { ActiveEvent = inst };
        var s1 = EventResolver.ApplyChoice(s0, 0, Catalog, new SequentialRng(1UL));
        Assert.Equal(70, s1.Gold);
    }

    [Fact]
    public void ApplyChoice_HealCapsAtMaxHp()
    {
        var inst = MakeInstance(new EventChoice("heal",
            null, ImmutableArray.Create<EventEffect>(new EventEffect.Heal(100))));
        var s0 = Base(hp: 50, maxHp: 80) with { ActiveEvent = inst };
        var s1 = EventResolver.ApplyChoice(s0, 0, Catalog, new SequentialRng(1UL));
        Assert.Equal(80, s1.CurrentHp);
    }

    [Fact]
    public void ApplyChoice_TakeDamageFloorsAtZero()
    {
        var inst = MakeInstance(new EventChoice("dmg",
            null, ImmutableArray.Create<EventEffect>(new EventEffect.TakeDamage(100))));
        var s0 = Base(hp: 10) with { ActiveEvent = inst };
        var s1 = EventResolver.ApplyChoice(s0, 0, Catalog, new SequentialRng(1UL));
        Assert.Equal(0, s1.CurrentHp);
    }

    [Fact]
    public void ApplyChoice_GainMaxHp_IncreasesBoth()
    {
        var inst = MakeInstance(new EventChoice("max",
            null, ImmutableArray.Create<EventEffect>(new EventEffect.GainMaxHp(5))));
        var s0 = Base(hp: 50, maxHp: 80) with { ActiveEvent = inst };
        var s1 = EventResolver.ApplyChoice(s0, 0, Catalog, new SequentialRng(1UL));
        Assert.Equal(85, s1.MaxHp);
        Assert.Equal(55, s1.CurrentHp);
    }

    [Fact]
    public void ApplyChoice_LoseMaxHp_DecreasesBothAndFloorsCurrent()
    {
        var inst = MakeInstance(new EventChoice("max",
            null, ImmutableArray.Create<EventEffect>(new EventEffect.LoseMaxHp(10))));
        var s0 = Base(hp: 75, maxHp: 80) with { ActiveEvent = inst };
        var s1 = EventResolver.ApplyChoice(s0, 0, Catalog, new SequentialRng(1UL));
        Assert.Equal(70, s1.MaxHp);
        Assert.Equal(70, s1.CurrentHp);
    }

    [Fact]
    public void ApplyChoice_GrantCardReward_SetsActiveReward()
    {
        var inst = MakeInstance(new EventChoice("card",
            null, ImmutableArray.Create<EventEffect>(new EventEffect.GrantCardReward())));
        var s0 = Base() with { ActiveEvent = inst };
        var s1 = EventResolver.ApplyChoice(s0, 0, Catalog, new SequentialRng(1UL));
        Assert.NotNull(s1.ActiveReward);
        Assert.Equal(3, s1.ActiveReward!.CardChoices.Length);
        Assert.NotNull(s1.ActiveEvent);
        Assert.Equal(0, s1.ActiveEvent!.ChosenIndex);
    }

    [Fact]
    public void ApplyChoice_GrantCardReward_UsesOnlyUniversalPoolAndPreservesRewardRngState()
    {
        var cards = new[]
        {
            PoolCard("universal_1", CardPoolClass.Universal),
            PoolCard("universal_2", CardPoolClass.Universal),
            PoolCard("universal_3", CardPoolClass.Universal),
            PoolCard("class_1", CardPoolClass.Striker),
        };
        var catalog = Catalog with
        {
            Cards = cards.ToDictionary(card => card.Id, StringComparer.Ordinal),
            Potions = Catalog.Potions
                .Where(_ => false)
                .ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal),
        };
        var inst = MakeInstance(new EventChoice("card",
            null, ImmutableArray.Create<EventEffect>(new EventEffect.GrantCardReward())));
        var expectedRngState = new RewardRngState(PotionChancePercent: 100, RareChanceBonusPercent: 19);
        var s0 = Base() with { ActiveEvent = inst, RewardRngState = expectedRngState };

        var s1 = EventResolver.ApplyChoice(s0, 0, catalog, new SequentialRng(31UL));

        Assert.Equal(expectedRngState, s1.RewardRngState);
        Assert.Equal(3, s1.ActiveReward!.CardChoices.Length);
        Assert.Equal(CardRewardPoolKind.Universal, s1.ActiveReward.CardPoolKind);
        Assert.All(s1.ActiveReward.CardChoices, id =>
            Assert.Equal(CardPoolClass.Universal, catalog.Cards[id].PoolClass));
    }

    // 画面は、引いたプールと出所でカードパックの表紙を選ぶ。イベントのカード報酬は、指定のプールをそのまま残す。
    [Theory]
    [InlineData(EventCardPool.Universal, CardRewardPoolKind.Universal)]
    [InlineData(EventCardPool.Class, CardRewardPoolKind.Class)]
    [InlineData(EventCardPool.Any, CardRewardPoolKind.Mixed)]
    public void ApplyChoice_GrantCardReward_RecordsPoolAndEventSource(EventCardPool pool, CardRewardPoolKind expected)
    {
        var inst = MakeInstance(new EventChoice("card",
            null, ImmutableArray.Create<EventEffect>(new EventEffect.GrantCardReward(pool))));
        var s0 = Base() with { ActiveEvent = inst };

        var s1 = EventResolver.ApplyChoice(s0, 0, Catalog, new SequentialRng(1UL));

        Assert.Equal(expected, s1.ActiveReward!.CardPoolKind);
        Assert.Equal(RewardSource.Event, s1.ActiveReward.Source);
    }

    [Fact]
    public void ApplyChoice_GrantCardReward_FilteredAnyPool_IsMixed()
    {
        // 木こりの小屋と同じ指定（両方のプールから、アタックだけ）。
        var inst = MakeInstance(new EventChoice("card",
            null, ImmutableArray.Create<EventEffect>(new EventEffect.GrantCardReward(EventCardPool.Any, CardType: CardType.Attack))));
        var s0 = Base() with { ActiveEvent = inst };

        var s1 = EventResolver.ApplyChoice(s0, 0, Catalog, new SequentialRng(1UL));

        Assert.NotEmpty(s1.ActiveReward!.CardChoices);
        Assert.Equal(CardRewardPoolKind.Mixed, s1.ActiveReward.CardPoolKind);
        Assert.Equal(RewardSource.Event, s1.ActiveReward.Source);
    }

    [Fact]
    public void ApplyChoice_GrantCardReward_WhenUniversalPoolIsEmpty_MarksCardsClaimed()
    {
        var catalog = Catalog with
        {
            Cards = new[]
            {
                PoolCard("class_1", CardPoolClass.Striker),
                PoolCard("class_2", CardPoolClass.Striker),
                PoolCard("class_3", CardPoolClass.Striker),
            }.ToDictionary(card => card.Id, StringComparer.Ordinal),
        };
        var inst = MakeInstance(new EventChoice("card",
            null, ImmutableArray.Create<EventEffect>(new EventEffect.GrantCardReward())));
        var s0 = Base() with { ActiveEvent = inst };

        var s1 = EventResolver.ApplyChoice(s0, 0, catalog, new SequentialRng(32UL));

        Assert.Empty(s1.ActiveReward!.CardChoices);
        Assert.Equal(CardRewardStatus.Claimed, s1.ActiveReward.CardStatus);
    }

    [Fact]
    public void ApplyChoice_GainCard_AddsSpecifiedCardToDeckAndBestiary()
    {
        const string cardId = "universal_common_precise_strike";
        var inst = MakeInstance(new EventChoice("card",
            null, ImmutableArray.Create<EventEffect>(new EventEffect.GainCard(cardId))));
        var s0 = Base() with { ActiveEvent = inst };

        var s1 = EventResolver.ApplyChoice(s0, 0, Catalog, new SequentialRng(33UL));

        Assert.Equal(s0.Deck.Length + 1, s1.Deck.Length);
        Assert.Equal(cardId, s1.Deck[^1].Id);
        Assert.Contains(cardId, s1.SeenCardBaseIds);
    }

    [Fact]
    public void ApplyChoice_GrantCardReward_UsesCurrentActRewardTable()
    {
        var tables = Catalog.RewardTables.ToDictionary(kv => kv.Key, kv => kv.Value);
        tables["act1"] = WithWeakCardRarity(tables["act1"], common: 100, rare: 0, epic: 0);
        tables["act2"] = WithWeakCardRarity(tables["act2"], common: 0, rare: 0, epic: 100);
        var catalog = Catalog with { RewardTables = tables };
        var inst = MakeInstance(new EventChoice("card",
            null, ImmutableArray.Create<EventEffect>(new EventEffect.GrantCardReward())));
        var s0 = Base() with { CurrentAct = 2, ActiveEvent = inst };

        var s1 = EventResolver.ApplyChoice(s0, 0, catalog, new SequentialRng(1UL));

        Assert.All(s1.ActiveReward!.CardChoices,
            id => Assert.Equal(CardRarity.Epic, catalog.Cards[id].Rarity));
    }

    [Fact]
    public void ApplyChoice_AlreadyResolved_Throws()
    {
        var inst = MakeInstance(
            new EventChoice("gain", null, ImmutableArray.Create<EventEffect>(new EventEffect.GainGold(10))),
            new EventChoice("pay", null, ImmutableArray.Create<EventEffect>(new EventEffect.PayGold(10))));
        var s0 = Base() with { ActiveEvent = inst };
        var s1 = EventResolver.ApplyChoice(s0, 0, Catalog, new SequentialRng(1UL));
        // 2回目の ApplyChoice は throw
        Assert.Throws<InvalidOperationException>(() =>
            EventResolver.ApplyChoice(s1, 1, Catalog, new SequentialRng(1UL)));
    }

    [Fact]
    public void ApplyChoice_GainRelicRandom_AddsRelicAndTriggersOnPickup()
    {
        var inst = MakeInstance(new EventChoice("relic",
            null, ImmutableArray.Create<EventEffect>(
                new EventEffect.GainRelicRandom(CardRarity.Common))));
        var s0 = Base() with { ActiveEvent = inst };
        var s1 = EventResolver.ApplyChoice(s0, 0, Catalog, new SequentialRng(7UL));
        Assert.Single(s1.Relics);
        // OnPickup が発火していれば extra_max_hp / coin_purse のどちらかでも効果が見える
        Assert.True(s1.MaxHp >= s0.MaxHp);
    }

    [Fact]
    public void ApplyChoice_GainRelicRandom_ExcludesEveryActStartReservedRelic()
    {
        var normalCommon = RelicPoolHelper.GetNormalAcquisitionRelics(Catalog)
            .Where(relic => relic.Rarity == CardRarity.Common)
            .ToArray();
        var expected = normalCommon[0].Id;
        var reserved = RelicPoolHelper.GetActStartReservedIds(Catalog);
        Assert.Contains(reserved, id =>
            Catalog.Relics.TryGetValue(id, out var relic)
            && relic.Rarity == CardRarity.Common);

        var inst = MakeInstance(new EventChoice("relic",
            null, ImmutableArray.Create<EventEffect>(
                new EventEffect.GainRelicRandom(CardRarity.Common))));
        var alreadyOwned = normalCommon.Skip(1).Select(relic => relic.Id).ToArray();
        var s0 = Base() with { ActiveEvent = inst, Relics = alreadyOwned };

        var s1 = EventResolver.ApplyChoice(s0, 0, Catalog, new SequentialRng(29UL));

        Assert.Contains(expected, s1.Relics);
        Assert.All(s1.Relics.Except(alreadyOwned),
            relicId => Assert.DoesNotContain(relicId, reserved));
    }

    [Fact]
    public void ApplyChoice_ConditionFails_Throws()
    {
        var inst = MakeInstance(new EventChoice("pay",
            new EventCondition.MinGold(500),
            ImmutableArray.Create<EventEffect>(new EventEffect.PayGold(500))));
        var s0 = Base(gold: 100) with { ActiveEvent = inst };
        Assert.Throws<InvalidOperationException>(() =>
            EventResolver.ApplyChoice(s0, 0, Catalog, new SequentialRng(1UL)));
    }

    [Fact]
    public void ApplyChoice_IndexOutOfRange_Throws()
    {
        var inst = MakeInstance(new EventChoice("x", null, ImmutableArray<EventEffect>.Empty));
        var s0 = Base() with { ActiveEvent = inst };
        Assert.Throws<ArgumentOutOfRangeException>(() =>
            EventResolver.ApplyChoice(s0, 5, Catalog, new SequentialRng(1UL)));
    }

    [Fact]
    public void ApplyChoice_GrantCardReward_FiresOnRewardGeneratedRelicTrigger()
    {
        // Arrange: fake relic that grants 7 gold OnRewardGenerated
        var fake = BuildCatalogWithFakeRelic(
            id: "event_lucky",
            effects: new[] { new CardEffect(
                "gainGold", EffectScope.Self, null, 7, Trigger: "OnRewardGenerated") });
        var inst = MakeInstance(new EventChoice("card",
            null, ImmutableArray.Create<EventEffect>(new EventEffect.GrantCardReward())));
        // Use catalog-aware Base: rebuild with fake catalog
        var s0WithFakeCat = RunState.NewSoloRun(
            fake, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 4, 22, 0, 0, 0, TimeSpan.Zero)
        ) with
        {
            Gold = 100,
            ActiveEvent = inst,
            Relics = new List<string> { "event_lucky" },
        };

        // Act
        var s1 = EventResolver.ApplyChoice(s0WithFakeCat, 0, fake, new SequentialRng(1UL));

        // Assert: reward is set AND gold increased by 7 from relic trigger
        Assert.NotNull(s1.ActiveReward);
        Assert.Equal(107, s1.Gold);
    }

    private static DataCatalog BuildCatalogWithFakeRelic(
        string id,
        IReadOnlyList<CardEffect> effects,
        bool implemented = true) =>
        RelicCatalogTestHelpers.BuildCatalogWithFakeRelic(Catalog, id, effects, implemented);

    private static CardDefinition PoolCard(string id, CardPoolClass poolClass) =>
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
            PoolKinds: new[] { CardPoolKind.Reward });

    private static RewardTable WithWeakCardRarity(
        RewardTable table, int common, int rare, int epic)
    {
        var pools = table.Pools.ToDictionary(kv => kv.Key, kv => kv.Value);
        pools[EncounterGroup.Early] = pools[EncounterGroup.Early] with
        {
            CommonPercent = common,
            RarePercent = rare,
            EpicPercent = epic,
        };
        return table with { Pools = pools };
    }
}
