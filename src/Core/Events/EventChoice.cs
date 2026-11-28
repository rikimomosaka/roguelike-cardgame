using System.Collections.Immutable;

namespace RoguelikeCardGame.Core.Events;

/// <param name="HideWhenUnmet">条件を満たさない時に選択肢自体を出さない（false なら押せない状態で出す）。</param>
public sealed record EventChoice(
    string Label,
    EventCondition? Condition,
    ImmutableArray<EventEffect> Effects,
    string ResultMessage = "",
    bool HideWhenUnmet = false);
