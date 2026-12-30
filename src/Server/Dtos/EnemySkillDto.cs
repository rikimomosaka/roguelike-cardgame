using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Projection;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Server.Dtos;

public sealed record EnemySkillDto(
    string Name, string Description, string TriggerKind, string TriggerText,
    int? GaugeCost, int? PeriodTurns, int? FirstTurn,
    IReadOnlyList<EnemySkillEffectDto> Effects,
    bool? Planned, bool? Ready, long? NextTurn, long? TurnsRemaining, string? UnavailableReason)
{
    internal static EnemySkillDto? From(EnemySkillDefinition? skill, CardActorContext context,
        EnemySkillProjection? battle = null) => skill is null ? null : new(
            skill.Name, CharacterAbilityTextFormatter.FormatEnemySkill(skill, context),
            skill.GaugeCost.HasValue ? "gauge" : "turnCycle", skill.TriggerText,
            skill.GaugeCost, skill.Limit?.EveryTurns, skill.Limit?.FirstTurn,
            skill.Effects.Select(e => new EnemySkillEffectDto(
                e.Action, e.Scope.ToString().ToLowerInvariant(), e.Side?.ToString().ToLowerInvariant(),
                e.Amount, e.AmountSource, e.AmountScalePercent,
                e.Action is "buff" or "debuff" ? e.EffectiveStatusChanges() : [], e.Repeat, e.Discharge, e.DrainAll, e.Aim)).ToArray(),
            battle?.Planned, battle?.Ready, battle?.NextTurn, battle?.TurnsRemaining, battle?.UnavailableReason);
}

/// <summary>1効果につき1件の定義値。実行時の補正込みの合計は従来どおり IntentDto。</summary>
public sealed record EnemySkillEffectDto(
    string Action, string Scope, string? Side, int Amount, string? AmountSource,
    int? AmountScalePercent, IReadOnlyList<StatusChange> StatusChanges,
    int Repeat, int Discharge, bool DrainAll, string? Aim);
