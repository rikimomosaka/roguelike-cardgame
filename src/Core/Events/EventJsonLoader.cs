using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using System.Text.Json;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Events;

public sealed class EventJsonException : Exception
{
    public EventJsonException(string message) : base(message) { }
    public EventJsonException(string message, Exception inner) : base(message, inner) { }
}

public static class EventJsonLoader
{
    public static EventDefinition Parse(string json)
    {
        JsonDocument doc;
        try { doc = JsonDocument.Parse(json); }
        catch (JsonException ex) { throw new EventJsonException("event JSON のパースに失敗しました。", ex); }

        using (doc)
        {
            var root = doc.RootElement;
            string id = GetString(root, "id");
            string name = GetString(root, "name");
            string startMessage = GetString(root, "startMessage");
            var tiers = ParseTiers(root, id);
            var firstActPool = OptString(root, "firstActPool") ?? FirstActPattern.Legacy.Id;
            if (firstActPool != "common" && FirstActPattern.Find(firstActPool) is null)
                throw new EventJsonException($"{id} の第1層パターンが不明です（{firstActPool}）。");
            var rarity = ParseEventRarity(GetString(root, "rarity"), id);
            EventCondition? eventCondition = null;
            if (root.TryGetProperty("condition", out var eventCondEl) && eventCondEl.ValueKind == JsonValueKind.Object)
                eventCondition = ParseCondition(eventCondEl, id);

            if (!root.TryGetProperty("choices", out var choicesEl) || choicesEl.ValueKind != JsonValueKind.Array)
                throw new EventJsonException($"event \"{id}\" に choices 配列がありません。");
            if (choicesEl.GetArrayLength() < 1)
                throw new EventJsonException($"event \"{id}\" の choices は 1 要素以上必要です。");

            var choices = ParseChoices(choicesEl, id);
            return new EventDefinition(id, name, startMessage, choices, tiers, rarity, eventCondition)
            {
                FirstActPool = firstActPool,
                BackgroundId = OptString(root, "backgroundId") is { Length: > 0 } bg ? bg : null,
            };
        }
    }

    private static ImmutableArray<EventChoice> ParseChoices(JsonElement choicesEl, string eventId)
    {
        var choices = ImmutableArray.CreateBuilder<EventChoice>();
        foreach (var ch in choicesEl.EnumerateArray())
        {
            string label = GetString(ch, "label");
            string resultMessage = OptString(ch, "resultMessage") ?? "";
            EventCondition? cond = null;
            if (ch.TryGetProperty("condition", out var condEl) && condEl.ValueKind == JsonValueKind.Object)
                cond = ParseCondition(condEl, eventId);
            var effects = ParseEffects(ch, eventId);
            bool hide = OptBool(ch, "hideWhenUnmet") ?? false;
            choices.Add(new EventChoice(label, cond, effects, resultMessage, hide));
        }
        return choices.ToImmutable();
    }

    private static ImmutableArray<int> ParseTiers(JsonElement root, string eventId)
    {
        if (!root.TryGetProperty("tiers", out var tiersEl) || tiersEl.ValueKind != JsonValueKind.Array)
            throw new EventJsonException($"event \"{eventId}\" に tiers 配列がありません。");
        var list = new List<int>();
        foreach (var t in tiersEl.EnumerateArray())
        {
            if (t.ValueKind != JsonValueKind.Number)
                throw new EventJsonException($"event \"{eventId}\" の tiers は整数配列でなければなりません。");
            int n = t.GetInt32();
            if (n < 1 || n > 3)
                throw new EventJsonException($"event \"{eventId}\" の tier {n} は 1..3 の範囲外。");
            list.Add(n);
        }
        return list.ToImmutableArray();
    }

    private static EventRarity ParseEventRarity(string raw, string eventId)
    {
        return raw.ToLowerInvariant() switch
        {
            "common" => EventRarity.Common,
            "uncommon" => EventRarity.Uncommon,
            "rare" => EventRarity.Rare,
            _ => throw new EventJsonException($"event \"{eventId}\" の rarity \"{raw}\" は無効。"),
        };
    }

