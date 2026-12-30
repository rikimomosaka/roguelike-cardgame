using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// ストライカー 3 人の初期デッキを、本番の CPU（ターン内探索。AUTO・切断代行と同じ物）で自動で戦わせる
/// （2026-12-06 に作り、2026-12-13 にこのテストだけの手順から本番の CPU へ切り替えた。前の手順は消した。
/// 前後の数字は docs/current-cpu-card-play-policy.md §12）。
/// 目的は 2 つ:
/// 1. どのキャラでも、組込データの最初の層の戦闘が例外なく最後まで進むこと（毎回のテストで確かめる。少ない回数）。
/// 2. 数値の調整の目安（勝率・ターン数・残り HP）。環境変数 RCG_SIM_OUT に書き出し先を指定した時だけ、回数を増やして表を書く。
///    例: RCG_SIM_OUT=C:/tmp/sim.md dotnet test -c Release --filter StrikerBattleSimulation
///    RCG_SIM_CPU=greedy で、本番の CPU の探索を使わない貪欲法（上限を超えた時の切り替え先）と比べる。
/// CPU は山札の順番も乱数も知らない前提で動く。数字はキャラ同士・カード同士を比べるために使う。
/// </summary>
public sealed partial class StrikerBattleSimulationTests
{
    private static readonly string[] OverrideRoots = ResolveOverrideRoots();
    private static readonly DataCatalog Catalog = LoadSimulationCatalog();
    private static readonly string[] Strikers = SimulationCharacters();

    /// <summary>
    /// 既定は管理画面の正式な上書き。フォルダーのない環境と RCG_SIM_OVERRIDES=none は組込のみ。
    /// フォルダーを明示した場合は従来どおり指定分だけを順に重ね、後の指定を優先する。
    /// </summary>
    private static string[] ResolveOverrideRoots()
    {
        string? configured = Environment.GetEnvironmentVariable("RCG_SIM_OVERRIDES")?.Trim();
        if (string.Equals(configured, "none", StringComparison.OrdinalIgnoreCase)) return [];
        if (!string.IsNullOrEmpty(configured))
            return configured.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

        // dotnet test の実行ディレクトリがプロジェクト直下とは限らない。
        foreach (string start in new[] { AppContext.BaseDirectory, Directory.GetCurrentDirectory() })
        {
            for (var dir = new DirectoryInfo(start); dir is not null; dir = dir.Parent)
            {
                if (!File.Exists(Path.Combine(dir.FullName, "RoguelikeCardGame.slnx"))) continue;
                string path = Path.Combine(dir.FullName, "data-local", "dev-overrides");
                return Directory.Exists(path) ? [path] : [];
            }
        }
        return [];
    }

    private static DataCatalog LoadSimulationCatalog()
    {
        if (OverrideRoots.Length == 0) return EmbeddedDataLoader.LoadCatalog();
        var cards = new Dictionary<string, string>(StringComparer.Ordinal);
        var characters = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (string root in OverrideRoots)
        {
            if (!Directory.Exists(root))
                throw new InvalidOperationException($"RCG_SIM_OVERRIDES: フォルダー '{root}' がありません。");
            ReadOverrides(Path.Combine(root, "cards"), cards);
            ReadOverrides(Path.Combine(root, "characters"), characters);
        }
        return EmbeddedDataLoader.LoadCatalogWithOverrides(cards, characterOverrides: characters);
    }

    private static void ReadOverrides(string directory, Dictionary<string, string> into)
    {
        if (!Directory.Exists(directory)) return;
        foreach (string path in Directory.EnumerateFiles(directory, "*.json").OrderBy(path => path, StringComparer.Ordinal))
        {
            string json = File.ReadAllText(path);
            using var document = System.Text.Json.JsonDocument.Parse(json);
            string id = document.RootElement.GetProperty("id").GetString()
                ?? throw new InvalidOperationException($"RCG_SIM_OVERRIDES: '{path}' に id がありません。");
            into[id] = json;
        }
    }

