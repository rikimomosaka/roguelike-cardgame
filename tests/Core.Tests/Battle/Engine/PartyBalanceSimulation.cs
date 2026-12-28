using System.Text.Json;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Outcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public sealed partial class StrikerBattleSimulationTests
{
    [Fact]
    public void Party_balance_rows()
    {
        if (Environment.GetEnvironmentVariable("RCG_PARTY_OUT") is not { Length: > 0 } path) return;
        string[] roster = ["default", "striker_shion", "striker_cain", "guardian_mireille"];
        var jobs = (from encounter in new[] { "enc_w_needles", "enc_s_vigil", "enc_e_harp", "enc_b_oaths" }
                    from size in Enumerable.Range(1, 4)
                    from index in Enumerable.Range(0, RunsOr(8))
                    select (encounter, size, index)).ToArray();
        var rows = new string[jobs.Length];
        Parallel.For(0, jobs.Length, new ParallelOptions { MaxDegreeOfParallelism = 4 }, i =>
        {
            using var scope = CpuSearchLimits.Use(SimulationLimits);
            var (encounter, size, index) = jobs[i];
            ulong seed = 7919UL + (ulong)index * 104729;
            string[] ids = Enumerable.Range(0, size).Select(j => roster[(index + j) % 4]).ToArray();
            var run = RunState.NewPartyRun(Catalog, ids, seed, 0,
                System.Collections.Immutable.ImmutableDictionary<int, Core.Map.TileKind>.Empty,
                [], [], [], [], DateTimeOffset.UnixEpoch, runId: "party-balance");
            run = run with { PartyMembers = [.. run.PartyMembers.Select(m => m with { ControlMode = RunMemberControlMode.Human })] };
            var rng = new SequentialRng(seed);
            var (state, _) = BattleEngine.Start(run, encounter, rng, Catalog);
            int turns = 0;
            while (state.Outcome == Outcome.Pending && turns < MaxTurns)
            {
                int turn = state.Turn;
                foreach (var m in run.PartyMembers)
                {
                    if (state.Outcome != Outcome.Pending || state.Turn != turn) break;
                    if (!BattleParticipantAccess.TryGet(state, m.MemberId, out var p) || p.IsReady ||
                        !state.Allies.Any(a => a.InstanceId == p.ActorInstanceId && a.IsAlive)) continue;
                    state = BattleEngine.AutoPlayTurn(state, m.MemberId, rng, Catalog).State;
                }
                Assert.True(state.Turn > turn || state.Outcome != Outcome.Pending);
                turns++;
            }
            var loss = state.Allies.Where(a => a.DefinitionId == "hero").OrderBy(a => a.SlotIndex)
                .Select(a => a.MaxHp - Math.Max(0, a.CurrentHp)).ToArray();
            Assert.Equal(size, loss.Length);
            rows[i] = JsonSerializer.Serialize(new { encounter, size, ids, seed, loss, turns, outcome = state.Outcome.ToString() });
        });
        File.WriteAllLines(path, rows);
    }
}
