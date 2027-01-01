using System;
using System.Threading;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>探索から今までの貪欲法へ切り替えた理由。</summary>
public enum CpuSearchFallbackReason
{
    /// <summary>そのキャラがそのターンに使えるノードを使い切った（引き直しての再計画が重なった）。</summary>
    TurnNodeBudget = 0,

    /// <summary>1 手目の候補を読み切る前に、ノードの上限に当たった。</summary>
    PlanIncomplete = 1,

    /// <summary>時間の上限を超えた。</summary>
    TimeUp = 2,

    /// <summary>探索の中で想定外の例外が出た。</summary>
    SearchError = 3,

    /// <summary>探索が選んだ手を、本番のエンジンが受け付けなかった。</summary>
    StepRejected = 4,
}

/// <summary>
/// 探索 CPU の計測（実測の報告・シミュレーション・テスト用。docs/current-cpu-card-play-policy.md）。
/// <see cref="Collect"/> で囲んだ呼び出しの流れの中だけ数える。ふだん（囲んでいない時）は何も集めない。
/// 並列に動く戦闘から同時に足されるので、数は Interlocked で足す。
/// </summary>
public sealed class CpuSearchStatistics
{
    private static readonly AsyncLocal<CpuSearchStatistics?> Ambient = new();

    private long _lookaheadAttempts, _lookaheads, _changedPlans;
    public long LookaheadAttempts => Interlocked.Read(ref _lookaheadAttempts);
    public long Lookaheads => Interlocked.Read(ref _lookaheads);
    public long ChangedPlans => Interlocked.Read(ref _changedPlans);

    internal void StartLookahead() => Interlocked.Increment(ref _lookaheadAttempts);

    internal void RecordLookahead(bool changed)
    {
        Interlocked.Increment(ref _lookaheads);
        if (changed) Interlocked.Increment(ref _changedPlans);
    }

    // 大量並列の集計では明細を保持しない。戦闘別に必要な時だけ購読する。
    internal Action<PlanCounts>? OnPlan { get; init; }
    internal Action<TurnEvent>? OnTurn { get; init; }

    internal sealed class PlanCounts(string participant, int turn)
    {
        public string Participant { get; } = participant;
        public int Turn { get; } = turn;
        public int Rejected { get; private set; }
        public string? FirstRejection { get; private set; }
        public void Reject(string reason)
        {
            Rejected++;
            FirstRejection ??= reason;
        }
        public int PreviewFailed { get; set; }
        public int ReplayStopped { get; set; }
        public int ConsumptionMismatch { get; set; }
        public int NotExpanded { get; set; }
        public int SafeSkipped { get; set; }
        public int CarryRejected { get; set; }
        public int Outscored { get; set; }
        public bool CertainWin { get; set; }
        public bool SampleWins { get; set; }
    }

    internal record TurnEvent(string Participant, int Turn, string Kind, int Remaining = 0,
        int Slots = 0, int Generated = 0, int CarryLost = 0, string? Item = null,
        int? Ally = null, int? Enemy = null, bool Brewed = false, bool Greedy = false);

    private long _mixPairs, _compressedPairs, _incompleteRoots, _replans, _timeouts, _prunedMixBranches;
    public long MixPairs => Interlocked.Read(ref _mixPairs);
    public long CompressedPairs => Interlocked.Read(ref _compressedPairs);
    public long IncompleteRoots => Interlocked.Read(ref _incompleteRoots);
    public long Replans => Interlocked.Read(ref _replans);
    public long Timeouts => Interlocked.Read(ref _timeouts);
    public long PrunedMixBranches => Interlocked.Read(ref _prunedMixBranches);

    internal void RecordPairs(BackpackState bag, int representatives)
    {
        int first = bag.Items.Count(i => Potions.Alchemy.Medicines.ContainsKey(i.DefinitionId));
        int bottles = bag.Items.Count(i => i.IsPotion && i.Shape == PackShape.Bottle);
        int raw = first * Math.Max(0, bottles - 1);
        Interlocked.Add(ref _mixPairs, raw);
        Interlocked.Add(ref _compressedPairs, Math.Max(0, raw - representatives));
    }

    // テスト・調査で手動正解が分かる場合のみ指定する。探索の採点には使わない。
    public Func<State.BattleState, bool>? IsSolutionPrefix { get; init; }
    private long _prunedSolutions;
    public long PrunedSolutions => Interlocked.Read(ref _prunedSolutions);

    internal void RecordPruned(State.BattleState state, bool mixed)
    {
        if (mixed) Interlocked.Increment(ref _prunedMixBranches);
        if (IsSolutionPrefix?.Invoke(state) == true) Interlocked.Increment(ref _prunedSolutions);
    }

    internal void RecordReplan() => Interlocked.Increment(ref _replans);
    internal void RecordTimeout() => Interlocked.Increment(ref _timeouts);

    private long _allyPlans;
    private long _allyNodes;
    private long _enemyPlans;
    private long _enemyNodes;
    private long _truncatedPlans;
    private long _searchActions;
    private long _greedyActions;
    private long _maxNodesInPlan;
    private long _maxNodesInEnemyPlan;
    private long _targetPolishPlans;
    private long _targetPolishVariants;
    private long _targetReassignedPlans;
    private readonly long[] _fallbacks = new long[5];

