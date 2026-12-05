using System;
using System.Collections.Immutable;
using System.Linq;
using System.Text.Json;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Events;

/// <summary>ラン中の刻印（2026-11-30〜）: イベントでデッキのカードに刻印し、保存データにも残る。</summary>
public class EventEngraveTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    private static readonly DeckCardAugment Bipolar = new(DeckCardAugment.KeywordKind, KeywordId: "bipolar");
    private static readonly DeckCardAugment DrawOne =
        new(DeckCardAugment.EffectKind, EffectJson: """{"action":"draw","scope":"self","amount":1}""");

    private static RunState Base() =>
        RunState.NewSoloRun(
            Catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 11, 30, 0, 0, 0, TimeSpan.Zero));

    private static RunState Choose(RunState s, params EventEffect[] effects) =>
        EventResolver.ApplyChoice(
            s with
            {
                ActiveEvent = new EventInstance("test", ImmutableArray.Create(
                    new EventChoice("go", null, ImmutableArray.Create(effects), "done"))),
            },
            0, Catalog, new SequentialRng(7UL));

    [Fact]
    public void Choose_engraves_the_selected_deck_card()
    {
        var s = Choose(Base(), new EventEffect.ModifyDeck(
            EventDeckOperation.Engrave, EventPickMode.Choose, Count: 1, Engrave: DrawOne));
        Assert.NotNull(s.ActiveEvent!.PendingCardSelection);

        var done = EventResolver.SelectCards(s, new[] { 0 }, Catalog, new SequentialRng(1UL));

        var augment = Assert.Single(done.Deck[0].EffectiveAugments);
        Assert.Equal(DeckCardAugment.EffectKind, augment.Kind);
        Assert.All(done.Deck.Skip(1), card => Assert.Empty(card.EffectiveAugments));
    }

    [Fact]
    public void Bipolar_is_engraved_at_most_once_per_card()
    {
        var s = Choose(Base(), new EventEffect.ModifyDeck(EventDeckOperation.Engrave, EventPickMode.All, Engrave: Bipolar));
        Assert.All(s.Deck, card => Assert.Single(card.EffectiveAugments));

        var again = Choose(s, new EventEffect.ModifyDeck(EventDeckOperation.Engrave, EventPickMode.All, Engrave: Bipolar));
        Assert.All(again.Deck, card => Assert.Single(card.EffectiveAugments));
    }

    [Fact]
    public void Engraving_survives_upgrade()
    {
        var engraved = new CardInstance("universal_basic_attack").AddAugment(DrawOne);
        var upgraded = CardUpgrade.Upgrade(engraved);
        Assert.True(upgraded.Upgraded);
        Assert.Single(upgraded.EffectiveAugments);
    }

    [Fact]
    public void Engraved_deck_round_trips_through_the_save_data()
    {
        var s = Base();
        s = s with { Deck = s.Deck.SetItem(0, s.Deck[0].AddAugment(Bipolar).AddAugment(DrawOne)) };

        var restored = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(s));

        Assert.Equal(s.Deck[0], restored.Deck[0]);
        Assert.Equal(2, restored.Deck[0].EffectiveAugments.Count);
        Assert.Empty(restored.Deck[1].EffectiveAugments);
    }

    [Fact]
    public void Unengraved_cards_do_not_write_an_augments_field()
    {
        var json = RunStateSerializer.Serialize(Base());
        Assert.DoesNotContain("\"augments\"", json);
    }

    [Fact]
    public void EngraveCard_event_json_is_loaded_and_described()
    {
        const string json = """
        {
          "id": "engrave_test", "name": "t", "startMessage": "d", "tiers": [1], "rarity": "common",
          "choices": [{ "label": "go", "resultMessage": "ok", "effects": [
            { "type": "engraveCard", "mode": "choose", "count": 1, "effect": { "action": "draw", "scope": "self", "amount": 1 } },
            { "type": "engraveCard", "mode": "random", "keyword": "bipolar", "filter": { "cardType": "Attack" } }
          ] }]
        }
        """;
        var def = EventJsonLoader.Parse(json);
        var effects = def.Choices[0].Effects;
        var draw = Assert.IsType<EventEffect.ModifyDeck>(effects[0]);
        Assert.Equal(EventDeckOperation.Engrave, draw.Operation);
        Assert.Equal("1枚引く", EventText.EngraveLabel(draw.Engrave));
        var bipolar = Assert.IsType<EventEffect.ModifyDeck>(effects[1]);
        Assert.Equal("双究", EventText.EngraveLabel(bipolar.Engrave));
    }

    [Fact]
    public void Battle_starts_with_the_deck_engraving()
    {
        var card = new CardInstance("universal_basic_attack").AddAugment(Bipolar);
        var battleAugments = DeckCardAugments.ToBattle(card);
        Assert.NotNull(battleAugments);
        Assert.Single(battleAugments!.Value);
    }
}
