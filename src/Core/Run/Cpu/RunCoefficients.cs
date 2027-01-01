using System.Collections.Immutable;
using RoguelikeCardGame.Core.Map;

namespace RoguelikeCardGame.Core.Run.Cpu;

/// <summary>1 つの層の係数。</summary>
/// <param name="DemandStart">層の入口で求める強さ（1 = 初期デッキの働き）。</param>
/// <param name="DemandEnd">層のボスの行（16）で求める強さ。間は行でまっすぐ増える。</param>
/// <param name="EarlyLoss">3 行目までの通常戦で失う HP（キャラの素の最大 HP に対する割合。強さが要求どおりで、持ち物を使わない時）。</param>
/// <param name="LateLoss">4 行目からの通常戦。</param>
/// <param name="FightGain">通常戦で得る物が、以後の見込みを何割増やすか。Elite 以下も同じ。</param>
/// <param name="FightRisk">
/// HP が満タンでも通常戦で負ける割合（火力が敵のブロックに届かない相性など）。EliteRisk 以下も同じ。
/// 失う HP の平均だけでは、「ほとんどは楽に勝ち、ある 1 体にだけ負ける」キャラの危なさが見えないため。セラの版は 0。
/// </param>
public sealed record RunActCoefficients(
    double DemandStart, double DemandEnd,
    double EarlyLoss, double LateLoss, double EliteLoss, double BossLoss,
    double FightGain, double EliteGain, double TreasureGain, double UpgradeGain, double EventGain,
    double FightRisk = 0, double EliteRisk = 0, double BossRisk = 0);

