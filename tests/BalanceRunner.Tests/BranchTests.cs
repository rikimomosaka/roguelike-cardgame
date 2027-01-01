using System.Text.Json;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Run.Cpu;
using static BalanceRunner.Tests.JournalTests;
using static BalanceRunner.Tests.RunnerTests;

namespace BalanceRunner.Tests;

public class BranchTests
{
    private static string Json(object o) => JsonSerializer.Serialize(o, Batch.Json);

    private static readonly string Values = Environment.GetEnvironmentVariable("RCG_CARD_VALUES") is { Length: > 0 } file
        ? File.ReadAllText(file)
        : Json(new
        {
            schema = 1, dataFingerprint = RunValueTable.DataFingerprint, rulesFingerprint = "test", blockPoint = 1,
            cards = Data.Cards.Values.Where(c => !c.IsEnemyCard).ToDictionary(c => c.Id, c =>
                new { c.Cost, c.UpgradedCost, normal = new { momentum = Array.Empty<object>() },
                    upgraded = new { momentum = Array.Empty<object>() } }),
            potions = new { }, relics = new { }
        });
    private static readonly StandardRunPolicy Sera = StandardRunPolicy.Create(Values, Data);
    private static readonly DeckWorkEstimator Estimator = new(RunValueTable.Load(Values, Data), Data);

    private static BranchStudy Study(string kind, string sampling = "random", int scenes = 1) =>
        new(new([kind], scenes, 2, 4, sampling, true, BranchPlan.SourceSeed, Sera.Id, "test"), Estimator);

    private static Walker At(RunState state, BranchStudy study, string job = "job")
    {
        var start = Service();
        return new(Data, start, state, start.RehydrateMap(state.RngSeed, state.CurrentAct), Sera)
            { Sampling = study, SourceId = job };
    }

    [Fact]
    public void Identical_branch_replays_battles_rewards_choices_and_end_state()
    {
        using var scope = CpuSearchLimits.Use(CpuSearchLimits.GreedyOnly with { ThrowOnSearchError = true });
        var study = Study("card-reward", "random", 3);
        var w = At(Start(), study);
        w.Walk();
        var scene = study.Select().Select(s => s.Scene).MinBy(s => s.Point.Sequence)!;
        Assert.True(scene.Random.Position > 0);

        string Replay()
        {
            var branch = Walker.Resume(scene, scene.Decision.MoveId, 123);
            Assert.Equal(Json(scene.Decision.Forecasts), Json(branch.Log.Decisions[0].Forecasts));
            var outcome = branch.Continue();
            Assert.NotEmpty(branch.Log.Battles);
            return Json(new
            {
                outcome, branch.Cleared, final = branch.Log.Capture(branch.State), branch.Log.Decisions,
                battles = branch.Log.Battles.Select(b => b with { AutoMs = 0, ElapsedMs = 0 }),
                branch.State.RewardLog
            });
        }
        Assert.Equal(Replay(), Replay());
    }

