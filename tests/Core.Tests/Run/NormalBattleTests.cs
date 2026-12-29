using System.Collections.Immutable;
using System.Linq;
using System.Text.Json.Nodes;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Run;

public class NormalBattleTests
{
    private static RunState Fresh(int act = 1, string patternId = "wa-forest-shrine", bool party = false)
    {
        var rng = new SystemRng(15);
        ImmutableArray<string> Queue(EncounterGroup group) =>
            EncounterQueue.Initialize(new(act, group), Catalog, rng, FirstActPattern.Find(patternId));
        var run = party ? PartyRun(Trio) : TestRunStates.FreshDefault(Catalog);
        return run with
        {
            CurrentAct = act,
            FirstActPatternId = patternId,
            EncounterQueueEarly = Queue(EncounterGroup.Early),
            EncounterQueueLate = Queue(EncounterGroup.Late),
            EncounterQueueElite = Queue(EncounterGroup.Elite),
            EncounterQueueBoss = Queue(EncounterGroup.Boss),
        };
    }

    private static RunState Enter(RunState run, int node, TileKind kind, int row) =>
        NodeEffectResolver.Resolve(run with { CurrentNodeId = node }, kind, row, Catalog, new SystemRng(77));

    [Theory]
    [InlineData(1, "wa-forest-shrine", 9, 5)]
    [InlineData(1, "legacy", 9, 6)]
    [InlineData(2, "legacy", 2, 2)]
    [InlineData(3, "legacy", 2, 2)]
    public void Every_map_draws_two_early_then_late_even_when_rows_are_reversed(
        int act, string patternId, int early, int late)
    {
        var run = Fresh(act, patternId);
        Assert.Equal(early, run.EncounterQueueEarly.Length);
        Assert.Equal(late, run.EncounterQueueLate.Length);
        foreach (var id in run.EncounterQueueEarly.Concat(run.EncounterQueueLate))
        {
            var enemies = Catalog.Encounters[id].EnemyIds;
            Assert.All(enemies, enemy => Assert.Equal(EnemyTier.Normal, Catalog.Enemies[enemy].Pool.Tier));
            if (run.EncounterQueueLate.Contains(id)) Assert.True(enemies.Count >= 2);
            else Assert.InRange(enemies.Count, 1, 2);
        }

        run = run with { UnknownResolutions = run.UnknownResolutions.Add(2, TileKind.Enemy) };
        for (int n = 1; n <= 4; n++)
        {
            var expected = n <= 2 ? EncounterGroup.Early : EncounterGroup.Late;
            var head = n <= 2 ? run.EncounterQueueEarly[0] : run.EncounterQueueLate[0];
            run = Enter(run, n, n == 2 ? TileKind.Unknown : TileKind.Enemy, n <= 2 ? 12 : 1);
            Assert.Equal(n, run.NormalBattleCount);
            Assert.Equal(head, run.ActiveBattle!.EncounterId);
            Assert.Equal(expected, run.ActiveBattle.Group);
            Assert.Equal(new EncounterPool(act, expected), Catalog.Encounters[head].Pool);
            run = run with { ActiveBattle = null };
        }
    }