    private static EventCondition ParseCondition(JsonElement el, string eventId)
    {
        string type = GetString(el, "type");
        return type switch
        {
            "minGold" => new EventCondition.MinGold(GetInt(el, "amount")),
            "minHp" => new EventCondition.MinHp(GetInt(el, "amount")),
            "minMaxHp" => new EventCondition.MinMaxHp(GetInt(el, "amount")),
            "hpPercentAtLeast" => new EventCondition.HpPercentAtLeast(GetInt(el, "percent")),
            "hpPercentAtMost" => new EventCondition.HpPercentAtMost(GetInt(el, "percent")),
            "hasRelic" => new EventCondition.HasRelic(GetString(el, "relicId")),
            "lacksRelic" => new EventCondition.LacksRelic(GetString(el, "relicId")),
            "minRelicCount" => new EventCondition.MinRelicCount(GetInt(el, "amount")),
            "deckCount" => new EventCondition.DeckCount(
                OptInt(el, "min") ?? 1, ParseFilter(el, eventId), OptInt(el, "max")),
            "minDeckSize" => new EventCondition.MinDeckSize(GetInt(el, "amount")),
            "character" => new EventCondition.Character(GetStringArray(el, "characterIds", eventId)),
            "characterClass" => new EventCondition.CharacterClassIs(
                ParseEnum<CharacterClass>(GetString(el, "characterClass"), eventId, "characterClass")),
            "act" => new EventCondition.ActRange(OptInt(el, "min") ?? 1, OptInt(el, "max") ?? 3),
            "hasPotion" => new EventCondition.HasPotion(OptString(el, "potionId") is { Length: > 0 } pid ? pid : null),
            "canExpandBackpack" => new EventCondition.CanExpandBackpack(),
            "all" => new EventCondition.All(ParseConditionArray(el, eventId)),
            "any" => new EventCondition.Any(ParseConditionArray(el, eventId)),
            "not" => new EventCondition.Not(el.TryGetProperty("condition", out var inner) && inner.ValueKind == JsonValueKind.Object
                ? ParseCondition(inner, eventId)
                : throw new EventJsonException($"event \"{eventId}\" の not 条件に condition がありません。")),
            _ => throw new EventJsonException($"event \"{eventId}\" の condition.type \"{type}\" は無効。")
        };
    }

    private static ImmutableArray<EventCondition> ParseConditionArray(JsonElement el, string eventId)
    {
        if (!el.TryGetProperty("conditions", out var arr) || arr.ValueKind != JsonValueKind.Array)
            throw new EventJsonException($"event \"{eventId}\" の all/any 条件に conditions 配列がありません。");
        return arr.EnumerateArray().Select(c => ParseCondition(c, eventId)).ToImmutableArray();
    }

