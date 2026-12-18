using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// 探索 CPU の計算時間の実測（2026-12-13〜。docs/current-cpu-card-play-policy.md）。
/// 1 人・手札 10 枚・4 人 + 召喚 4 体の場面で、AUTO の 1 回（= そのキャラのこのターンの残りを CPU が進める）に掛かる時間と、
/// 作ったノードの数を表にする。機械によって数字が変わるので、環境変数 RCG_CPU_BENCH_OUT に書き出し先を指定した時だけ時間を測って書く。
///   例: RCG_CPU_BENCH_OUT=C:/tmp/cpu-bench.md dotnet test tests/Core.Tests -c Release --filter CpuSearchBenchmark
/// ふだんのテストでは、同じ場面を 1 回ずつ流して「上限を超えない・止まらない」ことだけを確かめる。
/// </summary>
public sealed class CpuSearchBenchmarkTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();
    private static readonly string[] Strikers = { "default", "striker_shion", "striker_cain" };
    private const string SummonCardId = "summon.wisp.r1.c3.hf";
    private const int MaxTurns = 30;

    /// <summary>測る場面。</summary>
    /// <param name="Members">パーティのキャラ（1〜4 人）。</param>
    /// <param name="HandSize">毎ターン、手札をこの枚数まで山札・捨札から足す（0 = そのまま）。</param>
    /// <param name="Energy">毎ターンのエナジーをこの値にする（null = そのまま）。</param>
    /// <param name="Summons">最初のターンに、全員が召喚ユニットを 1 体ずつ呼ぶ。</param>
    private sealed record Scenario(
        string Name, string[] Members, string[] Encounters, int HandSize, int? Energy, bool Summons);

    private sealed class Measurement
    {
        public readonly List<double> CallMs = new();
        public readonly Dictionary<(int Battle, int Turn), double> TurnMs = new();
        public readonly List<long> CallNodes = new();
        public readonly CpuSearchStatistics Statistics = new();
        public int Battles;

        /// <summary>決着も付かず、ターンも進まなくなった戦闘の数（0 のはず）。</summary>
        public int Stalled;
    }

    private static string[] FirstActEncounters() =>
        Catalog.Encounters.Keys
            .Where(id => !id.Contains("act2", StringComparison.Ordinal)
                && !id.Contains("act3", StringComparison.Ordinal))
            .OrderBy(id => id, StringComparer.Ordinal)
            .ToArray();

    private static Scenario[] Scenarios()
    {
        string[] all = FirstActEncounters();
        string[] heavy = new[] { "enc_b_guardian", "enc_s_goblin_gang", "enc_e_golems", "enc_s_cave_bats3" }
            .Where(Catalog.Encounters.ContainsKey)
            .ToArray();
        string fourth = Catalog.Characters.ContainsKey("guardian_mireille") ? "guardian_mireille" : "default";
        string[] quad = { "default", "striker_shion", "striker_cain", fourth };
        var scenarios = new List<Scenario>();
        foreach (string striker in Strikers)
            scenarios.Add(new Scenario($"1 人（{striker}）・ふつうの手札", new[] { striker }, all, 0, null, false));
        foreach (string striker in Strikers)
            scenarios.Add(new Scenario($"1 人（{striker}）・手札 10 枚・エナジー 3", new[] { striker }, heavy, 10, 3, false));
        foreach (string striker in Strikers)
            scenarios.Add(new Scenario($"1 人（{striker}）・手札 10 枚・エナジー 6", new[] { striker }, heavy, 10, 6, false));
        scenarios.Add(new Scenario("4 人 + 召喚 4 体・ふつうの手札", quad, heavy, 0, null, true));
        scenarios.Add(new Scenario("4 人 + 召喚 4 体・手札 10 枚・エナジー 6", quad, heavy, 10, 6, true));
        return scenarios.ToArray();
    }

    private static RunState NewRun(string[] members, ulong seed)
    {
        var run = RunState.NewPartyRun(
            Catalog, members, seed, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            DateTimeOffset.UnixEpoch, runId: "cpu-bench");
        // 全員を手動にして、1 人ずつ AUTO を押す形で測る（切断代行・CPU のメンバーも、同じ探索を同じ量だけ使う）。
        var party = run.PartyMembers;
        for (int i = 0; i < party.Length; i++)
            party = party.SetItem(i, party[i] with { ControlMode = RunMemberControlMode.Human });
        return run with { PartyMembers = party };
    }

    private static bool IsAlive(BattleState state, BattleParticipantState participant) =>
        state.Allies.Any(ally => ally.InstanceId == participant.ActorInstanceId && ally.IsAlive);

    /// <summary>手札を size 枚まで、山札 → 捨札の順に足す（引いた扱いにはしない。場面を作るだけ）。</summary>
    private static BattleState FillHand(BattleState state, string participantId, int size, int? energy)
    {
        if (!BattleParticipantAccess.TryGet(state, participantId, out var participant)) return state;
        var hand = participant.Hand;
        var draw = participant.DrawPile;
        var discard = participant.DiscardPile;
        while (hand.Length < size && draw.Length > 0)
        {
            hand = hand.Add(draw[0]);
            draw = draw.RemoveAt(0);
        }
        while (hand.Length < size && discard.Length > 0)
        {
            hand = hand.Add(discard[0]);
            discard = discard.RemoveAt(0);
        }
        return BattleParticipantAccess.Replace(state, participant with
        {
            Hand = hand,
            DrawPile = draw,
            DiscardPile = discard,
            Energy = energy ?? participant.Energy,
        });
    }

    /// <summary>全員が召喚ユニット（ウィスプ）を 1 体ずつ呼ぶ。</summary>
    private static BattleState SummonForEveryone(BattleState state, string[] heroIds, IRng rng)
    {
        if (!Catalog.TryGetCard(SummonCardId, out var summonCard)) return state;
        for (int i = 0; i < heroIds.Length; i++)
        {
            if (!BattleParticipantAccess.TryGet(state, heroIds[i], out var participant)
                || !IsAlive(state, participant))
                continue;
            var card = new BattleCardInstance($"bench_summon_{i}", SummonCardId, false, null);
            state = BattleParticipantAccess.Replace(state, participant with
            {
                Hand = participant.Hand.Add(card),
                Energy = participant.Energy + Math.Max(0, summonCard.Cost ?? 0),
            });
            BattleParticipantAccess.TryGet(state, heroIds[i], out participant);
            state = BattleEngine.PlayCard(
                state, heroIds[i], participant.Hand.Length - 1, null, null, rng, Catalog).Item1;
        }
        return state;
    }

    private static void Run(
        Scenario scenario, Measurement measurement, int seeds, bool timed, int maxTurns = MaxTurns)
    {
        using var collecting = CpuSearchStatistics.Collect(measurement.Statistics);
        for (int seedIndex = 0; seedIndex < seeds; seedIndex++)
        foreach (string encounterId in scenario.Encounters)
        {
            ulong seed = 7919UL + (ulong)seedIndex * 104729UL;
            var rng = new SequentialRng(seed);
            var (state, _) = BattleEngine.Start(NewRun(scenario.Members, seed), encounterId, rng, Catalog);
            string[] heroIds = state.Participants
                .Where(participant => participant.ParticipantId.StartsWith("player:", StringComparison.Ordinal))
                .Select(participant => participant.ParticipantId)
                .ToArray();
            if (scenario.Summons)
                state = SummonForEveryone(state, heroIds, rng);

            int battle = measurement.Battles++;
            int guard = 0;
            while (state.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
                && state.Turn <= maxTurns
                && guard++ < maxTurns * 8)
            {
                int turn = state.Turn;
                bool acted = false;
                foreach (string heroId in heroIds)
                {
                    if (state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
                        || state.Turn != turn
                        || state.Phase != BattlePhase.PlayerInput)
                        break;
                    if (!BattleParticipantAccess.TryGet(state, heroId, out var participant)
                        || !IsAlive(state, participant)
                        || participant.IsReady)
                        continue;
                    if (scenario.HandSize > 0)
                        state = FillHand(state, heroId, scenario.HandSize, scenario.Energy);

                    long nodesBefore = measurement.Statistics.AllyNodes + measurement.Statistics.EnemyNodes;
                    var clock = Stopwatch.StartNew();
                    state = BattleEngine.AutoPlayTurn(state, heroId, rng, Catalog).State;
                    clock.Stop();
                    acted = true;
                    measurement.CallNodes.Add(
                        measurement.Statistics.AllyNodes + measurement.Statistics.EnemyNodes - nodesBefore);
                    if (!timed) continue;
                    double ms = clock.Elapsed.TotalMilliseconds;
                    measurement.CallMs.Add(ms);
                    measurement.TurnMs[(battle, turn)] =
                        measurement.TurnMs.GetValueOrDefault((battle, turn)) + ms;
                }
                if (!acted) break;
            }
            if (state.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
                && state.Turn <= maxTurns)
                measurement.Stalled++;
        }
    }

    private static double Percentile(List<double> values, double percentile)
    {
        if (values.Count == 0) return 0;
        var sorted = values.OrderBy(value => value).ToArray();
        int index = (int)Math.Ceiling(percentile * sorted.Length) - 1;
        return sorted[Math.Clamp(index, 0, sorted.Length - 1)];
    }

    /// <summary>
    /// ふだんのテスト: 手札が多い場面・4 人 + 召喚の場面を最初の 3 ターンだけ流し、
    /// 1 回の計画が上限を超えないこと・例外にもならず、止まりもしないことを確かめる（時間は測らない）。
    /// </summary>
    [Fact]
    public void Big_hands_and_a_full_party_stay_inside_the_node_caps()
    {
        var limits = CpuSearchLimits.Default with { MaxMillisecondsPerCall = 0, ThrowOnSearchError = true };
        using var scope = CpuSearchLimits.Use(limits);
        var scenarios = Scenarios()
            .Where(scenario => scenario.Members.Length > 1 || scenario.Energy == 6)
            .Select(scenario => scenario with { Encounters = scenario.Encounters.Take(1).ToArray() })
            .ToArray();
        Assert.NotEmpty(scenarios);

        foreach (var scenario in scenarios)
        {
            var measurement = new Measurement();
            Run(scenario, measurement, seeds: 1, timed: false, maxTurns: 3);

            var statistics = measurement.Statistics;
            Assert.True(statistics.AllyPlans > 0, scenario.Name);
            // 1 回の計画は、決めた数（+ ランダムな効果がある時の標本の読み直し）までしかノードを作らない。
            // （味方が多い間は、上限そのものが人数に合わせて小さくなる。その確認は CpuTurnSearchTargetAndRolloutTests。）
            int samples = limits.RandomSampleCount * CpuTurnSearch.MaxReplayCandidates;
            Assert.True(
                statistics.MaxNodesInPlan <= limits.MaxNodesPerPlan + samples,
                $"{scenario.Name}: 味方の 1 回の計画で {statistics.MaxNodesInPlan} ノード");
            Assert.True(
                statistics.MaxNodesInEnemyPlan <= limits.MaxNodesPerPlan,
                $"{scenario.Name}: 敵の 1 回の計画で {statistics.MaxNodesInEnemyPlan} ノード");
            // AUTO の 1 回（そのキャラのターンの残り全部 + 次のターンの敵・召喚ユニットの計画）も、1 キャラ 1 ターンの上限から決まる数に収まる。
            long perCallCap = (long)(limits.MaxNodesPerTurn + limits.MaxNodesPerPlan + samples)
                * (scenario.Summons ? 1 + scenario.Members.Length : 1) + 200;
            Assert.True(
                measurement.CallNodes.Max() <= perCallCap,
                $"{scenario.Name}: AUTO 1 回で {measurement.CallNodes.Max()} ノード（上限の目安 {perCallCap}）");
            Assert.Equal(0, statistics.Fallbacks(CpuSearchFallbackReason.SearchError));
            Assert.Equal(0, statistics.Fallbacks(CpuSearchFallbackReason.StepRejected));
            Assert.Equal(0, measurement.Stalled);
        }
    }

    [Fact]
    public void Writes_the_timing_table_when_requested()
    {
        string? path = Environment.GetEnvironmentVariable("RCG_CPU_BENCH_OUT");
        if (string.IsNullOrWhiteSpace(path)) return;
        int seeds = int.TryParse(Environment.GetEnvironmentVariable("RCG_CPU_BENCH_SEEDS"), out int parsed) && parsed > 0
            ? parsed
            : 3;
        // 本番と同じ上限で測る（テストの既定は時間の上限を外してあるので、ここでは本番の値に戻す）。
        var limits = CpuSearchLimits.Default;
        using var scope = CpuSearchLimits.Use(limits);
        var scenarios = Scenarios();

        // 1 回目は JIT の暖機（数えない）。
        foreach (var scenario in scenarios)
            Run(scenario with { Encounters = scenario.Encounters.Take(2).ToArray() }, new Measurement(), 1, timed: false);

        var text = new StringBuilder();
        text.AppendLine("# 探索 CPU の計算時間の実測");
        text.AppendLine();
#if DEBUG
        const string build = "Debug";
#else
        const string build = "Release";
#endif
        text.AppendLine($"- 測った日時: {DateTimeOffset.Now:yyyy-MM-dd HH:mm}（{build} ビルド・論理コア {Environment.ProcessorCount}・1 スレッドで順に実行）");
        text.AppendLine($"- 上限: 1 回の計画 {limits.MaxNodesPerPlan} ノード / 1 キャラ 1 ターン {limits.MaxNodesPerTurn} ノード / " +
            $"計画の呼び出し 1 回 {limits.MaxMillisecondsPerCall} ms（超えたら、その先は貪欲法）");
        var full = limits.ScaledForAllies(8);
        text.AppendLine($"- 場の味方が {CpuSearchLimits.FullBudgetAllies} 体を超えると、ノードの上限を人数に合わせて減らす" +
            $"（8 体なら 1 回の計画 {full.MaxNodesPerPlan} ノード / 1 キャラ 1 ターン {full.MaxNodesPerTurn} ノード）。");
        text.AppendLine($"- 幅 {limits.BeamWidth}・深さ {limits.MaxDepth}・ランダムな効果の標本 {limits.RandomSampleCount}");
        text.AppendLine("- 「AUTO 1 回」= 1 キャラのこのターンの残りを CPU が全部進める（全員がそろえば、ターンの解決・敵の次の計画・召喚ユニットの計画まで含む）。");
        text.AppendLine("- 「1 ターン合計」= そのターンに全員ぶんの AUTO を押した合計。");
        text.AppendLine();
        text.AppendLine("| 場面 | 戦闘 | AUTO の回数 | AUTO 1 回 平均 ms | 95% ms | 最大 ms | 1 ターン合計 平均 ms | 1 ターン合計 最大 ms | " +
            "AUTO 1 回の平均ノード | 最大ノード | 計画 1 回の最大ノード（味方 / 敵） | µs/ノード | 読み切れなかった計画 | 貪欲法への切り替え |");
        text.AppendLine("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|");
        foreach (var scenario in scenarios)
        {
            var measurement = new Measurement();
            Run(scenario, measurement, seeds, timed: true);
            var statistics = measurement.Statistics;
            long nodes = statistics.AllyNodes + statistics.EnemyNodes;
            double totalMs = measurement.CallMs.Sum();
            var turnTotals = measurement.TurnMs.Values.ToList();
            string fallbacks = string.Join(" ", Enum.GetValues<CpuSearchFallbackReason>()
                .Where(reason => statistics.Fallbacks(reason) > 0)
                .Select(reason => $"{reason}={statistics.Fallbacks(reason)}"));
            text.AppendLine(
                $"| {scenario.Name} | {measurement.Battles} | {measurement.CallMs.Count} | " +
                $"{(measurement.CallMs.Count == 0 ? 0 : measurement.CallMs.Average()):0.0} | " +
                $"{Percentile(measurement.CallMs, 0.95):0.0} | {(measurement.CallMs.Count == 0 ? 0 : measurement.CallMs.Max()):0.0} | " +
                $"{(turnTotals.Count == 0 ? 0 : turnTotals.Average()):0.0} | {(turnTotals.Count == 0 ? 0 : turnTotals.Max()):0.0} | " +
                $"{(measurement.CallNodes.Count == 0 ? 0 : measurement.CallNodes.Average()):0} | " +
                $"{(measurement.CallNodes.Count == 0 ? 0 : measurement.CallNodes.Max())} | " +
                $"{statistics.MaxNodesInPlan} / {statistics.MaxNodesInEnemyPlan} | " +
                $"{(nodes == 0 ? 0 : totalMs * 1000.0 / nodes):0.0} | " +
                $"{statistics.TruncatedPlans}/{statistics.AllyPlans} | " +
                $"{(fallbacks.Length == 0 ? "なし" : fallbacks)}（貪欲法の行動 {statistics.GreedyActions}/{statistics.GreedyActions + statistics.SearchActions}） |");
        }

        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path))!);
        File.WriteAllText(path, text.ToString());
    }
}
