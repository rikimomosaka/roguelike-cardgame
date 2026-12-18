using System.Collections.Generic;

namespace RoguelikeCardGame.Core.Data;

/// <summary>プレイアブルキャラのマスター定義。Phase 5 では "default" のみ使用。</summary>
public sealed record CharacterDefinition(
    string Id,
    string Name,
    int MaxHp,
    int StartingGold,
    int PotionSlotCount,
    IReadOnlyList<string> Deck,
    int HeightTier = 5,
    IReadOnlyList<CharacterSkillDefinition>? Skills = null,
    string? Description = null,
    string? TraitDescription = null,
    CharacterClass CharacterClass = CharacterClass.Striker,
    int EnergyPerTurn = 3,
    int DrawPerTurn = 5,
    CharacterTraitDefinition? Trait = null,
    int Attack = 0,
    int Defense = 0,
    IReadOnlyList<string>? OpeningActions = null,
    // キャラ選択・図鑑に出さない（チュートリアル専用の歌言つかさなど）。戦闘では普通のキャラと同じに扱う。
    bool Hidden = false,
    // 実装の陣（1 = 初期の 4 人、2 = 第二陣…）。図鑑・キャラ選択の並び順に使う（2026-12-04〜）。
    int ReleaseWave = 1,
    // カードの管理番号に使う、クラスの中での番号（セラ = 1 → "S1"、チュートリアルのつかさ = 0 → "S0"）。
    int CardCodeNumber = 0)
{
    /// <summary>
    /// 登場時行動（戦闘開始時、敵の登場時行動の後・プレイヤーの操作の前に使うカード ID。記載順）。
    /// 今はどのキャラにも設定していないが、設定すれば動く。
    /// </summary>
    public IReadOnlyList<string> EffectiveOpeningActions =>
        OpeningActions ?? System.Array.Empty<string>();

    public IReadOnlyList<CharacterSkillDefinition> EffectiveSkills =>
        Skills ?? System.Array.Empty<CharacterSkillDefinition>();

    /// <summary>
    /// 表示の並び順: 実装の陣 → クラス（ストライカー → ガーディアン → タクティシャン → エンハンサー）→ ID。
    /// 図鑑やキャラ選択など、キャラを並べる所はすべてこの順にする。
    /// </summary>
    public static IEnumerable<CharacterDefinition> InDisplayOrder(IEnumerable<CharacterDefinition> characters) =>
        System.Linq.Enumerable.ThenBy(
            System.Linq.Enumerable.ThenBy(
                System.Linq.Enumerable.OrderBy(characters, c => c.ReleaseWave),
                c => (int)c.CharacterClass),
            c => c.Id, System.StringComparer.Ordinal);
}
