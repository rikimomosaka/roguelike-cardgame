using System.Collections.Immutable;
using System.Text.Json.Nodes;

namespace RoguelikeCardGame.Core.Cards;

/// <summary>
/// 削除したカード（2026-12-02）。どのキャラのデッキ・報酬・イベント・敵からも使われていない旧カード（ストライク・防御）。
/// 古いセーブ（ラン）に残っていても読めるように、読み込む時に置き換える（<see cref="SanitizeRunJson"/>）。
/// 図鑑・履歴に残った ID はそのまま（表示側は名前だけ出す）。
/// </summary>
public static class RetiredCards
{
    /// <summary>削除したカードの ID と、表示に使う名前。</summary>
    public static readonly ImmutableDictionary<string, string> Names = ImmutableDictionary.CreateRange(new[]
    {
        KeyValuePair.Create("strike", "ストライク"),
        KeyValuePair.Create("defend", "防御"),
    });

    public static bool IsRetired(string cardId) => Names.ContainsKey(cardId);

    /// <summary>
    /// 置き換え先のカード ID（null は取り除く）。ストライク・防御は、そのキャラのクラスの「攻撃の基本」「防御の基本」にする。
    /// </summary>
    public static string? Replacement(string cardId, string? characterId) => cardId switch
    {
        "strike" => $"{ClassPrefix(characterId)}_basic_attack",
        "defend" => $"{ClassPrefix(characterId)}_basic_defense",
        _ => null,
    };

    /// <summary>キャラ ID からクラスの接頭辞（striker / guardian / tactician / enhancer）。分からなければ striker。</summary>
    private static string ClassPrefix(string? characterId)
    {
        if (string.IsNullOrEmpty(characterId)) return "striker";
        foreach (var prefix in new[] { "striker", "guardian", "tactician", "enhancer" })
            if (characterId.StartsWith(prefix + "_", StringComparison.Ordinal)) return prefix;
        return "striker";
    }

    /// <summary>
    /// ラン（セーブ）の JSON から削除したカードを置き換える。デッキ（主人公・パーティの各メンバー）、見たカード、
    /// 進行中の報酬の候補、商人の品ぞろえが対象。変えた所があれば true。
    /// </summary>
    public static bool SanitizeRunJson(JsonObject run)
    {
        bool changed = false;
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
                choices[i] = Replacement(id, hostCharacter) ?? $"{ClassPrefix(hostCharacter)}_basic_attack";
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
