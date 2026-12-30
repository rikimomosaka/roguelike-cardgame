using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Cards;

namespace RoguelikeCardGame.Core.Data;

/// <summary>
/// キャラクターの特性・戦技・奥義の説明を、効果のデータから作る（2026-12-09〜）。
/// 手書きの説明は持たない。データ管理画面で効果を変えれば、図鑑・キャラ選択・戦闘・プレビューの文が全部これで変わる。
/// 効果 1 つずつの文はカードと同じ <see cref="CardTextFormatter"/>。ここは特性の発動条件と、戦技・奥義の位相ごとの行だけを足す。
/// </summary>
public static class CharacterAbilityTextFormatter
{
    public static string FormatEnemySkill(EnemySkillDefinition skill, CardActorContext? context = null) =>
        CardTextFormatter.FormatEffects(skill.Effects, context ?? CardActorContext.Empty);

    /// <summary>
    /// 特性の文。発動条件ごとに 1 行（常時の効果 → 主の条件 → 追加の条件）。特性が無ければ null。
    /// </summary>
    public static string? FormatTrait(CharacterTraitDefinition? trait, CardActorContext? context = null)
    {
        if (trait is null) return null;
        var lines = new List<string>();
        lines.AddRange(trait.EffectivePassives.Select(TraitPassives.Describe));
        lines.AddRange(trait.AllClauses().Select(part => FormatTraitClause(part.Clause, context ?? CardActorContext.Empty)));
        return string.Join("\n", lines);
    }

    /// <summary>発動条件の書き出し（「自身のターン開始時、」など）。</summary>
    public static string TraitTriggerText(CharacterTraitTrigger trigger, int threshold = 0) => trigger switch
    {
        CharacterTraitTrigger.OnBrewedItemUsed => $"自身が「[K:{CardKeywords.Brewed}]」を持つ消耗品を使用した時、",
        CharacterTraitTrigger.OnTurnStart => "自身のターン開始時、",
        CharacterTraitTrigger.OnComboReached => $"自身の最大コンボが[N:{threshold}]以上になった時、",
        CharacterTraitTrigger.OnContingencyTriggered => "自身の除外状態の[K:contingency]が発動した時、",
        CharacterTraitTrigger.OnResonanceConsumed => "自身の[S:resonance]が発動した時、",
        CharacterTraitTrigger.OnCalmTurnEnd => "自身の位相が[P:calm]の状態でターンを終えた時、",
        CharacterTraitTrigger.OnMotionEntered => "自身の位相が[P:motion]になった時、",
        CharacterTraitTrigger.OnFinisherUsed => "[K:finisher]を使用したターン、",
        CharacterTraitTrigger.OnCardExiled => "カードが除外された時、",
        CharacterTraitTrigger.OnCurseExiled => "カースが除外された時、",
        CharacterTraitTrigger.OnBattleStart => "戦闘開始時、",
        CharacterTraitTrigger.BeforeBlockReset => "ターン終了時、",
        CharacterTraitTrigger.OnTurnEnd => "自身のターン終了時、",
        CharacterTraitTrigger.OnPlayCard => "カードを使用した時、",
        CharacterTraitTrigger.OnWildActivated => "自身の[K:wild]か[K:superwild]の効果が発動した時、",
        CharacterTraitTrigger.OnAttackHpLossDealt => "自身のアタックで敵のHPを減らすたび、",
        CharacterTraitTrigger.OnJustGuard => "自身がジャストガードするたび、",
        CharacterTraitTrigger.OnFullBlock => "自身のブロックで敵のアタックを完全防御するたび、",
        CharacterTraitTrigger.OnEnemyAttackHpLoss => "敵のアタックでHPにダメージを受けた時、",
        CharacterTraitTrigger.OnDamageReceived => "ダメージを受けた時、",
        CharacterTraitTrigger.OnEnemyDeath => "敵が倒れた時、",
        CharacterTraitTrigger.OnCardDiscarded => "カードが効果で捨てられた時、",
        _ => string.Empty,
    };

