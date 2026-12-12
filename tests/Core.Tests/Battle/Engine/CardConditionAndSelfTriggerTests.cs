using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using System.Text.Json;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// 効果の条件（condition）、カード自身の発動タイミング（引いた時・捨てられた時・ターン終了時に手札にある時）、
/// キーワード「初動」「霧散」（2026-12-08〜）。
/// </summary>
public sealed class CardConditionAndSelfTriggerTests
{
    private static readonly DataCatalog BaseCatalog = EmbeddedDataLoader.LoadCatalog();

    private static IRng Rng() => new FakeRng(new int[64], new double[16]);

    private static BattleCardInstance Card(string defId, string instId) => new(instId, defId, false, null);

    private static CardDefinition Def(
        string id, IReadOnlyList<CardEffect> effects, int? cost = 0, params string[] keywords) =>
        new(id, id, null, CardRarity.Common, CardType.Skill, cost, null, effects, null, keywords);

    private static DataCatalog With(params CardDefinition[] definitions)
    {
        var cards = BaseCatalog.Cards.ToDictionary(pair => pair.Key, pair => pair.Value);
        foreach (var definition in definitions) cards[definition.Id] = definition;
        return BaseCatalog with { Cards = cards };
    }

    /// <summary>条件を満たした時だけエナジー +2 するカード（コスト 0）。</summary>
    private static CardDefinition Conditional(EffectCondition condition) =>
        Def("t_conditional", new[]
        {
            new CardEffect("gainEnergy", EffectScope.Self, null, 2) { Condition = condition },
        });

    private static int EnergyAfterPlaying(BattleState state, DataCatalog catalog) =>
        BattleEngine.PlayCard(state, 0, 0, null, Rng(), catalog).Item1.Energy;

