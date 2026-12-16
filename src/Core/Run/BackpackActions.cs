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
        var item = s.Backpack.Get(id);
        var moved = s with { Backpack = s.Backpack.Move(id, position) };
        return position != null && item.Card == null && item.Origin != Receipt.Stored
            ? BestiaryTracker.NotePotionsAcquired(moved, [item.DefinitionId]) : moved;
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
        return Commit(s, s.Backpack.Close(confirmed));
    }

    private static RunState Commit(RunState s, BackpackState bag)
    {
        // 外で見送ったカードもこの報酬では再取得できない。選び直しは閉じる前だけ。
        if (s.Backpack.RewardCard != null && s.ActiveReward is { } reward)
            s = s with { ActiveReward = reward with { CardStatus = CardRewardStatus.Claimed } };
        return s with { Backpack = bag };
    }

    public static RunState SettleCpu(RunState s)
    {
        if (!s.Backpack.NeedsSorting) return s;
        var bag = s.Backpack.SettleCpu();
        var acquired = bag.Items.Where(i => i.Card == null && s.Backpack.Get(i.Id).Origin != Receipt.Stored)
            .Select(i => i.DefinitionId);
        return BestiaryTracker.NotePotionsAcquired(Commit(s, bag), acquired);
    }
}
