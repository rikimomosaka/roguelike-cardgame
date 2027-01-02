namespace RoguelikeCardGame.Core.Cards;

/// <summary>
/// CardTextFormatter が context-aware に [N:N|up/down] マーカーを出すために
/// 受け取る、actor のスタタス snapshot。Phase 10.5.C で導入。
///
/// battle 中の hero (caster) の statuses (strength/weak/dexterity) を渡し、
/// formatter が attack / block の amount を adjust した結果を base と比較して
/// 上振れなら |up、下振れなら |down のマーカーを emit する。
/// </summary>
/// <param name="Strength">attack に加算される攻勢</param>
/// <param name="Weak"><![CDATA[>0 なら attack に 0.75 倍 (floor)]]></param>
/// <param name="Dexterity">block に加算される守勢</param>
public sealed record CardActorContext(
    int Strength,
    int Weak,
    int Dexterity)
{
    /// <summary>
    /// context 不明時のデフォルト。catalog 表示や既存 Format(def, upgraded) API の
    /// 内部委譲先として使う。すべてのフィールドが 0 なので AdjustAmount は
    /// base と同値を返し、結果として無修飾 [N:N] のみが emit される。
    /// </summary>
    public static readonly CardActorContext Empty = new(0, 0, 0);

    /// <summary>試遊・ランごとに異なる薬の名前を解決する。未指定なら組込版。</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public Data.DataCatalog? Catalog { get; init; }

    /// <summary>使用者の攻撃力（分かる場合）。"selfAttack" 参照の効果量を具体値で表示する。</summary>
    public int? AttackPower { get; init; }

    /// <summary>使用者の守備力（分かる場合）。"selfDefense" 参照の効果量を具体値で表示する。</summary>
    public int? DefensePower { get; init; }

    /// <summary>調合に続く効果は、調合後の配置を使って表示する。</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public BackpackState? Backpack { get; init; }

    /// <summary>使用者の除外にあるカードの枚数。</summary>
    public int? ExhaustCount { get; init; }

    /// <summary>使用者の元気（アタック 1.5 倍）。2026-12-03〜、カードの数値にも反映する。</summary>
    public int Vigor { get; init; }

    /// <summary>使用者の位相（静 0.5 倍・動 1.5 倍）。2026-12-03〜、カードの数値にも反映する。</summary>
    public RoguelikeCardGame.Core.Battle.State.ActorPhase Phase { get; init; }
}
