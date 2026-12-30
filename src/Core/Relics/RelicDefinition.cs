using System.Collections.Generic;
using RoguelikeCardGame.Core.Cards;

namespace RoguelikeCardGame.Core.Relics;

/// <summary>レリックのマスター定義。</summary>
/// <param name="Implemented">
/// false の場合、エンジンは effects を一切処理しない（戦闘外・戦闘内とも no-op）。
/// プレイヤー所持・図鑑掲載は通常通り。description には [未実装] プレフィックスを付ける。
/// Phase 10 設計書（10.1.C）第 3-1 章参照。
/// </param>
/// <remarks>
/// Phase 10.5.L1.5: relic-level Trigger フィールドは削除された。発動タイミングは
/// 各 CardEffect.Trigger (per-effect) で指定する。1 個の relic で複数タイミングの
/// effect を持たせられるようになった。
/// </remarks>
public sealed record RelicDefinition(
    string Id,
    string Name,
    CardRarity Rarity,
    IReadOnlyList<CardEffect> Effects,
    string Description = "",
    bool Implemented = true)
{
    public UseLimit? UseLimit { get; init; }
    // 戦闘効果ごとの発動上限。0 は制限なし。常時・戦闘外には適用しない。
    public int UsesPerTurn { get; init; }
}
