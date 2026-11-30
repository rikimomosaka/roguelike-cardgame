using System;
using System.Linq;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Events;

public static class EventCardFilters
{
    /// <summary>
    /// デッキのカードが絞り込みに合うか。カード定義が要る項目（種類・キーワード・基本・レア度）は
    /// catalog が無いか定義が見つからないと合わない扱い。
    /// </summary>
    public static bool Matches(CardInstance card, EventCardFilter? filter, DataCatalog? catalog)
    {
        if (filter is null) return true;
        if (filter.CardId is { Length: > 0 } id && !string.Equals(card.Id, id, StringComparison.Ordinal)) return false;
        if (filter.Upgraded is bool upgraded && card.Upgraded != upgraded) return false;
        bool needsDefinition = filter.CardType is not null || filter.Keyword is { Length: > 0 }
            || filter.Basic is not null || filter.Rarity is not null;
        if (!needsDefinition) return true;
        if (catalog is null || !catalog.TryGetCard(card.Id, out var def)) return false;
        if (filter.CardType is CardType type && def.CardType != type) return false;
        if (filter.Rarity is CardRarity rarity && def.Rarity != rarity) return false;
        if (filter.Basic is bool basic && CardPoolRules.IsBasic(def) != basic) return false;
        if (filter.Keyword is { Length: > 0 } keyword)
        {
            var keywords = card.Upgraded && def.UpgradedKeywords is not null ? def.UpgradedKeywords : def.Keywords;
            if (keywords is null || !keywords.Contains(keyword, StringComparer.Ordinal)) return false;
        }
        return true;
    }

    /// <summary>その操作の対象にできるか（強化は未強化かつ強化できるものだけ）。</summary>
    public static bool IsEligible(
        CardInstance card, EventDeckOperation operation, EventCardFilter? filter, DataCatalog catalog,
        DeckCardAugment? engrave = null) =>
        Matches(card, filter, catalog)
        && (operation != EventDeckOperation.Upgrade || CardUpgrade.CanUpgrade(card, catalog))
        // 刻印: 上限のあるキーワード（双究）は、元から持つ・刻印済みのカードには刻めない。
        && (operation != EventDeckOperation.Engrave || CanEngrave(card, engrave, catalog))
        // 固着のカードは削除・変化の対象にならない（強化・複製はできる）。
        && !(operation is EventDeckOperation.Remove or EventDeckOperation.Transform
            && catalog.TryGetCard(card.Id, out var def) && CardKeywords.IsPermanent(def));

    /// <summary>このカードに刻印できるか。効果の刻印は重ねられる。キーワードは上限まで。</summary>
    public static bool CanEngrave(CardInstance card, DeckCardAugment? engrave, DataCatalog catalog)
    {
        if (engrave is null) return false;
        if (engrave.Kind != DeckCardAugment.KeywordKind || string.IsNullOrEmpty(engrave.KeywordId)) return true;
        if (CardKeywords.MaxCount(engrave.KeywordId) is not { } max) return true;
        int native = catalog.TryGetCard(card.Id, out var def)
            && def.EffectiveKeywords(card.Upgraded)?.Contains(engrave.KeywordId) == true ? 1 : 0;
        int engraved = card.EffectiveAugments
            .Where(a => a.Kind == DeckCardAugment.KeywordKind && a.KeywordId == engrave.KeywordId)
            .Sum(a => a.Count);
        return native + engraved < max;
    }
}