    [Fact]
    public void Only_the_selected_card_changes_and_a_skipped_item_is_not_reoffered()
    {
        var s = Start();
        var map = Service().RehydrateMap(s.RngSeed);
        var room = map.Nodes.First(n => n.Kind == TileKind.Unknown);
        var reward = new RewardState(250, false, null, true, [s.Deck[0].Id], CardRewardStatus.Pending);
        var study = Study("card-reward");
        At(s with
        {
            ActiveReward = reward, UnknownRoomsRevealed = true,
            UnknownResolutions = s.UnknownResolutions.SetItem(room.Id, TileKind.Rest)
        }, study).CardReward();
        var scene = study.Select().Single().Scene;
        var take = Walker.Resume(scene, "take:0", 811);
        var skip = Walker.Resume(scene, "skip", 811);
        Assert.Equal("card-reward", Assert.Single(take.Log.Decisions).Point.Kind);
        Assert.Equal(s.Gold, take.State.Gold);
        Assert.Equal(s.Gold, skip.State.Gold);
        Assert.Equal(s.Deck.Length + 1, take.State.Deck.Length);
        Assert.Equal(s.Deck, skip.State.Deck);
        Assert.Equal(s.Deck, take.State.Deck.Take(s.Deck.Length));
        Assert.Equal(take.State.EncounterQueueEarly.ToArray(), skip.State.EncounterQueueEarly.ToArray());
        Assert.Equal(scene.Before.Hp, take.State.CurrentHp);
        Assert.Same(reward, scene.State.ActiveReward);
        Assert.Equal(Json(scene.Options), Json(take.Log.Decisions.Single().Options));
        Assert.Throws<InvalidOperationException>(() => Walker.Resume(scene, "illegal", 811));
        var other = Walker.Resume(scene, "skip", 812);
        Assert.False(other.State.EncounterQueueEarly.SequenceEqual(skip.State.EncounterQueueEarly));
        foreach (var w in new[] { take, skip, other })
        {
            Assert.Equal(s.RngSeed, w.State.RngSeed);
            Assert.Equal(scene.View.MapSummary, w.CurrentView.MapSummary);
            Assert.Equal(TileKind.Rest, w.State.UnknownResolutions[room.Id]);
            Assert.True(w.State.UnknownRoomsRevealed);
            w.Advance(w.Log.Capture(w.State));
            Assert.Equal(2, w.State.CurrentAct);
            var nextMap = Service().RehydrateMap(s.RngSeed, 2);
            Assert.Equal(Walker.View(w.State, nextMap, w.Log).MapSummary, w.CurrentView.MapSummary);
        }
        Assert.Equal(Json(skip.State.NodeFields), Json(other.State.NodeFields));
        Assert.False(skip.State.EncounterQueueEarly.SequenceEqual(other.State.EncounterQueueEarly) &&
            skip.State.EncounterQueueLate.SequenceEqual(other.State.EncounterQueueLate));
    }

    [Fact]
    public void Rest_heal_and_upgrade_use_the_same_offer_and_preserve_seen_encounters()
    {
        var s = Start();
        var study = Study("rest");
        At(s with { CurrentHp = 10, ActiveRestPending = true }, study).Rest();
        var scene = study.Select().Single().Scene;
        var id = scene.Options.First(o => o.Kind == "upgrade").Id;
        var heal = Walker.Resume(scene, "heal", 456);
        var upgrade = Walker.Resume(scene, id, 456);
        Assert.True(heal.State.CurrentHp > upgrade.State.CurrentHp);
        Assert.True(upgrade.State.Deck[int.Parse(id)].Upgraded);
        Assert.Equal(s.Deck.ToArray(), heal.State.Deck.ToArray());
        Assert.Equal(Json(scene.Before), Json(upgrade.Log.Decisions[0].Before));
        var seen = s.EncounterQueueEarly[^2..];
        var next = Walker.ShuffleEncounters(s, 123, [.. seen]);
        Assert.Equal(seen.ToArray(), next.EncounterQueueEarly[^2..].ToArray());
        Assert.Equal(s.EncounterQueueEarly.Order(), next.EncounterQueueEarly.Order());
    }

    [Fact]
    public void Merchant_resumes_with_the_saved_price_and_deck_keys_after_removal()
    {
        var s = Start();
        var shop = new MerchantInventory([new("card", s.Deck[0].Id, 430, false)], [], [], false, 500);
        var study = Study("merchant");
        At(s with { ActiveMerchant = shop, Gold = 500 }, study).Shop();
        var scene = study.Select().Single().Scene;
        var removal = scene.Options.First(o => o.Kind == "remove-card");
        var remove = Walker.Resume(scene, removal.Id, 77);
        var buy = Walker.Resume(scene, "card:" + s.Deck[0].Id, 77);
        Assert.Equal(0, remove.State.Gold);
        Assert.Equal(70, buy.State.Gold);
        Assert.Equal(removal.CardInstanceKey, remove.Log.Decisions[0].Delta.Removed.Single().InstanceKey);
        Assert.Equal(1, remove.State.DiscardUsesSoFar);
        Assert.False(scene.State.ActiveMerchant!.Cards[0].Sold);
    }

