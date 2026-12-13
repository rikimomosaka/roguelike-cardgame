using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using RoguelikeCardGame.Core.Battle.Engine;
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
/// （2026-12-06 に作り、2026-12-13 にこのテストだけの手順から本番の CPU へ切り替えた）。
/// 目的は 2 つ:
/// 1. どのキャラでも、組込データの最初の層の戦闘が例外なく最後まで進むこと（毎回のテストで確かめる。少ない回数）。
/// 2. 数値の調整の目安（勝率・ターン数・残り HP）。環境変数 RCG_SIM_OUT に書き出し先を指定した時だけ、回数を増やして表を書く。
///    例: RCG_SIM_OUT=C:/tmp/sim.md dotnet test -c Release --filter StrikerBattleSimulation
///    RCG_SIM_CPU=greedy で探索を使わない貪欲法、RCG_SIM_CPU=legacy で前の手順（比べる用）。
/// CPU は山札の順番も乱数も知らない前提で動く。数字はキャラ同士・カード同士を比べるために使う。
/// </summary>
public sealed class StrikerBattleSimulationTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();
    private static readonly string[] Strikers = { "default", "striker_shion", "striker_cain" };
    private const int MaxTurns = 40;

    private sealed record Result(bool Won, int Turns, int HpLeft, int MaxHp);

    /// <summary>誰が主人公を動かすか。</summary>
    private enum SimCpu
    {
        /// <summary>本番の CPU（ターン内探索）。AUTO・切断代行と同じ物。既定。</summary>
        Search,

        /// <summary>本番の CPU の、探索を使わない貪欲法（上限を超えた時の切り替え先）。</summary>
        Greedy,

        /// <summary>2026-12-13 より前の、このテストの中だけの手順（<see cref="PlayTurn"/>）。前後を比べるために残してある。</summary>
        Legacy,
    }

    /// <summary>環境変数 RCG_SIM_CPU = search（既定）/ greedy / legacy。</summary>
    private static SimCpu CpuMode => Environment.GetEnvironmentVariable("RCG_SIM_CPU") switch
    {
        "greedy" => SimCpu.Greedy,
        "legacy" => SimCpu.Legacy,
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
            $"limits={Environment.GetEnvironmentVariable("RCG_SIM_LIMITS") ?? "default"}");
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
        Catalog.Encounters.Keys
            .Where(id => !id.Contains("act2", StringComparison.Ordinal) && !id.Contains("act3", StringComparison.Ordinal))
            .OrderBy(id => id, StringComparer.Ordinal);

    private static RunState NewRun(string characterId, ulong seed) =>
        RunState.NewSoloRun(
            Catalog, rngSeed: seed, startNodeId: 0,
            unknownResolutions: ImmutableDictionary<int, TileKind>.Empty,
            encounterQueueWeak: ImmutableArray<string>.Empty,
            encounterQueueStrong: ImmutableArray<string>.Empty,
            encounterQueueElite: ImmutableArray<string>.Empty,
            encounterQueueBoss: ImmutableArray<string>.Empty,
            nowUtc: DateTimeOffset.UnixEpoch,
            characterId: characterId);

    private static Result Simulate(
        string characterId, string encounterId, ulong seed, IReadOnlyList<string>? extraCards = null,
        bool extraCardsUpgraded = false, SimCpu? cpu = null)
    {
        var mode = cpu ?? CpuMode;
        // 敵の計画も同じ上限を使う（貪欲法で比べる時は、敵も貪欲法）。
        using var scope = CpuSearchLimits.Use(
            mode == SimCpu.Search ? SimulationLimits : CpuSearchLimits.GreedyOnly);
        using var weightScope = SimulationWeights is null ? null : CpuEvaluationWeights.Use(SimulationWeights);

        var rng = new SequentialRng(seed);
        var run = NewRun(characterId, seed);
        if (extraCards is { Count: > 0 })
            run = run with
            {
                Deck = run.Deck.AddRange(extraCards.Select(id =>
                    new CardInstance(id, extraCardsUpgraded && Catalog.Cards[id].IsUpgradable))),
            };
        var (state, _) = BattleEngine.Start(run, encounterId, rng, Catalog);
        var character = Catalog.Characters[characterId];
        int turns = 0;
        while (state.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending && turns < MaxTurns)
        {
            turns++;
            if (mode == SimCpu.Legacy)
            {
                state = PlayTurn(state, character, rng);
                if (state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending) break;
                (state, _) = BattleEngine.EndTurn(state, rng, Catalog);
            }
            else
            {
                // 本番の AUTO と同じ入口: このターンの残りを CPU が使い、READY まで済ませる（1 人の戦闘なのでターンも解決する）。
                state = BattleEngine.AutoPlayTurn(
                    state, BattleParticipantAccess.DefaultPrimaryParticipantId, rng, Catalog).State;
            }
        }
        var hero = state.Allies[0];
        return new Result(
            state.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory,
            turns, Math.Max(0, hero.CurrentHp), hero.MaxHp);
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

    /// <summary>
    /// 2026-12-13 より前の手順（RCG_SIM_CPU=legacy の時だけ使う。本番の CPU ではない）。
    /// 1 ターンの手順: 選択待ちは先頭から選ぶ → 戦技は使えるなら使う → 奥義は使えるなら使う（カインは除外が 3 枚以上の時）
    /// → カードは「コンボが続く札」を優先し、無ければ元コストの低い札から。払えない・使えない札は飛ばす。
    /// カースは、払うコストが 0 の時（カインの現在コンボ 0）だけ使う。
    /// </summary>
    private static BattleState PlayTurn(BattleState state, CharacterDefinition character, IRng rng)
    {
        var refused = new HashSet<string>(StringComparer.Ordinal);
        var refusedSkills = new HashSet<string>(StringComparer.Ordinal);
        for (int step = 0; step < 60; step++)
        {
            if (state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
                || state.Phase != BattlePhase.PlayerInput)
                return state;

            if (state.PendingCardPlay is { } pending)
            {
                var picks = pending.Choice.CandidateInstanceIds
                    .Take(Math.Max(0, pending.Choice.Count)).ToImmutableArray();
                (state, _) = BattleEngine.ResolveCardChoice(state, picks, rng, Catalog);
                continue;
            }

            if (TryUseSkill(ref state, character, rng, refusedSkills)) continue;

            var hero = state.Allies[0];
            int best = -1;
            (int continues, int cost) bestKey = (-1, int.MaxValue);
            for (int i = 0; i < state.Hand.Length; i++)
            {
                var card = state.Hand[i];
                if (refused.Contains(card.InstanceId)) continue;
                var definition = Catalog.Cards[card.CardDefinitionId];
                var breakdown = BattleCardCostCalculator.EvaluateForHand(state, card, definition, hero);
                if (breakdown.PayableCost is not { } payable || payable > state.Energy) continue;
                if (definition.CardType == CardType.Curse && payable > 0) continue;
                var key = (breakdown.ComboContinues ? 1 : 0, definition.Cost ?? 0);
                if (key.Item1 > bestKey.continues || (key.Item1 == bestKey.continues && key.Item2 < bestKey.cost))
                {
                    best = i;
                    bestKey = key;
                }
            }
            if (best < 0) return state;

            var playedId = state.Hand[best].InstanceId;
            try
            {
                (state, _) = BattleEngine.PlayCard(state, best, WeakestEnemy(state), 0, rng, Catalog);
            }
            catch (InvalidOperationException)
            {
                // 束縛・沈黙・1 ターン 1 回など、今は使えない札。このターンは候補から外す。
                refused.Add(playedId);
            }
        }
        return state;
    }

    private static bool TryUseSkill(
        ref BattleState state, CharacterDefinition character, IRng rng, HashSet<string> refusedSkills)
    {
        foreach (var skill in character.Skills ?? [])
        {
            if (refusedSkills.Contains(skill.Id)) continue;
            if (state.ComboGauge < skill.Cost.ComboGauge) continue;
            if (state.UsedCharacterSkillIdsThisTurn.Contains(skill.Id)) continue;
            // 奥義は戦技より高いので、戦技の分を残さず使ってよい。カインの奥義は除外が貯まってから。
            if (character.Id == "striker_cain" && skill.Id == "ultimate" && state.ExhaustPile.Length < 3) continue;
            try
            {
                var before = state;
                state = BattleEngine.SetTarget(state, ActorSide.Enemy, WeakestEnemy(state));
                (state, _) = BattleEngine.UseCharacterSkill(state, skill.Id, Catalog, rng);
                if (!ReferenceEquals(before, state)) return true;
            }
            catch (InvalidOperationException)
            {
                refusedSkills.Add(skill.Id);
            }
        }
        return false;
    }

    private static int WeakestEnemy(BattleState state)
    {
        int index = 0, hp = int.MaxValue;
        for (int i = 0; i < state.Enemies.Length; i++)
        {
            var enemy = state.Enemies[i];
            if (!enemy.IsAlive || enemy.CurrentHp >= hp) continue;
            hp = enemy.CurrentHp;
            index = i;
        }
        return index;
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

    /// <summary>そのキャラが報酬で取れるクラスのカード（汎用・共有・専用）。</summary>
    private static IReadOnlyList<CardDefinition> ClassRewardCards(CharacterDefinition character) =>
        Catalog.Cards.Values
            .Where(card => CardPoolRules.IsClassRewardFor(card, character))
            .OrderBy(card => card.Id, StringComparer.Ordinal)
            .ToList();

    private static (double winRate, double turns, double hp) Measure(
        string characterId, IReadOnlyList<string> encounters, int runs, IReadOnlyList<string>? extraCards,
        bool extraCardsUpgraded = false)
    {
        int wins = 0, n = 0; double turns = 0, hp = 0;
        foreach (var encounterId in encounters)
        {
            var many = SimulateMany(characterId, encounterId, runs, extraCards, extraCardsUpgraded);
            wins += many.wins;
            turns += many.turns;
            hp += many.hp;
            n += runs;
        }
        return (100.0 * wins / n, turns / n, hp / n);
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
            foreach (var card in ClassRewardCards(character))
            {
                if (only.Count > 0 && !only.Contains(card.Id)) continue;
                var measured = Measure(characterId, encounters, runs, new[] { card.Id, card.Id }, upgraded);
                battles += runs * encounters.Count;
                var owner = card.Code is not { Length: > 2 } code ? "?"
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
