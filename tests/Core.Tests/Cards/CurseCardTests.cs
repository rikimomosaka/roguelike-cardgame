using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Cards;

/// <summary>呪いカード（コストの有無）と固着（デッキから削除・変化されない）。</summary>
public class CurseCardTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    private static RunState Base() =>
        RunState.NewSoloRun(
            Catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 11, 29, 0, 0, 0, TimeSpan.Zero));

    [Fact]
    public void Curses_can_be_unplayable_or_have_a_cost()
    {
        Assert.Null(Catalog.Cards["curse_regret"].Cost);
        Assert.Equal(CardType.Curse, Catalog.Cards["curse_burden"].CardType);
        Assert.Equal(2, Catalog.Cards["curse_burden"].Cost);
        Assert.True(CardKeywords.IsPermanent(Catalog.Cards["curse_brand"]));
        Assert.False(CardKeywords.IsPermanent(Catalog.Cards["curse_regret"]));
    }

    // 2026-12-05 に足した 5 枚: どれもエナジーを払えば使えて、使うと喪失する（そのバトルから消える）代わりに、悪い効果を受ける。
    [Theory]
    [InlineData("curse_ache", 1, "ダメージ")]
    [InlineData("curse_vertigo", 0, "[S:weak]")]
    [InlineData("curse_dread", 0, "[S:vulnerable]")]
    [InlineData("curse_oblivion", 1, "捨て")]
    [InlineData("curse_avarice", 0, "[S:handCostIncrease]")]
    public void Playable_curses_cost_energy_exhaust_and_hurt_the_player(string id, int cost, string textPart)
    {
        var card = Catalog.Cards[id];
        Assert.Equal(CardType.Curse, card.CardType);
        Assert.Equal(cost, card.Cost);
        Assert.Contains("exhaust", card.Keywords ?? Array.Empty<string>());
        Assert.False(card.IsUpgradable);
        Assert.Empty(card.EffectivePoolKinds);
        Assert.NotEmpty(card.Effects);
        // 文は効果から自動で作る。
        var text = CardTextFormatter.Format(card, upgraded: false);
        Assert.DoesNotContain(CardTextFormatter.UnplayableText, text);
        Assert.Contains(textPart, text);
    }

    [Fact]
    public void Permanent_cards_are_never_removed_or_transformed_by_events()
    {
        var s = Base();
        s = s with { Deck = s.Deck.Add(new CardInstance("curse_brand")).Add(new CardInstance("curse_regret")) };
        int brand = s.Deck.Length - 2;
        int regret = s.Deck.Length - 1;

        var removable = EventResolver.EligibleDeckIndices(s, EventDeckOperation.Remove, null, Catalog);
        Assert.DoesNotContain(brand, removable);
        Assert.Contains(regret, removable);
        Assert.DoesNotContain(brand, EventResolver.EligibleDeckIndices(s, EventDeckOperation.Transform, null, Catalog));
        Assert.Contains(brand, EventResolver.EligibleDeckIndices(s, EventDeckOperation.Duplicate, null, Catalog));

        var withEvent = s with
        {
            ActiveEvent = new EventInstance("test", ImmutableArray.Create(new EventChoice("purge", null,
                ImmutableArray.Create<EventEffect>(new EventEffect.ModifyDeck(EventDeckOperation.Remove, EventPickMode.All,
                    Filter: new EventCardFilter(CardType: CardType.Curse)))))),
        };
        var after = EventResolver.ApplyChoice(withEvent, 0, Catalog, new SequentialRng(1UL));
        Assert.Contains(after.Deck, c => c.Id == "curse_brand");
        Assert.DoesNotContain(after.Deck, c => c.Id == "curse_regret");
    }
}