    [Fact]
    public void Mixed_selection_is_independent_of_arrival_order_and_pairs_share_exactly_one_seed()
    {
        Sample[] Select(IEnumerable<int> order)
        {
            var study = Study("card-reward", "mixed", 4);
            var s = Start();
            var state = s with { ActiveReward = new(0, true, null, true, [s.Deck[0].Id], CardRewardStatus.Pending) };
            foreach (int i in order) At(state, study, $"job-{i}").CardReward();
            return study.Select().ToArray();
        }
        var ids = Enumerable.Range(0, 8);
        var samples = Select(ids);
        Assert.Equal(samples.Select(s => s.Scene.Id), Select(ids.Reverse()).Select(s => s.Scene.Id));
        Assert.Equal(4, samples.DistinctBy(s => s.Scene.Id).Count());
        Assert.Equal(["random", "random", "close", "close"], samples.Select(s => s.Stratum));
        var study = Study("card-reward");
        var jobs = samples.SelectMany((s, i) => study.Jobs(s, i)).ToArray();
        Assert.Equal(16, jobs.Select(j => j.FutureSeed).Distinct().Count());
        foreach (var sample in samples)
        {
            Assert.Equal(sample.Scene.Decision.MoveId, sample.Ranking[0]);
            Assert.Equal(sample.Scene.Options.Length, sample.Ranking.Length);
            Assert.Contains("skip", sample.Moves);
            Assert.Contains("take:0", sample.Moves);
            foreach (var group in jobs.Where(j => j.SceneId == sample.Scene.Id).GroupBy(j => j.Future))
            {
                Assert.Single(group.Select(j => j.FutureSeed).Distinct());
                Assert.Equal(sample.Moves, group.Select(j => j.MoveId));
            }
        }
    }

    [Fact]
    public void Future_events_and_treasure_change_but_revealed_rooms_and_merchant_draws_stay_fixed()
    {
        var s = Start();
        var map = new DungeonMap([new(0, 0, 0, TileKind.Start, [1, 2, 3]),
            new(1, 1, 0, TileKind.Unknown, [4]), new(2, 1, 1, TileKind.Treasure, [4]),
            new(3, 1, 2, TileKind.Merchant, [4]), new(4, 2, 1, TileKind.Boss, [])], 0, 4);
        var state = s with
        {
            CurrentNodeId = 0, VisitedNodeIds = [0], UnknownRoomsRevealed = true,
            UnknownResolutions = s.UnknownResolutions.Clear().Add(1, TileKind.Event),
            ActiveReward = new(0, true, null, true, [s.Deck[0].Id], CardRewardStatus.Pending)
        };
        var study = Study("card-reward");
        var source = new Walker(Data, Service(), state, map, Sera) { Sampling = study };
        source.CardReward();
        var scene = study.Select().Single().Scene;
        var branches = Enumerable.Range(1, 8).Select(i => Walker.Resume(scene, "skip", (ulong)i)).ToArray();
        Assert.All(branches, w => Assert.Equal(TileKind.Event, w.MoveTo(1).UnknownResolutions[1]));
        Assert.True(branches.Select(w => w.MoveTo(1).ActiveEvent!.EventId).Distinct().Count() > 1);
        Assert.True(branches.Select(w => Json(w.MoveTo(2).ActiveReward!)).Distinct().Count() > 1);
        Assert.Single(branches.Select(w => Json(w.MoveTo(3).ActiveMerchant!)).Distinct());
    }

    [Theory]
    [InlineData(7919)]
    [InlineData(20270102)]
    public void Other_seed_sets_are_reserved(int seed) =>
        Assert.Throws<ArgumentException>(() => BranchPlan.Parse(new() { ["--branches"] = "rest" }, seed, Sera.Id, "test"));
}