    /// <summary>環境変数 RCG_SIM_CHARACTERS=id,id があれば、表を作るキャラをその人たちだけにする（1 人のカードの案を比べる時用）。</summary>
    private static string[] SimulationCharacters()
    {
        string[] all = { "default", "striker_shion", "striker_cain" };
        string[] only = (Environment.GetEnvironmentVariable("RCG_SIM_CHARACTERS") ?? "")
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (only.Length == 0) return all;
        foreach (string id in only)
            if (!Catalog.Characters.TryGetValue(id, out var character) || character.Hidden)
                throw new InvalidOperationException($"RCG_SIM_CHARACTERS: '{id}' は通常キャラではありません。");
        return only.Distinct(StringComparer.Ordinal).ToArray();
    }
    private const int MaxTurns = 40;

    private sealed record Result(bool Won, int Turns, int HpLeft, int MaxHp,
        bool Capped, int Finishers, int Ultimates, int EchoCards);

    /// <summary>誰が主人公を動かすか。</summary>
    private enum SimCpu
    {
        /// <summary>本番の CPU（ターン内探索）。AUTO・切断代行と同じ物。既定。</summary>
        Search,

        /// <summary>本番の CPU の、探索を使わない貪欲法（上限を超えた時の切り替え先）。</summary>
        Greedy,
    }

    /// <summary>環境変数 RCG_SIM_CPU = search（既定）/ greedy。</summary>
    private static SimCpu CpuMode => Environment.GetEnvironmentVariable("RCG_SIM_CPU") switch
    {
        "greedy" => SimCpu.Greedy,
        _ => SimCpu.Search,
    };

    /// <summary>環境変数 RCG_SIM_RUNS があれば、1 つの戦闘を流す回数をその数にする（途中の確認を早く済ませる時用）。</summary>
    private static int RunsOr(int fallback) =>
        int.TryParse(Environment.GetEnvironmentVariable("RCG_SIM_RUNS"), out int runs) && runs > 0 ? runs : fallback;

    /// <summary>
    /// 環境変数 RCG_SIM_WEIGHTS があれば、評価の重みをその値に差し替える（重みを変えて比べる時用）。
    /// 書き方は「名前=値」をカンマで並べる。名前は <see cref="CpuEvaluationWeights"/> の項目名（例: OwnHp=3.5,KillThreatTurns=2）。
    /// </summary>
    private static readonly CpuEvaluationWeights? SimulationWeights = ParseWeights(
        Environment.GetEnvironmentVariable("RCG_SIM_WEIGHTS"));

    private static CpuEvaluationWeights? ParseWeights(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        var weights = CpuEvaluationWeights.Default with { };
        foreach (string pair in text.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            string[] parts = pair.Split('=', 2);
            var property = typeof(CpuEvaluationWeights).GetProperty(parts[0])
                ?? throw new InvalidOperationException($"RCG_SIM_WEIGHTS: '{parts[0]}' という重みはありません。");
            property.SetValue(weights, double.Parse(parts[1], System.Globalization.CultureInfo.InvariantCulture));
        }
        return weights;
    }

    /// <summary>
    /// 環境変数 RCG_SIM_LIMITS があれば、探索の上限をその値に差し替える（上限を変えて比べる時用）。
    /// 書き方は RCG_SIM_WEIGHTS と同じ。名前は <see cref="CpuSearchLimits"/> の項目名（例: MaxNodesPerPlan=1200,MaxTargetVariants=0）。
    /// </summary>
    private static CpuSearchLimits ParseLimits(CpuSearchLimits limits, string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return limits;
        var result = limits with { };
        foreach (string pair in text.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            string[] parts = pair.Split('=', 2);
            var property = typeof(CpuSearchLimits).GetProperty(parts[0])
                ?? throw new InvalidOperationException($"RCG_SIM_LIMITS: '{parts[0]}' という上限はありません。");
            property.SetValue(result, int.Parse(parts[1], System.Globalization.CultureInfo.InvariantCulture));
        }
        return result;
    }

