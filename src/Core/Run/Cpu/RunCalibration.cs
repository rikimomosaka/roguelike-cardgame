using System.Collections.Immutable;

namespace RoguelikeCardGame.Core.Run.Cpu;

/// <summary>
/// 1 つの層の実測値。作るのは tools/balance-report/roster-calibration.mjs。
/// null は「戦闘の数が足りないので、較正前（版 /1）の仮の値のまま使う」の印。
/// </summary>
/// <param name="WorkStart">層の入口での、デッキの働きの中央値（強さではなく、働きそのもの）。</param>
/// <param name="WorkEnd">層のボスの行での、デッキの働きの中央値。</param>
/// <param name="EarlyLoss">3 行目までの通常戦で失う HP（素の最大 HP に対する割合）。LateLoss 以下も同じ。</param>
/// <param name="FightRisk">HP の多さと関係なく、通常戦で負ける（決着が付かない分も含む）割合。EliteRisk 以下も同じ。</param>
public sealed record RunActCalibration(
    double? WorkStart = null, double? WorkEnd = null,
    double? EarlyLoss = null, double? LateLoss = null, double? EliteLoss = null, double? BossLoss = null,
    double? FightRisk = null, double? EliteRisk = null, double? BossRisk = null);

/// <summary>キャラ 1 人の較正。査定 JSON の <c>characters.&lt;ID&gt;.calibration</c>。</summary>
/// <param name="Seed">較正用記録の種の基準。<see cref="CalibrationSeed"/> 以外は使わない。</param>
/// <param name="PolicyId">記録を歩いた方針（shion-standard/1 など）。戦術が変わると、デッキの働きの物差しが変わる。</param>
/// <param name="CharacterFingerprint">記録を採った時の、キャラ定義の指紋。</param>
/// <param name="Basis">記録を採った時の、カード・査定・敵の指紋（<see cref="RunValueTable.CalibrationBasis"/>）。</param>
/// <param name="Version">
/// この実測で動かす方針の版（3 なら shion-standard/3）。採り直すたびに上げ、同じ名前の方針が別の係数で動かないようにする。
/// 版の番号が無い JSON は、最初の較正（/2）。
/// </param>
public sealed record RunCalibration(
    int Seed, string? PolicyId, string? CharacterFingerprint, string? Basis, ImmutableArray<RunActCalibration> Acts,
    int Version = 2)
{
    /// <summary>較正用の種の基準。評価用 20270102 と分岐用 777001 の記録は、較正に使わない。</summary>
    public const int CalibrationSeed = 7919;

    /// <summary>計算に使える値か。壊れた JSON で、気付かないまま計測を始めないため。</summary>
    internal bool IsUsable => !Acts.IsDefault && Acts.Length == 3 && Acts.All(act => act is not null
        && InRange(act.WorkStart, 1, 10000) && InRange(act.WorkEnd, 1, 10000)
        && InRange(act.EarlyLoss, 0, 3) && InRange(act.LateLoss, 0, 3)
        && InRange(act.EliteLoss, 0, 3) && InRange(act.BossLoss, 0, 3)
        && InRange(act.FightRisk, 0, 0.95) && InRange(act.EliteRisk, 0, 0.95) && InRange(act.BossRisk, 0, 0.95));

    private static bool InRange(double? value, double low, double high) => value is null || value >= low && value <= high;
}
