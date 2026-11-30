using RoguelikeCardGame.Core.Cards;

namespace RoguelikeCardGame.Core.Battle.State;

/// <summary>
/// カード 1 枚に刻印で後から足された能力。カード個体について領域を移動する。
/// - Kind = "keyword": キーワードとその数（例: 双究）。<see cref="KeywordId"/> と <see cref="Count"/> を使う。
/// - Kind = "effect": 効果そのもの（例: 1枚引く）。<see cref="Effect"/> を使う。カードの効果の後に実行する。
/// 刻印した能力は、そのカードを使った時（発動後）に消える（2026-11-30〜。docs/current-phase-spec.md）。
/// </summary>
public sealed record CardAugment(string Kind, string KeywordId, int Count)
{
    public const string KeywordKind = "keyword";
    public const string EffectKind = "effect";

    /// <summary>Kind = "effect" のときの効果。</summary>
    public CardEffect? Effect { get; init; }

    public static CardAugment ForEffect(CardEffect effect) =>
        new(EffectKind, string.Empty, 1) { Effect = effect };
}
