namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// CPU のターン内探索の計算量の上限（2026-12-13〜。docs/current-cpu-card-play-policy.md）。
/// ノード = 「カードを 1 枚使った後の状態を 1 つ作り、ターン終了まで先読みして点を付ける」1 回分
/// （候補を残すための「貪欲法の続き」の先読みも、1 回を 1 ノードに数える）。
/// 数で決める上限（ノード）は何度やっても同じ結果になる。時間の上限は、止まって見えるのを防ぐ最後の歯止め。
/// どれかを超えたら、そのキャラのそのターンの残りは今までの貪欲法（<see cref="CpuCardPlayPolicy"/>）で決める。
/// </summary>
/// <param name="BeamWidth">
/// 最初に読む時に、1 手進めるごとに残す候補の数。読み終えてノードが余っていれば、3 倍ずつ広げて読み直す
/// （手札が少なければ全部の順番を読み切り、多ければ狭い幅で最後の手まで読む）。
/// どの候補を残すかは「そこで終えた点」と「そこから貪欲法の続きで使い切った点」の高い方で決めるので、狭い幅から始めてよい。
/// </param>
/// <param name="MaxDepth">1 回の計画で読む手数（カード・戦技の数）。</param>
/// <param name="MaxNodesPerPlan">1 回の計画で作るノードの上限。</param>
/// <param name="MaxNodesPerTurn">1 キャラが 1 ターンに作るノードの上限（引き直しての再計画を全部足した数）。</param>
/// <param name="MaxMillisecondsPerCall">
/// 1 回の計画呼び出し（味方の CPU 全員ぶん、または敵全員ぶん）で探索に使う時間の上限（ミリ秒）。0 以下なら時間では止めない。
/// </param>
/// <param name="RandomSampleCount">
/// ランダムな効果がある時に、別々の乱数で読み直して平均する回数（最初の乱数は標本どうしで均等にずらすので、
/// 4 回なら 50%・25% の効果はちょうど期待値になる）。
/// </param>
/// <param name="MaxTargetVariants">
/// 攻撃対象の仕上げ（上限に当たって読み切れなかった探索が、決めた手順の対象を入れ替えて確かめる）で読む通りの数の上限。
/// 1 通り = 1 ノードで、<paramref name="MaxNodesPerPlan"/> の中から取っておく（その 1/8 まで。相手が 1 体の時は取らない）。0 なら仕上げをしない。
/// </param>
/// <param name="ThrowOnSearchError">
/// 探索の中で想定外の例外が出た時に、そのまま投げるか。false（既定）なら握りつぶして貪欲法へ切り替える（戦闘を止めない）。
/// テストでは true にして、不具合を見逃さない。
/// </param>
public sealed record CpuSearchLimits(
    int BeamWidth = 4,
    int MaxDepth = 12,
    int MaxNodesPerPlan = 600,
    int MaxNodesPerTurn = 2400,
    int MaxMillisecondsPerCall = 1000,
    int RandomSampleCount = 4,
    int MaxTargetVariants = 24,
    bool ThrowOnSearchError = false)
{
    /// <summary>味方の僅差・温存の比較に限り、次ターンの標本で順位を見直す。</summary>
    public bool NextTurnLookahead { get; init; } = Environment.GetEnvironmentVariable("RCG_CPU_PLAN_D") == "1";

    // 比較実験専用。敵や3体以上の補正前の上限を変えない。
    internal int? SmallPartyTurnBudget { get; init; }

    /// <summary>
    /// 比較実験専用（<see cref="Current"/> に入れた時だけ効く）。true なら、敵の点の付け方を 2027-01-02 より前
    /// （主人公と同じ重み）に戻す。探索の量は変わらない。
    /// </summary>
    public bool EnemyUsesHeroWeights { get; init; }

    public static CpuSearchLimits Default { get; } = new();

    /// <summary>探索を使わない（今までの貪欲法だけで決める）設定。比較・切り分け用。</summary>
    public static CpuSearchLimits GreedyOnly { get; } = new(BeamWidth: 0);

    private static CpuSearchLimits _current = Default;
    private static readonly System.Threading.AsyncLocal<CpuSearchLimits?> Scoped = new();

    /// <summary>
    /// 今、全部の CPU（味方・敵・召喚ユニット）が使っている上限。ふだんは <see cref="Default"/>。
    /// テストは時間の上限を外した物に差し替える（遅い機械・並列実行でも、結果が時間で変わらないようにするため）。
    /// <see cref="Use"/> で差し替えている間は、その呼び出しの流れの中だけ、そちらが返る。
    /// </summary>
    public static CpuSearchLimits Current
    {
        get => Scoped.Value ?? _current;
        set => _current = value ?? throw new System.ArgumentNullException(nameof(value));
    }

    /// <summary>
    /// この呼び出しの流れ（同じスレッド・同じ非同期の流れ）の中だけ、上限を差し替える。戻り値を Dispose すると元に戻る。
    /// ほかのスレッドで動いている戦闘には影響しない（貪欲法との比較・上限を小さくした確認・シミュレーションの切り替え用）。
    /// </summary>
    public static System.IDisposable Use(CpuSearchLimits limits)
    {
        System.ArgumentNullException.ThrowIfNull(limits);
        var previous = Scoped.Value;
        Scoped.Value = limits;
        return new Scope(previous);
    }

    private sealed class Scope : System.IDisposable
    {
        private readonly CpuSearchLimits? _previous;

        public Scope(CpuSearchLimits? previous) => _previous = previous;

        public void Dispose() => Scoped.Value = _previous;
    }

    /// <summary>探索を使うか（候補を残す数が 1 以上）。</summary>
    public bool SearchEnabled => BeamWidth > 0 && MaxDepth > 0 && MaxNodesPerPlan > 0 && MaxNodesPerTurn > 0;

    /// <summary>ノードの上限をそのまま使える、場の味方（主人公 + 召喚ユニット）の数。これより多いと、その分だけ上限を減らす。</summary>
    public const int FullBudgetAllies = 3;

    /// <summary>味方が多くても、1 回の計画のノードの上限はこれより小さくしない。</summary>
    public const int MinScaledNodesPerPlan = 120;

    /// <summary>
    /// 場の味方（生きている主人公 + 召喚ユニット）の数に合わせたノードの上限。
    /// 先読み 1 回（ターンの解決）の重さは場にいる味方の数にほぼ比例するので（実測: 味方 1 体で約 70µs、8 体で約 250µs）、
    /// 味方が <see cref="FullBudgetAllies"/> 体を超えたら、超えた割合だけノードの上限を減らして、1 ターンの計算時間をそろえる
    /// （4 人 + 召喚 4 体なら 3/8 = 225 ノード／計画・900 ノード／ターン）。1 人の戦闘（シミュレーションを含む）は変わらない。
    /// </summary>
    public CpuSearchLimits ScaledForAllies(int aliveAllies)
    {
        if (aliveAllies is 1 or 2 && SearchEnabled && SmallPartyTurnBudget is int budget)
            return this with { MaxNodesPerTurn = budget };
        if (aliveAllies <= FullBudgetAllies || !SearchEnabled) return this;
        double scale = (double)FullBudgetAllies / aliveAllies;
        int perPlan = System.Math.Min(
            MaxNodesPerPlan,
            System.Math.Max(MinScaledNodesPerPlan, (int)System.Math.Round(MaxNodesPerPlan * scale)));
        int perTurn = System.Math.Min(
            MaxNodesPerTurn,
            System.Math.Max(perPlan, (int)System.Math.Round(MaxNodesPerTurn * scale)));
        return this with { MaxNodesPerPlan = perPlan, MaxNodesPerTurn = perTurn };
    }
}
