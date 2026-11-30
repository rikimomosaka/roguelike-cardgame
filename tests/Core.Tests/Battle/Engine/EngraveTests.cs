using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// 刻印（2026-11-30〜）: 刻印したキーワード・効果は発動後に消える。元から持つ双究は消えない。
/// 効果の刻印はカードの効果の後に実行する。
/// </summary>
public sealed class EngraveTests
{
    private static IRng Rng() => new FakeRng(new int[64], new double[16]);

    private static readonly CardEffect DrawOne = new("draw", EffectScope.Self, null, 1);

    private static CardDefinition Def(string id, CardType type, IReadOnlyList<string>? keywords, params CardEffect[] effects) =>
        new(id, id, null, CardRarity.Common, type, Cost: 1, UpgradedCost: null,
            Effects: effects, UpgradedEffects: null, Keywords: keywords);

    /// <summary>元から双究を持つアタック。</summary>
    private static readonly CardDefinition NativeBipolar = Def("native_bipolar", CardType.Attack, new[] { "bipolar" },
        new CardEffect("attack", EffectScope.Single, EffectSide.Enemy, 5));

    /// <summary>手札の選んだアタック 1 枚に【1枚引く】を刻印する。</summary>
    private static readonly CardDefinition EngraveDraw = Def("engrave_draw", CardType.Skill, null,
        new CardEffect("augmentCards", EffectScope.Self, null, 1, Pile: "hand", Select: "random",
            CardCount: 1, CardTypeFilter: "Attack", AugmentEffect: DrawOne));

    private static DataCatalog Catalog() => BattleFixtures.MinimalCatalog(cards: new[]
    {
        BattleFixtures.Strike(), BattleFixtures.Defend(), NativeBipolar, EngraveDraw,
    });


    private static BattleCardInstance Card(string defId, string instId) => new(instId, defId, false, null);