/// <summary>
/// ラン方針の係数一式。版（<paramref name="PolicyId"/>）ごとに 1 つ持ち、値を変える時は新しい版を足す。
/// </summary>
/// <param name="StrengthPower">失う HP の倍率 =（要求 ÷ 強さ）の何乗か。</param>
/// <param name="SpreadRate">失う HP のばらつき（ロジスティック分布の尺度）が、失う HP の何割か。</param>
/// <param name="SpreadFloor">ばらつきの下限（最大 HP に対する割合）。</param>
/// <param name="GoldValue">1000G を持って商人へ寄る価値。</param>
/// <param name="LooksToFinalAct">
/// false: 次の層のボスまでを見て、この層の残りで強くなる分は、要求の伸び（ボスの行まで）と同じとみなす。
/// true: 第 3 層のボスまでを見て、どの層の入口でも、要求との差が今と同じとみなす。
/// </param>
public sealed record RunCoefficients(
    string PolicyId, ImmutableArray<RunActCoefficients> Acts,
    double StrengthPower, double SpreadRate, double SpreadFloor, double GoldValue, bool LooksToFinalAct)
{
    /// <summary>較正前（2027-01-01）。ほぼ全部が仮の値。比較の基準なので変えない。</summary>
    public static RunCoefficients V1 { get; } = new(
        "sera-standard/1",
        [
            new(1.00, 1.30, 0.06, 0.08, 0.15, 0.50, 0.05, 0.15, 0.08, 0.05, 0.03),
            new(1.40, 1.75, 0.09, 0.11, 0.20, 0.55, 0.05, 0.15, 0.08, 0.05, 0.03),
            new(1.85, 2.25, 0.13, 0.16, 0.28, 0.70, 0.05, 0.15, 0.08, 0.05, 0.03),
        ],
        StrengthPower: 1.5, SpreadRate: 0.25, SpreadFloor: 0.02, GoldValue: 0.05, LooksToFinalAct: false);

    /// <summary>
    /// 較正後（2027-01-02）。セラ 400 ラン（/1、種の基準 7919、版 8273d572）の実測から 1 回だけ作り直した。
    /// 求め方と根拠は docs/agent-log/2027-01-02-claude-sera-calibration-result.md。
    /// </summary>
    public static RunCoefficients V2 { get; } = new(
        "sera-standard/2",
        [
            new(1.02, 1.60, 0.06, 0.025, 0.165, 0.52, 0.01, 0.03, 0.01, 0.01, 0.006),
            new(1.84, 2.36, 0.01, 0.005, 0.15, 0.27, 0.005, 0.02, 0.01, 0.015, 0.003),
            new(2.38, 2.74, 0.03, 0.03, 0.39, 0.70, 0, 0.005, 0.005, 0.005, 0),
        ],
        StrengthPower: 0.7, SpreadRate: 0.40, SpreadFloor: 0.035, GoldValue: 0.01, LooksToFinalAct: true);

    /// <summary>較正した時の、セラの初期デッキの働き（1 ターン、アタック 1 ダメージ = 1 点）。</summary>
    private const double SeraBaseWork = 39.2;

    /// <summary>
    /// セラ以外の係数。<b>仮の値</b>: セラの較正値（<see cref="V2"/>）を初期値にし、次の 2 つだけをキャラで変える。
    /// 求める強さは、初期デッキからの伸びの絶対量がセラと同じとみなして、初期デッキの働きで割り直す。
    /// 失う HP は、戦術が持つセラとの比（<see cref="RunTactics.NormalLoss"/> など）を掛ける。
    /// </summary>
    public static RunCoefficients For(RunTactics tactics, double baseWork)
    {
        double growth = Math.Clamp(SeraBaseWork / baseWork, 0.6, 1.6);
        double Demand(double sera) => 1 + (sera - 1) * growth;
        return V2 with
        {
            PolicyId = tactics.PolicyId,
            Acts = [.. V2.Acts.Select((act, i) => act with
            {
                DemandStart = Demand(act.DemandStart),
                DemandEnd = Demand(act.DemandEnd),
                EarlyLoss = act.EarlyLoss * tactics.NormalLoss,
                LateLoss = act.LateLoss * tactics.NormalLoss,
                // 強敵の記録は無いので、通常戦とボスの間とみなす。
                EliteLoss = act.EliteLoss * (tactics.NormalLoss + tactics.BossLoss) / 2,
                BossLoss = act.BossLoss * (i == V2.Acts.Length - 1 ? tactics.FinalBossLoss : tactics.BossLoss),
            })],
        };
    }

    /// <summary>
    /// 較正後。失う HP・求める強さ・HP と関係なく負ける割合を、較正用記録の実測に置き換える。版の番号は較正が持つ。
    /// 戦闘の数が足りず実測の無い所と、途中で得る物の価値・ばらつき・強さの効き方は、土台のまま。
    /// </summary>
    /// <param name="tactics">土台は <see cref="For"/>。null ならセラで、土台は <see cref="V2"/>（/3 から）。</param>
    public static RunCoefficients Calibrated(RunTactics? tactics, RunCalibration calibration, double baseWork)
    {
        var before = tactics is null ? V2 : For(tactics, baseWork);
        return before with
        {
            PolicyId = $"{before.PolicyId[..before.PolicyId.IndexOf('/')]}/{calibration.Version}",
            Acts = [.. before.Acts.Zip(calibration.Acts, (act, measured) =>
            {
                // 求める強さは、入口とボスの行の両方がそろった時だけ置き換える（片方だけだと、層の中で下がることがある）。
                bool demand = measured.WorkStart is not null && measured.WorkEnd is not null;
                return act with
                {
                    DemandStart = demand ? measured.WorkStart!.Value / baseWork : act.DemandStart,
                    DemandEnd = demand ? measured.WorkEnd!.Value / baseWork : act.DemandEnd,
                    EarlyLoss = measured.EarlyLoss ?? act.EarlyLoss,
                    LateLoss = measured.LateLoss ?? act.LateLoss,
                    EliteLoss = measured.EliteLoss ?? act.EliteLoss,
                    BossLoss = measured.BossLoss ?? act.BossLoss,
                    FightRisk = measured.FightRisk ?? 0,
                    EliteRisk = measured.EliteRisk ?? 0,
                    BossRisk = measured.BossRisk ?? 0,
                };
            })],
        };
    }

    public RunActCoefficients Act(int act) => Acts[Math.Clamp(act, 1, Acts.Length) - 1];

    /// <summary>層と行が求める強さ。</summary>
    public double Demand(int act, int row)
    {
        var a = Act(act);
        return a.DemandStart + (a.DemandEnd - a.DemandStart) * Math.Clamp(row, 0, 16) / 16.0;
    }

    /// <summary>1 戦で失う HP の目安（デッキが要求どおりの強さの時。持ち物で減らす分は引いていない）。</summary>
    public double TypicalLoss(int act, TileKind kind, int row) => kind switch
    {
        TileKind.Boss => Act(act).BossLoss,
        TileKind.Elite => Act(act).EliteLoss,
        TileKind.Enemy => row <= 3 ? Act(act).EarlyLoss : Act(act).LateLoss,
        _ => 0,
    };

    /// <summary>その戦闘に勝つ見込み。hp は持ち物で減らせる分も入れた割合、loss は失う HP の平均。</summary>
    public double Win(int act, TileKind kind, double hp, double loss) => Survive(hp, loss) * (1 - kind switch
    {
        TileKind.Boss => Act(act).BossRisk,
        TileKind.Elite => Act(act).EliteRisk,
        TileKind.Enemy => Act(act).FightRisk,
        _ => 0,
    });

    /// <summary>HP の割合 hp で、平均 loss を失う戦いに勝つ見込み（HP と関係なく負ける分は入れない）。</summary>
    public double Survive(double hp, double loss)
    {
        if (hp <= 0) return 0;
        double spread = Math.Max(SpreadFloor, SpreadRate * loss);
        return 1 / (1 + Math.Exp((loss - hp) / spread));
    }
}
