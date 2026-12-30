using System.Collections.Generic;

namespace RoguelikeCardGame.Server.Dtos;

public sealed record CombatActorDto(
    string InstanceId,
    string DefinitionId,
    string Side,
    int SlotIndex,
    int CurrentHp,
    int MaxHp,
    int BlockDisplay,
    int AttackSingleDisplay,
    int AttackRandomDisplay,
    int AttackAllDisplay,
    IReadOnlyDictionary<string, int> Statuses,
    string? CurrentMoveId,
    int? RemainingLifetimeTurns,
    string? AssociatedSummonHeldInstanceId,
    IntentDto? Intent,
    IReadOnlyList<string>? StatusOrder = null,
    int BlockAddCount = 0,
    int? BlockRawSum = null,
    /// <summary>位相: "none" | "calm"（静）| "motion"（動）。</summary>
    string Phase = "none",
    /// <summary>基礎攻撃力（攻撃力参照カードの基準値。攻勢は含まない）。</summary>
    int AttackPower = 0,
    /// <summary>基礎守備力（守備力参照カードの基準値。守勢は含まない）。</summary>
    int DefensePower = 0,
    /// <summary>位相の倍率を入れないブロック量（BlockDisplay は倍率を入れた、実際に防ぐ量）。</summary>
    int BlockBase = 0,
    /// <summary>確定したブロック（攻撃を受けた後の残り・持ち越し。守勢も位相の倍率も掛からない）。</summary>
    int BlockFixed = 0,
    int NextAttackBlockLimit = 0,
    int BlockReserve = 0,
    bool PreserveBlockThisTurn = false)
{
    /// <summary>パーティ内で威力が異なる時だけ。通信なしで操作する主人公を切り替えるための予告。</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyDictionary<string, IntentDto>? IntentByMember { get; init; }
    public IReadOnlyList<RoguelikeCardGame.Core.Battle.Projection.StatusForecast> StatusForecasts { get; init; } = [];
    public bool UsesCharge { get; init; }
    public string? AllyDifference { get; init; }
    public int Charge { get; init; }
    public int InscribedThisTurn { get; init; }
    public int? Gauge { get; init; }
    public int? GaugeMax { get; init; }
    public EnemySkillDto? TacticalSkill { get; init; }
    public EnemySkillDto? UltimateSkill { get; init; }
}
