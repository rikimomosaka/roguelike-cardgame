using System.Collections.Immutable;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Merchant;

/// <summary>在庫を持つ席が作成者。宛先なしは「ねだる」、ありは「おごる」。</summary>
public sealed record MerchantTrade(
    Guid TradeId, string Kind, string Id, int Price, string? RecipientId,
    int? DeckIndex, CardInstance? Removal, bool ConfirmFull, DateTimeOffset ExpiresAt,
    Guid OwnerSession, Guid? RecipientSession);

/// <summary>在庫と決済をまとめて更新する。未確定の間は所持金や品物を動かさない。</summary>
public static class MerchantTrades
{
    public static RunState Reserve(
        RunState run, string ownerId, string? recipientId, string kind, string id, int price,
        int? deckIndex, bool upgraded, bool confirmFull, DataCatalog data,
        IReadOnlyDictionary<string, Guid>? present, DateTimeOffset now, Guid tradeId,
        string? immediateMemberId = null)
    {
        // ソロでは全員を同じ端末で操作できる。ルームだけ接続中の人間席を照合する。
        bool solo = present == null;
        if (run.PartyMembers.Length < 2 || (solo && immediateMemberId != null))
            throw new InvalidOperationException("このパーティーでは指定の取引ができません。");
        var owner = Member(run, ownerId, allowCpu: solo);
        if (immediateMemberId != null)
        {
            var partner = Member(run, immediateMemberId, allowCpu: true);
            if (partner.MemberId == ownerId || partner.ControlMode != RunMemberControlMode.Cpu
                || (recipientId != null && recipientId != partner.MemberId))
                throw new InvalidOperationException("この相手とは即時決済できません。");
        }
        var stock = owner.ActiveMerchant!;
        if (!TrySession(present, ownerId, out var session) || price <= 0 || string.IsNullOrEmpty(id))
            throw new InvalidOperationException("在席または価格を確認できません。");
        Guid? recipientSession = null;
        if (recipientId is not null)
        {
            if (recipientId == ownerId)
                throw new InvalidOperationException("贈り先または商品が不正です。");
            if (immediateMemberId == null)
            {
                if (confirmFull || !TrySession(present, recipientId, out var targetSession))
                    throw new InvalidOperationException("贈り先または商品が不正です。");
                recipientSession = targetSession;
            }
            var recipient = Member(run, recipientId, allowCpu: solo || immediateMemberId != null);
            if (owner.Gold < price || (kind == "relic" && recipient.Relics.Contains(id)))
                throw new InvalidOperationException("所持金不足、または相手が所持済みです。");
        }
        else if (immediateMemberId == null && !run.PartyMembers.Any(m => m.MemberId != ownerId && Available(m, present)))
            throw new InvalidOperationException("依頼できる味方がいません。");

        var scoped = RunPartyAccess.ProjectMemberToRoot(run, ownerId);
        BackpackActions.RequireSettled(scoped);
        if (kind == "discard" || deckIndex != null || upgraded || MerchantActions.Sell(scoped, kind, id).Price != price)
            throw new InvalidOperationException("商品または金額が不正です。");
        if (kind == "potion" && recipientId == null && !confirmFull &&
            (!data.TryGetPotion(id, out var item) || owner.Backpack.FindReceiptSpace(item.Shape) == null))
            throw new InvalidOperationException("バックパックがいっぱいです。");

        var trade = new MerchantTrade(tradeId, kind, id, price, recipientId, null, null,
            confirmFull, now.AddMinutes(2), session, recipientSession);
        // 即時分は予約を保存せず、同じ在庫検証と決済をランのロック内で完結させる。
        if (immediateMemberId != null)
            return Settle(scoped, ownerId, immediateMemberId, trade, confirmFull, data, present, now);
        return RunPartyAccess.CommitRootToMember(scoped with
        {
            ActiveMerchant = stock with { Trades = stock.Trades.Add(trade) }
        }, ownerId);
    }

