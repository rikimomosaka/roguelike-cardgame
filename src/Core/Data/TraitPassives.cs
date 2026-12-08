using System;
using System.Collections.Generic;
using RoguelikeCardGame.Core.Cards;

namespace RoguelikeCardGame.Core.Data;

/// <summary>
/// 特性の常時の効果（キャラクター定義の <c>trait.passives</c>、2026-12-09〜）。
/// カードと同じ効果のデータで書く。発動する瞬間は無く、条件（<see cref="CardEffect.Condition"/>）を満たしている間ずっと効く。
/// 使える action はここに並べたものだけ（エンジンが「常時」として計算できるもの）。増やす時は、ここと計算する側（コストなら BattleCardCostCalculator）に足す。
/// </summary>
public static class TraitPassives
{
    /// <summary>手札のカードのコストを Amount だけ増減する（負は軽減）。CardTypeFilter があればその種類のカードだけ。</summary>
    public const string ModifyCardCost = "modifyCardCost";

    /// <summary>常時の効果として書ける action。</summary>
    public static readonly IReadOnlyList<string> SupportedActions = new[] { ModifyCardCost };

    /// <summary>書き間違い。問題が無ければ null。</summary>
    public static string? Validate(CardEffect effect)
    {
        if (!Contains(SupportedActions, effect.Action))
            return $"passive action '{effect.Action}' is not supported (supported: {string.Join(", ", SupportedActions)}).";
        if (effect.Amount == 0)
            return $"passive '{effect.Action}' amount must not be 0.";
        if (!string.IsNullOrEmpty(effect.CardTypeFilter) && ParseCardType(effect.CardTypeFilter) is null)
            return $"passive '{effect.Action}' cardTypeFilter '{effect.CardTypeFilter}' is not a card type.";
        if (!string.IsNullOrEmpty(effect.Trigger))
            return $"passive '{effect.Action}' must not have a trigger (passives are always on).";
        return null;
    }

    /// <summary>
    /// 手札のこの種類のカードに今かかる、コストの増減の合計（負は軽減）。
    /// </summary>
    /// <param name="conditionMet">効果の条件を今満たしているか（条件なしは true を返すこと）。</param>
    public static long HandCostDelta(
        IReadOnlyList<CardEffect>? passives, CardType cardType, Func<CardEffect, bool> conditionMet)
    {
        if (passives is null) return 0;
        long delta = 0;
        for (int i = 0; i < passives.Count; i++)
        {
            var effect = passives[i];
            if (effect.Action != ModifyCardCost) continue;
            if (!string.IsNullOrEmpty(effect.CardTypeFilter) && ParseCardType(effect.CardTypeFilter) != cardType)
                continue;
            if (!conditionMet(effect)) continue;
            delta += effect.Amount;
        }
        return delta;
    }

    /// <summary>常時の効果の文（例: 「現在コンボが[N:0]なら、手札のカードのコスト-[N:1]。」）。</summary>
    public static string Describe(CardEffect effect)
    {
        string condition = effect.Condition is { } c ? EffectConditions.Describe(c) : "";
        string body = effect.Action switch
        {
            ModifyCardCost => DescribeHandCost(effect),
            _ => effect.Action,
        };
        return $"{condition}{body}。";
    }

    private static string DescribeHandCost(CardEffect effect)
    {
        string kind = ParseCardType(effect.CardTypeFilter) is { } type ? CardTypeJp(type) + "カード" : "カード";
        string sign = effect.Amount < 0 ? "-" : "+";
        return $"手札の{kind}のコスト{sign}[N:{Math.Abs((long)effect.Amount)}]";
    }

    private static CardType? ParseCardType(string? value) =>
        !string.IsNullOrEmpty(value) && Enum.TryParse<CardType>(value, ignoreCase: true, out var type)
            && Enum.IsDefined(type)
            ? type
            : null;

    private static string CardTypeJp(CardType type) => type switch
    {
        CardType.Attack => "アタック",
        CardType.Skill => "スキル",
        CardType.Power => "アーツ",
        CardType.Curse => "カース",
        _ => type.ToString(),
    };

    private static bool Contains(IReadOnlyList<string> list, string value)
    {
        foreach (var item in list)
            if (item == value) return true;
        return false;
    }
}
