using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Potions;

/// <summary>ポーションの強化形態（2026-12-05〜）と、イベント効果 upgradePotion。</summary>
public class PotionUpgradeTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    private static PotionDefinition Energy(IReadOnlyList<CardEffect>? upgraded = null) => new(
        "energy_test", "エナジー", CardRarity.Common,
        new List<CardEffect> { new("gainEnergy", EffectScope.Self, null, 2, BattleOnly: true) },
        UpgradedEffects: upgraded);

    [Fact]
    public void Ids_AddAndStripThePlus()
    {
        Assert.True(PotionDefinition.IsUpgradedId("energy_potion+"));
        Assert.False(PotionDefinition.IsUpgradedId("energy_potion"));
        Assert.Equal("energy_potion", PotionDefinition.BaseIdOf("energy_potion+"));
        Assert.Equal("energy_potion", PotionDefinition.BaseIdOf("energy_potion"));
        Assert.Equal("energy_potion+", PotionDefinition.UpgradedIdOf("energy_potion"));
        Assert.Equal("energy_potion+", PotionDefinition.UpgradedIdOf("energy_potion+"));
    }

    [Fact]
    public void AsUpgraded_WithoutUpgradedEffects_RepeatsTheEffectsTwice()
    {
        var up = Energy().AsUpgraded();
        Assert.Equal("energy_test+", up.Id);
        Assert.Equal("エナジー+", up.Name);
        Assert.True(up.IsUpgraded);
        Assert.Equal(2, up.Effects.Count);
        Assert.All(up.Effects, e => Assert.Equal(2, e.Amount));
        Assert.Same(up, up.AsUpgraded()); // 二重には強化しない
    }

    [Fact]
    public void AsUpgraded_UsesUpgradedEffectsWhenSet()
    {
        var up = Energy(new List<CardEffect> { new("gainEnergy", EffectScope.Self, null, 3, BattleOnly: true) })
            .AsUpgraded();
        var only = Assert.Single(up.Effects);
        Assert.Equal(3, only.Amount);
    }

    [Fact]
    public void Loader_ParsesOptionalUpgradedEffects()
    {
        var def = PotionJsonLoader.Parse("""
            {"id":"p","name":"P","rarity":1,
             "effects":[{"action":"gainEnergy","scope":"self","amount":2,"battleOnly":true}],
             "upgradedEffects":[{"action":"gainEnergy","scope":"self","amount":5,"battleOnly":true}]}
            """);
        Assert.Equal(5, Assert.Single(def.AsUpgraded().Effects).Amount);

        var plain = PotionJsonLoader.Parse("""
            {"id":"p","name":"P","rarity":1,
             "effects":[{"action":"gainEnergy","scope":"self","amount":2,"battleOnly":true}]}
            """);
        Assert.Null(plain.UpgradedEffects);
        Assert.Equal(2, plain.AsUpgraded().Effects.Count);
    }

    [Fact]
    public void Catalog_ResolvesUpgradedIds()
    {
        Assert.True(Catalog.TryGetPotion("energy_potion+", out var up));
        Assert.Equal("energy_potion+", up.Id);
        Assert.EndsWith("+", up.Name);
        Assert.Equal(4, up.Effects.Sum(e => e.Amount));
        Assert.False(Catalog.TryGetPotion("no_such_potion+", out _));
    }

    private static RunState Base() =>
        RunState.NewSoloRun(
            Catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 12, 5, 0, 0, 0, TimeSpan.Zero));

    private static RunState Choose(RunState s, EventEffect effect) =>
        EventResolver.ApplyChoice(
            s with
            {
                ActiveEvent = new EventInstance("test", ImmutableArray.Create(
                    new EventChoice("go", null, ImmutableArray.Create(effect), "done"))),
            },
            0, Catalog, new SequentialRng(3UL));

    private static RunState WithPotions(params string[] potions) =>
        Base() with { Backpack = BackpackState.FromItems(potions)};

    [Fact]
    public void UpgradePotion_All_UpgradesEveryFilledSlotOnce()
    {
        var s = Choose(WithPotions("energy_potion", "", "fire_potion+"), new EventEffect.UpgradePotion(EventPickMode.All));
        Assert.Equal(new[] { "energy_potion+", "fire_potion+" }, s.Backpack.Items.Select(i => i.DefinitionId).ToArray());
    }

    [Fact]
    public void UpgradePotion_Random_UpgradesOnlyNotYetUpgradedPotions()
    {
        var s = Choose(WithPotions("energy_potion+", "fire_potion", ""), new EventEffect.UpgradePotion(EventPickMode.Random));
        Assert.Equal(new[] { "energy_potion+", "fire_potion+" }, s.Backpack.Items.Select(i => i.DefinitionId).ToArray());

        var none = Choose(WithPotions("energy_potion+", ""), new EventEffect.UpgradePotion(EventPickMode.Random));
        Assert.Equal(new[] { "energy_potion+" }, none.Backpack.Items.Select(i => i.DefinitionId).ToArray());
    }

    [Fact]
    public void UpgradePotion_ParsesAndDescribes()
    {
        var def = EventJsonLoader.Parse("""
            {"id":"e","name":"E","tiers":[1],"rarity":"common","startMessage":"m",
             "choices":[{"label":"a","effects":[{"type":"upgradePotion","mode":"random","count":2}]},
                        {"label":"b","effects":[{"type":"upgradePotion","mode":"all"}]}]}
            """);
        var random = Assert.IsType<EventEffect.UpgradePotion>(Assert.Single(def.Choices[0].Effects));
        Assert.Equal(EventPickMode.Random, random.Mode);
        Assert.Equal(2, random.Count);
        Assert.Equal("ランダムなポーションを2つ強化", EventText.DescribeEffect(random, Catalog));
        var all = Assert.IsType<EventEffect.UpgradePotion>(Assert.Single(def.Choices[1].Effects));
        Assert.Equal("ポーションを全て強化", EventText.DescribeEffect(all, Catalog));
    }

    [Fact]
    public void AlchemistWorkshop_OffersPotionUpgrade()
    {
        Assert.True(Catalog.TryGetEvent("alchemist_workshop", out var ev));
        Assert.Contains(ev.Choices, c => c.Effects.OfType<EventEffect.UpgradePotion>().Any());
    }

    [Fact]
    public void Bestiary_RecordsTheBaseId()
    {
        var s = BestiaryTracker.NotePotionsAcquired(Base(), new[] { "energy_potion+" });
        Assert.Contains("energy_potion", s.AcquiredPotionIds);
        Assert.DoesNotContain("energy_potion+", s.AcquiredPotionIds);
    }
}
