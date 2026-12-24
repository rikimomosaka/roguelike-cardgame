using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// カードを使って起きた出来事には、どのカードのせいかが付く（2026-12-24〜）。
/// 画面の「前のターン」の記録は、これが付いている出来事だけを線で結ぶ。
/// </summary>
public class EffectSourceAttributionTests
{
    private static IRng Rng() => new FakeRng(new int[32], new double[8]);

    private static CardDefinition Skill(string id, params CardEffect[] effects) => new(
        id, id, null, CardRarity.Common, CardType.Skill, Cost: 1, UpgradedCost: null,
        Effects: effects, UpgradedEffects: null, Keywords: null);

    [Fact]
    public void Everything_a_card_does_names_that_card()
    {
        var card = Skill(
            "all_in_one",
            new CardEffect("block", EffectScope.Self, null, 6),
            new CardEffect("heal", EffectScope.Self, null, 3),
            new CardEffect("draw", EffectScope.Self, null, 1),
            new CardEffect("gainEnergy", EffectScope.Self, null, 1),
            new CardEffect("gainComboGauge", EffectScope.Self, null, 1),
            new CardEffect("exhaustCard", EffectScope.Random, null, 1, Pile: "hand"));
        var state = BattleFixtures.MinimalState(
            hand: ImmutableArray.Create(
                BattleFixtures.MakeBattleCard("all_in_one", "played"),
                BattleFixtures.MakeBattleCard("strike", "other"))) with
        {
            Energy = 3,
            Allies = ImmutableArray.Create(BattleFixtures.Hero(currentHp: 40, maxHp: 70)),
            DrawPile = ImmutableArray.Create(BattleFixtures.MakeBattleCard("strike", "drawn")),
        };
        var catalog = BattleFixtures.MinimalCatalog(cards: new[] { BattleFixtures.Strike(), card });

        var (_, events) = BattleEngine.PlayCard(state, 0, 0, 0, Rng(), catalog);

        foreach (var kind in new[]
        {
            BattleEventKind.GainBlock, BattleEventKind.Heal, BattleEventKind.Draw,
            BattleEventKind.GainEnergy, BattleEventKind.ComboGaugeChanged, BattleEventKind.Exhaust,
        })
        {
            var made = events.Where(e => e.Kind == kind).ToList();
            Assert.NotEmpty(made);
            Assert.All(made, e =>
            {
                Assert.Equal(CombatSourceKind.CardEffect, e.Source?.Kind);
                Assert.Equal("all_in_one", e.Source!.DefinitionId);
                Assert.Equal("played", e.Source.InstanceId);
                Assert.Equal(state.Allies[0].InstanceId, e.Source.ActorInstanceId);
            });
        }
    }

    [Fact]
    public void Sacrifice_and_the_finishers_gauge_name_the_card_that_was_played()
    {
        var card = new CardDefinition(
            "last_cut", "last_cut", null, CardRarity.Common, CardType.Attack, Cost: 1, UpgradedCost: null,
            Effects: new[] { new CardEffect("attack", EffectScope.Single, EffectSide.Enemy, 7) },
            UpgradedEffects: null, Keywords: new[] { CardKeywords.Sacrifice },
            Abilities: new CardAbilityDefinition[] { new FinisherAbilityDefinition() });
        var state = BattleFixtures.MinimalState(
            hand: ImmutableArray.Create(
                BattleFixtures.MakeBattleCard("last_cut", "played"),
                BattleFixtures.MakeBattleCard("strike", "other"))) with { Energy = 3 };
        var catalog = BattleFixtures.MinimalCatalog(cards: new[] { BattleFixtures.Strike(), card });

        var (_, events) = BattleEngine.PlayCard(state, 0, 0, 0, Rng(), catalog);

        var kinds = new[]
        {
            BattleEventKind.SacrificePaid, BattleEventKind.Exhaust,
            BattleEventKind.FinisherResolved, BattleEventKind.ComboGaugeChanged,
        };
        Assert.All(kinds, kind => Assert.Contains(events, e => e.Kind == kind));
        Assert.All(events.Where(e => kinds.Contains(e.Kind)), e =>
        {
            Assert.Equal("last_cut", e.Source?.DefinitionId);
            Assert.Equal("played", e.Source!.InstanceId);
        });
    }

    [Fact]
    public void A_revival_is_not_blamed_on_the_card_that_took_the_last_hp()
    {
        // 自分の HP を減らすカードで倒れて、復活した。戻った HP は「復活」のおかげで、カードのおかげではない。
        var card = Skill("blood_price", new CardEffect("selfDamage", EffectScope.Self, null, 50));
        var hero = BattleFixtures.WithStatus(BattleFixtures.Hero(currentHp: 5, maxHp: 70), BattleStatusIds.Revive, 1);
        var state = BattleFixtures.MinimalState(
            hand: ImmutableArray.Create(BattleFixtures.MakeBattleCard("blood_price", "played"))) with
        {
            Energy = 3,
            Allies = ImmutableArray.Create(hero),
        };
        var catalog = BattleFixtures.MinimalCatalog(cards: new[] { card });

        var (after, events) = BattleEngine.PlayCard(state, 0, 0, 0, Rng(), catalog);

        Assert.True(after.Allies[0].IsAlive);
        var hurt = Assert.Single(events, e => e.Kind == BattleEventKind.DealDamage);
        Assert.Equal("blood_price", hurt.Source?.DefinitionId);
        var back = Assert.Single(events, e => e.Kind == BattleEventKind.Heal);
        Assert.Equal(BattleStatusIds.Revive, back.Note);
        Assert.Null(back.Source);
    }
}
