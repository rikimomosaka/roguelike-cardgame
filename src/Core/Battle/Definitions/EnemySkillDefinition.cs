using System.Collections.Generic;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Cards;

namespace RoguelikeCardGame.Core.Battle.Definitions;

/// <summary>敵として計画する時だけ使う戦技・奥義。ゲージと周期は排他。</summary>
public sealed record EnemySkillDefinition(
    string Name,
    IReadOnlyList<CardEffect> Effects,
    int? GaugeCost = null,
    int? PeriodTurns = null,
    int? FirstTurn = null)
{
    public string TriggerText => GaugeCost is int cost
        ? $"ゲージ{cost}で使用"
        : FirstTurn is int first && first != PeriodTurns
            ? $"{first}ターン目から{PeriodTurns}ターンごとに使用"
            : $"{PeriodTurns}ターンごとに使用";

    internal string? ValidationError()
    {
        if (string.IsNullOrWhiteSpace(Name)) return "name must not be empty.";
        if (GaugeCost.HasValue == PeriodTurns.HasValue)
            return "specify exactly one of gaugeCost and periodTurns.";
        if (GaugeCost is < 1 or > BattleEngine.MaxComboGauge)
            return $"gaugeCost must be between 1 and {BattleEngine.MaxComboGauge}.";
        if (PeriodTurns is < 1 || FirstTurn is < 1 || (FirstTurn.HasValue && !PeriodTurns.HasValue))
            return "periodTurns and firstTurn must be positive and firstTurn requires periodTurns.";
        if (Effects.Count == 0) return "effects must not be empty.";
        foreach (var effect in Effects)
        {
            if (effect.Select == "choose" || effect.Action == "summon" || effect.Trigger != null
                || !EnemyCardPlanner.IsDeferredBattlefieldEffect(effect))
                return $"'{effect.Action}' must be a reservable battlefield effect without selection, summon or trigger.";
        }
        return null;
    }
}
