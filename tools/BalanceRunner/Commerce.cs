using RoguelikeCardGame.Core;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Run.Cpu;

namespace BalanceRunner;

internal sealed partial class Walker
{
    internal void Shop()
    {
        while (State.ActiveMerchant is { } shop)
        {
            var move = Decide("merchant", Stock(shop), m => m.Kind switch
            {
                "buy-card" => MerchantActions.BuyCard(State, m.CardId!, data),
                "buy-relic" => MerchantActions.BuyRelic(State, m.ItemId!, data),
                "buy-potion" => MerchantActions.BuyPotion(State, m.ItemId!, data, confirmFull: true),
                "remove-card" => MerchantActions.DiscardCard(State, int.Parse(m.Id), data),
                "leave" => MerchantActions.Leave(State),
                _ => throw new InvalidOperationException(m.Kind)
            });
            // Leave は再入店のため在庫を残す。退店だけは状態が同じでも終了。
            if (move.Kind == "leave") return;
            if (State.ActiveMerchant == shop) throw new NoProgressException("Merchant inventory unchanged");
            Settle();
        }
    }

    private IEnumerable<LegalMove> Stock(MerchantInventory shop)
    {
        BackpackActions.RequireSettled(State);
        var reserved = RelicPoolHelper.GetActStartReservedIds(data);
        foreach (var offer in shop.Cards.Concat(shop.Relics).Concat(shop.Potions).DistinctBy(o => (o.Kind, o.Id)))
        {
            if (offer.Sold || offer.Price > State.Gold ||
                shop.Trades.Any(t => t.Kind == offer.Kind && t.Id == offer.Id)) continue;
            if (offer.Kind == "relic" && (State.Relics.Contains(offer.Id) || reserved.Contains(offer.Id))) continue;
            yield return new($"{offer.Kind}:{offer.Id}", $"buy-{offer.Kind}", offer.Id,
                CardId: offer.Kind == "card" ? offer.Id : null,
                ItemId: offer.Kind == "card" ? null : offer.Id, Price: offer.Price);
        }
        if (!shop.DiscardSlotUsed && State.Gold >= shop.DiscardPrice)
            for (int i = 0; i < State.Deck.Length; i++)
                if (!data.TryGetCard(State.Deck[i].Id, out var def) || !CardKeywords.IsPermanent(def))
                    yield return Card(i, "remove-card") with { Price = shop.DiscardPrice };
        yield return new("leave", "leave", "退店");
    }

    private static readonly LegalMove Skip = new("skip", "skip", "見送り");

    internal void Reward()
    {
        var r = State.ActiveReward!;
        if (!r.GoldClaimed)
            Decide("reward-item", [new("gold", "take-gold", $"{r.Gold}G"), Skip],
                m => m == Skip ? State : RewardApplier.ApplyGold(State));
        if (r.RelicId != null && !r.RelicClaimed)
            Decide("reward-item", [Relic(r.RelicId), Skip], m => m == Skip ? State : RewardApplier.ClaimRelic(State, data));
        if (r.PotionId is { } id && !r.PotionClaimed)
        {
            bool fits = State.Backpack.FindSpace(data.Potions[id].Shape) != null;
            var take = new LegalMove("potion", "take-potion", id, ItemId: id);
            Decide("reward-item", fits ? [take, Skip] : [Skip, take],
                m => m == Skip ? State : RewardApplier.ApplyPotion(State, data));
            Settle();
        }
        if (r.SummonCardId is { } summon && !r.SummonCardClaimed)
            Decide("reward-item", [Skip, new("summon", "take-summon", summon, CardId: summon)],
                m => m == Skip ? State : RewardApplier.ClaimSummonCard(State, data));

        CardReward();
    }

    // 金・品の見送りは未受領のまま残る。分岐再開時はその選択をやり直さない。
    internal void CardReward()
    {
        while (State.ActiveReward is { CardStatus: CardRewardStatus.Pending, CardChoices.IsEmpty: false } cards)
        {
            var picked = Decide("card-reward", CardOffers(cards), m => m.Kind switch
            {
                "take-card" => RewardApplier.PickCard(State, m.CardId!, data),
                "store-card" => BackpackActions.ChooseCard(State, m.CardId!, data),
                "skip" => RewardApplier.SkipCard(State),
                "reroll" => RewardActions.Reroll(State, data, Stream(RunRngPurpose.RewardReroll),
                    RewardActions.RerollPool(State), data.RewardTables[$"act{State.CurrentAct}"]),
                _ => throw new InvalidOperationException(m.Kind)
            });
            Settle();
            if (picked.Kind != "reroll") break;
        }
        Change("proceed", RewardApplier.Proceed(State));
    }

    private IEnumerable<LegalMove> CardOffers(RewardState cards)
    {
        for (int i = 0; i < cards.CardChoices.Length; i++)
        {
            string id = cards.CardChoices[i];
            yield return new($"take:{i}", "take-card", id, id);
            if (data.TryGetCard(id, out _) && !RoguelikeCardGame.Core.Summons.SummonCardId.IsSummonCardId(id))
                yield return new($"store:{i}", "store-card", id, id);
        }
        if (cards.CardPoolKind == CardRewardPoolKind.Class && !cards.RerollUsed &&
            PassiveModifiers.HasPassiveCapability("rewardRerollAvailable", State, data))
            yield return new("reroll", "reroll", "リロール");
        yield return Skip;
    }

    // 空きの探索・移動・廃棄の確定は Core に任せる。既存品を外す時だけ再提示。
    internal void Settle()
    {
        while (State.Backpack.NeedsSorting)
        {
            var bag = State.Backpack;
            var options = new List<LegalMove> { new("auto", "auto-store", "自動整理"), new("close", "close", "外の品を廃棄・見送り") };
            foreach (var item in bag.Items.Where(i => i.Position == null))
                if (bag.FindSpace(item.Shape) != null)
                    options.Add(new($"place:{item.Id}", "place", item.DefinitionId, ItemId: item.DefinitionId));
            if (bag.Items.Any(i => i.Position == null && i.Origin != Receipt.Stored && bag.FindSpace(i.Shape) == null))
                foreach (var item in bag.Items.Where(i => i.Position != null && i.Origin == Receipt.Stored))
                    options.Add(new($"drop:{item.Id}", "discard-item", item.DefinitionId, ItemId: item.DefinitionId));
            Decide("storage", options, m =>
            {
                if (m.Kind == "auto-store") return BackpackActions.SettleCpu(State);
                if (m.Kind == "close") return Close(State);
                var item = bag.Get(int.Parse(m.Id.Split(':')[1]));
                if (m.Kind == "discard-item") return BackpackActions.Move(State, item.Id, null);
                var placed = BackpackActions.Move(State, item.Id, bag.FindSpace(item.Shape));
                return placed.Backpack.NeedsSorting ? Close(placed) : placed;
            });
            if (State.Backpack == bag) throw new NoProgressException("Storage unchanged");
        }

        static RunState Close(RunState s) => BackpackActions.Close(s,
            s.Backpack.Items.Where(i => i.Position == null).Select(i => i.Id).ToArray(), s.Backpack.RewardCard?.Id);
    }
}