    [Fact]
    public void Party_shares_one_counter_and_resuming_or_retrying_does_not_draw_again()
    {
        var first = Enter(Fresh(party: true), 7, TileKind.Enemy, 11);
        Assert.Equal(3, first.PartyMembers.Length);
        var saved = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(first));
        var resumed = Enter(saved, 7, TileKind.Enemy, 11);
        var retried = Enter(resumed with { ActiveBattle = null }, 7, TileKind.Enemy, 11);
        Assert.Equal(1, retried.NormalBattleCount);
        Assert.Equal(first.ActiveBattle!.EncounterId, retried.ActiveBattle!.EncounterId);
        Assert.Equal(first.EncounterQueueEarly.ToArray(), retried.EncounterQueueEarly.ToArray());
        var second = Enter(retried with { ActiveBattle = null }, 8, TileKind.Enemy, 11);
        Assert.Equal(2, second.NormalBattleCount);
        Assert.Equal(EncounterGroup.Early, second.ActiveBattle!.Group);
    }

    [Fact]
    public void Special_nodes_and_event_battles_leave_counter_and_normal_queues_alone()
    {
        var run = Enter(Fresh(), 1, TileKind.Enemy, 6) with { ActiveBattle = null };
        foreach (var kind in new[] { TileKind.Elite, TileKind.Boss, TileKind.Rest })
        {
            var next = Enter(run, 2, kind, 7);
            Assert.Equal(1, next.NormalBattleCount);
            Assert.Equal(run.EncounterQueueEarly, next.EncounterQueueEarly);
        }
        var forced = BattlePlaceholder.StartEncounter(run with { CurrentNodeId = 2 }, "enc_s_tithe", Catalog);
        Assert.Equal(1, forced.NormalBattleCount);
        Assert.Equal(run.EncounterQueueEarly, forced.EncounterQueueEarly);
        Assert.Equal(EncounterGroup.Early, Enter(forced with { ActiveBattle = null }, 3, TileKind.Enemy, 9).ActiveBattle!.Group);
    }

    [Theory]
    [InlineData("Weak", EncounterGroup.Early)]
    [InlineData("Strong", EncounterGroup.Late)]
    public void Old_encounter_tiers_are_draw_groups(string old, EncounterGroup group)
    {
        var enc = EncounterJsonLoader.Parse($$"""
            {"id":"old","act":1,"tier":"{{old}}","enemyIds":["jaw_worm"]}
            """);
        Assert.Equal(group, enc.Pool.Tier);
    }

    [Fact]
    public void Legacy_save_restores_visits_and_original_reward_group_before_moving_formations()
    {
        var run = Fresh(2);
        var map = new DungeonMapGenerator().Generate(
            new SystemRng(unchecked((int)ActMapSeed.Derive(run.RngSeed, 2))), MapGenerationConfigLoader.LoadAct1());
        var enemy = map.Nodes.First(n => n.Kind == TileKind.Enemy).Id;
        var unknown = map.Nodes.First(n => n.Kind == TileKind.Unknown).Id;
        var rest = map.Nodes.First(n => n.Kind == TileKind.Rest).Id;
        run = BattlePlaceholder.StartEncounter(run with
        {
            VisitedNodeIds = [enemy, rest, unknown],
            CurrentNodeId = unknown,
            UnknownResolutions = run.UnknownResolutions.Add(unknown, TileKind.Enemy)
        }, "enc_s_act2_brute", Catalog);
        var json = JsonNode.Parse(RunStateSerializer.Serialize(run))!.AsObject();
        json["schemaVersion"] = 12;
        json["encounterQueueWeak"] = new JsonArray("enc_w_act2_grunt", "enc_w_act2_pair");
        json["encounterQueueStrong"] = new JsonArray("enc_s_act2_brute", "enc_s_act2_mixed");
        json["activeBattle"]!.AsObject().Remove("group");
        foreach (var key in new[] { "normalBattleCount", "lastNormalNodeId", "lastNormalEncounterId",
            "encounterQueueEarly", "encounterQueueLate" })
            json.Remove(key);

        var migrated = RunStateSerializer.Deserialize(json.ToJsonString());
        Assert.Equal(2, migrated.NormalBattleCount);
        var resumed = Enter(migrated, unknown, TileKind.Unknown, 1);
        Assert.Equal(2, resumed.NormalBattleCount);
        Assert.Equal("enc_s_act2_brute", resumed.ActiveBattle!.EncounterId);
        var pool = resumed.ActiveBattle.RewardPool(Catalog.Encounters["enc_s_act2_brute"]);
        Assert.Equal(EncounterGroup.Late, pool.Tier);
        var cleared = resumed with { ActiveBattle = null };
        var paid = PartyNodeFlow.GenerateBattleRewards(cleared, pool, Catalog.RewardTables["act2"], Catalog, new SystemRng(4));
        var afterSave = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(paid));
        Assert.Equal(pool, RewardActions.RerollPool(afterSave));
        Assert.Equal(EncounterGroup.Late, afterSave.PartyMembers[0].ActiveReward!.BattleGroup);

        var third = Enter(cleared, 1000, TileKind.Enemy, 1);
        Assert.Equal(3, third.NormalBattleCount);
        Assert.Equal("enc_s_act2_mixed", third.ActiveBattle!.EncounterId);
        Assert.Contains("enc_w_act2_pair", third.EncounterQueueLate);
        Assert.Contains("enc_s_act2_brute", third.EncounterQueueEarly);
        var saved = RunStateSerializer.Serialize(migrated);
        Assert.DoesNotContain("encounterQueueWeak", saved);
        Assert.DoesNotContain("encounterQueueStrong", saved);
        Assert.Contains("encounterQueueEarly", saved);
        Assert.Contains("encounterQueueLate", saved);
    }
}
