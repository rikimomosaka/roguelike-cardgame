using System.Collections.Immutable;
using System.Text.Json;
using System.Text.Json.Nodes;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Outcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public sealed partial class StrikerBattleSimulationTests
{
    private static readonly string[] MarkCards =
    [
        "tactician_common_marker", "tactician_rare_guide", "tactician_rare_vital_point",
        "tactician_yuno_ext_night_sight", "tactician_yuno_ext_long_sight", "tactician_theo_switcheroo",
        "tactician_arle_pulverize",
    ];

    private static DataCatalog BeforeMarks()
    {
        var cards = Catalog.Cards.ToDictionary();
        var assembly = typeof(CardJsonLoader).Assembly;
        foreach (string id in MarkCards)
        {
            var resource = assembly.GetManifestResourceNames().Single(n => n.EndsWith($".Cards.{id}.json"));
            using var stream = assembly.GetManifestResourceStream(resource)!;
            var json = JsonNode.Parse(stream)!;
            json["activeVersion"] = "v1";
            cards[id] = CardJsonLoader.Parse(json.ToJsonString());
        }
        return Catalog with { Cards = cards };
    }

    [Fact]
    public void KyoshokuComparisonInputs()
    {
        var before = BeforeMarks();
        foreach (var id in MarkCards)
            Assert.NotEqual(Catalog.Cards[id].Effects, before.Cards[id].Effects);
        foreach (var character in new[] { "enhancer_ceres", "tactician_yuno", "default", "guardian_mireille" })
            Assert.True(ShrineBossDeck(character, 7919UL).Deck.Length > NewRun(character, 7919UL).Deck.Length);
    }

    [Fact]
    public void KyoshokuMeasurement()
    {
        if (Environment.GetEnvironmentVariable("RCG_KYOSHOKU_OUT") is not { Length: > 0 } path) return;
        var old = BeforeMarks();
        string[][] parties = [
            ["enhancer_ceres"], ["tactician_yuno"], ["enhancer_ceres", "tactician_yuno", "default", "guardian_mireille"]
        ];
        string[] bosses = ["enc_b_registry", "enc_b_gate", "enc_b_oaths"];
        var cases = new List<(string fight, string[] party, string mode)>();
        foreach (var id in Catalog.Encounters.Keys.Where(k => k.StartsWith("enc_city_")).Order().Concat(bosses))
            foreach (var party in parties) cases.Add((id, party, "grown"));
        foreach (var fight in new[] { "enc_w_dew", "enc_s_tithe", "enc_e_harp" }.Concat(bosses))
            foreach (var mode in new[] { "v1", "v2" }) cases.Add((fight, parties[1], mode));
        var jobs = (from c in cases from i in Enumerable.Range(0, 6)
                    select (c.fight, c.party, c.mode, seed: 7919UL + (ulong)i * 104729)).ToArray();
        using var output = new StreamWriter(path) { AutoFlush = true };
        Parallel.ForEach(jobs, new ParallelOptions { MaxDegreeOfParallelism = 4 }, job =>
        {
            var (fight, party, mode, seed) = job;
            try
            {
                using var scope = CpuSearchLimits.Use(SimulationLimits with
                {
                    BeamWidth = 3, MaxNodesPerPlan = 100, MaxNodesPerTurn = 400, RandomSampleCount = 2,
                });
                var data = mode == "v1" ? old : Catalog;
                var run = RunState.NewPartyRun(data, party, seed, 0, ImmutableDictionary<int, TileKind>.Empty,
                    [], [], [], [], DateTimeOffset.UnixEpoch, runId: "city-measurement");
                ImmutableArray<CardInstance> Deck(RunPartyMemberState member)
                {
                    if (mode == "grown") return ShrineBossDeck(member.CharacterId, seed).Deck;
                    // 差を観測するため、本人が入手できる改訂対象だけを同じ順で投入する。
                    return member.Deck.AddRange(MarkCards.Take(5).Select(id => new CardInstance(id)));
                }
                var members = run.PartyMembers.Select(m => m with
                    { ControlMode = RunMemberControlMode.Human, Deck = Deck(m) }).ToImmutableArray();
                run = run with { PartyMembers = members, Deck = members[0].Deck, CurrentAct = data.Encounters[fight].Pool.Act };
                var rng = new SequentialRng(seed);
                var (s, _) = BattleEngine.Start(run, fight, rng, data);
                var heroes = s.Allies.Where(a => a.DefinitionId == "hero").Select(a => a.InstanceId).ToHashSet();
                var enemies = s.Enemies.Select(a => a.InstanceId).ToHashSet();
                int turns = 0, rainHero = 0, rainEnemy = 0, markHero = 0, markEnemy = 0, hits = 0;
                while (s.Outcome == Outcome.Pending && turns < MaxTurns)
                {
                    int turn = s.Turn;
                    foreach (var m in members)
                    {
                        if (s.Outcome != Outcome.Pending || s.Turn != turn) break;
                        if (!BattleParticipantAccess.TryGet(s, m.MemberId, out var p) || p.IsReady ||
                            !s.Allies.Any(a => a.InstanceId == p.ActorInstanceId && a.IsAlive)) continue;
                        var step = BattleEngine.AutoPlayTurn(s, m.MemberId, rng, data);
                        foreach (var ev in step.Events)
                        {
                            if (ev.TargetInstanceId is not { } target) continue;
                            if (ev.Kind == BattleEventKind.DealDamage && ev.Note == "lightning")
                            {
                                if (heroes.Contains(target)) rainHero += ev.ActualHpLoss ?? 0;
                                if (enemies.Contains(target)) rainEnemy += ev.ActualHpLoss ?? 0;
                            }
                            if (ev.Kind != BattleEventKind.AttackFire || ev.MarkBonus == 0) continue;
                            hits++;
                            if (heroes.Contains(target)) markHero += ev.MarkBonus;
                            if (enemies.Contains(target)) markEnemy += ev.MarkBonus;
                        }
                        s = step.State;
                    }
                    if (s.Turn == turn && s.Outcome == Outcome.Pending) throw new InvalidOperationException("turn stalled");
                    turns++;
                }
                int loss = s.Allies.Where(a => heroes.Contains(a.InstanceId)).Sum(a => a.MaxHp - Math.Max(0, a.CurrentHp));
                int rainRaw = s.ChargeEvents.Where(e => e.Kind == "lightning" && heroes.Contains(e.ActorId)).Sum(e => e.Amount);
                lock (output) output.WriteLine(JsonSerializer.Serialize(new { fight, party, mode, seed,
                    result = s.Outcome.ToString(), turns, loss, rainRaw, rainHero, rainEnemy, markHero, markEnemy, hits }));
            }
            catch (Exception ex)
            {
                lock (output) output.WriteLine(JsonSerializer.Serialize(new { fight, party, mode, seed, error = ex.ToString() }));
            }
        });
        output.Close();
        var rows = File.ReadAllLines(path);
        Assert.Equal(jobs.Length, rows.Length);
        Assert.DoesNotContain(rows, row => row.Contains("\"error\""));
    }
}
