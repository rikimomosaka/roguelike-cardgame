using System.Collections.Generic;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Data;

/// <summary>
/// 1 回の戦闘で同時に出現する敵 ID の組。Act / Tier（= <see cref="EncounterPool"/>）とひもづく。
/// </summary>
public sealed record EncounterDefinition(
    string Id,
    EncounterPool Pool,
    IReadOnlyList<string> EnemyIds)
{
    public string? FieldId { get; init; }
    public string? BackgroundId { get; init; }
    public bool EventOnly { get; init; }
    public string FirstActPool { get; init; } = FirstActPattern.Legacy.Id;

    public bool InRotation(FirstActPattern pattern) =>
        !EventOnly && (Pool.Act != 1 || FirstActPool == pattern.Id);
}
