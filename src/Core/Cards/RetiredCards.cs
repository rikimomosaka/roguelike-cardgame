using System.Collections.Immutable;
using System.Text.Json.Nodes;

namespace RoguelikeCardGame.Core.Cards;

/// <summary>
/// 廃止・統合したカードの ID を管理する。
/// 古いセーブ（ラン）に残っていても読めるように、読み込む時に置き換える（<see cref="SanitizeRunJson"/>）。
/// 図鑑・履歴の保存内容は変更しない。
/// </summary>
public static class RetiredCards
{
    /// <summary>削除したカードの ID と、表示に使う名前。</summary>
    public static readonly ImmutableDictionary<string, string> Names = ImmutableDictionary.CreateRange(new[]
    {
        KeyValuePair.Create("strike", "ストライク"),
        KeyValuePair.Create("defend", "防御"),
    });

    // つかさ専用と入れ替え前の汎用。旧ランでは同じレア度の新しい汎用に移す。
    private static readonly ImmutableDictionary<string, string> StrikerReplacements = ImmutableDictionary<string, string>.Empty
        .Add("striker_tsukasa_downbeat", "striker_common_falcon_dive")
        .Add("striker_tsukasa_count_in", "striker_common_morning_dew")
        .Add("striker_tsukasa_syncope", "striker_rare_twin_falls")
        .Add("striker_tsukasa_refrain", "striker_rare_returning_wind")
        .Add("striker_tsukasa_starfall", "striker_epic_hailstorm")
        .Add("striker_tsukasa_ovation", "striker_epic_war_horn")
        .Add("striker_common_ukemi", "striker_common_falcon_dive")
        .Add("striker_common_guard_form", "striker_common_morning_dew")
        .Add("striker_rare_riptide", "striker_rare_twin_falls")
        .Add("striker_rare_tempering", "striker_rare_returning_wind")
        .Add("striker_epic_falling_peak", "striker_epic_hailstorm")
        .Add("striker_epic_iron_vow", "striker_epic_war_horn");

    /// <summary>図鑑の応答から外す旧プールの ID。ユニバーサルの旧レジェンダリーに後継はない。</summary>
    public static readonly ImmutableHashSet<string> ArchivedPoolIds = ImmutableHashSet.Create(
        "universal_legend_black_sun", "universal_legend_eternal_ice", "universal_legend_judgement",
        "universal_legend_orrery", "universal_legend_phoenix", "universal_legend_star_forge",
        "universal_legend_timekeeper", "universal_legend_twin_dragons", "universal_legend_world_tree")
        .Union(StrikerReplacements.Keys);

    /// <summary>
    /// ID を付け替えたカード（2026-12-05）。「攻撃の基本」「防御の基本」はクラスごとに同じ内容の 4 枚があったのを、
    /// ユニバーサルの 1 枚ずつにまとめた。古いセーブでは、どこに出てきても新しい ID に読み替える。
    /// </summary>
    public static readonly ImmutableDictionary<string, string> Renamed = ImmutableDictionary.CreateRange(
        new[] { "striker", "guardian", "tactician", "enhancer" }.SelectMany(prefix => new[]
        {
            KeyValuePair.Create($"{prefix}_basic_attack", BasicAttackId),
            KeyValuePair.Create($"{prefix}_basic_defense", BasicDefenseId),
        }))
        // 旧固定召喚が残るランは、手札・召喚中を含めて同じコストの現行サモン形式に移す。
        .Add("starter_summon_3", "summon.wisp.r1.c3.hf")
        .Add("enemy_kyoshoku_c03_yellow_ally", "enemy_kyoshoku_c03_yellow")
        .AddRange(StrikerReplacements);

    public const string BasicAttackId = "universal_basic_attack";
    public const string BasicDefenseId = "universal_basic_defense";

    public static bool IsRetired(string cardId) => Names.ContainsKey(cardId);

