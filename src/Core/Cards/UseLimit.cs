using System.Text.Json;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;

namespace RoguelikeCardGame.Core.Cards;

// 絶対ターンで比較するので、ダウン中や使わないターンに更新処理は不要。
public sealed record UseLimit(int EveryTurns = 1, int FirstTurn = 1, int Uses = 1)
{
    public static UseLimit? Read(JsonElement spec)
    {
        if (!spec.TryGetProperty("useLimit", out var el)) return null;
        var rule = el.Deserialize<UseLimit>(JsonSerializerOptions.Web);
        if (rule is null || rule.FirstTurn < 1 || rule.EveryTurns < 1 || rule.Uses < 1
            || rule.EveryTurns > 1 && rule.Uses != 1)
            throw new JsonException("useLimit requires positive values and one use for multi-turn limits");
        return rule;
    }

    public string Text(bool passive = false) =>
        (EveryTurns == 1 ? $"ターン中{Uses}度" : $"{EveryTurns}ターンに1度")
        + (passive ? "だけ発動する。" : "だけ使用可能。")
        + (FirstTurn > 1 ? $"初回は{FirstTurn}ターン目。" : "");

    public int Remaining(BattleState state, CombatActor actor, string key)
    {
        if (!state.UseHistory.TryGetValue((actor.InstanceId, key), out var last))
            return Math.Max(0, FirstTurn - 1 - (state.Turn - actor.EnteredTurn));
        if (last.Count < Uses && last.Turn == state.Turn) return 0;
        return Math.Max(0, EveryTurns - (state.Turn - last.Turn));
    }

    public BattleState Spend(BattleState state, CombatActor actor, string key)
    {
        var id = (actor.InstanceId, key);
        int count = state.UseHistory.TryGetValue(id, out var last) && last.Turn == state.Turn ? last.Count : 0;
        return state with { UseHistory = state.UseHistory.SetItem(id, (state.Turn, count + 1)) };
    }

    public static EffectCondition? Condition(JsonElement spec)
    {
        if (!spec.TryGetProperty("useCondition", out var el)) return null;
        var c = el.Deserialize<EffectCondition>(JsonSerializerOptions.Web) ?? throw new JsonException("useCondition");
        if (c.Type == "selfPhase" && c.Name is "motion" or "calm" or "none") return c;
        if (EffectConditions.Validate(c) is { } error) throw new JsonException(error);
        return c;
    }

    public static string Prefix(UseLimit? limit, EffectCondition? c) =>
        (limit == null ? "" : limit.Text() + "\n") + (c == null ? "" : "条件：" + Description(c) + "。\n");

    private static string Description(EffectCondition c) => c.Type == "selfPhase"
        ? "自身の位相が" + (c.Name switch { "motion" => "動", "calm" => "静", _ => "なし" })
        : EffectConditions.Describe(c).Replace("なら、", "");

    public static string? Reason(BattleState state, CombatActor actor, string key, UseLimit? limit,
        EffectCondition? c, string? cardId = null)
    {
        if (limit?.Remaining(state, actor, key) is > 0 and int turns) return $"あと{turns}ターン";
        if (c == null) return null;
        if (c.Type == "selfPhase" ? PhaseRules.Name(actor.Phase) == c.Name
            : EffectConditionEvaluator.IsMet(state, actor, new CardEffect("noop", EffectScope.Self, null, 0) { Condition = c }, cardId))
            return null;
        return c.Type switch
        {
            "energyAtLeast" => $"エナジーがあと{c.Value - state.Energy}足りない",
            "chargeAtLeast" => $"帯電があと{c.Value - actor.Charge}足りない",
            "gaugeAtLeast" => $"ゲージがあと{c.Value - state.ComboGauge}足りない",
            _ => "条件未達：" + Description(c),
        };
    }
}
