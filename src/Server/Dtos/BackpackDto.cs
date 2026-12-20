namespace RoguelikeCardGame.Server.Dtos;

public sealed record BattleBackpackDto(
    int Width, int Height, IReadOnlyList<Core.PackItem> Items,
    IReadOnlyDictionary<int, BattleCardInstanceDto> Cards,
    IReadOnlyDictionary<int, string?> Restrictions,
    IReadOnlyDictionary<int, string?>? Targets = null,
    IReadOnlyDictionary<int, Dictionary<int, Core.Potions.Alchemy.Recipe>>? Recipes = null,
    bool CanDrawPotions = false, bool BrewingBlocked = false);

public sealed record BackpackRequestDto(
    string Action, int? ItemId = null, Core.PackPosition? Position = null,
    int[]? Confirmed = null, string? CardId = null, int? RewardCardId = null);

public sealed record BattleBackpackRequestDto(
    int? ItemId, Core.PackPosition? Position, int[]? Confirmed,
    string? ParticipantId, string? ActorInstanceId, string CommandId, long? ExpectedRevision,
    string? Action = null, int? SecondItemId = null);