    private static BattleState State(ActorPhase phase, ImmutableArray<BattleCardInstance> hand,
        ImmutableArray<BattleCardInstance>? draw = null) =>
        BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(BattleFixtures.Hero() with { Phase = phase }),
            hand: hand,
            draw: draw);

    [Fact]
    public void Native_bipolar_gives_energy_in_motion_every_time_and_is_never_consumed()
    {
        var state = State(ActorPhase.Motion, ImmutableArray.Create(Card("native_bipolar", "b1")));

        var (after, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog());

        // 1 コスト払って双究で 1 戻る。
        Assert.Equal(3, after.Energy);
        var played = Assert.Single(after.DiscardPile);
        Assert.Equal(0, played.KeywordCount("bipolar"));
        Assert.Equal(1, played.KeywordCountWithDefinition("bipolar", NativeBipolar.Keywords));
    }

    [Fact]
    public void Native_bipolar_card_is_retained_in_calm()
    {
        var card = Card("native_bipolar", "b1");
        Assert.True(BattleCardRetention.ShouldRetain(card, NativeBipolar, ActorPhase.Calm));
        Assert.False(BattleCardRetention.ShouldRetain(card, NativeBipolar, ActorPhase.None));
    }

    [Fact]
    public void Engraved_bipolar_is_consumed_on_use()
    {
        var engraved = Card("strike", "s1").AddKeyword("bipolar", 1);
        var state = State(ActorPhase.Motion, ImmutableArray.Create(engraved));

        var (after, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog());

        Assert.Equal(3, after.Energy);
        Assert.Empty(Assert.Single(after.DiscardPile).EffectiveAugments);
    }

    [Fact]
    public void Engraved_effect_runs_after_the_card_effects_and_is_consumed()
    {
        var engraved = Card("strike", "s1").AddEffect(DrawOne);
        var state = State(ActorPhase.None, ImmutableArray.Create(engraved),
            draw: ImmutableArray.Create(Card("defend", "d1"), Card("defend", "d2")));

        var (after, events) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog());

        Assert.Single(after.Hand);
        Assert.Empty(Assert.Single(after.DiscardPile).EffectiveAugments);
        // カードの効果（アタックの予約）→ 刻印した効果（ドロー）の順。
        int attackOrder = events.First(e => e.Kind == BattleEventKind.GainAttack).Order;
        int drawOrder = events.First(e => e.Kind == BattleEventKind.Draw).Order;
        Assert.True(attackOrder < drawOrder);
    }

    [Fact]
    public void Engraved_draw_does_not_make_the_card_once_per_turn()
    {
        var first = Card("strike", "s1").AddEffect(DrawOne);
        var second = Card("strike", "s2").AddEffect(DrawOne);
        var state = State(ActorPhase.None, ImmutableArray.Create(first, second),
            draw: ImmutableArray.Create(Card("defend", "d1"), Card("defend", "d2")));

        var (afterFirst, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog());
        int secondIndex = afterFirst.Hand.ToList().FindIndex(card => card.InstanceId == "s2");
        var (afterSecond, _) = BattleEngine.PlayCard(afterFirst, secondIndex, 0, null, Rng(), Catalog());

        Assert.Equal(2, afterSecond.DiscardPile.Length);
    }

    [Fact]
    public void AugmentCards_can_engrave_an_effect_on_a_hand_card()
    {
        var state = State(ActorPhase.None, ImmutableArray.Create(Card("engrave_draw", "e1"), Card("strike", "s1")));

        var (after, events) = BattleEngine.PlayCard(state, 0, null, null, Rng(), Catalog());

        var strike = Assert.Single(after.Hand);
        Assert.Equal("draw", Assert.Single(strike.AugmentedEffects()).Action);
        Assert.Contains(events, e => e.Kind == BattleEventKind.CardAugmented && e.Note == "effect:draw");
    }

    [Fact]
    public void Bipolar_cannot_be_engraved_on_a_card_that_already_has_it()
    {
        var engraveBipolar = Def("engrave_bipolar", CardType.Skill, null,
            new CardEffect("augmentCards", EffectScope.Self, null, 1, Name: "bipolar", Pile: "hand",
                Select: "all", CardTypeFilter: "Attack"));
        var catalog = BattleFixtures.MinimalCatalog(cards: new[] { BattleFixtures.Strike(), NativeBipolar, engraveBipolar });
        var state = State(ActorPhase.None, ImmutableArray.Create(
            Card("engrave_bipolar", "e1"), Card("native_bipolar", "b1"), Card("strike", "s1")));

        var (after, events) = BattleEngine.PlayCard(state, 0, null, null, Rng(), catalog);

        var augmented = Assert.Single(events, e => e.Kind == BattleEventKind.CardAugmented);
        Assert.Equal("s1", augmented.TargetInstanceId);
        Assert.Equal(0, after.Hand.Single(card => card.InstanceId == "b1").KeywordCount("bipolar"));
    }

    [Fact]
    public void Card_text_lists_engraved_effects_last_with_the_engrave_mark()
    {
        var text = CardTextFormatter.Format(
            BattleFixtures.Strike(), upgraded: false, CardActorContext.Empty,
            augmentedKeywords: null, augmentedEffects: new[] { DrawOne });

        Assert.EndsWith("\n[E:+][N:1]枚引く。", text);
    }

    [Fact]
    public void Engrave_effect_text_shows_the_effect_inside_brackets()
    {
        Assert.Equal("手札のランダムなアタック[N:1]枚に[K:enhance]【[N:1]枚引く】する。",
            CardTextFormatter.FormatEffects(EngraveDraw.Effects));
    }

    [Fact]
    public void Card_json_reads_the_engraved_effect()
    {
        const string json = """
        { "id": "zz", "name": "z", "poolKinds": [], "activeVersion": "v1", "versions": [{ "version": "v1", "spec": {
          "rarity": 1, "cardType": "Skill", "cost": 1, "usesPerTurn": 1, "upgradedUsesPerTurn": 1,
          "effects": [{ "action": "augmentCards", "scope": "self", "amount": 1, "pile": "hand", "select": "choose",
            "cardCount": 1, "cardTypeFilter": "Attack", "effect": { "action": "draw", "scope": "self", "amount": 1 } }] } }] }
        """;
        var card = CardJsonLoader.Parse(json);

        Assert.Equal("draw", card.Effects[0].AugmentEffect?.Action);
        Assert.Contains("【[N:1]枚引く】", CardTextFormatter.Format(card, upgraded: false));
    }

    [Fact]
    public void A_card_that_engraves_a_draw_must_be_once_per_turn()
    {
        var errors = new List<string>();
        CardContentPolicyValidator.Validate(EngraveDraw, (_, message) => errors.Add(message));
        Assert.Contains(errors, message => message.Contains("usesPerTurn = 1"));

        errors.Clear();
        CardContentPolicyValidator.Validate(
            EngraveDraw with { UsesPerTurn = 1, UpgradedUsesPerTurn = 1 },
            (_, message) => errors.Add(message));
        Assert.Empty(errors);
    }

    [Fact]
    public void Deck_augments_are_present_at_battle_start()
    {
        var deckCard = new CardInstance("strike")
            .AddAugment(new DeckCardAugment(DeckCardAugment.KeywordKind, KeywordId: "bipolar"))
            .AddAugment(new DeckCardAugment(DeckCardAugment.EffectKind,
                EffectJson: """{"action":"draw","scope":"self","amount":1}"""));

        var augments = DeckCardAugments.ToBattle(deckCard)!.Value;

        Assert.Equal(2, augments.Length);
        var battleCard = new BattleCardInstance("c", "strike", false, null) { Augments = augments };
        Assert.Equal(1, battleCard.KeywordCount("bipolar"));
        Assert.Equal("draw", Assert.Single(battleCard.AugmentedEffects()).Action);
    }
}
