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
    /// <summary>第1層だけに適用。第2層以降の候補は従来どおり Tiers で決める。</summary>
    public string FirstActPool { get; init; } = "common";

    public bool AppearsIn(int act, string firstActPatternId) =>
        !Tiers.IsDefault && Tiers.Contains(act)
        && (act != 1 || FirstActPool == "common" || FirstActPool == firstActPatternId);

    /// <summary>背景画像の ID（public/assets/backgrounds/events/<id>.png）。null ならイベント ID と同じ。</summary>
    public string? BackgroundId { get; init; }
}
