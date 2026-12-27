using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Merchant;

public static class MerchantActions
{
    public static RunState BuyCard(RunState s, string cardId, DataCatalog catalog) =>
        Buy(s, "card", cardId, catalog, false);

    public static RunState BuyRelic(RunState s, string relicId, DataCatalog catalog) =>
        Buy(s, "relic", relicId, catalog, false);

    public static RunState BuyPotion(RunState s, string potionId, DataCatalog catalog, bool confirmFull = false) =>
        Buy(s, "potion", potionId, catalog, confirmFull);

    private static RunState Buy(RunState s, string kind, string id, DataCatalog catalog, bool confirmFull)
    {
        var (sold, price) = Sell(s, kind, id);
        return Receive(Pay(sold, price), kind, id, catalog, confirmFull);
    }

    internal static RunState Pay(RunState s, int price)
    {
        if (price < 0 || s.Gold < price)
            throw new InvalidOperationException($"Not enough gold ({s.Gold} < {price})");
        return s with { Gold = s.Gold - price };
    }

    // ルームでは在庫の持ち主、支払う席、入手効果の対象が別になる。
    internal static (RunState State, int Price) Sell(RunState s, string kind, string id)
    {
        var (inv, offer, index) = RequireOffer(s, kind, id);
        var sold = offer with { Sold = true };
        var next = kind switch
        {
            "card" => inv with { Cards = inv.Cards.SetItem(index, sold) },
            "relic" => inv with { Relics = inv.Relics.SetItem(index, sold) },
            "potion" => inv with { Potions = inv.Potions.SetItem(index, sold) },
            _ => throw new ArgumentException("unknown kind", nameof(kind)),
        };
        return (s with { ActiveMerchant = next }, offer.Price);
    }

    internal static RunState Receive(RunState s, string kind, string id, DataCatalog catalog, bool confirmFull)
    {
        BackpackActions.RequireSettled(s);
        switch (kind)
        {
            case "card":
                return RunDeckActions.AddCardToDeck(s, id, catalog);
            case "relic":
                if (!catalog.TryGetRelic(id, out _))
                    throw new ArgumentException($"unknown relic id {id}", nameof(id));
                if (RelicPoolHelper.GetActStartReservedIds(catalog).Contains(id))
                    throw new InvalidOperationException($"Act-start relic {id} cannot be purchased from a merchant");
                if (s.Relics.Contains(id))
                    throw new InvalidOperationException("このレリックは所持済みです。");
                var next = NonBattleRelicEffects.ApplyOnPickup(s with { Relics = s.Relics.Append(id).ToList() }, id, catalog);
                return BestiaryTracker.NoteRelicsAcquired(next, [id]);
            case "potion":
                if (!catalog.TryGetPotion(id, out var definition))
                    throw new ArgumentException($"unknown potion id {id}", nameof(id));
                var stored = BackpackActions.TryStorePotion(s, definition);
                if (stored == null && !confirmFull)
                    throw new InvalidOperationException("バックパックがいっぱいですが購入しますか？");
                return stored ?? s with { Backpack = s.Backpack.Receive(definition, Receipt.Purchased) };
            default:
                throw new ArgumentException("unknown kind", nameof(kind));
        }
    }

    public static RunState DiscardCard(RunState s, int deckIndex, DataCatalog? catalog = null) =>
        Pay(RemoveCard(s, deckIndex, catalog), RequireInventory(s).DiscardPrice);

    private static RunState RemoveCard(RunState s, int deckIndex, DataCatalog? catalog)
    {
        var inv = RequireInventory(s);
        if (inv.DiscardSlotUsed) throw new InvalidOperationException("Discard slot already used");
        if (deckIndex < 0 || deckIndex >= s.Deck.Length)
            throw new ArgumentOutOfRangeException(nameof(deckIndex));
        if (catalog is not null && catalog.TryGetCard(s.Deck[deckIndex].Id, out var def) && CardKeywords.IsPermanent(def))
            throw new InvalidOperationException($"Card \"{def.Id}\" is permanent and cannot be removed");
        return s with
        {
            Deck = s.Deck.RemoveAt(deckIndex),
            ActiveMerchant = inv with { DiscardSlotUsed = true },
            DiscardUsesSoFar = s.DiscardUsesSoFar + 1,
        };
    }

    /// <summary>
    /// 「立ち去る」は副作用なし。次のマスに進むまで商人在庫は保持され、
    /// クライアントは好きなタイミングで再入店できる。
    /// </summary>
    public static RunState Leave(RunState s)
    {
        RequireInventory(s);
        return s;
    }

    private static MerchantInventory RequireInventory(RunState s) =>
        s.ActiveMerchant ?? throw new InvalidOperationException("No active merchant");

    private static (MerchantInventory inv, MerchantOffer offer, int index) RequireOffer(
        RunState s, string kind, string id)
    {
        BackpackActions.RequireSettled(s);
        var inv = RequireInventory(s);
        if (inv.Trades.Any(t => t.Kind == kind && t.Id == id))
            throw new InvalidOperationException("この商品は予約中です。");
        var list = kind switch
        {
            "card" => inv.Cards,
            "relic" => inv.Relics,
            "potion" => inv.Potions,
            _ => throw new ArgumentException($"unknown kind \"{kind}\"", nameof(kind)),
        };
        for (int i = 0; i < list.Length; i++)
        {
            if (list[i].Id != id) continue;
            if (list[i].Sold) throw new InvalidOperationException($"{kind} \"{id}\" already sold");
            return (inv, list[i], i);
        }
        throw new ArgumentException($"{kind} id \"{id}\" not in inventory", nameof(id));
    }
}
