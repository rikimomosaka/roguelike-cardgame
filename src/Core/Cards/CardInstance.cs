using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Serialization;

namespace RoguelikeCardGame.Core.Cards;

/// <summary>
/// RunState.Deck の要素。カード ID と強化状態を持つ。
/// マスター定義は DataCatalog.Cards[Id] で引く。
/// </summary>
public sealed record CardInstance(string Id, bool Upgraded = false)
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool Carried { get; init; }

    /// <summary>
    /// ラン中（イベントなど）に刻印されたもの。毎バトル、刻印された状態で始まる
    /// （バトル中に使うとそのバトルの間だけ消え、次のバトルでは戻る）。
    /// 強化しても残り、変化（別のカードになる）では消える。null は刻印なし。
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<DeckCardAugment>? Augments { get; init; }

    [JsonIgnore]
    public IReadOnlyList<DeckCardAugment> EffectiveAugments =>
        Augments ?? System.Array.Empty<DeckCardAugment>();

    /// <summary>刻印を足す。</summary>
    public CardInstance AddAugment(DeckCardAugment augment) =>
        this with { Augments = EffectiveAugments.Append(augment).ToArray() };

    /// <summary>値として比較する（刻印の中身まで含める）。</summary>
    public bool Equals(CardInstance? other) =>
        other is not null
        && Id == other.Id
        && Upgraded == other.Upgraded
        && EffectiveAugments.SequenceEqual(other.EffectiveAugments);

    public override int GetHashCode() =>
        System.HashCode.Combine(Id, Upgraded, EffectiveAugments.Count);
}

/// <summary>
/// デッキのカードに刻印されたもの（保存データに残る）。
/// - Kind = "keyword": <see cref="KeywordId"/>（例: bipolar）と <see cref="Count"/>。
/// - Kind = "effect": <see cref="EffectJson"/>（カード効果の JSON。バトル開始時に読み込む）。
/// 効果は元データの JSON のまま持つ（保存形式をカード効果の型の変更から切り離すため）。
/// </summary>
public sealed record DeckCardAugment(
    string Kind,
    string? KeywordId = null,
    int Count = 1,
    string? EffectJson = null)
{
    public const string KeywordKind = "keyword";
    public const string EffectKind = "effect";
}