    private static ImmutableArray<EventEffect> ParseEffects(JsonElement choiceEl, string eventId)
    {
        if (!choiceEl.TryGetProperty("effects", out var effs) || effs.ValueKind != JsonValueKind.Array)
            return ImmutableArray<EventEffect>.Empty;
        var list = new List<EventEffect>();
        foreach (var e in effs.EnumerateArray())
        {
            string type = GetString(e, "type");
            EventEffect effect = type switch
            {
                "gainGold" => new EventEffect.GainGold(GetInt(e, "amount")),
                "payGold" => new EventEffect.PayGold(GetInt(e, "amount")),
                "heal" => new EventEffect.Heal(GetInt(e, "amount")),
                "takeDamage" => new EventEffect.TakeDamage(GetInt(e, "amount")),
                "gainMaxHp" => new EventEffect.GainMaxHp(GetInt(e, "amount")),
                "loseMaxHp" => new EventEffect.LoseMaxHp(GetInt(e, "amount")),
                "payGoldPercent" => new EventEffect.PayGoldPercent(GetInt(e, "percent")),
                "healPercent" => new EventEffect.HealPercent(GetInt(e, "percent")),
                "fullHeal" => new EventEffect.FullHeal(),
                "takeDamagePercent" => new EventEffect.TakeDamagePercent(GetInt(e, "percent")),
                "modifyStat" => new EventEffect.ModifyStat(
                    ParseEnum<RunStat>(GetString(e, "stat"), eventId, "stat"), GetInt(e, "amount")),
                "gainRelicRandom" => new EventEffect.GainRelicRandom(ParseRarity(GetInt(e, "rarity"), eventId)),
                "gainRelic" => new EventEffect.GainRelic(
                    ParseMode(e, eventId, EventPickMode.Random),
                    OptString(e, "relicId") is { Length: > 0 } rid ? rid : null,
                    e.TryGetProperty("relicIds", out _) ? GetStringArray(e, "relicIds", eventId) : default,
                    OptInt(e, "rarity") is int rr && rr > 0 ? ParseRarity(rr, eventId) : null,
                    OptInt(e, "count") ?? 3),
                "loseRelic" => new EventEffect.LoseRelic(
                    ParseMode(e, eventId, EventPickMode.Random),
                    OptString(e, "relicId") is { Length: > 0 } lrid ? lrid : null),
                "grantCardReward" => new EventEffect.GrantCardReward(
                    OptString(e, "pool") is { Length: > 0 } pool ? ParseEnum<EventCardPool>(pool, eventId, "pool") : EventCardPool.Universal,
                    OptInt(e, "rarity") is int cr && cr > 0 ? ParseRarity(cr, eventId) : null,
                    OptString(e, "cardType") is { Length: > 0 } ct ? ParseEnum<CardType>(ct, eventId, "cardType") : null,
                    OptString(e, "keyword") is { Length: > 0 } kw ? kw : null),
                "gainCard" => new EventEffect.GainCard(
                    GetString(e, "cardId"), OptInt(e, "count") ?? 1, OptBool(e, "upgraded") ?? false),
                "gainLegendaryConsumable" => new EventEffect.GainLegendaryConsumable(),
                "removeCard" => ParseDeckOperation(e, EventDeckOperation.Remove, eventId),
                "upgradeCard" => ParseDeckOperation(e, EventDeckOperation.Upgrade, eventId),
                "duplicateCard" => ParseDeckOperation(e, EventDeckOperation.Duplicate, eventId),
                "transformCard" => ParseDeckOperation(e, EventDeckOperation.Transform, eventId),
                "engraveCard" => ParseEngrave(e, eventId),
                "gainPotion" => new EventEffect.GainPotion(
                    ParseMode(e, eventId, EventPickMode.Random),
                    OptString(e, "potionId") is { Length: > 0 } gpid ? gpid : null,
                    OptInt(e, "count") ?? 1),
                "losePotion" => new EventEffect.LosePotion(ParseMode(e, eventId, EventPickMode.Random)),
                "upgradePotion" => new EventEffect.UpgradePotion(
                    ParseMode(e, eventId, EventPickMode.Random),
                    OptInt(e, "count") ?? 1),
                "expandBackpack" => new EventEffect.ExpandBackpack(GetInt(e, "amount")),
                "nextBattle" => new EventEffect.NextBattle(new PendingBattleEffect(
                    Battles: OptInt(e, "battles") ?? 1,
                    Attack: OptInt(e, "attack") ?? 0,
                    Defense: OptInt(e, "defense") ?? 0,
                    Energy: OptInt(e, "energy") ?? 0,
                    Draw: OptInt(e, "draw") ?? 0,
                    SelfStatuses: ParseStatusMap(e, "selfStatuses", eventId),
                    EnemyStatuses: ParseStatusMap(e, "enemyStatuses", eventId),
                    EnemyHpPercent: OptInt(e, "enemyHpPercent") ?? 100)),
                "chance" => new EventEffect.Chance(ParseOutcomes(e, eventId)),
                "continue" => new EventEffect.Continue(
                    GetString(e, "message"),
                    e.TryGetProperty("choices", out var nextChoices) && nextChoices.ValueKind == JsonValueKind.Array
                        && nextChoices.GetArrayLength() > 0
                        ? ParseChoices(nextChoices, eventId)
                        : throw new EventJsonException($"event \"{eventId}\" の continue に choices がありません。")),
                "startBattle" => new EventEffect.StartBattle(GetString(e, "encounterId")),
                "revealMap" => new EventEffect.RevealMap(),
                "setUnknownRooms" => new EventEffect.SetUnknownRooms(
                    ParseEnum<TileKind>(GetString(e, "kind"), eventId, "kind")),
                _ => throw new EventJsonException($"event \"{eventId}\" の effect.type \"{type}\" は無効。")
            };
            list.Add(effect);
        }
        return list.ToImmutableArray();
    }

