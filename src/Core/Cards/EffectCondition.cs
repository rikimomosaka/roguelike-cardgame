using System.Collections.Generic;

namespace RoguelikeCardGame.Core.Cards;

/// <summary>
/// 効果の条件（2026-12-08〜）。満たした時だけ、その効果を実行する（JSON の "condition"）。
/// 種類は <see cref="EffectConditions"/>。判定は Battle/Engine/EffectConditionEvaluator。
/// </summary>
/// <param name="Type">条件の種類。</param>
/// <param name="Value">数（枚数・%・何枚目）。数を使う条件で必須。</param>
/// <param name="Name">状態異常の ID。状態異常を見る条件で必須。</param>
public sealed record EffectCondition(string Type, int? Value = null, string? Name = null);

/// <summary>効果の条件の種類と、カードの文での書き方。</summary>
public static class EffectConditions
{
    /// <summary>今の対象（敵）が状態異常 Name を持つ。</summary>
    public const string TargetHasStatus = "targetHasStatus";
    /// <summary>自身が状態異常 Name を持つ。</summary>
    public const string SelfHasStatus = "selfHasStatus";
    /// <summary>今の対象の HP が最大の Value % 以下。</summary>
    public const string TargetHpAtMost = "targetHpAtMost";
    /// <summary>自身の HP が最大の Value % 以下。</summary>
    public const string SelfHpAtMost = "selfHpAtMost";
    /// <summary>ほかの手札（使っているこのカードを除く）が Value 枚以下。</summary>
    public const string HandAtMost = "handAtMost";
    /// <summary>ほかの手札が Value 枚以上。</summary>
    public const string SelfBlockAtLeast = "selfBlockAtLeast";
    public const string HandAtLeast = "handAtLeast";
    /// <summary>除外が Value 枚以上。</summary>
    public const string ExileAtLeast = "exileAtLeast";
    /// <summary>捨札が Value 枚以上。</summary>
    public const string DiscardAtLeast = "discardAtLeast";
    /// <summary>このターンに使ったカード（このカードを含む）が Value 枚以上 = このターン Value 枚目以降。</summary>
    public const string CardsPlayedAtLeast = "cardsPlayedAtLeast";
    /// <summary>このターンに使ったカード（このカードを含む）が Value 枚以下 = このターン Value 枚目まで。</summary>
    public const string CardsPlayedAtMost = "cardsPlayedAtMost";
    /// <summary>現在コンボが Value 以下（0 = 「現在コンボが 0」）。2026-12-09〜。</summary>
    public const string ComboAtMost = "comboAtMost";
    /// <summary>現在コンボが Value 以上。2026-12-09〜。</summary>
    public const string ComboAtLeast = "comboAtLeast";

    /// <summary>状態異常の ID（Name）を使う条件。</summary>
    public static readonly IReadOnlyList<string> StatusTypes = new[] { TargetHasStatus, SelfHasStatus };

    /// <summary>数（Value）を使う条件。</summary>
    public static readonly IReadOnlyList<string> ValueTypes = new[]
    {
        TargetHpAtMost, SelfHpAtMost, HandAtMost, HandAtLeast, SelfBlockAtLeast,
        ExileAtLeast, DiscardAtLeast, CardsPlayedAtLeast, CardsPlayedAtMost,
        ComboAtMost, ComboAtLeast, "energyAtLeast", "chargeAtLeast", "gaugeAtLeast", "targetCrackAtLeast",
    };

    public static bool IsStatusType(string type) => Contains(StatusTypes, type);
    public static bool IsValueType(string type) => Contains(ValueTypes, type);
    public static bool IsKnown(string type) => IsStatusType(type) || IsValueType(type);

    /// <summary>% で書く条件（1〜100）。</summary>
    public static bool IsPercent(string type) => type is TargetHpAtMost or SelfHpAtMost;

    /// <summary>手札の枚数を見る条件（0 枚以下 = 「ほかの手札が無い」を書ける）。</summary>
    public static bool AllowsZero(string type) => type is HandAtMost or ComboAtMost;

    /// <summary>条件の書き間違い。問題が無ければ null。</summary>
    public static string? Validate(EffectCondition condition)
    {
        if (!IsKnown(condition.Type))
            return $"condition type '{condition.Type}' is not supported.";
        if (IsStatusType(condition.Type))
            return string.IsNullOrWhiteSpace(condition.Name)
                ? $"condition '{condition.Type}' requires name (status id)."
                : null;
        if (condition.Value is not int value)
            return $"condition '{condition.Type}' requires value.";
        int min = AllowsZero(condition.Type) ? 0 : 1;
        if (value < min)
            return $"condition '{condition.Type}' value must be {min} or more, got {value}.";
        if (IsPercent(condition.Type) && value > 100)
            return $"condition '{condition.Type}' value is a percent (1-100), got {value}.";
        return null;
    }

    /// <summary>カードの文の先頭に付ける「〜なら、」。数は [N:] 、状態異常は [S:] のマーカーで出す。</summary>
    public static string Describe(EffectCondition condition)
    {
        int value = condition.Value ?? 0;
        return condition.Type switch
        {
            TargetHasStatus => $"対象が[S:{condition.Name}]を持つなら、",
            SelfHasStatus => $"自身が[S:{condition.Name}]を持つなら、",
            TargetHpAtMost => $"対象のHPが[N:{value}]%以下なら、",
            SelfHpAtMost => $"自身のHPが[N:{value}]%以下なら、",
            HandAtMost => value <= 0 ? "ほかの手札が無いなら、" : $"ほかの手札が[N:{value}]枚以下なら、",
            "targetCrackAtLeast" => $"対象の[S:crack]が{value}以上なら、",
            "energyAtLeast" => $"自身のエナジーが{value}以上なら、",
            "chargeAtLeast" => $"自身の帯電が{value}以上なら、",
            "gaugeAtLeast" => $"自身のゲージが{value}以上なら、",
            SelfBlockAtLeast => $"自身のブロックが[N:{value}]以上なら、",
            HandAtLeast => $"ほかの手札が[N:{value}]枚以上なら、",
            ExileAtLeast => $"除外が[N:{value}]枚以上なら、",
            DiscardAtLeast => $"捨札が[N:{value}]枚以上なら、",
            CardsPlayedAtLeast => $"このターン[N:{value}]枚目以降なら、",
            CardsPlayedAtMost => value <= 1 ? $"このターン[N:{value}]枚目なら、" : $"このターン[N:{value}]枚目までなら、",
            ComboAtMost => value <= 0 ? "現在コンボが[N:0]なら、" : $"現在コンボが[N:{value}]以下なら、",
            ComboAtLeast => $"現在コンボが[N:{value}]以上なら、",
            _ => "",
        };
    }

    private static bool Contains(IReadOnlyList<string> list, string value)
    {
        foreach (var item in list)
            if (item == value) return true;
        return false;
    }
}
