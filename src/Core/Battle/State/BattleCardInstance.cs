using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Battle.State;

/// <summary>
/// バトル中のパイルカード instance。
/// `Cards.CardInstance`（RunState.Deck 用、Id+Upgraded のみ）とは別物。
/// バトル開始時に `Cards.CardInstance` から生成され、戦闘終了で破棄される。
/// 親 spec §3-4 参照。
/// </summary>
/// <param name="InstanceId">バトル中の一意 ID（重複カード識別用）</param>
/// <param name="CardDefinitionId">マスター定義 ID</param>
/// <param name="IsUpgraded">強化済みかどうか</param>
/// <param name="CostOverride">旧形式の絶対コスト上書き。新規効果は CostModifiers を使う。</param>
/// <param name="CostModifiers">領域を移動しても同じカード個体に追従する加算式コスト変更。</param>
public sealed record BattleCardInstance(
    string InstanceId,
    string CardDefinitionId,
    bool IsUpgraded,
    int? CostOverride,
    ImmutableArray<CardCostModifier>? CostModifiers = null)
{
    /// <summary>
    /// Battle-only affiliation captured for a dynamically generated card.
    /// Null means the ordinary catalog definition remains authoritative.
    /// </summary>
    public CardPoolClass? PoolClassOverride { get; init; }

    /// <summary>消耗。バトル終了時に消滅する個体の表示用。使用時の行き先には影響しない。</summary>
    public bool Consumable { get; init; }

    /// <summary>生成時から持つ喪失。刻印の消費・捨札への移動では消えない。</summary>
    public bool IntrinsicExhaust { get; init; }

    /// <summary>軽業を持って使用した回数。刻印の消費・混乱・領域移動後も戦闘中は残る。</summary>
    public int KeigyoUses { get; init; }

    public bool HasKeyword(CardDefinition definition, string id) =>
        (id == "exhaust" && IntrinsicExhaust) ||
        KeywordCountWithDefinition(id, definition.EffectiveKeywords(IsUpgraded)) > 0;

    /// <summary>使用履歴や伏策の発動記録にも、定義のキーワードと個体の消耗を残す。</summary>
    internal ImmutableArray<string> SnapshotKeywords(CardDefinition definition)
    {
        var keywords = (definition.EffectiveKeywords(IsUpgraded) ?? Array.Empty<string>()).ToImmutableArray();
        if (IntrinsicExhaust && !keywords.Contains("exhaust")) keywords = keywords.Add("exhaust");
        return Consumable && !keywords.Contains(CardKeywords.Consumable)
            ? keywords.Add(CardKeywords.Consumable)
            : keywords;
    }

    /// <summary>旧state/fixtureの null を安全に空配列として扱う。</summary>
    public ImmutableArray<CardCostModifier> EffectiveCostModifiers =>
        CostModifiers is { } modifiers && !modifiers.IsDefault
            ? modifiers
            : ImmutableArray<CardCostModifier>.Empty;

    /// <summary>
    /// The visual/content pool carried by this concrete battle card. Cards
    /// created by another card keep the creating card's pool through this
    /// override; ordinary cards fall back to their catalog definition. Legacy
    /// or unknown definitions are deliberately presented as Universal.
    /// </summary>
    public CardPoolClass EffectivePoolClass(CardDefinition? definition) =>
        PoolClassOverride
        ?? definition?.PoolClass
        ?? CardPoolClass.Universal;

    /// <summary>
    /// 後から足された能力（双究など）。null は旧データで、空として扱う。
    /// コスト変更と同じくカード個体について領域を移動し、戦闘終了で消える。
    /// </summary>
    public ImmutableArray<CardAugment>? Augments { get; init; }

    /// <summary>旧state/fixtureの null を安全に空配列として扱う。</summary>
    public ImmutableArray<CardAugment> EffectiveAugments =>
        Augments is { } augments && !augments.IsDefault
            ? augments
            : ImmutableArray<CardAugment>.Empty;

    /// <summary>
    /// キーワードを足す。同じキーワードは数を加算して 1 件にまとめる。
    /// キーワードに上限（CardKeywords.MaxCount）があれば、それを超えない。
    /// </summary>
    public BattleCardInstance AddKeyword(string keywordId, int count)
    {
        if (count <= 0)
            throw new ArgumentOutOfRangeException(nameof(count), count, "count must be positive");
        int? max = CardKeywords.MaxCount(keywordId);
        var current = EffectiveAugments;
        for (int i = 0; i < current.Length; i++)
        {
            var augment = current[i];
            if (augment.Kind == CardAugment.KeywordKind && augment.KeywordId == keywordId)
            {
                int total = Cap(augment.Count + count, max);
                return total == augment.Count
                    ? this
                    : this with { Augments = current.SetItem(i, augment with { Count = total }) };
            }
        }
        return this with { Augments = current.Add(new CardAugment(CardAugment.KeywordKind, keywordId, Cap(count, max))) };
    }

    private static int Cap(int count, int? max) => max is { } limit ? Math.Min(count, limit) : count;

    /// <summary>後から足されたキーワードの数（無ければ 0）。上限があるキーワードは上限までで数える。</summary>
    public int KeywordCount(string keywordId)
    {
        int count = 0;
        foreach (var augment in EffectiveAugments)
            if (augment.Kind == CardAugment.KeywordKind && augment.KeywordId == keywordId)
                count = checked(count + augment.Count);
        return Cap(count, CardKeywords.MaxCount(keywordId));
    }

    /// <summary>後から足されたキーワードをすべて取り除く。</summary>
    public BattleCardInstance RemoveKeyword(string keywordId)
    {
        if (KeywordCount(keywordId) == 0) return this;
        return this with
        {
            Augments = EffectiveAugments
                .Where(augment => !(augment.Kind == CardAugment.KeywordKind && augment.KeywordId == keywordId))
                .ToImmutableArray(),
        };
    }

    /// <summary>
    /// カード定義に元から書かれたキーワードも含めた数（上限まで）。元から持つキーワードは 1 と数える。
    /// 元から双究を持つカードは、使っても双究が消えない（刻印した分だけが消える）。
    /// </summary>
    public int KeywordCountWithDefinition(string keywordId, IReadOnlyList<string>? definitionKeywords) =>
        Cap(KeywordCount(keywordId) + (definitionKeywords?.Contains(keywordId) == true ? 1 : 0),
            CardKeywords.MaxCount(keywordId));

    /// <summary>効果を刻印する（同じ効果を重ねて刻印した場合は、その数だけ実行される）。</summary>
    public BattleCardInstance AddEffect(CardEffect effect) =>
        this with { Augments = EffectiveAugments.Add(CardAugment.ForEffect(effect)) };

    /// <summary>刻印された効果（刻印した順）。</summary>
    public IReadOnlyList<CardEffect> AugmentedEffects() =>
        EffectiveAugments
            .Where(augment => augment.Kind == CardAugment.EffectKind && augment.Effect is not null)
            .Select(augment => augment.Effect!)
            .ToArray();

    /// <summary>刻印したものを全て消す（カードを使った時）。</summary>
    public BattleCardInstance ClearAugments() =>
        EffectiveAugments.IsEmpty ? this : this with { Augments = ImmutableArray<CardAugment>.Empty };

    /// <summary>刻印したキーワードだけを消す（効果の刻印は残す）。</summary>
    public BattleCardInstance ClearKeywordAugments() =>
        EffectiveAugments.Any(augment => augment.Kind == CardAugment.KeywordKind)
            ? this with
            {
                Augments = EffectiveAugments
                    .Where(augment => augment.Kind != CardAugment.KeywordKind)
                    .ToImmutableArray(),
            }
            : this;

    /// <summary>後から足されたキーワードと数（足した順）。</summary>
    public IReadOnlyList<(string Id, int Count)> AugmentedKeywords() =>
        EffectiveAugments
            .Where(augment => augment.Kind == CardAugment.KeywordKind)
            .Select(augment => (augment.KeywordId, Cap(augment.Count, CardKeywords.MaxCount(augment.KeywordId))))
            .ToArray();

    public BattleCardInstance AddCostModifier(CardCostModifier modifier)
    {
        if (modifier.Amount == 0) return this;
        return this with { CostModifiers = EffectiveCostModifiers.Add(modifier) };
    }

    /// <summary>プレイが受理されたカードから、カード個体に付いたコスト変更を全て消す。</summary>
    public BattleCardInstance ConsumeCostChangesOnPlay() => this with
    {
        CostOverride = null,
        CostModifiers = ImmutableArray<CardCostModifier>.Empty,
    };

    /// <summary>指定期限のmodifierだけを取り除く。カードの領域は問わない。</summary>
    public BattleCardInstance RemoveCostModifiers(CardCostModifierDuration duration)
    {
        if (EffectiveCostModifiers.IsEmpty) return this;
        return this with
        {
            CostModifiers = EffectiveCostModifiers
                .Where(modifier => modifier.Duration != duration)
                .ToImmutableArray(),
        };
    }

    public bool Equals(BattleCardInstance? other) =>
        other is not null
        && InstanceId == other.InstanceId
        && CardDefinitionId == other.CardDefinitionId
        && KeigyoUses == other.KeigyoUses
        && IntrinsicExhaust == other.IntrinsicExhaust
        && Consumable == other.Consumable
        && IsUpgraded == other.IsUpgraded
        && CostOverride == other.CostOverride
        && PoolClassOverride == other.PoolClassOverride
        && EffectiveCostModifiers.SequenceEqual(other.EffectiveCostModifiers)
        && EffectiveAugments.SequenceEqual(other.EffectiveAugments);

    public override int GetHashCode()
    {
        var hash = new HashCode();
        hash.Add(InstanceId, StringComparer.Ordinal);
        hash.Add(CardDefinitionId, StringComparer.Ordinal);
        hash.Add(Consumable);
        hash.Add(IntrinsicExhaust);
        hash.Add(KeigyoUses);
        hash.Add(IsUpgraded);
        hash.Add(CostOverride);
        hash.Add(PoolClassOverride);
        foreach (var modifier in EffectiveCostModifiers)
            hash.Add(modifier);
        foreach (var augment in EffectiveAugments)
            hash.Add(augment);
        return hash.ToHashCode();
    }
}
