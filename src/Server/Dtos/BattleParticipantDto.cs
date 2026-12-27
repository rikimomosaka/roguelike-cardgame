namespace RoguelikeCardGame.Server.Dtos;

/// <summary>
/// One independently controlled ally's card resources. Shared combat actors
/// remain on <see cref="BattleStateDto.Allies"/>; this projection owns the
/// participant-specific zones, combo state, targets and Ready state.
/// </summary>
public sealed record BattleParticipantDto(
    string ParticipantId,
    string ActorInstanceId,
    string ControllerKind,
    int? OwnerPlayerSlot,
    string CharacterId,
    int? TargetAllyIndex,
    int? TargetEnemyIndex,
    int Energy,
    int EnergyPerTurn,
    int DrawPerTurn,
    IReadOnlyList<BattleCardInstanceDto> DrawPile,
    IReadOnlyList<BattleCardInstanceDto> Hand,
    IReadOnlyList<BattleCardInstanceDto> DiscardPile,
    IReadOnlyList<BattleCardInstanceDto> ExhaustPile,
    IReadOnlyList<BattleCardInstanceDto> SummonHeld,
    IReadOnlyList<BattleCardInstanceDto> PowerCards,
    int ComboCount,
    int MaxComboThisTurn,
    int ComboGauge,
    int? LastPlayedOrigCost,
    bool NextCardComboFreePass,
    bool WildUsedInCurrentCombo,
    IReadOnlyList<string> UsedCharacterSkillIdsThisTurn,
    IReadOnlyDictionary<string, int> CharacterSkillUsesThisTurn,
    IReadOnlyDictionary<string, int> CardUsesThisTurn,
    bool CardUseLockedThisTurn,
    IReadOnlyList<string> OwnedRelicIds,
    BattleBackpackDto Backpack,
    IReadOnlyDictionary<string, int> PotionUsesThisTurn,
    PendingCardPlayDto? PendingCardPlay,
    bool CharacterSkillsRestricted,
    int CpuCardPlaysThisTurn,
    bool IsReady,
    FinisherRecordDto? FinisherRecord = null,
    bool ComboCarryoverPending = false,
    /// <summary>この参加者がこのターンに使用したカード（使用順）。プレイ履歴表示用。</summary>
    IReadOnlyList<FinisherRecordCardDto>? PlayHistoryThisTurn = null,
    /// <summary>この主人公の持ち主が人間か（CPU に任せていても true。不在のメンバーと召喚は false）。</summary>
    bool HumanOwned = false,
    /// <summary>手動／CPU の切り替えの予約（"Human" / "Cpu"）。次のターンの開始で ControllerKind に移る。</summary>
    string? PendingControllerKind = null,
    IReadOnlyDictionary<string, string>? SkillRestrictions = null,
    string? GuardTargetInstanceId = null);
