using System.Text.Json.Serialization;

namespace RoguelikeCardGame.Server.Dtos;

public sealed record MerchantTradeDto(
    Guid TradeId, string Kind, string Id, int Price, string? RecipientId, int? DeckIndex,
    bool Upgraded, DateTimeOffset ExpiresAt);

// 所有者は指定させない。金額は画面に出ていた値との照合にだけ使う。
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record MerchantReserveDto(
    int Act, int NodeId, string Kind, string Id, int Price, string? RecipientId = null,
    int? DeckIndex = null, bool Upgraded = false, bool ConfirmFull = false, string? ImmediateMemberId = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record MerchantResolveDto(Guid TradeId, int Price, string Action, bool ConfirmFull = false);
