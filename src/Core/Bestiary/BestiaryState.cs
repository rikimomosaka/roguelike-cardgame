using System.Collections.Immutable;

namespace RoguelikeCardGame.Core.Bestiary;

/// <summary>アカウント単位で発見済み ID を蓄積する図鑑ステート。</summary>
public sealed record BestiaryState(
    int SchemaVersion,
    ImmutableHashSet<string> DiscoveredCardBaseIds,
    ImmutableHashSet<string> DiscoveredRelicIds,
    ImmutableHashSet<string> DiscoveredPotionIds,
    ImmutableHashSet<string> EncounteredEnemyIds)
{
    public const int CurrentSchemaVersion = 1;

    /// <summary>
    /// ランから持ち帰ったサモンカード（手に入れた順。同じ物も 1 枚ずつ残す。HP は満タン）。
    /// 古い保存には無い（空として読む）。
    /// </summary>
    public ImmutableArray<string> SummonCollection { get; init; } = ImmutableArray<string>.Empty;

    public static BestiaryState Empty { get; } = new(
        CurrentSchemaVersion,
        ImmutableHashSet<string>.Empty,
        ImmutableHashSet<string>.Empty,
        ImmutableHashSet<string>.Empty,
        ImmutableHashSet<string>.Empty);
}
