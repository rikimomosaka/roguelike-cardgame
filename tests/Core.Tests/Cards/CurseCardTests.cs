using System;
using System.Collections.Generic;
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

    // 鈍痛は手札に残すとダメージを受ける。使っても喪失しない。
    [Fact]
    public void Ache_only_hurts_at_turn_end_in_hand()
    {
        var card = Catalog.Cards["curse_ache"];
        Assert.Equal(CardType.Curse, card.CardType);
        Assert.Equal(1, card.Cost);
        Assert.False(card.IsUpgradable);
        Assert.Empty(card.EffectivePoolKinds);
        Assert.DoesNotContain("exhaust", card.Keywords ?? []);
        var text = CardTextFormatter.Format(card, upgraded: false);
        Assert.Contains("[T:OnSelfTurnEndInHand]", text);
        Assert.Contains("[N:10]ダメージ", text);
    }

    [Theory]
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

    /// <summary>敵の行動で戦闘中だけ混ざる呪い（登場時行動は山札へ、通常行動は捨札へ）。</summary>
    [Theory]
    [InlineData("enemy_bandit_pickpocket", "curse_avarice", "draw", 1)]
    [InlineData("enemy_six_ghost_grudge", "curse_oblivion", "draw", 1)]
    [InlineData("enemy_act3_elite_verdict", "curse_regret", "draw", 2)]
    [InlineData("enemy_slime_acid_s_lick", "curse_burden", "discard", 1)]
    [InlineData("enemy_cave_bat_a_screech", "curse_vertigo", "discard", 1)]
    [InlineData("enemy_dire_wolf_howl", "curse_dread", "discard", 1)]
    [InlineData("enemy_act3_brute_crush", "curse_ache", "discard", 1)]
    public void Enemy_cards_mix_curses_into_the_players_piles(string cardId, string curseId, string pile, int amount)
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();

        var effect = Assert.Single(catalog.Cards[cardId].Effects, e => e.Action == "addCard");

        Assert.Equal(EffectScope.All, effect.Scope);
        Assert.Equal(EffectSide.Enemy, effect.Side);
        Assert.Equal(curseId, effect.CardRefId);
        Assert.Equal(pile, effect.Pile);
        Assert.Equal(amount, effect.Amount);
    }

    [Theory]
    [InlineData("bandit", "enemy_bandit_pickpocket")]
    [InlineData("six_ghost", "enemy_six_ghost_grudge")]
    [InlineData("act3_elite", "enemy_act3_elite_verdict")]
    public void Enemies_open_the_battle_with_a_curse(string enemyId, string cardId)
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();

        Assert.Contains(cardId, catalog.Enemies[enemyId].OpeningActions ?? Array.Empty<string>());
    }

    /// <summary>呪いが出るイベントには、呪いを受けずに済む選択肢が必ずある（損しかないイベントは作らない）。</summary>
    [Theory]
    [InlineData("whispering_chest", "curse_avarice")]
    [InlineData("forbidden_archive", "curse_oblivion")]
    [InlineData("nightmare_bed", "curse_dread")]
    [InlineData("fallen_porter", "curse_burden")]
    [InlineData("thorn_chalice", "curse_ache")]
    public void Curse_events_pair_the_curse_with_a_benefit_and_offer_a_safe_choice(string eventId, string curseId)
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        var ev = catalog.Events[eventId];

        var cursed = ev.Choices.Where(c => GainsCard(c.Effects, curseId)).ToList();
        var choice = Assert.Single(cursed);
        Assert.True(choice.Effects.Length >= 2, "the curse must come with a benefit");
        Assert.Contains(ev.Choices, c => c.Condition is null && !GainsAnyCurse(c.Effects) && c.Effects.Length > 0);
    }

    private static bool GainsCard(IReadOnlyList<EventEffect> effects, string cardId) =>
        Flatten(effects).OfType<EventEffect.GainCard>().Any(g => g.CardId == cardId);

    private static bool GainsAnyCurse(IReadOnlyList<EventEffect> effects) =>
        Flatten(effects).OfType<EventEffect.GainCard>().Any(g => g.CardId.StartsWith("curse_", StringComparison.Ordinal));

    private static IEnumerable<EventEffect> Flatten(IReadOnlyList<EventEffect> effects) =>
        effects.SelectMany(e => e is EventEffect.Chance chance
            ? chance.Outcomes.SelectMany(o => Flatten(o.Effects)).Prepend(e)
            : new[] { e });
}
