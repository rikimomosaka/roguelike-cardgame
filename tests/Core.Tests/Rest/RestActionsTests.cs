using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Rest;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Rest;

public class RestActionsTests
{
    private static readonly DataCatalog BaseCatalog = EmbeddedDataLoader.LoadCatalog();

    private static DataCatalog Catalog() => BaseCatalog;

    private static DataCatalog BuildCatalogWithFakeRelic(
        string id,
        IReadOnlyList<CardEffect> effects,
        bool implemented = true) =>
        RelicCatalogTestHelpers.BuildCatalogWithFakeRelic(BaseCatalog, id, effects, implemented);

    private static RunState PendingRunAt(int currentHp, int maxHp,
        ImmutableArray<CardInstance>? deck = null,
        ImmutableArray<string>? relics = null)
    {
        var catalog = Catalog();
        var s = RunState.NewSoloRun(
            catalog,
            rngSeed: 1,
            startNodeId: 0,
            unknownResolutions: ImmutableDictionary<int, TileKind>.Empty,
            encounterQueueWeak: ImmutableArray<string>.Empty,
            encounterQueueStrong: ImmutableArray<string>.Empty,
            encounterQueueElite: ImmutableArray<string>.Empty,
            encounterQueueBoss: ImmutableArray<string>.Empty,
            nowUtc: new DateTimeOffset(2026, 4, 22, 0, 0, 0, TimeSpan.Zero));
        return s with
        {
            CurrentHp = currentHp,
            MaxHp = maxHp,
            ActiveRestPending = true,
            Deck = deck ?? s.Deck,
            Relics = relics?.ToArray() ?? Array.Empty<string>(),
        };
    }

    [Fact]
    public void Heal_HealsCeilThirtyPercent_AndSetsCompleted()
    {
        var s = PendingRunAt(currentHp: 30, maxHp: 80);
        var s1 = RestActions.Heal(s, Catalog());
        // ceil(80 * 0.30) = ceil(24) = 24
        Assert.Equal(30 + 24, s1.CurrentHp);
        Assert.True(s1.ActiveRestPending);   // Pending は残る
        Assert.True(s1.ActiveRestCompleted); // Completed が立つ
    }

    [Fact]
    public void Heal_CapsAtMaxHp()
    {
        var s = PendingRunAt(currentHp: 70, maxHp: 80);
        var s1 = RestActions.Heal(s, Catalog());
        Assert.Equal(80, s1.CurrentHp);
        Assert.True(s1.ActiveRestPending);
        Assert.True(s1.ActiveRestCompleted);
    }

    [Fact]
    public void Heal_TwiceThrows()
    {
        var s = PendingRunAt(currentHp: 30, maxHp: 80);
        var s1 = RestActions.Heal(s, Catalog());
        Assert.Throws<InvalidOperationException>(() => RestActions.Heal(s1, Catalog()));
    }

    [Fact]
    public void Heal_ThenUpgrade_Throws()
    {
        var deck = ImmutableArray.Create(new CardInstance("universal_basic_attack", Upgraded: false));
        var s = PendingRunAt(30, 80, deck: deck);
        var s1 = RestActions.Heal(s, Catalog());
        Assert.Throws<InvalidOperationException>(() =>
            RestActions.UpgradeCard(s1, 0, Catalog()));
    }

    [Fact]
    public void Heal_WithWarmBlanket_AddsTenToBaseHeal()
    {
        // ceil(80 * 0.30) = 24, plus the blanket's passive +10.
        var s = PendingRunAt(currentHp: 30, maxHp: 80,
            relics: ImmutableArray.Create("warm_blanket"));
        var s1 = RestActions.Heal(s, Catalog());
        Assert.Equal(30 + 24 + 10, s1.CurrentHp);
    }

    [Fact]
    public void PreviewHeal_matches_actual_result_and_exposes_passive_bonus()
    {
        var s = PendingRunAt(currentHp: 30, maxHp: 80,
            relics: ImmutableArray.Create("warm_blanket"));

        var preview = RestActions.PreviewHeal(s, Catalog());
        var actual = RestActions.Heal(s, Catalog());

        Assert.Equal(30, preview.CurrentHpBefore);
        Assert.Equal(80, preview.MaxHpBefore);
        Assert.Equal(30, preview.BasePercent);
        Assert.Equal(24, preview.BaseHealAmount);
        Assert.Equal(10, preview.PassiveBonusAmount);
        Assert.Equal(actual.CurrentHp, preview.CurrentHpAfter);
        Assert.Equal(actual.MaxHp, preview.MaxHpAfter);
    }

