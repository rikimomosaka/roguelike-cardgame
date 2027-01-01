using System.Text.Json;
using RoguelikeCardGame.Core;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Run.Cpu;
using static BalanceRunner.Tests.JournalTests;
using static BalanceRunner.Tests.RunnerTests;

namespace BalanceRunner.Tests;

public class DecisionTests
{
    private sealed class Script(params string[] kinds) : IRunPolicy
    {
        private int index;
        public string Id => "test/1";
        public RunDecision Choose(VisibleRun view, DecisionPoint point, IReadOnlyList<LegalMove> options, IChoiceRandom random)
        {
            string kind = kinds[index++];
            if (kind == "invalid") return new("missing", "test", []);
            var pick = options.First(m => m.Kind == kind);
            return new(pick.Id, kind, [.. options.Select(o => new MoveForecast(o.Id, 0, 0, 0, 0, 0, 1))]);
        }
    }

    private static Walker With(RunState s, params string[] kinds)
    {
        var service = Service();
        return new(Data, service, s, service.RehydrateMap(s.RngSeed), new Script(kinds));
    }

    [Fact]
    public void Merchant_reoffers_unsold_affordable_goods_and_charges_removal_once()
    {
        var s = Start();
        var card = s.Deck[0];
        var shop = new MerchantInventory([new("card", card.Id, 430, false)],
            [new("relic", "coin_purse", 5000, false)], [new("potion", Data.Potions.Keys.First(), 10, true)], false, 500);
        var w = With(s with { Deck = [new("curse_brand"), card, card with { }], Gold = 930, ActiveMerchant = shop },
            "buy-card", "remove-card", "leave");
        w.Shop();
        var d = w.Log.Decisions;
        Assert.Equal(3, d.Count);
        Assert.Equal(4, d[0].Options.Length);
        Assert.DoesNotContain(d[0].Options, m => m.CardId == "curse_brand");
        Assert.DoesNotContain(d[1].Options, m => m.Kind.StartsWith("buy-"));
        Assert.Equal(500, d[1].Delta.GoldSpent);
        Assert.Equal("c2", d[1].Delta.Removed.Single().InstanceKey);
        Assert.Equal("c4", d[0].Delta.Added.Single().InstanceKey);
        Assert.Equal("leave", d[2].Options.Single().Kind);
        Assert.Equal(0, w.State.Gold);
        Assert.Equal(1, w.State.DiscardUsesSoFar);
        Assert.Equal(d[0].Options.Length, d[0].Forecasts.Length);
    }

    [Fact]
    public void Purchased_overflow_is_discarded_without_a_refund()
    {
        var potion = Data.Potions.Values.First(p => p.Shape == PackShape.Bottle).Id;
        var shop = new MerchantInventory([], [], [new("potion", potion, 100, false)], false, 500);
        var s = Start() with { Gold = 100, ActiveMerchant = shop, Backpack = BackpackState.FromItems([potion, potion, potion], Data) };
        var w = With(s, "buy-potion", "close", "leave");
        w.Shop();
        Assert.Equal(0, w.State.Gold);
        Assert.False(w.State.Backpack.NeedsSorting);
        Assert.Equal("storage", w.Log.Decisions[1].Point.Kind);
        Assert.Equal(w.Log.Decisions[0].Delta.ItemsIn.Single().Id, w.Log.Decisions[1].Delta.ItemsOut.Single().Id);
    }

    [Fact]
    public void Reward_can_be_stored_instead_of_being_added_to_deck()
    {
        var s = Start();
        var reward = new RewardState(0, true, null, true, [s.Deck[0].Id], CardRewardStatus.Pending);
        var w = With(s with { ActiveReward = reward }, "store-card", "place");
        w.Reward();
        Assert.Null(w.State.ActiveReward);
        Assert.Equal(s.Deck, w.State.Deck);
        Assert.True(w.State.Backpack.Items.Single().Consumable);
        Assert.False(w.State.Backpack.NeedsSorting);
        Assert.True(w.State.RewardLog.Single().Backpack);
    }

    [Fact]
    public void Multiple_event_targets_are_selected_without_replacement()
    {
        var s = Start();
        var effect = new EventEffect.ModifyDeck(EventDeckOperation.Remove, EventPickMode.Choose, 2);
        var w = With(s with { ActiveEvent = new("test", [new("remove", null, [effect]),
            new("unaffordable", new EventCondition.MinGold(999999), [])]) }, "event-choice", "event-remove", "event-remove");
        w.ResolveEvent();
        Assert.Single(w.Log.Decisions[0].Options);
        Assert.Equal(s.Deck.Length - 2, w.State.Deck.Length);
        var last = w.Log.Decisions[2];
        Assert.DoesNotContain(last.Options, m => m.Id == w.Log.Decisions[1].MoveId);
        Assert.Equal(2, last.Delta.Removed.Length);
    }

    [Fact]
    public void Failed_jobs_remain_in_output_and_an_invalid_id_is_never_substituted()
    {
        var registry = new PolicyRegistry().Register("broken", _ => new Script("invalid"));
        var jobs = Batch.Prepare(Data, ["default"], ["broken"], 1, 7919, registry);
        var dir = Path.Combine(AppContext.BaseDirectory, "runner-tests", Guid.NewGuid().ToString());
        Assert.Equal(1, Batch.Execute(dir, jobs, 1));
        using var run = JsonDocument.Parse(File.ReadLines(Path.Combine(dir, "runs.jsonl")).Single());
        Assert.Equal("error", run.RootElement.GetProperty("result").GetString());
        Assert.Contains("invalid move", run.RootElement.GetProperty("error").GetString());
        Assert.Empty(File.ReadAllLines(Path.Combine(dir, "decisions.jsonl")));
    }
}
