using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Summons;

public sealed record CarriedSummon(string MemberId, string CardId, bool Protected);

public sealed record SummonCarryRules(int MaxRarity = 2, int MaxCost = 2, bool LoseOnDefeat = true)
{
    public string? Rejection(string id, DataCatalog data)
    {
        if (!SummonCardId.TryParse(id, out var spec) || spec.CurrentHp != null ||
            spec.Rarity is < CardRarity.Common or > CardRarity.Legendary || !data.TryGetCard(id, out _))
            return "有効な満タンのサモンカードを選んでください。";
        if ((int)spec.Rarity > MaxRarity) return $"持ち込みはレアリティ{MaxRarity}までです。";
        if (spec.Cost > MaxCost) return $"持ち込みはコスト{MaxCost}までです。";
        return null;
    }

    // 自分のコレクションから同じIDのうち1枚だけを取り出す。席とアカウントの対応はServerが決める。
    public (RunState Run, BestiaryState Book) Take(RunState run, BestiaryState book,
        string memberId, string id, DataCatalog data, bool inRoom)
    {
        if (Rejection(id, data) is { } error) throw new ArgumentException(error);
        if (!run.PartyMembers.Any(m => m.MemberId == memberId)) throw new ArgumentException("指定のメンバーがいません。");
        if (run.CarriedSummons.Any(c => !inRoom || c.MemberId == memberId))
            throw new InvalidOperationException("持ち込みは1枚までです。");
        int index = book.SummonCollection.IndexOf(id);
        if (index < 0) throw new InvalidOperationException("選んだ札がコレクションにありません。");
        var seat = RunPartyAccess.ProjectMemberToRoot(run, memberId);
        seat = RunDeckActions.AddCardToDeck(seat, id, data);
        seat = seat with
        {
            Deck = seat.Deck.SetItem(seat.Deck.Length - 1, seat.Deck[^1] with { Carried = true }),
            SeenCardBaseIds = seat.SeenCardBaseIds.Add(id),
            CarriedSummons = run.CarriedSummons.Add(new(memberId, id, !LoseOnDefeat)),
        };
        return (RunPartyAccess.CommitRootToMember(seat, memberId),
            book with { SummonCollection = book.SummonCollection.RemoveAt(index) });
    }

    public static ImmutableArray<string> Returns(RunState state, string? memberId, RunProgress outcome)
    {
        if (outcome == RunProgress.Abandoned) return [];
        bool won = outcome is RunProgress.Cleared or RunProgress.Returned;
        var result = won ? SummonCards.BroughtBack(state, memberId) : ImmutableArray<string>.Empty;
        var members = RunPartyAccess.CaptureRootIntoHost(state).PartyMembers;
        foreach (var carry in state.CarriedSummons)
        {
            if (!carry.Protected || memberId != null && memberId != carry.MemberId) continue;
            // 生還した札は既に BroughtBack に含まれる。同じIDのドロップとは印で区別する。
            if (won && members.Single(m => m.MemberId == carry.MemberId).Deck.Any(c => c.Carried)) continue;
            result = result.Add(carry.CardId);
        }
        return result;
    }
}
