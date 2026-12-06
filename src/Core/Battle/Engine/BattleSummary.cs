using System.Collections.Immutable;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// 戦闘終了時に <see cref="BattleEngine.Finalize"/> が返すサマリ。
/// 親 spec §10-2 / 10.2.E spec §6 参照。
/// </summary>
public sealed record BattleSummary(
    int FinalHeroHp,
    RoguelikeCardGame.Core.Battle.State.BattleOutcome Outcome,
    string EncounterId,
    ImmutableArray<string> ConsumedPotionIds)    // 10.2.E
{
    /// <summary>
    /// メンバーごとの結果（スロット順）。<see cref="FinalHeroHp"/> と <see cref="ConsumedPotionIds"/> はホストの値。
    /// </summary>
    public ImmutableArray<BattleMemberResult> Members { get; init; } = ImmutableArray<BattleMemberResult>.Empty;
}

/// <summary>
/// 戦闘終了時の、パーティのメンバー 1 人分の結果。
/// <paramref name="Fell"/> は「勝った戦闘の中で倒れ、HP 1 で戻った」。
/// </summary>
public sealed record BattleMemberResult(
    string MemberId,
    int FinalHp,
    bool Fell,
    ImmutableArray<string> ConsumedPotionIds);