    private static EventEffect ParseDeckOperation(JsonElement e, EventDeckOperation operation, string eventId) =>
        new EventEffect.ModifyDeck(
            operation,
            ParseMode(e, eventId, EventPickMode.Choose),
            OptInt(e, "count") ?? 1,
            ParseFilter(e, eventId));

    /// <summary>
    /// デッキのカードに刻印する（2026-11-30〜）。"keyword"（例: bipolar）か "effect"（カード効果の JSON）のどちらか。
    /// 効果は読み込み時に一度カード効果として読めるか確かめ、元の JSON のまま持つ（デッキの保存データに入れるため）。
    /// </summary>
    private static EventEffect ParseEngrave(JsonElement e, string eventId)
    {
        string? keyword = OptString(e, "keyword") is { Length: > 0 } kw ? kw : null;
        string? effectJson = null;
        if (e.TryGetProperty("effect", out var effectEl) && effectEl.ValueKind == JsonValueKind.Object)
        {
            effectJson = effectEl.GetRawText();
            var parsed = CardEffectParser.ParseEffect(effectEl, message => new EventJsonException($"event \"{eventId}\": engraveCard effect: {message}"));
            if (parsed.Action == "augmentCards")
                throw new EventJsonException($"event \"{eventId}\": engraveCard cannot engrave augmentCards.");
        }
        // 効果があれば効果を刻む（作業台でキーワードが残っていても読めるように、キーワードは無視する）。
        if (effectJson is not null) keyword = null;
        if (keyword is null && effectJson is null)
            throw new EventJsonException($"event \"{eventId}\": engraveCard requires either keyword or effect.");
        if (keyword is not null && CardKeywords.Get(keyword) is null)
            throw new EventJsonException($"event \"{eventId}\": engraveCard keyword \"{keyword}\" is unknown.");
        var engrave = keyword is not null
            ? new DeckCardAugment(DeckCardAugment.KeywordKind, KeywordId: keyword)
            : new DeckCardAugment(DeckCardAugment.EffectKind, EffectJson: effectJson);
        return new EventEffect.ModifyDeck(
            EventDeckOperation.Engrave,
            ParseMode(e, eventId, EventPickMode.Choose),
            OptInt(e, "count") ?? 1,
            ParseFilter(e, eventId),
            engrave);
    }

    private static EventPickMode ParseMode(JsonElement e, string eventId, EventPickMode fallback) =>
        OptString(e, "mode") is { Length: > 0 } mode ? ParseEnum<EventPickMode>(mode, eventId, "mode") : fallback;

    private static EventCardFilter? ParseFilter(JsonElement e, string eventId)
    {
        if (!e.TryGetProperty("filter", out var f) || f.ValueKind != JsonValueKind.Object) return null;
        return new EventCardFilter(
            CardType: OptString(f, "cardType") is { Length: > 0 } ct ? ParseEnum<CardType>(ct, eventId, "filter.cardType") : null,
            Keyword: OptString(f, "keyword") is { Length: > 0 } kw ? kw : null,
            Basic: OptBool(f, "basic"),
            CardId: OptString(f, "cardId") is { Length: > 0 } id ? id : null,
            Rarity: OptInt(f, "rarity") is int r && r > 0 ? ParseRarity(r, eventId) : null,
            Upgraded: OptBool(f, "upgraded"));
    }