    public static RunState Resolve(
        RunState run, string actorId, Guid tradeId, int price, string action, bool confirmFull,
        DataCatalog data, IReadOnlyDictionary<string, Guid>? present, DateTimeOffset now)
    {
        if (run.PartyMembers.Length < 2) throw new InvalidOperationException("取引相手がいません。");
        run = Prune(run, present, now);
        Member(run, actorId, allowCpu: present == null);
        var owner = run.PartyMembers.SingleOrDefault(m =>
            m.ActiveMerchant?.Trades.Any(t => t.TradeId == tradeId) == true)
            ?? throw new InvalidOperationException("この依頼は終了しています。");
        var stock = owner.ActiveMerchant!;
        var trade = stock.Trades.Single(t => t.TradeId == tradeId);
        if (!TrySession(present, actorId, out _) || price != trade.Price)
            throw new InvalidOperationException("在席または金額を確認できません。");

        var source = RunPartyAccess.ProjectMemberToRoot(run, owner.MemberId) with
        {
            ActiveMerchant = stock with { Trades = stock.Trades.Remove(trade) }
        };
        if (action == "cancel" && (actorId == owner.MemberId || actorId == trade.RecipientId))
            return RunPartyAccess.CommitRootToMember(source, owner.MemberId);

        bool gift = trade.RecipientId != null;
        if (actorId == owner.MemberId || (gift ? action != "accept" || actorId != trade.RecipientId : action != "pay"))
            throw new InvalidOperationException("この取引を決済できる席ではありません。");
        return Settle(source, owner.MemberId, actorId, trade, confirmFull, data, present, now);
    }

    private static RunState Settle(RunState source, string ownerId, string actorId, MerchantTrade trade,
        bool confirmFull, DataCatalog data, IReadOnlyDictionary<string, Guid>? present, DateTimeOffset now)
    {
        bool gift = trade.RecipientId != null;
        int price = trade.Price;
        BackpackActions.RequireSettled(source);
        var (sold, actualPrice) = MerchantActions.Sell(source, trade.Kind, trade.Id);
        if (price != actualPrice) throw new InvalidOperationException("商品の価格が変わりました。");
        source = gift ? sold : MerchantActions.Receive(sold, trade.Kind, trade.Id, data, trade.ConfirmFull);
        if (gift) source = MerchantActions.Pay(source, price);
        var afterSale = RunPartyAccess.CommitRootToMember(source, ownerId);
        var other = RunPartyAccess.ProjectMemberToRoot(afterSale, actorId);
        BackpackActions.RequireSettled(other);
        other = gift
            ? MerchantActions.Receive(other, trade.Kind, trade.Id, data, confirmFull)
            : MerchantActions.Pay(other, price);
        return Prune(RunPartyAccess.CommitRootToMember(other, actorId), present, now);
    }

    public static RunState Prune(RunState run, IReadOnlyDictionary<string, Guid>? present, DateTimeOffset now)
    {
        if (!run.PartyMembers.Any(m => m.ActiveMerchant?.Trades.Length > 0)) return run;

        bool Keep(RunPartyMemberState owner, MerchantTrade trade)
        {
            if (!Available(owner, present) || trade.OwnerSession != (present?[owner.MemberId] ?? Guid.Empty) || trade.ExpiresAt <= now)
                return false;
            if (trade.RecipientId == null)
                return run.PartyMembers.Any(m => m.MemberId != owner.MemberId && Available(m, present));
            return owner.Gold >= trade.Price && run.PartyMembers.Any(m =>
                m.MemberId == trade.RecipientId && Available(m, present) && trade.RecipientSession == (present?[m.MemberId] ?? Guid.Empty)
                && (trade.Kind != "relic" || !m.Relics.Contains(trade.Id)));
        }

        var members = run.PartyMembers;
        for (int i = 0; i < members.Length; i++)
        {
            var owner = members[i];
            if (owner.ActiveMerchant is not { Trades.Length: > 0 } stock) continue;
            var valid = stock.Trades.Where(t => Keep(owner, t)).ToImmutableArray();
            if (valid.Length != stock.Trades.Length)
                members = members.SetItem(i, owner with { ActiveMerchant = stock with { Trades = valid } });
        }
        return members == run.PartyMembers ? run :
            RunPartyAccess.ProjectMemberToRoot(run with { PartyMembers = members }, run.HostMemberId);
    }

    private static bool Available(RunPartyMemberState member, IReadOnlyDictionary<string, Guid>? present) =>
        member.ActiveMerchant != null && (present == null ||
            (member.ControlMode == RunMemberControlMode.Human && present.ContainsKey(member.MemberId)));

    private static bool TrySession(IReadOnlyDictionary<string, Guid>? present, string id, out Guid session)
    {
        session = Guid.Empty;
        return present == null || present.TryGetValue(id, out session);
    }

    private static RunPartyMemberState Member(RunState run, string id, bool allowCpu = false) =>
        run.PartyMembers.SingleOrDefault(m => m.MemberId == id && m.ActiveMerchant != null &&
            (allowCpu || m.ControlMode == RunMemberControlMode.Human))
        ?? throw new InvalidOperationException("商人マスのプレイヤーではありません。");
}