    /// <summary>
    /// 置き換え先のカード ID（null は取り除く）。ストライク・防御は「攻撃の基本」「防御の基本」にする。
    /// </summary>
    public static string? Replacement(string cardId, string? characterId) => cardId switch
    {
        "strike" => BasicAttackId,
        "defend" => BasicDefenseId,
        _ => Renamed.GetValueOrDefault(cardId),
    };

    /// <summary>付け替えた ID を、JSON のどこにあっても（デッキ・進行中の戦闘の山・報酬の候補など）新しい ID にする。</summary>
    private static bool RenameEverywhere(JsonNode? node)
    {
        bool changed = false;
        switch (node)
        {
            case JsonObject obj:
                foreach (var key in obj.Select(pair => pair.Key).ToList())
                {
                    if (obj[key] is JsonValue value && value.TryGetValue<string>(out var text) && Renamed.TryGetValue(text, out var renamed))
                    {
                        obj[key] = renamed;
                        changed = true;
                    }
                    else changed |= RenameEverywhere(obj[key]);
                }
                break;
            case JsonArray array:
                for (int i = 0; i < array.Count; i++)
                {
                    if (array[i] is JsonValue value && value.TryGetValue<string>(out var text) && Renamed.TryGetValue(text, out var renamed))
                    {
                        array[i] = renamed;
                        changed = true;
                    }
                    else changed |= RenameEverywhere(array[i]);
                }
                break;
        }
        return changed;
    }

    /// <summary>
    /// ラン（セーブ）の JSON から削除したカードを置き換える。デッキ（主人公・パーティの各メンバー）、見たカード、
    /// 進行中の報酬の候補、商人の品ぞろえが対象。変えた所があれば true。
    /// </summary>
    public static bool SanitizeRunJson(JsonObject run)
    {
        bool changed = RenameEverywhere(run);
        string? hostCharacter = run["characterId"]?.GetValue<string>();
        changed |= SanitizeDeck(run["deck"] as JsonArray, hostCharacter);
        changed |= RemoveIds(run["seenCardBaseIds"] as JsonArray);
        if (run["partyMembers"] is JsonArray members)
        {
            foreach (var member in members.OfType<JsonObject>())
            {
                string? character = member["characterId"]?.GetValue<string>() ?? hostCharacter;
                changed |= SanitizeDeck(member["deck"] as JsonArray, character);
                changed |= RemoveIds(member["seenCardBaseIds"] as JsonArray);
            }
        }
        if (run["activeReward"] is JsonObject reward && reward["cardChoices"] is JsonArray choices)
        {
            for (int i = 0; i < choices.Count; i++)
            {
                if (choices[i]?.GetValue<string>() is not { } id || !IsRetired(id)) continue;
                choices[i] = Replacement(id, hostCharacter) ?? BasicAttackId;
                changed = true;
            }
        }
        if (run["activeMerchant"] is JsonObject merchant && merchant["cards"] is JsonArray offers)
        {
            for (int i = offers.Count - 1; i >= 0; i--)
            {
                if (offers[i] is JsonObject offer && offer["id"]?.GetValue<string>() is { } id && IsRetired(id))
                {
                    offers.RemoveAt(i);
                    changed = true;
                }
            }
        }
        return changed;
    }

    private static bool SanitizeDeck(JsonArray? deck, string? characterId)
    {
        if (deck is null) return false;
        bool changed = false;
        for (int i = deck.Count - 1; i >= 0; i--)
        {
            if (deck[i] is not JsonObject card || card["id"]?.GetValue<string>() is not { } id || !IsRetired(id)) continue;
            var replacement = Replacement(id, characterId);
            if (replacement is null) deck.RemoveAt(i);
            else card["id"] = replacement;
            changed = true;
        }
        return changed;
    }

    private static bool RemoveIds(JsonArray? ids)
    {
        if (ids is null) return false;
        bool changed = false;
        for (int i = ids.Count - 1; i >= 0; i--)
        {
            if (ids[i]?.GetValue<string>() is { } id && IsRetired(id))
            {
                ids.RemoveAt(i);
                changed = true;
            }
        }
        return changed;
    }
}
