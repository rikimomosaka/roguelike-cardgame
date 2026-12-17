using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Rewards;

namespace RoguelikeCardGame.Core.Run;

public static class BackpackActions
{
    public static void RequireAccess(RunState s)
    {
        if (s.Progress != RunProgress.InProgress || s.ActiveBattle != null)
            throw new InvalidOperationException("今はマップでバックパックを操作できません。");
    }

    public static void RequireSettled(RunState s)
    {
        RequireAccess(s);
        if (s.Backpack.NeedsSorting)
            throw new InvalidOperationException("先にバックパックの整理を終えてください。");
    }

    public static RunState Move(RunState s, int id, PackPosition? position)
    {
        RequireAccess(s);
        return s with { Backpack = s.Backpack.Move(id, position) };
    }

    public static RunState ChooseCard(RunState s, string cardId, DataCatalog catalog)
    {
        RequireSettled(s);
        if (s.ActiveReward is not { CardStatus: not CardRewardStatus.Claimed } reward
            || !reward.CardChoices.Contains(cardId) || Summons.SummonCardId.IsSummonCardId(cardId)
            || !catalog.TryGetCard(cardId, out _))
            throw new InvalidOperationException("選べないカードです。");
        return s with { Backpack = s.Backpack.ReceiveCard(new(cardId)) };
    }

    public static RunState Reselect(RunState s, int id)
    {
        RequireAccess(s);
        if (s.Backpack.RewardCard?.Id != id)
            throw new InvalidOperationException("選び直せるカードがありません。");
        return s with { Backpack = s.Backpack.Remove(id) };
    }

    public static RunState Close(RunState s, IReadOnlyList<int> confirmed, int? rewardCardId)
    {
        RequireAccess(s);
        if (!s.Backpack.NeedsSorting || s.Backpack.RewardCard?.Id != rewardCardId)
            throw new InvalidOperationException("バックパックの状態が変わりました。");
        // 抽選・支払い済みのイベント品は同じ個体を再提示する。未整理の間は移動不可。
        var bag = s.Backpack.Close(confirmed);
        var pending = s.Backpack.Items.Where(i => i.Origin == Receipt.Event && i.Position == null);
        return Commit(s, bag with { Items = bag.Items.AddRange(pending) });
    }

    private static RunState Commit(RunState s, BackpackState bag)
    {
        // 受取元と個体番号で照合する。同名の既存品を捨てても報酬を復活させない。
        var acquired = new List<string>();
        foreach (var item in s.Backpack.Items.Where(i => i.Origin != Receipt.Stored))
        {
            if (bag.Items.Any(i => i.Id == item.Id && i.Origin == Receipt.Stored))
            {
                if (item.Card == null) acquired.Add(item.DefinitionId);
                if (item.Origin == Receipt.RewardCard && s.ActiveReward is { } cards)
                    s = s with { ActiveReward = cards with { CardStatus = CardRewardStatus.Claimed } };
            }
            else if (item.Origin == Receipt.Reward && s.ActiveReward is { } reward)
                s = s with { ActiveReward = reward with { PotionClaimed = false } };
            else if (item.Origin == Receipt.Merchant && s.ActiveMerchant is { } shop)
            {
                var offer = shop.Potions.First(p => p.Id == item.DefinitionId && p.Sold);
                s = s with
                {
                    Gold = s.Gold + offer.Price,
                    ActiveMerchant = shop with { Potions = shop.Potions.Replace(offer, offer with { Sold = false }) },
                };
            }
        }
        return BestiaryTracker.NotePotionsAcquired(s with { Backpack = bag }, acquired);
    }

    public static RunState SettleCpu(RunState s)
    {
        if (!s.Backpack.NeedsSorting) return s;
        return Commit(s, s.Backpack.SettleCpu());
    }
}
