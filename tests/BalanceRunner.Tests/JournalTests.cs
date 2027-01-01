using System.Text.Json;
using RoguelikeCardGame.Core;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Services;
using static BalanceRunner.Tests.RunnerTests;

namespace BalanceRunner.Tests;

public class JournalTests
{
    internal static RunState Start() => Batch.Prepare(Data, ["default"], ["Highest"], 1, 7919).Single().Walker!.State;
    internal static RunStartService Service() => new(new DungeonMapGenerator(), MapGenerationConfigLoader.LoadAct1(),
        null!, catalogSource: () => Data);

    [Fact]
    public void Hidden_inputs_do_not_change_the_view_or_reveal_unknown_tiles()
    {
        var s = Start();
        var map = Service().RehydrateMap(s.RngSeed);
        var node = map.Nodes.First(n => n.Kind == TileKind.Unknown);
        var altered = s with
        {
            RngSeed = 99887766, EncounterQueueBoss = ["secret"], EncounterQueueEarly = ["secret"],
            EncounterQueueLate = ["secret"], EncounterQueueElite = ["secret"], UnknownRoomOverride = TileKind.Elite,
            UnknownResolutions = s.UnknownResolutions.Add(node.Id, TileKind.Merchant),
            ActiveReward = new(123, false, null, true, ["secret"], CardRewardStatus.Pending)
        };
        var view = Walker.View(s, map, new Journal(s, Data));
        var other = Walker.View(altered, map, new Journal(altered, Data));
        Assert.Equal(JsonSerializer.Serialize(view), JsonSerializer.Serialize(other));
        var visible = JsonSerializer.Deserialize<VisibleNode[]>(view.MapSummary, Batch.Json)!;
        Assert.Equal(TileKind.Unknown, visible.Single(n => n.Id == node.Id).Kind);
        Assert.Equal(JsonSerializer.Serialize(visible, Batch.Json), view.MapSummary);
    }

    [Fact]
    public void Both_boundaries_restore_hp_and_keep_the_complete_build()
    {
        var start = Service();
        var s = Start() with
        {
            Deck = [new("strike", true), new("strike")], MaxHp = 83, CurrentHp = 1, Gold = 1234,
            Backpack = BackpackState.FromItems([Data.Potions.Keys.First()], Data),
            Relics = ["coin_purse"], StatBonuses = new(Attack: 2), DiscardUsesSoFar = 1
        };
        for (int act = 1; act <= 2; act++)
        {
            var map = start.RehydrateMap(s.RngSeed, act);
            s = s with { CurrentNodeId = map.BossNodeId, CurrentHp = 1 };
            var w = new Walker(Data, start, s, map, new Baseline("Skip", Data));
            var exit = w.Log.Mark("act-exit", s);
            w.Advance(exit);
            var entry = w.Log.Checkpoints.Last().State;
            Assert.Equal(act + 1, entry.Act);
            Assert.Equal(82, w.Log.Steps.Single().Delta.Hp.Healing);
            Assert.Equal(83, entry.Hp);
            Assert.False(entry.Pending);
            Assert.Equal(exit.Deck, entry.Deck);
            Assert.Equal(exit.Backpack.Items, entry.Backpack.Items);
            Assert.Throws<InvalidOperationException>(() => Journal.VerifyTransition(exit, entry with { Pending = true }));
            Assert.Throws<InvalidOperationException>(() => Journal.VerifyTransition(exit, entry with { Gold = 0 }));
            s = w.State;
        }
    }

    [Fact]
    public void Copies_get_new_keys_and_removal_keeps_the_correct_twin()
    {
        var s = Start() with { Deck = [new("strike"), new("strike")] };
        var log = new Journal(s, Data);
        var copy = s with { Deck = s.Deck.Add(s.Deck[0]) };
        Assert.Equal("c3", log.Record(s, copy, "copy").Delta.Added.Single().InstanceKey);
        var less = copy with { Deck = copy.Deck.RemoveAt(0) };
        Assert.Equal("c1", log.Record(copy, less, "remove", removed: [0]).Delta.Removed.Single().InstanceKey);
        var upgraded = less with { Deck = less.Deck.SetItem(1, CardUpgrade.Upgrade(less.Deck[1])) };
        Assert.Equal("c3", log.Record(less, upgraded, "upgrade").Delta.Changed.Single().InstanceKey);
        Assert.Equal("c2", log.Key(0));
    }

    [Fact]
    public void Damage_healing_excess_and_spending_do_not_cancel()
    {
        var s = Start() with { ActiveEvent = new("test", [new("test", null,
            [new EventEffect.TakeDamage(7), new EventEffect.Heal(12), new EventEffect.PayGold(20), new EventEffect.GainGold(30)])]) };
        var after = EventResolver.ApplyChoice(s, 0, Data, new SequentialRng(1));
        var delta = new Journal(s, Data).Record(s, after, "event", new("0", "event-choice", "", Price: 20)).Delta;
        Assert.Equal(new HpFlow(7, 7, 5), delta.Hp);
        Assert.Equal(20, delta.GoldSpent);
        Assert.Equal(30, delta.GoldGained);
    }
}
