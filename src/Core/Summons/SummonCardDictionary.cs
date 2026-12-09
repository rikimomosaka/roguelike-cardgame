using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics.CodeAnalysis;
using System.Linq;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Summons;

/// <summary>
/// カードの辞書。並べる時（Keys / Values / Count / foreach）はデータにあるカードだけ、
/// ID で引く時（[] / TryGetValue / ContainsKey）はサモンカードも定義を作って返す。
/// 書き込み（テストがカードを足す時など）は、元の辞書へそのまま渡す。
/// </summary>
internal sealed class SummonCardDictionary :
    IReadOnlyDictionary<string, CardDefinition>,
    IDictionary<string, CardDefinition>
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

    private IDictionary<string, CardDefinition> Writable =>
        _inner as IDictionary<string, CardDefinition>
        ?? throw new NotSupportedException("このカードの辞書は書き換えられません。");

    public CardDefinition this[string key]
    {
        get => TryGetValue(key, out var definition)
            ? definition
            : throw new KeyNotFoundException($"card '{key}' not found");
        set => Writable[key] = value;
    }

    public IEnumerable<string> Keys => _inner.Keys;
    public IEnumerable<CardDefinition> Values => _inner.Values;
    ICollection<string> IDictionary<string, CardDefinition>.Keys => _inner.Keys.ToList();
    ICollection<CardDefinition> IDictionary<string, CardDefinition>.Values => _inner.Values.ToList();
    public int Count => _inner.Count;
    public bool IsReadOnly => _inner is not IDictionary<string, CardDefinition> writable || writable.IsReadOnly;

    public bool ContainsKey(string key) => TryGetValue(key, out _);

    public bool TryGetValue(string key, [MaybeNullWhen(false)] out CardDefinition value) =>
        _catalog.TryGetCard(key, out value);

    public void Add(string key, CardDefinition value) => Writable.Add(key, value);
    public bool Remove(string key) => Writable.Remove(key);
    public void Add(KeyValuePair<string, CardDefinition> item) => Writable.Add(item);
    public void Clear() => Writable.Clear();
    public bool Contains(KeyValuePair<string, CardDefinition> item) => _inner.Contains(item);
    public void CopyTo(KeyValuePair<string, CardDefinition>[] array, int arrayIndex)
    {
        foreach (var pair in _inner) array[arrayIndex++] = pair;
    }
    public bool Remove(KeyValuePair<string, CardDefinition> item) => Writable.Remove(item);

    public IEnumerator<KeyValuePair<string, CardDefinition>> GetEnumerator() => _inner.GetEnumerator();
    IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
}