    [Fact]
    public void PreviewHeal_lists_summon_cards_with_the_hp_the_real_rest_gives()
    {
        var catalog = Catalog();
        Assert.True(catalog.TryGetUnit("jaw_worm", out var worm));
        Assert.True(catalog.TryGetUnit("cave_bat_a", out var bat));
        var deck = ImmutableArray.Create(
            new CardInstance("universal_basic_attack", Upgraded: false),
            new CardInstance("summon.jaw_worm.r2.c1.h5", Upgraded: false),
            new CardInstance("summon.cave_bat_a.r1.c1.hf", Upgraded: false));
        var s = PendingRunAt(currentHp: 30, maxHp: 80, deck: deck);

        var preview = RestActions.PreviewHeal(s, catalog);
        var actual = RestActions.Heal(s, catalog);

        // ふつうのカードは入らない。満タンのカードは、変わらないまま入る。
        Assert.Equal(new[] { 1, 2 }, preview.SummonCards.Select(card => card.DeckIndex));
        var hurt = preview.SummonCards[0];
        Assert.Equal(5, hurt.HpBefore);
        Assert.Equal(worm.Hp, hurt.MaxHp);
        Assert.Equal(Math.Min(worm.Hp, 5 + (int)Math.Ceiling(worm.Hp * 0.30)), hurt.HpAfter);
        var full = preview.SummonCards[1];
        Assert.Equal((bat.Hp, bat.Hp, bat.Hp), (full.HpBefore, full.HpAfter, full.MaxHp));
        // 予告は、実際に休んだ後のカードと同じ HP。
        foreach (var card in preview.SummonCards)
        {
            Assert.True(RoguelikeCardGame.Core.Summons.SummonCards.TryGetHp(
                catalog, actual.Deck[card.DeckIndex].Id, out int hpNow, out _));
            Assert.Equal(hpNow, card.HpAfter);
        }
    }

    [Fact]
    public void PreviewHeal_without_summon_cards_lists_none()
    {
        var preview = RestActions.PreviewHeal(PendingRunAt(currentHp: 30, maxHp: 80), Catalog());
        Assert.Empty(preview.SummonCards);
    }

    [Fact]
    public void Heal_WithoutPending_Throws()
    {
        var s = PendingRunAt(20, 80) with { ActiveRestPending = false };
        Assert.Throws<InvalidOperationException>(() => RestActions.Heal(s, Catalog()));
    }

    [Fact]
    public void UpgradeCard_UpgradesDeckIndex_AndSetsCompleted()
    {
        var catalog = Catalog();
        // 強化可能なカード (例: "universal_basic_attack") を 1 枚持つデッキを作る
        var deck = ImmutableArray.Create(
            new CardInstance("universal_basic_attack", Upgraded: false),
            new CardInstance("universal_basic_defense", Upgraded: false));
        var s = PendingRunAt(80, 80, deck: deck);
        var s1 = RestActions.UpgradeCard(s, deckIndex: 0, catalog);
        Assert.True(s1.Deck[0].Upgraded);
        Assert.False(s1.Deck[1].Upgraded);
        Assert.True(s1.ActiveRestPending);   // Pending は残る
        Assert.True(s1.ActiveRestCompleted); // Completed が立つ
    }

    [Fact]
    public void UpgradeCard_AlreadyUpgraded_Throws()
    {
        var deck = ImmutableArray.Create(new CardInstance("universal_basic_attack", Upgraded: true));
        var s = PendingRunAt(80, 80, deck: deck);
        Assert.Throws<InvalidOperationException>(() =>
            RestActions.UpgradeCard(s, 0, Catalog()));
    }

    [Fact]
    public void UpgradeCard_IndexOutOfRange_Throws()
    {
        var deck = ImmutableArray.Create(new CardInstance("universal_basic_attack", Upgraded: false));
        var s = PendingRunAt(80, 80, deck: deck);
        Assert.Throws<ArgumentOutOfRangeException>(() =>
            RestActions.UpgradeCard(s, 5, Catalog()));
    }

    [Fact]
    public void UpgradeCard_WithoutPending_Throws()
    {
        var deck = ImmutableArray.Create(new CardInstance("universal_basic_attack", Upgraded: false));
        var s = PendingRunAt(80, 80, deck: deck) with { ActiveRestPending = false };
        Assert.Throws<InvalidOperationException>(() =>
            RestActions.UpgradeCard(s, 0, Catalog()));
    }

    // Phase 10.6.A Task 4: OnRest は Heal 専用、UpgradeCard では発火しない

    [Fact]
    public void Heal_WithOnRestRelic_FiresGainMaxHpAfterHealing()
    {
        // base 30% of 80 = ceil(24) = 24 heal → 50+24=74. Then OnRest fires +1/+1 → 75/81.
        var fake = BuildCatalogWithFakeRelic(
            id: "rest_grower",
            effects: new[] { new CardEffect(
                "gainMaxHp", EffectScope.Self, null, 1, Trigger: "OnRest") });
        var s0 = PendingRunAt(currentHp: 50, maxHp: 80,
            relics: ImmutableArray.Create("rest_grower"));

        var s1 = RestActions.Heal(s0, fake);

        Assert.True(s1.ActiveRestCompleted);
        Assert.Equal(81, s1.MaxHp);
        Assert.Equal(75, s1.CurrentHp);
    }

    [Fact]
    public void UpgradeCard_DoesNotFireOnRestTrigger()
    {
        // OnRest は Heal 専用。UpgradeCard で発火しないことを確認。
        var fake = BuildCatalogWithFakeRelic(
            id: "rest_grower_upgrade",
            effects: new[] { new CardEffect(
                "gainMaxHp", EffectScope.Self, null, 99, Trigger: "OnRest") });
        var deck = ImmutableArray.Create(new CardInstance("universal_basic_attack", Upgraded: false));
        var s0 = PendingRunAt(80, 80, deck: deck,
            relics: ImmutableArray.Create("rest_grower_upgrade"));
        int origMaxHp = s0.MaxHp;

        var s1 = RestActions.UpgradeCard(s0, deckIndex: 0, fake);

        Assert.True(s1.ActiveRestCompleted);
        Assert.Equal(origMaxHp, s1.MaxHp); // OnRest は Heal 専用、UpgradeCard では発火しない
    }
}
