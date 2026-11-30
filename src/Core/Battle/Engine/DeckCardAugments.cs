using System;
using System.Collections.Immutable;
using System.Text.Json;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>デッキのカードの刻印（保存データ）とバトル中の刻印の相互変換。</summary>
public static class DeckCardAugments
{
    /// <summary>デッキのカードの刻印を、バトル中のカード個体の刻印に変える。刻印が無ければ null。</summary>
    public static ImmutableArray<CardAugment>? ToBattle(CardInstance card)
    {
        if (card.Augments is not { Count: > 0 } augments) return null;
        var builder = ImmutableArray.CreateBuilder<CardAugment>();
        foreach (var augment in augments)
        {
            if (augment.Kind == DeckCardAugment.EffectKind && augment.EffectJson is { } json)
            {
                builder.Add(CardAugment.ForEffect(ParseEffect(json)));
            }
            else if (augment.Kind == DeckCardAugment.KeywordKind && !string.IsNullOrEmpty(augment.KeywordId))
            {
                int count = CardKeywords.MaxCount(augment.KeywordId) is { } max
                    ? Math.Min(augment.Count, max)
                    : augment.Count;
                builder.Add(new CardAugment(CardAugment.KeywordKind, augment.KeywordId, count));
            }
        }
        return builder.ToImmutable();
    }

    /// <summary>保存してある効果の JSON をカード効果に読み込む。</summary>
    public static CardEffect ParseEffect(string json)
    {
        using var doc = JsonDocument.Parse(json);
        return CardEffectParser.ParseEffect(
            doc.RootElement, message => new InvalidOperationException($"engraved effect: {message}"));
    }

    /// <summary>
    /// 刻印されたキーワードと効果の一覧（説明文を作るため）。キーワードは上限までにまとめる。
    /// </summary>
    public static (System.Collections.Generic.IReadOnlyList<(string Id, int Count)> Keywords,
        System.Collections.Generic.IReadOnlyList<CardEffect> Effects) ForText(CardInstance card)
    {
        var battle = new BattleCardInstance("deck", card.Id, card.Upgraded, null) { Augments = ToBattle(card) };
        return (battle.AugmentedKeywords(), battle.AugmentedEffects());
    }
}
