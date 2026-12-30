using System.Collections.Generic;
using RoguelikeCardGame.Core.Battle.Projection;

namespace RoguelikeCardGame.Server.Dtos;

public sealed record BattleStateDto(
    int Turn,
    string Phase,
    string Outcome,
    IReadOnlyList<CombatActorDto> Allies,
    IReadOnlyList<CombatActorDto> Enemies,
    int? TargetAllyIndex,
    int? TargetEnemyIndex,
    int Energy,
    int EnergyPerTurn, // ターン開始時の追加量。保有上限ではない
    IReadOnlyList<BattleCardInstanceDto> DrawPile,
    IReadOnlyList<BattleCardInstanceDto> Hand,
    IReadOnlyList<BattleCardInstanceDto> DiscardPile,
    IReadOnlyList<BattleCardInstanceDto> ExhaustPile,
    IReadOnlyList<BattleCardInstanceDto> SummonHeld,
    IReadOnlyList<BattleCardInstanceDto> PowerCards,
    int ComboCount,
    int MaxComboThisTurn,
    int ComboGauge,
    IReadOnlyList<string> UsedCharacterSkillIdsThisTurn,
    IReadOnlyDictionary<string, int> CharacterSkillUsesThisTurn,
    int? LastPlayedOrigCost,
    bool NextCardComboFreePass,
    IReadOnlyList<string> OwnedRelicIds,
    BattleBackpackDto Backpack,
    IReadOnlyDictionary<string, int> PotionUsesThisTurn,
    string EncounterId,
    PendingCardPlayDto? PendingCardPlay = null,
    bool CharacterSkillsRestricted = false,
    long ActionRevision = 0,
    IReadOnlyList<BattleParticipantDto>? Participants = null,
    FinisherRecordDto? FinisherRecord = null,
    bool ComboCarryoverPending = false,
    IReadOnlyList<EnemyParticipantSummaryDto>? EnemyParticipants = null,
    /// <summary>主参加者がこのターンに使用したカード（使用順）。プレイ履歴表示用。</summary>
    IReadOnlyList<FinisherRecordCardDto>? PlayHistoryThisTurn = null,
    IReadOnlyDictionary<string, string>? SkillRestrictions = null,
    BattleOutlookDto? Outlook = null,
    string? FieldId = null, string? FieldDescription = null, string? BackgroundId = null,
    string? NextLightSide = null, IReadOnlyList<string>? NextLightTargets = null,
    IReadOnlyList<RoguelikeCardGame.Core.Battle.Engine.ChargeEvent>? ChargeEvents = null);

public sealed record BattleOutlookDto(
    IReadOnlyList<AllyOutlookDto> Allies, IReadOnlyList<EnemyOutlookDto> Enemies);

public sealed record AllyOutlookDto(
    string InstanceId, int IncomingTotal, int IncomingRandomTotal, IReadOnlyList<int> Hits,
    int HpLossAfterBlock, int? JustGuardShortfall, bool HasUncertain);

public sealed record EnemyOutlookDto(
    string InstanceId, bool KillableByReserved, int? AttackTotal, int? AttackBaseTotal, int ReservedHpLoss)
{
    // 共用の再生記録用。通信には閲覧者の値だけを出す。
    internal IReadOnlyDictionary<string, ReservedAttack>? ByMember { get; init; }
}

/// <summary>
/// カード制御の敵のカード資源の概要（行動再生の入口・開発確認用）。
/// 手札の中身は公開しない（枚数のみ）。
/// </summary>
public sealed record EnemyParticipantSummaryDto(
    string ParticipantId,
    string ActorInstanceId,
    int Energy,
    int HandCount,
    int DrawPileCount,
    int DiscardPileCount,
    int ExhaustPileCount,
    /// <summary>ターン開始時に回復するエナジーの規定値。</summary>
    int EnergyPerTurn = 0,
    /// <summary>ターン開始時のドロー枚数。</summary>
    int DrawPerTurn = 0);
