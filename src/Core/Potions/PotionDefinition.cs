using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Core.Cards;

namespace RoguelikeCardGame.Core.Potions;

/// <summary>ポーションのマスター定義。</summary>
public sealed record PotionDefinition(
    string Id,
    string Name,
    CardRarity Rarity,
    IReadOnlyList<CardEffect> Effects,
    int UsesPerTurn = 0,
    IReadOnlyList<CardEffect>? UpgradedEffects = null,
    string Shape = "#",
    bool IsPotion = true,
    int ReagentWeight = 0,
    int? RandomChance = null)
{
    public UseLimit? UseLimit { get; init; }
    public string Describe(CardActorContext context, int usesThisTurn = 0, bool brewed = false)
    {
        var keywords = new List<string>();
        if (!IsUsableOutsideBattle) keywords.Add("battleOnly");
        if (brewed) keywords.Add(CardKeywords.Brewed);
        var randomText = ReferenceEquals(Alchemy.Medicines.GetValueOrDefault(Id), this) ? Alchemy.RandomEffectText(Id)
            : RandomChance is int chance
            ? $"{chance}%の確率で次のうち1つを等確率で付与。\n" +
              string.Join("／", Effects.Select(e => CardTextFormatter.FormatUsableEffects([e], [], context, 0, 0)))
            : null;
        var text = UseLimit.Prefix(UseLimit, null) + CardTextFormatter.FormatUsableEffects(
            randomText == null ? Effects : [], keywords, context, UsesPerTurn, usesThisTurn);
        return randomText == null ? text : text + "\n" + randomText;
    }

    // ===== 強化形態（2026-12-05〜） =====
    // ポーションもカードと同じく強化形態を持つ。持ち物（BackpackState）では ID の末尾に "+" を付けて表す
    // （例: "energy_potion+"）。名前の末尾にも "+" が付く。
    // 強化後の効果は upgradedEffects で決められる。決めていなければ、強化前の効果を 2 回繰り返す
    // （エナジー+2 なら、エナジー+2 をもう一度で結果的に +4）。
    // 強化する手段（イベントの upgradePotion、今後の配合など）は、持ち物の ID を UpgradedIdOf に替えるだけ。

    public const string UpgradedSuffix = "+";

    /// <summary>持ち物の ID が強化形態か（末尾が "+"）。</summary>
    public static bool IsUpgradedId(string id) => id.EndsWith(UpgradedSuffix, System.StringComparison.Ordinal);

    /// <summary>強化形態の ID から元の ID を得る（強化していなければそのまま）。</summary>
    public static string BaseIdOf(string id) => IsUpgradedId(id) ? id[..^UpgradedSuffix.Length] : id;

    /// <summary>その ID の強化形態の ID。</summary>
    public static string UpgradedIdOf(string id) => BaseIdOf(id) + UpgradedSuffix;

    /// <summary>この定義が強化形態か。</summary>
    public bool IsUpgraded => IsUpgradedId(Id);

    /// <summary>強化した時の効果（決めていなければ強化前の効果を 2 回繰り返す）。</summary>
    public IReadOnlyList<CardEffect> EffectsWhenUpgraded =>
        UpgradedEffects is { Count: > 0 } ? UpgradedEffects : Effects.Concat(Effects).ToArray();

    /// <summary>強化形態の定義（ID・名前の末尾に "+"、効果は強化後のもの）。既に強化形態ならそのまま。</summary>
    public PotionDefinition AsUpgraded() => IsUpgraded
        ? this
        : this with
        {
            Id = UpgradedIdOf(Id),
            Name = Name + UpgradedSuffix,
            Effects = EffectsWhenUpgraded,
            UpgradedEffects = null,
        };

    /// <summary>
    /// 戦闘外で使用可能か。effects のいずれかが BattleOnly=false なら true。
    /// 全 effect が BattleOnly=true なら false（マップ画面でグレーアウト）。
    /// Phase 10 設計書（10.1.C）第 3-3 章参照。
    /// </summary>
    public bool IsUsableOutsideBattle => Effects.Any(e => !e.BattleOnly);

    /// <summary>
    /// 対象を選んで使うポーションなら、その側（単体の効果の側）。対象を取らなければ null。
    /// 戦闘画面で「使う」を選んだあと、狙う相手をクリックで決めるのに使う（2026-12-04〜）。
    /// </summary>
    public bool TargetsEitherSide => Effects.Any(e => e.Action == "clearCharge");
    public EffectSide? TargetSide =>
        Effects.FirstOrDefault(e => e.Scope == EffectScope.Single && e.Side is not null)?.Side;
}