    /// <summary>探索 CPU の計測を、表の隣（同じ名前 + .stats.txt）へ書く。</summary>
    private static void WriteStatistics(string tablePath, CpuSearchStatistics statistics, TimeSpan elapsed, int battles)
    {
        var text = new StringBuilder();
        text.AppendLine($"cpu={CpuMode}; battles={battles}; elapsed={elapsed.TotalSeconds:0.0}s; " +
            $"weights={Environment.GetEnvironmentVariable("RCG_SIM_WEIGHTS") ?? "default"}; " +
            $"limits={Environment.GetEnvironmentVariable("RCG_SIM_LIMITS") ?? "default"}; " +
            $"overrides={(OverrideRoots.Length == 0 ? "none" : string.Join(";", OverrideRoots))}; " +
            $"characters={string.Join(",", Strikers)}");
        text.AppendLine($"ally: plans={statistics.AllyPlans}; nodes={statistics.AllyNodes}; " +
            $"nodes/plan={(statistics.AllyPlans == 0 ? 0 : (double)statistics.AllyNodes / statistics.AllyPlans):0.0}");
        text.AppendLine($"enemy: plans={statistics.EnemyPlans}; nodes={statistics.EnemyNodes}; " +
            $"nodes/plan={(statistics.EnemyPlans == 0 ? 0 : (double)statistics.EnemyNodes / statistics.EnemyPlans):0.0}");
        text.AppendLine($"max nodes in one plan: ally={statistics.MaxNodesInPlan}; enemy={statistics.MaxNodesInEnemyPlan}; " +
            $"truncated plans={statistics.TruncatedPlans}");
        text.AppendLine($"target polish: plans={statistics.TargetPolishPlans}; variants={statistics.TargetPolishVariants}; " +
            $"reassigned plans={statistics.TargetReassignedPlans}");
        text.AppendLine($"actions: search={statistics.SearchActions}; greedy={statistics.GreedyActions}");
        text.AppendLine("fallbacks: " + string.Join("; ", Enum.GetValues<CpuSearchFallbackReason>()
            .Select(reason => $"{reason}={statistics.Fallbacks(reason)}")));
        text.AppendLine($"gc: server={System.Runtime.GCSettings.IsServerGC}; pause={GC.GetTotalPauseDuration().TotalSeconds:0.0}s; " +
            $"gen0={GC.CollectionCount(0)}; gen1={GC.CollectionCount(1)}; gen2={GC.CollectionCount(2)}; " +
            $"allocated={GC.GetTotalAllocatedBytes() / 1024.0 / 1024.0 / 1024.0:0.0}GB");
        File.WriteAllText(tablePath + ".stats.txt", text.ToString());
    }

    /// <summary>シミュレーションでは時間の上限を外す（機械の速さ・並列の数で結果が変わらないように。ノードの上限は本番と同じ）。</summary>
    private static readonly CpuSearchLimits SimulationLimits = ParseLimits(
        CpuSearchLimits.Default with { MaxMillisecondsPerCall = 0, ThrowOnSearchError = true },
        Environment.GetEnvironmentVariable("RCG_SIM_LIMITS"));

    private static IEnumerable<string> FirstActEncounters() =>
        Catalog.Encounters.Values
            .Where(e => e.Pool.Act == 1 && e.InRotation(FirstActPattern.Default))
            .Select(e => e.Id)
            .OrderBy(id => id, StringComparer.Ordinal);

    private static RunState NewRun(string characterId, ulong seed) =>
        RunState.NewSoloRun(
            Catalog, rngSeed: seed, startNodeId: 0,
            unknownResolutions: ImmutableDictionary<int, TileKind>.Empty,
            encounterQueueEarly: ImmutableArray<string>.Empty,
            encounterQueueLate: ImmutableArray<string>.Empty,
            encounterQueueElite: ImmutableArray<string>.Empty,
            encounterQueueBoss: ImmutableArray<string>.Empty,
            nowUtc: DateTimeOffset.UnixEpoch,
            characterId: characterId);

