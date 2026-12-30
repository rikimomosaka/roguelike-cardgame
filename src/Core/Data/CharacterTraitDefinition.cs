using System.Collections.Generic;
using RoguelikeCardGame.Core.Cards;

namespace RoguelikeCardGame.Core.Data;

/// <summary>Supported timings for a character's data-driven passive trait.</summary>
public enum CharacterTraitTrigger
{
    OnTurnStart,
    OnComboReached,
    OnContingencyTriggered,
    OnResonanceConsumed,
    /// <summary>自身の位相が静の状態でターンを終えた時（手札を捨てる前）。</summary>
    OnCalmTurnEnd,
    /// <summary>自身の位相が動になった時（動から動への上書きも含む）。</summary>
    OnMotionEntered,
    /// <summary>自身が終撃のカードを使った時（効果の適用後、コンボを 0 に戻す前）。</summary>
    OnFinisherUsed,
    /// <summary>自分のカードが除外された時（使って喪失した・効果で除外した。1 枚ごとに 1 回。伏策の仕込みは数えない）。</summary>
    OnCardExiled,
    /// <summary>
    /// 自分のカースが除外された時（カードの種類がカースの物だけ。使って喪失した・効果で除外した。1 枚ごとに 1 回）。
    /// 2026-12-12〜。カインの特性「断絶の鎌」。
    /// </summary>
    OnCurseExiled,
    // ここから下は、カード・レリックの発動タイミングと同じ名前・同じ瞬間（2026-12-09〜）。
    /// <summary>戦闘開始時（最初のターンの開始処理とレリックの後）。</summary>
    OnBattleStart,
    /// <summary>自身のターン終了時。</summary>
    OnTurnEnd,
    /// <summary>自身がカードを使った時（1 枚ごと）。</summary>
    OnPlayCard,
    /// <summary>自身がダメージを受けた時。</summary>
    OnDamageReceived,
    /// <summary>敵が倒れた時（誰が倒しても）。</summary>
    OnEnemyDeath,
    /// <summary>自身のカードが効果で捨てられた時。</summary>
    OnCardDiscarded,
    OnBrewedItemUsed,
    OnFullBlock,
    OnEnemyAttackHpLoss,
    OnWildActivated,
    OnAttackHpLossDealt,
    OnJustGuard,
    BeforeBlockReset,
}

/// <summary>特性の追加の発動条件。1 つの特性が複数の条件でそれぞれ別の効果を出す時に使う。</summary>
public sealed record CharacterTraitClause(
    CharacterTraitTrigger Trigger,
    IReadOnlyList<CardEffect> Effects,
    int Threshold = 0,
    int UsesPerTurn = 0, UseLimit? UseLimit = null);

/// <summary>
/// One character-owned passive trait. Effects share the same data model as
/// cards and character skills so content does not require character-specific
/// engine branches.
/// </summary>
public sealed record CharacterTraitDefinition(
    string Id,
    string Name,
    CharacterTraitTrigger Trigger,
    IReadOnlyList<CardEffect> Effects,
    int Threshold = 0,
    int UsesPerTurn = 0,
    string? Description = null,
    IReadOnlyList<CharacterTraitClause>? Clauses = null,
    // 常時の効果（2026-12-09〜）。カードと同じ効果のデータで書き、condition を満たしている間だけ効く。
    // 使える action は TraitPassives.SupportedActions（今は手札のコストの増減 = modifyCardCost）。
    IReadOnlyList<CardEffect>? Passives = null)
{
    public UseLimit? UseLimit { get; init; }
    /// <summary>常時の効果（無ければ空）。</summary>
    public IReadOnlyList<CardEffect> EffectivePassives => Passives ?? System.Array.Empty<CardEffect>();

    /// <summary>Zero means that the trait has no per-turn activation cap.</summary>
    public bool HasPerTurnLimit => UsesPerTurn > 0;

    /// <summary>
    /// 発動条件の一覧（主の条件 → 追加の条件）。Key は使用回数の記録に使う（主は特性 ID、追加は「ID#番号」）。
    /// </summary>
    public IEnumerable<(string Key, CharacterTraitClause Clause)> AllClauses()
    {
        // 常時の効果だけの特性は、主の発動条件を持たない。
        if (Effects.Count > 0)
            yield return (Id, new CharacterTraitClause(Trigger, Effects, Threshold, UsesPerTurn, UseLimit));
        if (Clauses is null) yield break;
        for (int i = 0; i < Clauses.Count; i++)
            yield return ($"{Id}#{i + 1}", Clauses[i]);
    }

    /// <summary>この発動条件を持つか。</summary>
    public bool HasTrigger(CharacterTraitTrigger trigger)
    {
        foreach (var (_, clause) in AllClauses())
            if (clause.Trigger == trigger) return true;
        return false;
    }
}