    private static ImmutableDictionary<string, int>? ParseStatusMap(JsonElement e, string key, string eventId)
    {
        if (!e.TryGetProperty(key, out var map) || map.ValueKind == JsonValueKind.Null) return null;
        if (map.ValueKind != JsonValueKind.Object)
            throw new EventJsonException($"event \"{eventId}\" の {key} は「状態異常 ID: 量」のオブジェクトにしてください。");
        var builder = ImmutableDictionary.CreateBuilder<string, int>(StringComparer.Ordinal);
        foreach (var prop in map.EnumerateObject())
        {
            if (prop.Value.ValueKind != JsonValueKind.Number)
                throw new EventJsonException($"event \"{eventId}\" の {key}.{prop.Name} は数値にしてください。");
            builder[prop.Name] = prop.Value.GetInt32();
        }
        return builder.Count == 0 ? null : builder.ToImmutable();
    }

    private static ImmutableArray<EventOutcome> ParseOutcomes(JsonElement e, string eventId)
    {
        if (!e.TryGetProperty("outcomes", out var arr) || arr.ValueKind != JsonValueKind.Array || arr.GetArrayLength() == 0)
            throw new EventJsonException($"event \"{eventId}\" の chance に outcomes がありません。");
        return arr.EnumerateArray()
            .Select(o => new EventOutcome(
                OptInt(o, "weight") ?? 1,
                ParseEffects(o, eventId),
                OptString(o, "resultMessage") ?? ""))
            .ToImmutableArray();
    }

    private static T ParseEnum<T>(string raw, string eventId, string field) where T : struct, Enum
    {
        if (Enum.TryParse<T>(raw, ignoreCase: true, out var value) && Enum.IsDefined(value)) return value;
        throw new EventJsonException($"event \"{eventId}\" の {field} \"{raw}\" は無効。");
    }

    private static ImmutableArray<string> GetStringArray(JsonElement el, string key, string eventId)
    {
        if (!el.TryGetProperty(key, out var arr) || arr.ValueKind != JsonValueKind.Array)
            throw new EventJsonException($"event \"{eventId}\" の {key} は文字列の配列にしてください。");
        return arr.EnumerateArray()
            .Where(v => v.ValueKind == JsonValueKind.String && !string.IsNullOrEmpty(v.GetString()))
            .Select(v => v.GetString()!)
            .ToImmutableArray();
    }

    private static string? OptString(JsonElement el, string key) =>
        el.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static int? OptInt(JsonElement el, string key) =>
        el.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetInt32() : null;

    private static bool? OptBool(JsonElement el, string key) =>
        el.TryGetProperty(key, out var v) && (v.ValueKind == JsonValueKind.True || v.ValueKind == JsonValueKind.False)
            ? v.GetBoolean()
            : null;

    private static CardRarity ParseRarity(int raw, string eventId)
    {
        if (!Enum.IsDefined(typeof(CardRarity), raw))
            throw new EventJsonException($"event \"{eventId}\" の rarity {raw} は無効。");
        return (CardRarity)raw;
    }

    private static string GetString(JsonElement el, string key)
    {
        if (!el.TryGetProperty(key, out var v) || v.ValueKind != JsonValueKind.String)
            throw new EventJsonException($"必須フィールド \"{key}\" (string) がありません。");
        return v.GetString()!;
    }

    private static int GetInt(JsonElement el, string key)
    {
        if (!el.TryGetProperty(key, out var v) || v.ValueKind != JsonValueKind.Number)
            throw new EventJsonException($"必須フィールド \"{key}\" (number) がありません。");
        return v.GetInt32();
    }
}