    /// <param name="heroHp">主人公の HP をこの値にする（敵の行動を長く見たい時。指定しなければキャラの値）。</param>
    /// <param name="enemyHpScale">敵の HP をこの倍にする（同じく、戦闘を長く続けたい時）。</param>
    /// <param name="maxTurns">このターン数で打ち切る。</param>
    /// <param name="limits">探索の上限（指定しなければシミュレーションの既定）。</param>
    private static Result Simulate(
        string characterId, string encounterId, ulong seed, IReadOnlyList<string>? extraCards = null,
        bool extraCardsUpgraded = false, SimCpu? cpu = null,
        int? heroHp = null, int enemyHpScale = 1, int maxTurns = MaxTurns, CpuSearchLimits? limits = null,
        RunState? prepared = null)
    {
        var mode = cpu ?? CpuMode;
        // 敵の計画も同じ上限を使う（貪欲法で比べる時は、敵も貪欲法）。
        using var scope = CpuSearchLimits.Use(
            mode == SimCpu.Search ? limits ?? SimulationLimits : CpuSearchLimits.GreedyOnly);
        using var weightScope = SimulationWeights is null ? null : CpuEvaluationWeights.Use(SimulationWeights);

        var rng = new SequentialRng(seed);
        var run = prepared ?? NewRun(characterId, seed);
        if (extraCards is { Count: > 0 })
            run = run with
            {
                Deck = run.Deck.AddRange(extraCards.Select(id =>
                    new CardInstance(id, extraCardsUpgraded && Catalog.Cards[id].IsUpgradable))),
            };
        var (state, _) = BattleEngine.Start(run, encounterId, rng, Catalog);
        if (heroHp is { } hp)
            state = state with { Allies = state.Allies.SetItem(0, state.Allies[0] with { CurrentHp = hp, MaxHp = hp }) };
        if (enemyHpScale > 1)
            state = state with
            {
                Enemies = state.Enemies
                    .Select(enemy => enemy with
                    {
                        CurrentHp = enemy.CurrentHp * enemyHpScale,
                        MaxHp = enemy.MaxHp * enemyHpScale,
                    })
                    .ToImmutableArray(),
            };
        int turns = 0, finishers = 0, ultimates = 0, echoCards = 0;
        while (state.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending && turns < maxTurns)
        {
            turns++;
            // 本番の AUTO と同じ入口: このターンの残りを CPU が使い、READY まで済ませる（1 人の戦闘なのでターンも解決する）。
            const string player = BattleParticipantAccess.DefaultPrimaryParticipantId;
            var step = BattleEngine.AutoPlayTurn(state, player, rng, Catalog);
            foreach (var action in step.CpuActionsBeforeResolution)
            {
                if (action.ParticipantId != player) continue;
                if (action.SkillId == "ultimate") ultimates++;
                finishers += action.Events.Count(e => e.Kind == BattleEventKind.FinisherResolved);
            }
            echoCards += step.ResolutionEvents.Count(e => e.Kind == BattleEventKind.ReenactCardEffects
                && e.CasterInstanceId == state.Allies[0].InstanceId && e.Note?.StartsWith("afterimage:") == true);
            state = step.State;
        }
        var hero = state.Allies[0];
        return new Result(
            state.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory,
            turns, Math.Max(0, hero.CurrentHp), hero.MaxHp,
            state.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending, finishers, ultimates, echoCards);
    }

    /// <summary>同じ条件の戦闘を、種を変えて runs 回（並列で）流して合計する。</summary>
    private static (int wins, double turns, double hp) SimulateMany(
        string characterId, string encounterId, int runs, IReadOnlyList<string>? extraCards = null,
        bool extraCardsUpgraded = false)
    {
        var mode = CpuMode;
        var results = new Result[runs];
        Parallel.For(0, runs, index =>
        {
            ulong seed = (ulong)(index + 1);
            results[index] = Simulate(
                characterId, encounterId, seed * 7919UL + 13UL, extraCards, extraCardsUpgraded, mode);
        });
        int wins = 0; double turns = 0, hp = 0;
        foreach (var result in results)
        {
            if (result.Won) wins++;
            turns += result.Turns;
            hp += result.Won ? 100.0 * result.HpLeft / result.MaxHp : 0;
        }
        return (wins, turns, hp);
    }

