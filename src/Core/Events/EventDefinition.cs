using System.Collections.Immutable;

namespace RoguelikeCardGame.Core.Events;

public sealed record EventDefinition(
    string Id,
    string Name,
    string StartMessage,
    ImmutableArray<EventChoice> Choices,
    ImmutableArray<int> Tiers,
    EventRarity Rarity = EventRarity.Common,
    EventCondition? Condition = null)
{
    /// <summary>背景画像の ID（public/assets/backgrounds/events/<id>.png）。null ならイベント ID と同じ。</summary>
    public string? BackgroundId { get; init; }
}
