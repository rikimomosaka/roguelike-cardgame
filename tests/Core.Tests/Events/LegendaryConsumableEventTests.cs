using System.Collections.Immutable;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Tests.Events;

public class LegendaryConsumableEventTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();
    private static readonly string[] Legends = Catalog.Cards.Values
        .Where(card => card.Rarity == CardRarity.Legendary && !card.IsEnemyCard)
        .Select(card => card.Id).Order(StringComparer.Ordinal).ToArray();

    private static RunState AtBook(string character = "default")
    {
        var book = Catalog.Events["heroic_chronicle"];
        return RunState.NewSoloRun(Catalog, 1, 0, ImmutableDictionary<int, TileKind>.Empty,
            [], [], [], [], DateTimeOffset.UnixEpoch, character) with
        {
            ActiveEvent = new EventInstance(book.Id, book.Choices),
        };
    }

    private sealed class PickIndex(int index) : IRng
    {
        public int NextInt(int minInclusive, int maxExclusive)
        {
            Assert.Equal((0, Legends.Length), (minInclusive, maxExclusive));
            return index;
        }

        public double NextDouble() => throw new InvalidOperationException();
    }

    [Fact]
    public void EveryCharacterCanDrawEveryLegendEvenIfAlreadyInDeck()
    {
        Assert.Contains("striker_cain_legend_final_guillotine", Legends);
        Assert.Contains("guardian_legend_bastion", Legends);
        Assert.Contains("universal_legend_golden_dawn", Legends);
        foreach (var character in Catalog.Characters.Keys)
        {
            var run = AtBook(character);
            for (int i = 0; i < Legends.Length; i++)
            {
                var before = run with { Deck = run.Deck.Add(new(Legends[i])) };
                var after = EventResolver.ApplyChoice(before, 0, Catalog, new PickIndex(i));
                var item = Assert.Single(after.Backpack.Items);
                Assert.Equal(new CardInstance(Legends[i]), item.Card);
                Assert.Equal(Receipt.Event, item.Origin);
                Assert.True(item.Consumable);
                Assert.False(item.IsPotion);
                Assert.Contains(Legends[i], after.SeenCardBaseIds);
                Assert.Null(after.ActiveReward);
                Assert.Null(after.Backpack.RewardCard);
                Assert.Equal<CardInstance>(before.Deck, after.Deck);
            }
        }
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void SavedCardCarriesOverUnlessTakenIntoBattle(bool take)
    {
        const string hymn = "enhancer_legend_hymn";
        var before = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(AtBook()));
        var pending = EventResolver.ApplyChoice(before, 0, Catalog, new PickIndex(Array.IndexOf(Legends, hymn)));
        pending = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(pending));
        var item = Assert.Single(pending.Backpack.Items);
        Assert.True(pending.Backpack.NeedsSorting);
        Assert.Throws<InvalidOperationException>(() => BackpackActions.Reselect(pending, item.Id));
        Assert.Throws<InvalidOperationException>(() => EventResolver.ApplyChoice(pending, 0, Catalog, new SequentialRng(2)));
        var placed = BackpackActions.Move(pending, item.Id, new(0, 0));
        var run = BackpackActions.Close(placed, [], null) with { ActiveEvent = null };
        Assert.Equal(3, run.Backpack.FreeCells);
        Assert.True(run.Backpack.Get(item.Id).Consumable);
        Assert.False(run.Backpack.NeedsSorting);
        Assert.Equal<CardInstance>(before.Deck, run.Deck);

        var rng = new SequentialRng(7);
        var (battle, _) = BattleEngine.Start(run, "enc_w_jaw_worm", rng, Catalog);
        if (take)
        {
            var owner = battle.Participants[0].ParticipantId;
            battle = BattleEngine.AddBackpackCardToHand(battle, owner, item.Id, rng, Catalog);
            Assert.Equal(hymn, battle.Hand[^1].CardDefinitionId);
            Assert.True(battle.Hand[^1].Consumable);
            (battle, _) = BattleEngine.PlayCard(battle, owner, battle.Hand.Length - 1, null, null, rng, Catalog);
            Assert.Contains(battle.PowerCards, c => c.CardDefinitionId == hymn && c.Consumable);
        }

        var (after, _) = BattleEngine.Finalize(battle with
        {
            Phase = BattlePhase.Resolved, Outcome = BattleOutcome.Victory,
        }, run);
        Assert.Equal<CardInstance>(before.Deck, after.Deck);
        if (take) Assert.Empty(after.Backpack.Items);
        else Assert.Equal(run.Backpack.Get(item.Id), Assert.Single(after.Backpack.Items));
    }

    [Fact]
    public void CpuTakesTheCardOnlyWhenItFitsAndLeavesTheHostAlone()
    {
        var party = RunState.NewPartyRun(Catalog, ["default", "striker_shion"], 1, 0,
            ImmutableDictionary<int, TileKind>.Empty, [], [], [], [], DateTimeOffset.UnixEpoch);
        var book = Catalog.Events["heroic_chronicle"];
        party = PartyNodeFlow.ForEachMember(party, m => m with { ActiveEvent = new EventInstance(book.Id, book.Choices) });
        var guest = party.PartyMembers[1];

        // 同じ乱数で、選べるうち先頭の選択肢を取る。
        var packed = PartyNodeFlow.SettleAbsentMembers(party, Catalog, new SequentialRng(2));
        var card = Assert.Single(packed.PartyMembers[1].Backpack.Items);
        Assert.Equal(Receipt.Stored, card.Origin);
        Assert.True(card.Consumable);
        Assert.Empty(packed.Backpack.Items);
        Assert.Null(packed.ActiveEvent!.ChosenIndex);

        var full = guest with { Backpack = BackpackState.FromItems(["health_potion", "health_potion"], Catalog) };
        var crowded = party with { PartyMembers = party.PartyMembers.SetItem(1, full) };
        var sold = PartyNodeFlow.SettleAbsentMembers(crowded, Catalog, new SequentialRng(2));
        Assert.Equal(guest.Gold + 400, sold.PartyMembers[1].Gold);
        Assert.Equal(full.Backpack, sold.PartyMembers[1].Backpack);
    }

    [Fact]
    public void NoSpaceKeepsTheDrawForSortingWithoutReplacingExistingItems()
    {
        var bag = BackpackState.FromItems(["health_potion", "health_potion", "health_potion"], Catalog);
        var before = AtBook() with { Backpack = bag };
        var pending = EventResolver.ApplyChoice(before, 0, Catalog, new PickIndex(0));
        var card = Assert.Single(pending.Backpack.Items, i => i.Card != null);
        Assert.Null(card.Position);
        Assert.Throws<InvalidOperationException>(() => BackpackActions.Close(pending, [], null));
        var after = BackpackActions.Close(pending, [card.Id], null);
        Assert.Equal(card, after.Backpack.Get(card.Id));
        Assert.True(after.Backpack.NeedsSorting);
        Assert.Throws<InvalidOperationException>(() => BackpackActions.RequireSettled(after));
        var freed = BackpackActions.Move(BackpackActions.Move(after, 1, null), 2, null);
        var placed = BackpackActions.Move(freed, card.Id, new(0, 0));
        var stored = BackpackActions.Close(placed, [1, 2], null);
        Assert.False(stored.Backpack.NeedsSorting);
        Assert.Equal(Receipt.Stored, stored.Backpack.Get(card.Id).Origin);
        Assert.Equal<CardInstance>(before.Deck, after.Deck);
    }
}
