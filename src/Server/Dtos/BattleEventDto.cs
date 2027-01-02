namespace RoguelikeCardGame.Server.Dtos;

public sealed record BattleEventDto(
    string Kind,
    int Order,
    string? CasterInstanceId,
    string? TargetInstanceId,
    int? Amount,
    string? CardId,
    string? Note,
    int? BlockedAmount,
    int? HitIndex,
    string? DamageType,
    CombatSourceDto? Source,
    IReadOnlyList<DamageCauseFrameDto> CauseChain,
    int? ActualHpLoss,
    int? Overkill,
    bool? HitLanded,
    BattleReplayCardDto? Card = null,
    int? ComboCountAfter = null,
    BattlePileSnapshotDto? Piles = null,
    string? ClassTraitNotice = null,
    BlockImpactDto? BlockImpact = null,
    string? SkillName = null,
    string? SkillCasterKind = null);

public sealed record BlockImpactDto(string? Kind, int Damage, int Block, int Consumed);

/// <summary>
/// その記録の直後の手札・山札・捨札・除外（OwnerInstanceId のキャラ）。
/// ターン終了後の再生で、途中の手札の動き（残光のドローや手札整理など）を見せるために使う。
/// </summary>
public sealed record BattlePileSnapshotDto(
    string OwnerInstanceId,
    IReadOnlyList<BattleCardInstanceDto> Hand,
    IReadOnlyList<BattleCardInstanceDto> DrawPile,
    IReadOnlyList<BattleCardInstanceDto> DiscardPile,
    IReadOnlyList<BattleCardInstanceDto> ExhaustPile);

public sealed record CombatSourceDto(
    string Kind,
    int? OwnerSlot,
    string? OwnerInstanceId,
    string? ActorInstanceId,
    string? DefinitionId,
    string? InstanceId,
    string? MoveId,
    int? EffectIndex,
    string? Scope);

public sealed record DamageCauseFrameDto(
    int Depth,
    string DamageType,
    CombatSourceDto Source,
    int? HitIndex,
    string Cause);
