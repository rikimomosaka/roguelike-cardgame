using System.Text.Json.Serialization;

namespace RoguelikeCardGame.Server.Dtos;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record MerchantDiscardRequestDto(int DeckIndex);
