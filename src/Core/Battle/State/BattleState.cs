using System.Collections.Immutable;

namespace RoguelikeCardGame.Core.Battle.State;

/// <summary>
/// バトル全体の不変状態。
/// 親 spec §3-1 参照。
/// 10.2.D で SummonHeld / PowerCards を追加。10.2.E で OwnedRelicIds / Potions を追加。
/// </summary>
public sealed record BattleState(
    int Turn,
    BattlePhase Phase,
    BattleOutcome Outcome,
    ImmutableArray<CombatActor> Allies,
    ImmutableArray<CombatActor> Enemies,
    int? TargetAllyIndex,
    int? TargetEnemyIndex,
    int Energy,
    int EnergyMax,                              // 互換名。現在は「ターン開始時の追加量」であり保有上限ではない
    ImmutableArray<BattleCardInstance> DrawPile,
    ImmutableArray<BattleCardInstance> Hand,
    ImmutableArray<BattleCardInstance> DiscardPile,
    ImmutableArray<BattleCardInstance> ExhaustPile,
    ImmutableArray<BattleCardInstance> SummonHeld,    // 10.2.D
    ImmutableArray<BattleCardInstance> PowerCards,    // 10.2.D
    int ComboCount,
    int? LastPlayedOrigCost,
    bool NextCardComboFreePass,
    ImmutableArray<string> OwnedRelicIds,         // ← 10.2.E 追加
    BackpackState Backpack,
    string EncounterId,
    /// <summary>
    /// 現在のコンボ中で Wild が既に発動済みか。
    /// true のあいだ、後続の Wild だけを無効化する。SuperWild は常に有効。
    /// コンボ切断またはターン終了で false にリセット。
    /// </summary>
    bool WildUsedInCurrentCombo = false,
    /// <summary>Phase 10.6.B: cardsDrawnPerTurnBonus modifier 適用済の毎ターンドロー枚数 (battle 開始時 snapshot)。</summary>
    int DrawPerTurn = 5,
    /// <summary>Phase 10.5.M2-Choose: choose 中の保留状態。null=非保留。</summary>
    PendingCardPlay? PendingCardPlay = null)
{
    /// <summary>
    /// Independently controlled card-resource owners in stable turn order.
    /// Empty/default is a supported legacy solo snapshot; use
    /// <see cref="BattleParticipantAccess"/> to read or update it.
    /// </summary>
    public ImmutableArray<BattleParticipantState> Participants { get; init; } =
        ImmutableArray<BattleParticipantState>.Empty;

    /// <summary>
    /// カード制御の敵ごとのカード資源（山札・手札・捨札・エナジー・コンボ）。
    /// 味方の <see cref="Participants"/> とは分離し、Ready 同期・人間コマンド・
    /// root ミラーには参加しない。敵の計画はターン開始処理内で完結する。
    /// </summary>
    public ImmutableArray<BattleParticipantState> EnemyParticipants { get; init; } =
        ImmutableArray<BattleParticipantState>.Empty;

    /// <summary>
    /// 直近のターン開始時に敵が計画したカード使用の記録（行動再生・開発確認用の観測データ）。
    /// ゲームルールには使わない。次の敵計画開始時に置き換わる。各記録の前後 state は
    /// この欄を空にしたスナップショットなので、入れ子は 1 段に留まる。
    /// </summary>
    public ImmutableArray<Engine.CpuCommittedAction> EnemyPlanningActions { get; init; } =
        ImmutableArray<Engine.CpuCommittedAction>.Empty;

    /// <summary>
    /// Monotonic action-stream revision reserved for authoritative command and
    /// replay coordination. Legacy snapshots start at zero.
    /// </summary>
    public ImmutableDictionary<(string Actor, string Key), (int Turn, int Count)> UseHistory { get; init; } =
        ImmutableDictionary<(string, string), (int, int)>.Empty;

    public ImmutableList<Engine.ChargeEvent> ChargeEvents { get; init; } = ImmutableList<Engine.ChargeEvent>.Empty;
    public string? FieldId { get; init; }
    public string? BackgroundId { get; init; }
    public long ActionRevision { get; init; }

    /// <summary>
    /// 人数による敵の補正（%）。戦闘を始めた時のメンバーの数で決まり、戦闘中は変わらない。
    /// 1 人・古い保存は 100（補正なし）。HP は戦闘開始時に掛け、ブロックは敵がブロックを得るたびに掛ける。
    /// </summary>
    public int EnemyHpScalePercent { get; init; } = 100;
    public int EnemyBlockScalePercent { get; init; } = 100;

    /// <summary>
    /// CPU card plays committed by every participant in the current turn.
    /// Unlike the per-participant diagnostic count, this survives removal of a
    /// dead summon so the battle-wide safety cap cannot be bypassed by cleanup.
    /// </summary>
    public int CpuTotalCardPlaysThisTurn { get; init; }

    /// <summary>
    /// この戦闘で、呼んだユニットが倒れたカード（戦闘用のカード ID）。カードはどの山にも戻らず、
    /// 戦闘が終わるとデッキからも消える（BattleEngine.Finalize）。
    /// </summary>
    public ImmutableArray<string> LostSummonCardInstanceIds { get; init; } =
        ImmutableArray<string>.Empty;

    /// <summary>救護は戦闘中に全員で一度だけ。参加者の切り替えやターン更新では戻さない。</summary>
    public bool RescueUsed { get; init; }

    /// <summary>Battle owner character definition used to resolve data-driven skills.</summary>
    public string CharacterId { get; init; } = "default";

    /// <summary>
    /// このターン中に到達した最大コンボ数。
    /// テスト用など、進行途中の状態を直接構築した場合も不整合にならないよう
    /// 初期値は現在の ComboCount とする。
    /// </summary>
    public int MaxComboThisTurn { get; init; } = ComboCount;

    // 参加者の投影・書き戻しをまたいで、所有者と効果ごとに数える。
    public ImmutableDictionary<string, int> RelicUsesThisTurn { get; init; } =
        ImmutableDictionary<string, int>.Empty;

    // 捨札・除外の処理中だけ保持し、同じ効果を解決しながら再び呼ぶ循環を止める。
    internal ImmutableHashSet<(string Actor, string Relic, int Index)> ResolvingRelicEffects { get; init; } =
        ImmutableHashSet<(string, string, int)>.Empty;

    /// <summary>ターンを跨いで保持するキャラクタースキル用ゲージ（0..10）。</summary>
    public int ComboGauge { get; init; }

    /// <summary>このターン中に使用済みの、ターン1回制限を持つキャラクタースキルID。</summary>
    public ImmutableHashSet<string> UsedCharacterSkillIdsThisTurn { get; init; } =
        ImmutableHashSet<string>.Empty;

    /// <summary>Per-skill use counts for the current turn. Missing entries mean zero.</summary>
    public ImmutableDictionary<string, int> CharacterSkillUsesThisTurn { get; init; } =
        ImmutableDictionary<string, int>.Empty;

    /// <summary>Per-trait activation counts for the current turn.</summary>
    public ImmutableDictionary<string, int> CharacterTraitUsesThisTurn { get; init; } =
        ImmutableDictionary<string, int>.Empty;

    /// <summary>Per-card-definition play counts for the current turn.</summary>
    public ImmutableDictionary<string, int> CardUsesThisTurn { get; init; } =
        ImmutableDictionary<string, int>.Empty;

    /// <summary>Per-potion-definition use counts for the current turn.</summary>
    public ImmutableDictionary<string, int> PotionUsesThisTurn { get; init; } =
        ImmutableDictionary<string, int>.Empty;

    /// <summary>
    /// Set when Curse reaches zero after a card play. It survives removal of the
    /// visible Curse status and is reset at the next turn boundary.
    /// </summary>
    public bool CardUseLockedThisTurn { get; init; }

    /// <summary>Compatibility mirror of the primary participant's real-card history.</summary>
    public ImmutableArray<PlayedCardEffectSnapshot> PlayedCardHistoryThisTurn { get; init; } =
        ImmutableArray<PlayedCardEffectSnapshot>.Empty;

    /// <summary>
    /// Compatibility mirror of effect snapshots eligible for Reprise. Unlike
    /// PlayedCardHistoryThisTurn, this history persists across turn boundaries.
    /// </summary>
    public ImmutableArray<PlayedCardEffectSnapshot> RepriseEligibleHistory { get; init; } =
        ImmutableArray<PlayedCardEffectSnapshot>.Empty;

    /// <summary>Compatibility mirror of the primary participant's active combo history.</summary>
    public ImmutableArray<PlayedCardEffectSnapshot> CurrentComboCardHistory { get; init; } =
        ImmutableArray<PlayedCardEffectSnapshot>.Empty;

    /// <summary>Compatibility mirror of the primary participant's latest Finisher record.</summary>
    public ImmutableArray<PlayedCardEffectSnapshot> LastFinisherRecord { get; init; } =
        ImmutableArray<PlayedCardEffectSnapshot>.Empty;

    /// <summary>
    /// このターン、終撃のコンボを残光の記録に保存した（セラの特性）。true の間は、後のアタックで記録を上書きしない
    /// （そのターン中に最後に使った終撃のコンボを再実行する）。ターン終了で false に戻る。
    /// </summary>
    public bool LastFinisherRecordLocked { get; init; }

    /// <summary>Compatibility mirror of armed primary-participant Contingencies.</summary>
    public ImmutableArray<ArmedContingency> ArmedContingencies { get; init; } =
        ImmutableArray<ArmedContingency>.Empty;

    public long NextCardPlaySequence { get; init; }

    /// <summary>Next deterministic sequence for a completed effect resolution.</summary>
    public long NextEffectResolutionSequence { get; init; }

    public long NextContingencyOrdinal { get; init; }

    /// <summary>
    /// Battle-wide deterministic sequence used for cards created by effects.
    /// It is global because card instance ids share one command/replay
    /// namespace across every participant in the battle.
    /// </summary>
    public long NextGeneratedCardOrdinal { get; init; }

    public bool ComboCarryoverPending { get; init; }

    /// <summary>
    /// Actor ids for which Afterglow actually suppressed at least one regular
    /// side-status countdown during the current shared turn boundary. The
    /// marker survives queued-resolution pauses and is cleared by the formal
    /// turn-end status processor.
    /// </summary>
    public ImmutableHashSet<string> AfterglowProtectedActorInstanceIds { get; init; } =
        ImmutableHashSet<string>.Empty;

    /// <summary>
    /// Non-null only while queued turn resolution is waiting for a human
    /// choice raised by Contingency or Afterimage.
    /// </summary>
    public PendingTurnResolution? PendingTurnResolution { get; init; }
}
