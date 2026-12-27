using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Merchant;

public static class MerchantInventoryGenerator
{
    private const int ClassCardCount = 3;
    private const int UniversalCardCount = 2;
    private const int RelicCount = 2;
    private const int PotionCount = 3;

    /// <summary>1 run 内で除去マスを使うたびに、次回価格へ加算される量。</summary>
    public const int DiscardPriceIncrement = 250;

    public static int RollOfferPrice(int price, RunState state, DataCatalog catalog, IRng rng) =>
        GoldAmounts.RollPrice(Relics.PassiveModifiers.ApplyShopPriceMultiplier(price, state, catalog), rng);

    public static MerchantInventory Generate(
        DataCatalog catalog, MerchantPrices prices, RunState s, IRng rng)
    {
        var cards = PickCards(catalog, prices, s, rng);
        var relics = PickRelics(catalog, prices, s, rng, RelicCount);
        var potions = PickPotions(catalog, prices, rng, PotionCount);
        // 削除料は利用回数だけで決まる。商品の割引・価格抽選は適用しない。
        int discardPrice = prices.DiscardSlotPrice + DiscardPriceIncrement * s.DiscardUsesSoFar;

        // 品揃えを先に決め、商品ごとに割引適用後の価格を一度だけ抽選する。
        MerchantOffer PriceOffer(MerchantOffer offer) => offer with
        {
            Price = RollOfferPrice(offer.Price, s, catalog, rng),
        };

        return new MerchantInventory(
            cards.Select(PriceOffer).ToImmutableArray(),
            relics.Select(PriceOffer).ToImmutableArray(),
            potions.Select(PriceOffer).ToImmutableArray(),
            DiscardSlotUsed: false,
            DiscardPrice: System.Math.Max(10, GoldAmounts.Round(discardPrice)));
    }

    private static ImmutableArray<MerchantOffer> PickCards(
        DataCatalog catalog, MerchantPrices prices, RunState s, IRng rng)
    {
        if (!catalog.Characters.TryGetValue(s.CharacterId, out var character))
            throw new System.InvalidOperationException(
                $"Character \"{s.CharacterId}\" is not configured in the data catalog");

        // Why: prices.Cards に Token rarity の価格は存在しないので
        // ContainsKey で除外されるが、将来 prices に Token 価格が誤って
        // 追加された場合でも token カードが商人在庫に並ばないよう明示的に
        // 除外する防御フィルタ (Phase 10.5.G)。
        // 抽選対象だけを並べる。従来の OrderBy と同じ照合順・同順時の列挙順を保つ。
        var classCards = new List<CardDefinition>();
        var universalCards = new List<CardDefinition>();
        foreach (var card in catalog.Cards.Values)
        {
            if (card.Rarity == CardRarity.Token || card.IsEnemyCard || !prices.Cards.ContainsKey(card.Rarity))
                continue;
            if (CardPoolRules.IsClassRewardFor(card, character)) classCards.Add(card);
            else if (CardPoolRules.IsUniversalRewardFor(card, character)) universalCards.Add(card);
        }

        // Class and Universal inventory slots are independent. If either pool is
        // short, the other pool must not fill its reserved slots.
        var classOffers = PickFromPool(
            classCards.OrderBy(card => card.Id).ToList(),
            ClassCardCount,
            rng,
            def => new MerchantOffer("card", def.Id, prices.Cards[def.Rarity], false));
        var universalOffers = PickFromPool(
            universalCards.OrderBy(card => card.Id).ToList(),
            UniversalCardCount,
            rng,
            def => new MerchantOffer("card", def.Id, prices.Cards[def.Rarity], false));
        return classOffers.AddRange(universalOffers);
    }

    private static ImmutableArray<MerchantOffer> PickRelics(
        DataCatalog catalog, MerchantPrices prices, RunState s, IRng rng, int count)
    {
        var candidates = Relics.RelicPoolHelper.GetNormalAcquisitionRelics(catalog)
            .Where(r => !s.Relics.Contains(r.Id) && prices.Relics.ContainsKey(r.Rarity))
            .OrderBy(r => r.Id, System.StringComparer.Ordinal)
            .ToList();
        return PickFromPool(candidates, count, rng,
            def => new MerchantOffer("relic", def.Id, prices.Relics[def.Rarity], false));
    }

    private static ImmutableArray<MerchantOffer> PickPotions(
        DataCatalog catalog, MerchantPrices prices, IRng rng, int count)
    {
        var candidates = catalog.Potions.Values
            .Where(p => prices.Potions.ContainsKey(p.Rarity))
            .OrderBy(p => p.Id)
            .ToList();
        return PickFromPool(candidates, count, rng,
            def => new MerchantOffer("potion", def.Id, prices.Potions[def.Rarity], false));
    }

    private static ImmutableArray<MerchantOffer> PickFromPool<T>(
        List<T> pool, int count, IRng rng,
        System.Func<T, MerchantOffer> makeOffer)
    {
        int take = System.Math.Min(count, pool.Count);
        // 各呼び出し元で作った抽選専用リストをそのまま消費する。
        var picked = new List<MerchantOffer>(take);
        for (int i = 0; i < take; i++)
        {
            int idx = rng.NextInt(0, pool.Count);
            picked.Add(makeOffer(pool[idx]));
            pool.RemoveAt(idx);
        }
        return picked.ToImmutableArray();
    }
}