    public static string? ClassTraitNotice(string? id, int? amount)
    {
        if (ClassTraitDefinition.Find(id) is not { } trait) return null;
        string message = trait.Effect.Action switch
        {
            "gainComboGauge" => $"味方にゲージ+{amount}",
            "redirectDamage" => $"{amount}ダメージを肩代わり",
            "buff" => $"味方に{ContentAuthoringCatalog.DisplayNames[$"statuses:{trait.Effect.Name}"]}{amount}",
            "reviveAlly" => $"HP{amount}で復活",
            _ => throw new InvalidOperationException(trait.Id),
        };
        return $"{trait.Name}\n{message}";
    }

    public static string FormatClassTrait(CharacterClass owner)
    {
        var trait = ClassTraitDefinition.For(owner);
        string className = ContentAuthoringCatalog.DisplayNames[$"characterClasses:{owner}"];
        string others = className + "以外の";
        var text = trait.Trigger switch
        {
            ClassTraitTrigger.OnFirstAttackHpLossDealt =>
                "自身がアタックで敵のHPにダメージを与えた時、" + others,
            ClassTraitTrigger.OnCharacterSkillUsed => "自身が戦技・奥義を使用した時、" + others,
            ClassTraitTrigger.OnAllyAttacked => "現在選択中の味方（" + className + "を除く）が敵のアタックでHPにダメージを受ける時、",
            ClassTraitTrigger.OnFirstAllyHeroDown => "この戦闘中初めて、召喚ユニットと" + others + "味方がダウンした時、",
            _ => throw new ArgumentOutOfRangeException(nameof(owner)),
        };
        return WithTurnLimit(text + CardTextFormatter.FormatEffects([trait.Effect with { ExcludeCasterClass = true }]), trait.UsesPerTurn);
    }

    private static string FormatTraitClause(CharacterTraitClause clause, CardActorContext context)
    {
        var text = TraitTriggerText(clause.Trigger, clause.Threshold)
            + CardTextFormatter.FormatEffects(clause.Effects, context);
        return (clause.UseLimit == null ? "" : clause.UseLimit.Text(true) + "\n") + WithTurnLimit(text, clause.UsesPerTurn);
    }

    private static string WithTurnLimit(string text, int uses) => uses switch
    {
        1 => "このターン初めて、" + text.Replace("\n", string.Empty),
        > 1 => $"{text}\n1ターンに[N:{uses}]度だけ発動する。",
        _ => text,
    };

    /// <summary>
    /// 戦技・奥義の文（使用回数の行なし）。共通の効果の後に、位相ごとの効果を「位相なし：」「静：」「動：」の行で並べる。
    /// </summary>
    public static string FormatSkill(CharacterSkillDefinition skill, CardActorContext? context = null)
    {
        var actor = context ?? CardActorContext.Empty;
        return UseLimit.Prefix(skill.UseLimit, skill.UseCondition) + AppendPhaseLines(
            CardTextFormatter.FormatEffectsWithKeywords(skill.Effects, skill.Keywords, actor), skill, actor);
    }

    /// <summary>
    /// 戦技・奥義の文の頭に、ターン中の使用回数（「ターン中1度だけ使用可能(0/1)。」）を付けたもの。回数の決まりが無ければ付かない。
    /// </summary>
    public static string FormatSkillWithUsage(
        CharacterSkillDefinition skill, CardActorContext context, int usesThisTurn = 0) =>
        UseLimit.Prefix(skill.UseLimit, skill.UseCondition) + AppendPhaseLines(
            CardTextFormatter.FormatUsableEffects(
                skill.Effects, skill.Keywords, context, skill.EffectiveUsesPerTurn, usesThisTurn),
            skill, context);

    private static string AppendPhaseLines(string text, CharacterSkillDefinition skill, CardActorContext context)
    {
        if (skill.PhaseEffects is null) return text;
        var lines = new List<string>();
        if (!string.IsNullOrEmpty(text)) lines.Add(text);
        foreach (var (key, label) in new[] { ("none", "位相なし"), ("calm", "[P:calm]"), ("motion", "[P:motion]") })
        {
            if (skill.PhaseEffects.TryGetValue(key, out var effects) && effects.Count > 0)
                lines.Add($"{label}：{CardTextFormatter.FormatEffects(effects, context)}");
        }
        return string.Join("\n", lines);
    }
}