    private static BattleState StateWith(
        CombatActor? hero = null, CombatActor? enemy = null, params BattleCardInstance[] hand) =>
        BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(hero ?? BattleFixtures.Hero()),
            enemies: ImmutableArray.Create(enemy ?? BattleFixtures.Goblin()),
            hand: ImmutableArray.Create(hand),
            energy: 3);

    // ---- 条件 ----

    [Fact]
    public void Target_status_condition_applies_only_when_the_target_has_the_status()
    {
        var catalog = With(Conditional(new EffectCondition("targetHasStatus", Name: "vulnerable")));
        var plain = StateWith(hand: Card("t_conditional", "c"));
        var exposed = StateWith(
            enemy: BattleFixtures.WithVulnerable(BattleFixtures.Goblin()), hand: Card("t_conditional", "c"));

        Assert.Equal(3, EnergyAfterPlaying(plain, catalog));
        Assert.Equal(5, EnergyAfterPlaying(exposed, catalog));
    }

    [Fact]
    public void Self_status_condition_applies_only_when_the_user_has_the_status()
    {
        var catalog = With(Conditional(new EffectCondition("selfHasStatus", Name: "strength")));
        var plain = StateWith(hand: Card("t_conditional", "c"));
        var strong = StateWith(
            hero: BattleFixtures.WithStrength(BattleFixtures.Hero()), hand: Card("t_conditional", "c"));

        Assert.Equal(3, EnergyAfterPlaying(plain, catalog));
        Assert.Equal(5, EnergyAfterPlaying(strong, catalog));
    }

    [Theory]
    [InlineData(10, 5)]
    [InlineData(11, 3)]
    public void Target_hp_condition_compares_the_percent_of_max_hp(int enemyHp, int expectedEnergy)
    {
        var catalog = With(Conditional(new EffectCondition("targetHpAtMost", Value: 50)));
        var state = StateWith(
            enemy: BattleFixtures.Goblin(hp: 20) with { CurrentHp = enemyHp }, hand: Card("t_conditional", "c"));

        Assert.Equal(expectedEnergy, EnergyAfterPlaying(state, catalog));
    }

    [Theory]
    [InlineData(35, 5)]
    [InlineData(36, 3)]
    public void Self_hp_condition_compares_the_percent_of_max_hp(int heroHp, int expectedEnergy)
    {
        var catalog = With(Conditional(new EffectCondition("selfHpAtMost", Value: 50)));
        var state = StateWith(hero: BattleFixtures.Hero(heroHp, 70, 0), hand: Card("t_conditional", "c"));

        Assert.Equal(expectedEnergy, EnergyAfterPlaying(state, catalog));
    }

    [Fact]
    public void Hand_conditions_do_not_count_the_card_being_played()
    {
        var atMost = With(Conditional(new EffectCondition("handAtMost", Value: 0)));
        var atLeast = With(Conditional(new EffectCondition("handAtLeast", Value: 1)));
        var alone = StateWith(hand: Card("t_conditional", "c"));
        var withOther = StateWith(hand: new[] { Card("t_conditional", "c"), Card("universal_basic_defense", "d") });

        Assert.Equal(5, EnergyAfterPlaying(alone, atMost));
        Assert.Equal(3, EnergyAfterPlaying(withOther, atMost));
        Assert.Equal(3, EnergyAfterPlaying(alone, atLeast));
        Assert.Equal(5, EnergyAfterPlaying(withOther, atLeast));
    }

    [Fact]
    public void Pile_conditions_count_the_exile_and_discard_piles()
    {
        var exile = With(Conditional(new EffectCondition("exileAtLeast", Value: 2)));
        var discard = With(Conditional(new EffectCondition("discardAtLeast", Value: 1)));
        var empty = StateWith(hand: Card("t_conditional", "c"));
        var filled = empty with
        {
            ExhaustPile = ImmutableArray.Create(Card("universal_basic_attack", "x1"), Card("universal_basic_attack", "x2")),
            DiscardPile = ImmutableArray.Create(Card("universal_basic_attack", "y1")),
        };

        Assert.Equal(3, EnergyAfterPlaying(empty, exile));
        Assert.Equal(5, EnergyAfterPlaying(filled, exile));
        Assert.Equal(3, EnergyAfterPlaying(empty, discard));
        Assert.Equal(5, EnergyAfterPlaying(filled, discard));
    }

    [Fact]
    public void Play_count_conditions_count_this_card_among_the_cards_used_this_turn()
    {
        var second = With(Conditional(new EffectCondition("cardsPlayedAtLeast", Value: 2)));
        var first = With(Conditional(new EffectCondition("cardsPlayedAtMost", Value: 1)));
        var state = StateWith(hand: new[] { Card("t_conditional", "c1"), Card("t_conditional", "c2") });

        var (afterOne, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), second);
        var (afterTwo, _) = BattleEngine.PlayCard(afterOne, 0, 0, null, Rng(), second);
        Assert.Equal(3, afterOne.Energy);
        Assert.Equal(5, afterTwo.Energy);

        var (firstOne, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), first);
        var (firstTwo, _) = BattleEngine.PlayCard(firstOne, 0, 0, null, Rng(), first);
        Assert.Equal(5, firstOne.Energy);
        Assert.Equal(5, firstTwo.Energy);
    }

    [Fact]
    public void Arts_trigger_effects_respect_their_condition()
    {
        var arts = new CardDefinition("t_arts", "t_arts", null, CardRarity.Common, CardType.Power, 1, null, new[]
        {
            new CardEffect("gainComboGauge", EffectScope.Self, null, 1, Trigger: "OnTurnStart")
            {
                Condition = new EffectCondition("exileAtLeast", Value: 1),
            },
        }, null, null);
        var catalog = With(arts);
        var empty = StateWith() with { PowerCards = ImmutableArray.Create(Card("t_arts", "p")) };
        var filled = empty with { ExhaustPile = ImmutableArray.Create(Card("universal_basic_attack", "x")) };

        Assert.Equal(0, BattleEngine.EndTurn(empty, Rng(), catalog).Item1.ComboGauge);
        Assert.Equal(1, BattleEngine.EndTurn(filled, Rng(), catalog).Item1.ComboGauge);
    }

    [Fact]
    public void Conditions_with_unknown_statuses_or_on_hit_triggers_are_rejected_by_the_data_check()
    {
        var unknownStatus = With(Conditional(new EffectCondition("targetHasStatus", Name: "noSuchStatus")));
        var onHit = With(Def("t_onhit", new[]
        {
            new CardEffect("gainEnergy", EffectScope.Self, null, 1, Trigger: "OnHit")
            {
                Condition = new EffectCondition("exileAtLeast", Value: 1),
            },
        }));

        Assert.ThrowsAny<System.Exception>(() => DataCatalogIntegrityValidator.Validate(unknownStatus));
        Assert.ThrowsAny<System.Exception>(() => DataCatalogIntegrityValidator.Validate(onHit));
        DataCatalogIntegrityValidator.Validate(With(Conditional(new EffectCondition("targetHasStatus", Name: "vulnerable"))));
    }

    [Theory]
    [InlineData("targetHasStatus", null, "vulnerable", "対象が[S:vulnerable]を持つなら、")]
    [InlineData("selfHasStatus", null, "strength", "自身が[S:strength]を持つなら、")]
    [InlineData("targetHpAtMost", 50, null, "対象のHPが[N:50]%以下なら、")]
    [InlineData("selfHpAtMost", 30, null, "自身のHPが[N:30]%以下なら、")]
    [InlineData("handAtMost", 0, null, "ほかの手札が無いなら、")]
    [InlineData("handAtMost", 2, null, "ほかの手札が[N:2]枚以下なら、")]
    [InlineData("handAtLeast", 4, null, "ほかの手札が[N:4]枚以上なら、")]
    [InlineData("exileAtLeast", 3, null, "除外が[N:3]枚以上なら、")]
    [InlineData("discardAtLeast", 5, null, "捨札が[N:5]枚以上なら、")]
    [InlineData("cardsPlayedAtLeast", 3, null, "このターン[N:3]枚目以降なら、")]
    [InlineData("cardsPlayedAtMost", 1, null, "このターン[N:1]枚目なら、")]
    [InlineData("cardsPlayedAtMost", 2, null, "このターン[N:2]枚目までなら、")]
    public void Condition_text_leads_the_effect(string type, int? value, string? name, string expectedPrefix)
    {
        var definition = Conditional(new EffectCondition(type, value, name));

        string text = CardTextFormatter.FormatEffects(definition.Effects);

        Assert.StartsWith(expectedPrefix, text);
        Assert.EndsWith("。", text);
    }

    [Fact]
    public void Condition_is_read_from_card_json()
    {
        using var document = JsonDocument.Parse(
            """{"action":"gainEnergy","scope":"self","amount":1,"condition":{"type":"targetHpAtMost","value":50}}""");

        var effect = CardEffectParser.ParseEffect(document.RootElement, message => new System.FormatException(message));

        Assert.Equal(new EffectCondition("targetHpAtMost", 50), effect.Condition);
    }

    [Theory]
    [InlineData("""{"type":"noSuchCondition","value":1}""")]
    [InlineData("""{"type":"targetHpAtMost"}""")]
    [InlineData("""{"type":"targetHasStatus"}""")]
    public void Broken_conditions_are_rejected_when_reading_json(string conditionJson)
    {
        using var document = JsonDocument.Parse(
            $$"""{"action":"gainEnergy","scope":"self","amount":1,"condition":{{conditionJson}}}""");

        Assert.Throws<System.FormatException>(() =>
            CardEffectParser.ParseEffect(document.RootElement, message => new System.FormatException(message)));
    }

    // ---- カード自身の発動タイミング ----

    private static CardDefinition Triggered(string trigger) =>
        Def("t_triggered", new[]
        {
            new CardEffect("gainComboGauge", EffectScope.Self, null, 1, Trigger: trigger),
        }, cost: 1);

    [Fact]
    public void Drawn_trigger_fires_when_an_effect_draws_the_card_and_not_when_it_is_played()
    {
        var drawOne = Def("t_draw", new[] { new CardEffect("draw", EffectScope.Self, null, 1) });
        var catalog = With(Triggered(CardEffectTriggers.OnSelfDrawn), drawOne);
        var state = StateWith(hand: Card("t_draw", "d")) with
        {
            DrawPile = ImmutableArray.Create(Card("t_triggered", "t")),
        };

        var (afterDraw, events) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), catalog);
        // 1 枚目を使った分のゲージ +1 と、引いた時の +1。
        Assert.Equal(2, afterDraw.ComboGauge);
        Assert.Contains(events, e => e.Note is not null && e.Note.Contains("drawn:t_triggered"));

        var (afterPlay, _) = BattleEngine.PlayCard(afterDraw, 0, 0, null, Rng(), catalog);
        Assert.Equal(afterDraw.ComboGauge, afterPlay.ComboGauge - (afterPlay.MaxComboThisTurn - afterDraw.MaxComboThisTurn));
    }

    [Fact]
    public void Drawn_trigger_fires_for_the_turn_start_draw()
    {
        var catalog = With(Triggered(CardEffectTriggers.OnSelfDrawn));
        var state = StateWith() with
        {
            DrawPile = ImmutableArray.Create(Card("t_triggered", "t")),
            DrawPerTurn = 1,
        };

        var (after, _) = BattleEngine.EndTurn(state, Rng(), catalog);

        Assert.Contains(after.Hand, card => card.InstanceId == "t");
        Assert.Equal(1, after.ComboGauge);
    }

    [Fact]
    public void Discarded_trigger_fires_when_an_effect_discards_the_card()
    {
        var discardAll = Def("t_discard", new[] { new CardEffect("discard", EffectScope.All, EffectSide.Ally, 0) });
        var catalog = With(Triggered(CardEffectTriggers.OnSelfDiscarded), discardAll);
        var state = StateWith(hand: new[] { Card("t_discard", "d"), Card("t_triggered", "t") });

        var (after, events) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), catalog);

        Assert.Contains(after.DiscardPile, card => card.InstanceId == "t");
        Assert.Equal(2, after.ComboGauge);
        Assert.Contains(events, e => e.Note is not null && e.Note.Contains("discarded:t_triggered"));
    }

    [Fact]
    public void Turn_end_trigger_fires_for_cards_left_in_hand_but_not_for_the_turn_end_discard_trigger()
    {
        var catalog = With(Triggered(CardEffectTriggers.OnSelfTurnEndInHand));
        var state = StateWith(hand: Card("t_triggered", "t"));

        var (after, events) = BattleEngine.EndTurn(state, Rng(), catalog);

        Assert.Equal(1, after.ComboGauge);
        Assert.Contains(events, e => e.Note is not null && e.Note.Contains("turnEnd:t_triggered"));

        // ターン終了で手札を捨てるのは「捨てられた時」に数えない。
        var discardCatalog = With(Triggered(CardEffectTriggers.OnSelfDiscarded));
        var (afterDiscard, _) = BattleEngine.EndTurn(state, Rng(), discardCatalog);
        Assert.Equal(0, afterDiscard.ComboGauge);
    }

    [Theory]
    [InlineData(CardEffectTriggers.OnSelfDrawn, "[T:OnSelfDrawn]、ゲージ+[N:1]。")]
    [InlineData(CardEffectTriggers.OnSelfDiscarded, "[T:OnSelfDiscarded]、ゲージ+[N:1]。")]
    [InlineData(CardEffectTriggers.OnSelfTurnEndInHand, "[T:OnSelfTurnEndInHand]、ゲージ+[N:1]。")]
    public void Self_trigger_text_is_joined_with_a_comma(string trigger, string expected)
    {
        string text = CardTextFormatter.FormatEffects(Triggered(trigger).Effects);

        Assert.Equal(expected, text);
    }

    // ---- キーワード ----

    [Fact]
    public void Ethereal_card_left_in_hand_is_exiled_at_turn_end()
    {
        var catalog = With(Def("t_ethereal", System.Array.Empty<CardEffect>(), cost: 1, CardKeywords.Ethereal));
        var state = StateWith(hand: new[] { Card("t_ethereal", "e"), Card("universal_basic_attack", "a") });

        var (after, _) = BattleEngine.EndTurn(state, Rng(), catalog);

        Assert.Contains(after.ExhaustPile, card => card.InstanceId == "e");
        Assert.DoesNotContain(after.DiscardPile.Concat(after.Hand).Concat(after.DrawPile), card => card.InstanceId == "e");
        Assert.DoesNotContain(after.ExhaustPile, card => card.InstanceId == "a");
    }

    [Fact]
    public void Ethereal_exile_counts_as_an_exile_for_traits_and_exile_triggers()
    {
        // カインの特性はカースの除外だけを数える（2026-12-12〜）ので、霧散するカースで確かめる。
        var ethereal = Def("t_ethereal", new[]
        {
            new CardEffect("gainComboGauge", EffectScope.Self, null, 1, Trigger: CardEffectTriggers.OnSelfExiled),
        }, cost: 1, CardKeywords.Ethereal) with { CardType = CardType.Curse };
        var catalog = With(ethereal);
        var state = StateWith(hand: Card("t_ethereal", "e")) with { CharacterId = "striker_cain" };

        var (after, _) = BattleEngine.EndTurn(state, Rng(), catalog);

        // カード自身の「除外された時」+1 と、カインの特性（カースの除外でゲージ +1）。
        Assert.Equal(2, after.ComboGauge);
    }

    [Fact]
    public void Ethereal_exile_of_a_card_that_is_not_a_curse_gives_cain_no_gauge()
    {
        var catalog = With(Def("t_ethereal", System.Array.Empty<CardEffect>(), cost: 1, CardKeywords.Ethereal));
        var state = StateWith(hand: Card("t_ethereal", "e")) with { CharacterId = "striker_cain" };

        var (after, _) = BattleEngine.EndTurn(state, Rng(), catalog);

        Assert.Contains(after.ExhaustPile, card => card.InstanceId == "e");
        Assert.Equal(0, after.ComboGauge);
    }

    [Fact]
    public void Ethereal_card_with_wait_stays_in_hand()
    {
        var catalog = With(Def("t_ethereal", System.Array.Empty<CardEffect>(), cost: 1, CardKeywords.Ethereal, "wait"));
        var state = StateWith(hand: Card("t_ethereal", "e"));

        var (after, _) = BattleEngine.EndTurn(state, Rng(), catalog);

        Assert.Contains(after.Hand, card => card.InstanceId == "e");
    }

    [Fact]
    public void Innate_cards_are_moved_to_the_top_of_the_draw_pile_keeping_the_rest_in_order()
    {
        var catalog = With(Def("t_innate", System.Array.Empty<CardEffect>(), cost: 1, CardKeywords.Innate));
        var pile = ImmutableArray.Create(
            Card("universal_basic_attack", "a1"),
            Card("t_innate", "i1"),
            Card("universal_basic_defense", "d1"),
            Card("t_innate", "i2"));

        var ordered = BattlePartySetup.MoveInnateToTop(pile, catalog);

        Assert.Equal(new[] { "i1", "i2", "a1", "d1" }, ordered.Select(card => card.InstanceId));
    }

    [Fact]
    public void New_keywords_have_names_and_descriptions()
    {
        Assert.Equal("初動", CardKeywords.Get(CardKeywords.Innate)!.Name);
        Assert.Equal("霧散", CardKeywords.Get(CardKeywords.Ethereal)!.Name);
    }
}