    [Fact]
    public void Every_striker_finishes_first_act_battles_without_errors()
    {
        // 本番の CPU（探索）で、どの戦闘も最後まで進むこと。数が多いので並列で流す。
        var jobs = (
            from characterId in Strikers
            from encounterId in FirstActEncounters()
            from seed in new ulong[] { 1 }
            select (characterId, encounterId, seed)).ToArray();
        var turns = new int[jobs.Length];
        Parallel.For(0, jobs.Length, index =>
        {
            var (characterId, encounterId, seed) = jobs[index];
            turns[index] = Simulate(characterId, encounterId, seed * 7919UL, cpu: SimCpu.Search).Turns;
        });
        Assert.All(turns, value => Assert.InRange(value, 1, MaxTurns));
    }

    [Fact]
    public void Every_encounter_of_every_act_runs_on_the_search_without_errors()
    {
        // 表を作るのは最初の層だけなので、2 層・3 層を含む全部の戦闘を、ここで同じ探索に通す（敵は全部カード制御で、同じ探索で計画する）。
        // 主人公と敵の HP を大きくして、どの戦闘も 12 ターン続ける（行動カードを 1 ターンに 1 枚しか引かない敵でも、行動デッキ 10 枚を一巡する）。
        // 見るのは「止まらない・探索の中で例外が出ない・探索が選んだ手をエンジンが断らない」。主人公の読む量は減らしてある（敵の側は変わらない）。
        const int Turns = 12;
        var limits = SimulationLimits with { MaxNodesPerPlan = 150, MaxNodesPerTurn = 600 };
        var encounters = Catalog.Encounters.Keys.OrderBy(id => id, StringComparer.Ordinal).ToArray();
        Assert.Contains(encounters, id => id.Contains("act2", StringComparison.Ordinal));
        Assert.Contains(encounters, id => id.Contains("act3", StringComparison.Ordinal));

        var statistics = new CpuSearchStatistics();
        var turns = new int[encounters.Length];
        using (CpuSearchStatistics.Collect(statistics))
        {
            Parallel.For(0, encounters.Length, index =>
            {
                turns[index] = Simulate(
                    Strikers[index % Strikers.Length], encounters[index], 7919UL, cpu: SimCpu.Search,
                    heroHp: 9999, enemyHpScale: 50, maxTurns: Turns, limits: limits).Turns;
            });
        }

        Assert.All(turns, value => Assert.Equal(Turns, value));
        // 敵は毎ターンの開始時に 1 体ずつ計画する。
        Assert.True(
            statistics.EnemyPlans >= encounters.Length * (Turns - 1),
            $"enemy plans: {statistics.EnemyPlans}");
        Assert.Equal(0, statistics.Fallbacks(CpuSearchFallbackReason.SearchError));
        Assert.Equal(0, statistics.Fallbacks(CpuSearchFallbackReason.StepRejected));
    }

    [Fact]
    public void The_greedy_fallback_also_finishes_first_act_battles_without_errors()
    {
        // 上限を超えた時の切り替え先（貪欲法）だけでも、最後まで進むこと。
        var jobs = (
            from characterId in Strikers
            from encounterId in FirstActEncounters()
            select (characterId, encounterId)).ToArray();
        var turns = new int[jobs.Length];
        Parallel.For(0, jobs.Length, index =>
        {
            var (characterId, encounterId) = jobs[index];
            turns[index] = Simulate(characterId, encounterId, 7919UL, cpu: SimCpu.Greedy).Turns;
        });
        Assert.All(turns, value => Assert.InRange(value, 1, MaxTurns));
    }

