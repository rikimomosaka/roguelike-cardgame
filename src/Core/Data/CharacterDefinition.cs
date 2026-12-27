using System.Collections.Generic;
using System.Linq;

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
    // 実装の陣。表示順が未指定のキャラ同士の並べ替えに使う。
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

    public bool Preparing { get; init; }

    // 未実装の枠は並び順だけを予約し、一覧には実在する定義だけを返す。
    private static readonly string[] DisplayOrder = [
        "default",       "guardian_mireille", "tactician_yuno", "enhancer_lyra",
        "striker_shion", "guardian_sylvie",   "tactician_theo", "enhancer_ceres",
        "striker_cain",  "guardian_baldo",    "tactician_arle", "enhancer_lilith",
    ];

    public static int DisplayRank(string id)
    {
        int index = System.Array.IndexOf(DisplayOrder, id);
        return index < 0 ? int.MaxValue : index;
    }

    public static IEnumerable<CharacterDefinition> InDisplayOrder(IEnumerable<CharacterDefinition> characters) =>
        characters.OrderBy(c => DisplayRank(c.Id))
            .ThenBy(c => c.ReleaseWave)
            .ThenBy(c => c.CharacterClass)
            .ThenBy(c => c.Id, System.StringComparer.Ordinal);
}
