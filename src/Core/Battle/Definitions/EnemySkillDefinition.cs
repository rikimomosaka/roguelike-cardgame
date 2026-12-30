using System.Collections.Generic;
using System.Linq;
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
    public UseLimit? UseLimit { get; init; }
    public EffectCondition? UseCondition { get; init; }
    /// <summary>指定ターン以降に周期が来る最初のターン。戦闘の絶対ターンで数える。</summary>
    public UseLimit? Limit => UseLimit ?? (PeriodTurns is int n ? new UseLimit(n, FirstTurn ?? n) : null);
    public string TriggerText => string.Join("\n", new[]
        {
            GaugeCost is int cost ? $"ゲージ{cost}で使用" : "",
            Cards.UseLimit.Prefix(Limit, UseCondition).TrimEnd(),
        }.Where(text => text.Length > 0));

    internal string? ValidationError()
    {
        if (string.IsNullOrWhiteSpace(Name)) return "name must not be empty.";
        if (UseLimit == null ? GaugeCost.HasValue == PeriodTurns.HasValue : PeriodTurns.HasValue)
            return "specify exactly one of gaugeCost and periodTurns.";
        if (GaugeCost is < 1 or > BattleEngine.MaxComboGauge)
            return $"gaugeCost must be between 1 and {BattleEngine.MaxComboGauge}.";
        if (PeriodTurns is < 1 || FirstTurn is < 1 || (FirstTurn.HasValue && !PeriodTurns.HasValue))
            return "periodTurns and firstTurn must be positive and firstTurn requires periodTurns.";
        if (Effects.Count > 0 && Effects.All(e => e.Discharge > 0)) return "放電以外の効果が必要です。";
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
