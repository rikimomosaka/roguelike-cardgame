using System.Text.Json.Serialization;

namespace RoguelikeCardGame.Server.Dtos;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record MerchantBuyRequestDto(string Kind, string Id, bool ConfirmFull = false);
