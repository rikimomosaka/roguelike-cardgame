using System.Collections.Immutable;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Run.Cpu;

/// <summary>
/// カードの効果を、キャラの戦術（<see cref="RunTactics"/>）が見る「タグ → 量」に直す。カードの ID は見ない。
/// <list type="bullet">
/// <item>状態: <c>buff:resonance</c>・<c>debuff:poison</c>（付ける数。自分への弱体は数えない）</item>
/// <item>ほかの効果: <c>action:block</c>・<c>action:gainComboGauge</c>・<c>action:brewItem</c> など（量）</item>
/// <item>アタック: <c>attack:hits</c>（撃数）・<c>attack:all</c>（全体アタックの撃数）、ブロックを持つ札は <c>block:cards</c></item>
/// <item>カースを加える: <c>addCurse:hand</c> など（枚数）</item>
/// <item>キーワード・能力: <c>keyword:sacrifice</c>・<c>ability:contingency</c>、ワイルドとスーパーワイルドは <c>wild</c> も付く</item>
/// </list>
/// </summary>
internal static class RunCardTags
{
    private const double Conditional = 0.5;   // 乗勢・条件つきの効果が起きる見込み（仮）

    public static ImmutableDictionary<string, double> Read(
        CardDefinition card, bool upgraded, DataCatalog catalog, double laterTriggers)
    {
        var tags = new Dictionary<string, double>(StringComparer.Ordinal);
        void Add(string tag, double amount)
        {
            if (amount != 0) tags[tag] = tags.GetValueOrDefault(tag) + amount;
        }

        foreach (var effect in Effects(card, upgraded))
        {
            double weight = Weight(effect, laterTriggers);
            if (effect.Condition is { Type: EffectConditions.SelfHasStatus, Name: { } name })
                Add("requires:" + name, weight);
            switch (effect.Action)
            {
                case "buff":
                    foreach (var change in effect.EffectiveStatusChanges()) Add("buff:" + change.Name, change.Amount * weight);
                    break;
                case "debuff":
                    if (effect.Scope == EffectScope.Self) break;
                    foreach (var change in effect.EffectiveStatusChanges()) Add("debuff:" + change.Name, change.Amount * weight);
                    break;
                case "attack":
                    Add("attack:hits", weight);
                    if (effect.Scope == EffectScope.All) Add("attack:all", weight);
                    break;
                case "brewItem":
                    // 試薬は 1、霊薬・劇薬などの完成品は 2 つ分とみなす（仮）。
                    Add("action:brewItem", effect.Amount * weight * (effect.CardRefId is "arle_spark" or "arle_frost" ? 1 : 2));
                    break;
                case "addCard":
                    if (effect.CardRefId is { } id && catalog.TryGetCard(id, out var added) && added.CardType == CardType.Curse)
                        Add("addCurse:" + effect.Pile, effect.Amount * weight);
                    break;
                default:
                    // 数を持たない効果（位相の変更・全部を対象にする効果）は 1 回と数える。
                    Add("action:" + effect.Action, (effect.Amount == 0 ? 1 : effect.Amount) * weight);
                    break;
            }
        }
        if (Effects(card, upgraded).Any(e => e.Action == "block" || e is { Action: "buff", Name: "mikiri" })) Add("block:cards", 1);
        foreach (string keyword in card.EffectiveKeywords(upgraded) ?? [])
        {
            Add("keyword:" + keyword, 1);
            if (keyword is "wild" or "superwild") Add("wild", 1);
        }
        foreach (var ability in card.EffectiveAbilities(upgraded))
            Add("ability:" + ability.Kind.ToString().ToLowerInvariant(), 1);
        return tags.ToImmutableDictionary(StringComparer.Ordinal);
    }

    /// <summary>使った時か、アーツとして後で起きる効果。引いた時・除外された時などの、カード自身の効果は含めない。</summary>
    public static IEnumerable<CardEffect> Effects(CardDefinition card, bool upgraded) =>
        ((upgraded ? card.UpgradedEffects : null) ?? card.Effects).Where(e => !CardEffectTriggers.IsSelfTrigger(e.Trigger));

    public static bool IsConditional(CardEffect effect) =>
        effect.Condition is not null || (effect.MaxComboMin ?? effect.ComboMin ?? 0) > 0;

    public static bool IsLate(CardEffect effect) => effect.Trigger is { Length: > 0 } and not "OnPlayCard";

    public static double Weight(CardEffect effect, double laterTriggers) =>
        (IsConditional(effect) ? Conditional : 1) * (IsLate(effect) ? laterTriggers : 1) * Math.Max(1, effect.Repeat);
}