    /// <summary>今の呼び出しの流れで集めている物（集めていなければ null）。</summary>
    public static CpuSearchStatistics? Current => Ambient.Value;

    /// <summary>
    /// この呼び出しの流れ（ここから始めた並列の処理も含む）の中で、statistics へ数を集める。戻り値を Dispose すると元に戻る。
    /// </summary>
    public static IDisposable Collect(CpuSearchStatistics statistics)
    {
        ArgumentNullException.ThrowIfNull(statistics);
        var previous = Ambient.Value;
        Ambient.Value = statistics;
        return new Scope(previous);
    }

    /// <summary>味方（主人公・召喚ユニット）の探索の回数。</summary>
    public long AllyPlans => Interlocked.Read(ref _allyPlans);

    /// <summary>味方の探索が作ったノードの合計。</summary>
    public long AllyNodes => Interlocked.Read(ref _allyNodes);

    /// <summary>敵の探索の回数。</summary>
    public long EnemyPlans => Interlocked.Read(ref _enemyPlans);

    /// <summary>敵の探索が作ったノードの合計。</summary>
    public long EnemyNodes => Interlocked.Read(ref _enemyNodes);

    /// <summary>ノードの上限に当たって、読み切れなかった探索の回数（結果は使う。全部の順番は見ていない）。</summary>
    public long TruncatedPlans => Interlocked.Read(ref _truncatedPlans);

    /// <summary>探索の計画で決めた行動（カード・戦技）の数。</summary>
    public long SearchActions => Interlocked.Read(ref _searchActions);

    /// <summary>探索が有効なのに、貪欲法で決めた行動の数（上限を超えた後の分）。</summary>
    public long GreedyActions => Interlocked.Read(ref _greedyActions);

    /// <summary>味方の 1 回の探索で作ったノードの最大。</summary>
    public long MaxNodesInPlan => Interlocked.Read(ref _maxNodesInPlan);

    /// <summary>敵の 1 回の探索で作ったノードの最大。</summary>
    public long MaxNodesInEnemyPlan => Interlocked.Read(ref _maxNodesInEnemyPlan);

    /// <summary>攻撃対象の仕上げ（対象を入れ替えて確かめる）が動いた探索の回数。</summary>
    public long TargetPolishPlans => Interlocked.Read(ref _targetPolishPlans);

    /// <summary>攻撃対象の仕上げで確かめた通りの数の合計。</summary>
    public long TargetPolishVariants => Interlocked.Read(ref _targetPolishVariants);

    /// <summary>攻撃対象の仕上げで見つけた（対象を入れ替えた）計画を選んだ探索の回数。</summary>
    public long TargetReassignedPlans => Interlocked.Read(ref _targetReassignedPlans);

    /// <summary>貪欲法へ切り替えた回数（理由ごと）。</summary>
    public long Fallbacks(CpuSearchFallbackReason reason) => Interlocked.Read(ref _fallbacks[(int)reason]);

    /// <summary>貪欲法へ切り替えた回数（全部の理由の合計）。</summary>
    public long TotalFallbacks
    {
        get
        {
            long total = 0;
            for (int i = 0; i < _fallbacks.Length; i++)
                total += Interlocked.Read(ref _fallbacks[i]);
            return total;
        }
    }

    internal void RecordPlan(bool isEnemy, CpuTurnPlan plan)
    {
        if (isEnemy)
        {
            Interlocked.Increment(ref _enemyPlans);
            Interlocked.Add(ref _enemyNodes, plan.NodesUsed);
        }
        else
        {
            Interlocked.Increment(ref _allyPlans);
            Interlocked.Add(ref _allyNodes, plan.NodesUsed);
        }
        if (plan.Incomplete) Interlocked.Increment(ref _incompleteRoots);
        if (plan.Truncated)
            Interlocked.Increment(ref _truncatedPlans);
        if (plan.TargetVariantsTried > 0)
        {
            Interlocked.Increment(ref _targetPolishPlans);
            Interlocked.Add(ref _targetPolishVariants, plan.TargetVariantsTried);
        }
        if (plan.TargetsReassigned)
            Interlocked.Increment(ref _targetReassignedPlans);

        ref long max = ref (isEnemy ? ref _maxNodesInEnemyPlan : ref _maxNodesInPlan);
        long seen = Interlocked.Read(ref max);
        while (plan.NodesUsed > seen)
        {
            long previous = Interlocked.CompareExchange(ref max, plan.NodesUsed, seen);
            if (previous == seen) break;
            seen = previous;
        }
    }

    internal void RecordFallback(CpuSearchFallbackReason reason) =>
        Interlocked.Increment(ref _fallbacks[(int)reason]);

    internal void RecordAction(bool decidedBySearch)
    {
        if (decidedBySearch)
            Interlocked.Increment(ref _searchActions);
        else
            Interlocked.Increment(ref _greedyActions);
    }

    private sealed class Scope : IDisposable
    {
        private readonly CpuSearchStatistics? _previous;

        public Scope(CpuSearchStatistics? previous) => _previous = previous;

        public void Dispose() => Ambient.Value = _previous;
    }
}
