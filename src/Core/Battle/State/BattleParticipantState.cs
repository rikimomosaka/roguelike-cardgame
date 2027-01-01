using System.Collections.Immutable;

namespace RoguelikeCardGame.Core.Battle.State;

/// <summary>
/// Card-play state owned by one independently controlled combat actor.
/// Combat statistics and statuses remain on <see cref="CombatActor"/>; this
/// record owns zones, resources, combo tracking, choices, and turn readiness.
/// </summary>
public sealed record BattleParticipantState(
    string ParticipantId,
    string ActorInstanceId,
    BattleParticipantControllerKind ControllerKind,
    int? OwnerPlayerSlot,
    string CharacterId,
    int? TargetAllyIndex,
    int? TargetEnemyIndex,
    int Energy,
    int EnergyPerTurn,
    int DrawPerTurn,
    ImmutableArray<BattleCardInstance> DrawPile,
    ImmutableArray<BattleCardInstance> Hand,
    ImmutableArray<BattleCardInstance> DiscardPile,
    ImmutableArray<BattleCardInstance> ExhaustPile,
    ImmutableArray<BattleCardInstance> SummonHeld,
    ImmutableArray<BattleCardInstance> PowerCards,
    int ComboCount,
    int MaxComboThisTurn,
    int ComboGauge,
    int? LastPlayedOrigCost,
    bool NextCardComboFreePass,
    bool WildUsedInCurrentCombo,
    ImmutableHashSet<string> UsedCharacterSkillIdsThisTurn,
    ImmutableDictionary<string, int> CharacterSkillUsesThisTurn,
    ImmutableDictionary<string, int> CardUsesThisTurn,
    bool CardUseLockedThisTurn,
    ImmutableArray<string> OwnedRelicIds,
    BackpackState Backpack,
    ImmutableDictionary<string, int> PotionUsesThisTurn,
    PendingCardPlay? PendingCardPlay,
    bool IsReady)
{
    /// <summary>
    /// この主人公の持ち主が人間か（戦闘開始時に、メンバーが居る = true、不在で CPU が代わっている = false）。
    /// 敗北は「持ち主が人間の主人公が 1 人も生きていない」で決まる。自分のキャラを CPU に任せても true のまま。
    /// 召喚と、この項目が無い古い保存は false。
    /// </summary>
    public bool HumanOwned { get; init; }

    // 戦闘開始時に本人の図鑑から確定。抽選前にほかの参加者へ一覧を渡さない。
    public ImmutableArray<string> AlchemyPool { get; init; } = [];

    /// <summary>
    /// 手動／CPU の切り替えの予約。次のターンの開始で <see cref="ControllerKind"/> に移す（確定済みの行動は巻き戻さない）。
    /// </summary>
    public BattleParticipantControllerKind? PendingControllerKind { get; init; }

    /// <summary>
    /// CPU card plays already committed in the current turn.  This is stored
    /// on the participant rather than in a coordinator invocation so the
    /// safety cap cannot be bypassed by repeatedly reopening CPU planning.
    /// Human participants leave this value at zero.
    /// </summary>
    public int CpuCardPlaysThisTurn { get; init; }

    /// <summary>
    /// このターンに CPU の探索が作ったノードの数（2026-12-13〜）。計画し直すたびに足していき、
    /// 上限（<see cref="RoguelikeCardGame.Core.Battle.Engine.CpuSearchLimits.MaxNodesPerTurn"/>）に達したら、
    /// このターンの残りは貪欲法で決める。呼び出しをまたいで数えるので、計画のやり直しを重ねても上限を超えない。
    /// </summary>
    public int CpuSearchNodesThisTurn { get; init; }

    /// <summary>合法手の追加で再び計画しても、全員の計画後の見直しは各ターンに一度だけ。</summary>
    public bool CpuReviewedThisTurn { get; init; }

    /// <summary>
    /// Legal actions that existed when this CPU most recently became Ready.
    /// External changes reopen it only when they add a new key, so a CPU that
    /// stopped on a repeated state cannot be restarted by an unrelated command.
    /// </summary>
    public ImmutableHashSet<string> CpuLegalActionKeysWhenReadied { get; init; } =
        ImmutableHashSet<string>.Empty;

    /// <summary>Per-trait activation counts for the current turn.</summary>
    public ImmutableDictionary<string, int> CharacterTraitUsesThisTurn { get; init; } =
        ImmutableDictionary<string, int>.Empty;

    /// <summary>Real cards played by this participant during the current turn.</summary>
    public ImmutableArray<PlayedCardEffectSnapshot> PlayedCardHistoryThisTurn { get; init; } =
        ImmutableArray<PlayedCardEffectSnapshot>.Empty;

    /// <summary>
    /// Effect resolutions eligible for Reprise. This is battle-persistent and
    /// therefore is not cleared at an ordinary turn boundary.
    /// </summary>
    public ImmutableArray<PlayedCardEffectSnapshot> RepriseEligibleHistory { get; init; } =
        ImmutableArray<PlayedCardEffectSnapshot>.Empty;

    /// <summary>Real cards in the currently connected combo, in play order.</summary>
    public ImmutableArray<PlayedCardEffectSnapshot> CurrentComboCardHistory { get; init; } =
        ImmutableArray<PlayedCardEffectSnapshot>.Empty;

    /// <summary>
    /// Attack-card snapshots replayed by Afterimage (残光): the last resolved
    /// Attack card this turn, or every Attack card of the combo saved by the
    /// most recent Finisher (終撃).
    /// </summary>
    public ImmutableArray<PlayedCardEffectSnapshot> LastFinisherRecord { get; init; } =
        ImmutableArray<PlayedCardEffectSnapshot>.Empty;

    /// <summary>
    /// このターン、終撃のコンボを残光の記録に保存した（セラの特性）。true の間は、後のアタックで記録を上書きしない
    /// （そのターン中に最後に使った終撃のコンボを再実行する）。ターン終了で false に戻る。
    /// </summary>
    public bool LastFinisherRecordLocked { get; init; }

    /// <summary>Contingency cards currently armed in the exhaust pile.</summary>
    public ImmutableArray<ArmedContingency> ArmedContingencies { get; init; } =
        ImmutableArray<ArmedContingency>.Empty;

    public long NextCardPlaySequence { get; init; }

    public long NextEffectResolutionSequence { get; init; }

    public long NextContingencyOrdinal { get; init; }

    /// <summary>
    /// Set at turn end when Combo Carryover preserved the active combo.  Turn
    /// start consumes this marker so arbitrary stale combo fields are not
    /// mistaken for a legitimate carryover.
    /// </summary>
    public bool ComboCarryoverPending { get; init; }
}
