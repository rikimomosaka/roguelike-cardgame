using System.Collections;
using System.Collections.Generic;
using System.Diagnostics.CodeAnalysis;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Summons;

/// <summary>
/// カードの辞書。並べる時（Keys / Values / Count / foreach）はデータにあるカードだけ、
/// ID で引く時（[] / TryGetValue / ContainsKey）はサモンカードも定義を作って返す。
/// </summary>
internal sealed class SummonCardDictionary : IReadOnlyDictionary<string, CardDefinition>
{
    private readonly IReadOnlyDictionary<string, CardDefinition> _inner;
    private readonly DataCatalog _catalog;

    public SummonCardDictionary(IReadOnlyDictionary<string, CardDefinition> inner, DataCatalog catalog)
    {
        _inner = inner;
        _catalog = catalog;
    }

    /// <summary>包みを外して、データにあるカードの辞書だけにする。</summary>
    public static IReadOnlyDictionary<string, CardDefinition> Unwrap(IReadOnlyDictionary<string, CardDefinition> cards) =>
        cards is SummonCardDictionary wrapped ? wrapped._inner : cards;

    public CardDefinition this[string key] =>
        TryGetValue(key, out var definition) ? definition : throw new KeyNotFoundException($"card '{key}' not found");

    public IEnumerable<string> Keys => _inner.Keys;
    public IEnumerable<CardDefinition> Values => _inner.Values;
    public int Count => _inner.Count;

    public bool ContainsKey(string key) => TryGetValue(key, out _);

    public bool TryGetValue(string key, [MaybeNullWhen(false)] out CardDefinition value) =>
        _catalog.TryGetCard(key, out value);

    public IEnumerator<KeyValuePair<string, CardDefinition>> GetEnumerator() => _inner.GetEnumerator();
    IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
}