    [Fact]
    public void Writes_the_comparison_table_when_requested()
    {
        var outPath = Environment.GetEnvironmentVariable("RCG_SIM_OUT");
        if (string.IsNullOrWhiteSpace(outPath)) return;

        int runs = RunsOr(200);
        var statistics = new CpuSearchStatistics();
        using var collecting = CpuSearchStatistics.Collect(statistics);
        var clock = System.Diagnostics.Stopwatch.StartNew();
        var text = new StringBuilder();
        text.AppendLine("| 戦闘 | " + string.Join(" | ", Strikers.Select(id => Catalog.Characters[id].Name + " 勝率・ターン・残りHP%")) + " |");
        text.AppendLine("|---|" + string.Concat(Strikers.Select(_ => "---|")));
        var totals = Strikers.ToDictionary(id => id, _ => (wins: 0, turns: 0.0, hp: 0.0, n: 0));
        // ボス（初期デッキではほぼ勝てない）を除いた合計も出す。勝率が動かない所で、ターン数と残り HP の差を見るため。
        var withoutBoss = Strikers.ToDictionary(id => id, _ => (wins: 0, turns: 0.0, hp: 0.0, n: 0));
        foreach (var encounterId in FirstActEncounters())
        {
            bool boss = encounterId.StartsWith("enc_b_", StringComparison.Ordinal);
            var cells = new List<string>();
            foreach (var characterId in Strikers)
            {
                var (wins, turns, hp) = SimulateMany(characterId, encounterId, runs);
                cells.Add($"{100.0 * wins / runs:0}%・{turns / runs:0.0}・{hp / runs:0}%");
                var total = totals[characterId];
                totals[characterId] = (total.wins + wins, total.turns + turns, total.hp + hp, total.n + runs);
                if (boss) continue;
                var partial = withoutBoss[characterId];
                withoutBoss[characterId] = (partial.wins + wins, partial.turns + turns, partial.hp + hp, partial.n + runs);
            }
            text.AppendLine($"| {encounterId} | {string.Join(" | ", cells)} |");
        }
        string TotalRow(string title, Dictionary<string, (int wins, double turns, double hp, int n)> sums) =>
            $"| **{title}** | " + string.Join(" | ", Strikers.Select(id =>
            {
                var total = sums[id];
                return $"**{100.0 * total.wins / total.n:0.0}%・{total.turns / total.n:0.00}・{total.hp / total.n:0.0}%**";
            })) + " |";
        text.AppendLine(TotalRow("ボス以外", withoutBoss));
        text.AppendLine(TotalRow("全体", totals));
        File.WriteAllText(outPath, text.ToString());
        WriteStatistics(outPath, statistics, clock.Elapsed, totals.Values.Sum(total => total.n));
    }

    /// <summary>既定はクラスの通常報酬。ID指定時は本人が入手できるユニバーサルとボス報酬も測れる。</summary>
    private static IReadOnlyList<CardDefinition> RewardCards(CharacterDefinition character, IReadOnlySet<string> only) =>
        Catalog.Cards.Values
            .Where(card => only.Count == 0
                ? CardPoolRules.IsClassRewardFor(card, character)
                : only.Contains(card.Id) && (CardPoolRules.IsClassRewardFor(card, character)
                    || CardPoolRules.IsUniversalRewardFor(card, character)
                    || CardPoolRules.IsLegendRewardFor(card, character)))
            .OrderBy(card => card.Id, StringComparer.Ordinal)
            .ToList();

    private static (double winRate, double turns, double hp) Measure(
        string characterId, IReadOnlyList<string> encounters, int runs, IReadOnlyList<string>? extraCards,
        bool extraCardsUpgraded = false)
    {
        // シードが1つの時だけ遭遇を並列にする。集計順は固定し、多シード時の並列度は従来どおり。
        var results = new (int wins, double turns, double hp)[encounters.Count];
        void MeasureOne(int index) =>
            results[index] = SimulateMany(characterId, encounters[index], runs, extraCards, extraCardsUpgraded);
        if (runs == 1)
            Parallel.For(0, encounters.Count, MeasureOne);
        else
            for (int i = 0; i < encounters.Count; i++) MeasureOne(i);
        int n = runs * encounters.Count;
        return (100.0 * results.Sum(r => r.wins) / n,
            results.Sum(r => r.turns) / n, results.Sum(r => r.hp) / n);
    }

