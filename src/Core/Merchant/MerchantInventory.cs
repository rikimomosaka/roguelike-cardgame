using System.Collections.Immutable;

namespace RoguelikeCardGame.Core.Merchant;

public sealed record MerchantInventory(
    ImmutableArray<MerchantOffer> Cards,
    ImmutableArray<MerchantOffer> Relics,
    ImmutableArray<MerchantOffer> Potions,
    bool DiscardSlotUsed,
    int DiscardPrice)
{
    // 店を閉じると在庫ごと消える。旧セーブは予約なしで読む。
    // 旧セーブの削除予約は未決済。直下・各席とも読み込み時に捨て、次の保存にも残さない。
    public ImmutableArray<MerchantTrade> Trades
    {
        get;
        init => field = value.RemoveAll(t => t.Kind == "discard");
    } = [];
}
