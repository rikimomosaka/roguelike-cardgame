using System.Collections.Immutable;
using System.Diagnostics;
using System.Text.Json;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Outcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public sealed partial class StrikerBattleSimulationTests
{
    private sealed record Fixture(string Encounter, int Size = 1, bool Low = false, int Pool = 2,
        string Lead = Alchemy.Character, bool Carry = false, int Upgrades = 0);

    [Fact]
    public void CpuBatch_battle_rows()
    {
        if (Environment.GetEnvironmentVariable("RCG_BATCH_OUT") is not { Length: > 0 } path) return;
        Fixture[] cases =
        [
            new("enc_e_act2_elite"), new("enc_e_act2_elite", Low: true, Pool: 0, Upgrades: 3),
            new("enc_s_act2_mixed", 2, Pool: 1), new("enc_e_act2_elite", 2, Upgrades: 10),
            new("enc_b_guardian", Lead: "striker_shion", Carry: true),
            new("enc_b_six_ghost", Lead: "striker_shion", Carry: true),
            new("enc_b_act2_boss", Carry: true, Upgrades: 10),
            new("enc_b_act3_boss", Carry: true, Upgrades: 10),
        ];
        bool bosses = Environment.GetEnvironmentVariable("RCG_BATCH_BOSSES") is "1" or "legacy";
        bool followUp = Environment.GetEnvironmentVariable("RCG_BATCH_FOLLOWUP") == "1";
        if (bosses) cases = cases.Where(f => f.Carry && f.Encounter != "enc_b_act3_boss").ToArray();
        var jobs = (from f in cases
                    from i in Enumerable.Range(0, RunsOr(4))
                    from cap in (bosses || followUp ? new[] { 2400 } : new[] { 2400, 4800 })
                    select (f, seed: 7919UL + (ulong)i * 104729, cap)).ToArray();
        var rows = new string[jobs.Length];
        Parallel.For(0, jobs.Length, new ParallelOptions { MaxDegreeOfParallelism = 5 }, index =>
        {
            var (fixture, seed, cap) = jobs[index];
            rows[index] = BattleRow(fixture, seed, cap, followUp);
        });
        File.WriteAllLines(path + ".jsonl", rows);
    }

    private static string BattleRow(Fixture f, ulong seed, int cap, bool followUp)
    {
        var limits = SimulationLimits with { SmallPartyTurnBudget = cap };
        using var scope = CpuSearchLimits.Use(limits);
        using var weights = SimulationWeights is null ? null : CpuEvaluationWeights.Use(SimulationWeights);
        var rng = new SequentialRng(seed);
        var run = f.Size == 1 ? NewRun(f.Lead, seed) :
            RunState.NewPartyRun(Catalog, [f.Lead, "default"], seed, 0,
                ImmutableDictionary<int, TileKind>.Empty, [], [], [], [], DateTimeOffset.UnixEpoch, runId: "cpu-batch");
        var bag = BackpackState.Empty;
        if (f.Carry)
            foreach (var id in new[] { "strength_potion", "fire_potion", "block_potion" })
                bag = bag.Receive(Catalog.Potions[id], Receipt.Stored).Move(bag.NextId, bag.FindSpace(PackShape.Bottle));
        var pool = Alchemy.DrawPool(Catalog, f.Pool switch
        {
            0 => [], 1 => ["block_potion"], _ => Catalog.Potions.Keys,
        });
        ImmutableArray<CardInstance> Upgrade(ImmutableArray<CardInstance> deck) =>
            [.. deck.Select((card, index) => index < f.Upgrades && Catalog.Cards[card.Id].IsUpgradable
                ? card with { Upgraded = true } : card)];
        run = run with { Deck = Upgrade(run.Deck), CurrentAct = Catalog.Encounters[f.Encounter].Pool.Act, Backpack = bag };
        if (f.Size == 2)
            run = run with { PartyMembers = [.. run.PartyMembers.Select(m => m with
                { ControlMode = RunMemberControlMode.Human, Deck = Upgrade(m.Deck) })] };
        var (state, _) = BattleEngine.Start(run, f.Encounter, rng, Catalog);
        // ボス判定だけ旧来の通常戦ルールへ戻し、新しい探索と調合は揃えたまま対照を取る。
        bool legacyBoss = Environment.GetEnvironmentVariable("RCG_BATCH_BOSSES") == "legacy";
        if (legacyBoss) state = state with { EncounterId = string.Empty };
        var ids = state.Participants.Select(p => p.ParticipantId).ToArray();
        foreach (var p in state.Participants)
            if (p.CharacterId == Alchemy.Character)
                state = BattleParticipantAccess.Replace(state, p with { AlchemyPool = pool });
        if (f.Low) state = state with { Allies = state.Allies.SetItem(0, state.Allies[0] with { CurrentHp = 15 }) };
        var initial = state.Allies.Select(a => new { a.CharacterId, a.CurrentHp, a.MaxHp }).ToArray();
        var plans = new List<CpuSearchStatistics.PlanCounts>();
        var events = new List<CpuSearchStatistics.TurnEvent>();
        var stats = new CpuSearchStatistics { OnPlan = plans.Add, OnTurn = events.Add };
        using var collection = CpuSearchStatistics.Collect(stats);
        var calls = new List<double>();
        int turns = 0;
        for (int guard = 0; state.Outcome == Outcome.Pending && state.Turn <= MaxTurns; guard++)
        {
            Assert.True(guard < MaxTurns * 8);
            turns = state.Turn;
            bool acted = false;
            foreach (string id in ids)
            {
                if (state.Outcome != Outcome.Pending || state.Turn != turns) break;
                if (!BattleParticipantAccess.TryGet(state, id, out var p) || p.IsReady ||
                    !state.Allies.Any(a => a.InstanceId == p.ActorInstanceId && a.IsAlive)) continue;
                long start = Stopwatch.GetTimestamp();
                state = BattleEngine.AutoPlayTurn(state, id, rng, Catalog).State;
                calls.Add(Stopwatch.GetElapsedTime(start).TotalMilliseconds);
                acted = true;
            }
            Assert.True(acted);
        }
        var nextAct = followUp && f.Carry && run.CurrentAct < RunConstants.MaxAct && state.Outcome == Outcome.Victory
            ? FollowUp(run, state with { EncounterId = f.Encounter }, pool) : null;
        return JsonSerializer.Serialize(new
        {
            version = Path.GetFileName(Environment.GetEnvironmentVariable("RCG_BATCH_OUT")),
            overrides = OverrideRoots, weights = SimulationWeights ?? CpuEvaluationWeights.Default,
            limits, cap, legacyBoss, f, seed, initial, bag, pool, deck = f.Size == 1 ? [run.Deck] :
                run.PartyMembers.Select(m => m.Deck).ToArray(),
            outcome = state.Outcome.ToString(), turns, calls, hp = state.Allies.Take(ids.Length).Select(a => a.CurrentHp),
            unused = state.Outcome == Outcome.Pending ? (int?)null :
                state.Participants.Sum(p => p.Backpack.Items.Count(i => i.Brewed)),
            stats.AllyNodes, stats.Replans, stats.IncompleteRoots, stats.Timeouts, stats.PrunedMixBranches,
            fallbacks = Enum.GetValues<CpuSearchFallbackReason>().ToDictionary(k => k.ToString(), stats.Fallbacks),
            plans, events, nextAct,
        });
    }

    // 次層の弱敵1戦だけで持込品の差を比較する。地図の移動、報酬・レリックの追加は省く。
    private static object FollowUp(RunState run, BattleState victory, ImmutableArray<string> pool)
    {
        using var separate = CpuSearchStatistics.Collect(new());
        var (after, _) = BattleEngine.Finalize(victory, run);
        Assert.DoesNotContain(after.Backpack.Items, i => i.Brewed);
        Assert.Equal((run.Backpack.Width, run.Backpack.Height), (after.Backpack.Width, after.Backpack.Height));
        var map = new DungeonMap([new MapNode(0, 0, 0, TileKind.Start, [])], 0, 0);
        var next = ActTransition.AdvanceAct(after, map, map, Catalog,
            new SystemRng(RunRngSeed.Derive(run.RngSeed, run.CurrentAct + 1, 0, RunRngPurpose.ActTransition)));
        Assert.Equal(next.MaxHp, next.CurrentHp);
        Assert.Equal(after.Backpack, next.Backpack);
        var encounter = next.EncounterQueueEarly[0];
        object Fight(BackpackState bag)
        {
            var rng = new SystemRng(RunRngSeed.Derive(next.RngSeed, next.CurrentAct, 1, RunRngPurpose.Battle));
            var (s, _) = BattleEngine.Start(next with { Backpack = bag }, encounter, rng, Catalog);
            var p = Assert.Single(s.Participants);
            if (p.CharacterId == Alchemy.Character)
                s = BattleParticipantAccess.Replace(s, p with { AlchemyPool = pool });
            int turns = 0;
            while (s.Outcome == Outcome.Pending && turns < MaxTurns)
            {
                turns++;
                s = BattleEngine.AutoPlayTurn(s, p.ParticipantId, rng, Catalog).State;
            }
            return new { outcome = s.Outcome.ToString(), turns, hp = s.Allies[0].CurrentHp };
        }
        return new
        {
            next.CurrentAct, next.CurrentHp, encounter, remaining = next.Backpack.Items.Length,
            actual = Fight(next.Backpack), restored = Fight(next.Backpack with { Items = run.Backpack.Items }),
        };
    }
}