    /// <summary>
    /// 報酬カードを 1 種ずつ、初期デッキに 2 枚足して戦わせ、足す前との差を表にする（数値の調整の目安）。
    /// 環境変数 RCG_SIM_CARDS_OUT に書き出し先を指定した時だけ動く。ボス以外の最初の層の戦闘を使う。
    /// 例: RCG_SIM_CARDS_OUT=C:/tmp/cards.md dotnet test --filter StrikerBattleSimulation
    /// RCG_SIM_CARDS_UPGRADED=1 で、足す 2 枚を強化済みにする（強化後の強さを比べる時）。
    /// RCG_SIM_CARDS_ONLY=id,id で、そのカードだけを測る（1 枚の前後を比べる時）。
    /// </summary>
    [Fact]
    public void Writes_the_per_card_table_when_requested()
    {
        var outPath = Environment.GetEnvironmentVariable("RCG_SIM_CARDS_OUT");
        if (string.IsNullOrWhiteSpace(outPath)) return;
        bool upgraded = Environment.GetEnvironmentVariable("RCG_SIM_CARDS_UPGRADED") == "1";
        var only = (Environment.GetEnvironmentVariable("RCG_SIM_CARDS_ONLY") ?? "")
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .ToHashSet(StringComparer.Ordinal);

        int runs = RunsOr(40);
        var statistics = new CpuSearchStatistics();
        using var collecting = CpuSearchStatistics.Collect(statistics);
        var clock = System.Diagnostics.Stopwatch.StartNew();
        int battles = 0;
        var encounters = FirstActEncounters()
            .Where(id => !id.StartsWith("enc_b_", StringComparison.Ordinal)).ToList();
        var text = new StringBuilder();
        foreach (var characterId in Strikers)
        {
            var character = Catalog.Characters[characterId];
            var baseline = Measure(characterId, encounters, runs, null);
            battles += runs * encounters.Count;
            text.AppendLine($"### {character.Name}（初期デッキ: 勝率 {baseline.winRate:0.0}%・{baseline.turns:0.00} ターン・残りHP {baseline.hp:0.0}%）");
            text.AppendLine();
            text.AppendLine("| カード | レア | コスト | 勝率の差 | ターンの差 | 残りHPの差 |");
            text.AppendLine("|---|---|---|---|---|---|");
            var rows = new List<(double key, string line)>();
            foreach (var card in RewardCards(character, only))
            {
                var measured = Measure(characterId, encounters, runs, new[] { card.Id, card.Id }, upgraded);
                battles += runs * encounters.Count;
                var owner = card.PoolClass == CardPoolClass.Universal ? "ユニバーサル"
                    : card.Rarity == CardRarity.Legendary ? "レジェンダリー"
                    : card.Code is not { Length: > 2 } code ? "?"
                    : code[2] == 'P' ? "専用" : code[2] == 'K' ? "共有" : "汎用";
                rows.Add((measured.hp - baseline.hp,
                    $"| {card.Name}{(upgraded && card.IsUpgradable ? "+" : "")}（{owner}） | {card.Rarity} | {(card.Cost is { } cost ? cost.ToString() : "X")} | {measured.winRate - baseline.winRate:+0.0;-0.0;0.0} | {measured.turns - baseline.turns:+0.00;-0.00;0.00} | {measured.hp - baseline.hp:+0.0;-0.0;0.0} |"));
            }
            foreach (var row in rows.OrderByDescending(row => row.key)) text.AppendLine(row.line);
            text.AppendLine();
        }
        File.WriteAllText(outPath, text.ToString());
        WriteStatistics(outPath, statistics, clock.Elapsed, battles);
    }
}
