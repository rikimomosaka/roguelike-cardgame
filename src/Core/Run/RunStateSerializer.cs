using System;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using RoguelikeCardGame.Core.Json;

namespace RoguelikeCardGame.Core.Run;

/// <summary>RunState JSON のパース失敗を表す例外。</summary>
public sealed class RunStateSerializerException : Exception
{
    public RunStateSerializerException(string message) : base(message) { }
    public RunStateSerializerException(string message, Exception inner) : base(message, inner) { }
}

/// <summary>RunState ⇔ JSON 文字列の変換。ファイル I/O は Server 側の ISaveRepository が担当。</summary>
public static class RunStateSerializer
{
    public static string Serialize(RunState state)
    {
        ArgumentNullException.ThrowIfNull(state);
        RunState prepared;
        try
        {
            prepared = RunPartyAccess.CaptureRootIntoHost(state);
        }
        catch (Exception ex) when (ex is InvalidOperationException or ArgumentException)
        {
            throw new RunStateSerializerException(
                "RunState party projection failed before serialization.", ex);
        }
        ValidateState(prepared, "before serialization");
        try
        {
            return JsonSerializer.Serialize(prepared, JsonOptions.Default);
        }
        catch (Exception ex) when (ex is JsonException or NotSupportedException)
        {
            throw new RunStateSerializerException("RunState JSON serialization failed.", ex);
        }
    }

    public static RunState Deserialize(string json)
    {
        JsonNode? node;
        try { node = JsonNode.Parse(json); }
        catch (JsonException ex)
        { throw new RunStateSerializerException("RunState JSON のパースに失敗しました。", ex); }

        if (node is not JsonObject obj)
            throw new RunStateSerializerException("RunState JSON のルートがオブジェクトではありません。");

        int version;
        try
        {
            version = obj["schemaVersion"]?.GetValue<int>()
                ?? throw new RunStateSerializerException("schemaVersion is missing.");
        }
        catch (RunStateSerializerException) { throw; }
        catch (Exception ex) when (ex is InvalidOperationException or FormatException or JsonException)
        {
            throw new RunStateSerializerException("schemaVersion is invalid.", ex);
        }

        if (version == 3) { obj = MigrateV3ToV4(obj); version = 4; }
        if (version == 4) { obj = MigrateV4ToV5(obj); version = 5; }
        if (version == 5) { obj = MigrateV5ToV6(obj); version = 6; }
        if (version == 6) { obj = MigrateV6ToV7(obj); version = 7; }
        if (version == 7) { obj = MigrateV7ToV8(obj); version = 8; }
        if (version == 8) { obj = MigrateV8ToV9(obj); version = 9; }
        if (version == 9) { obj = MigrateV9ToV10(obj); version = 10; }
        if (version == 10) { MigrateV10ToV11(obj); version = 11; }
        if (version == 11) { MigrateV11ToV12(obj); version = 12; }
        bool restoreBattles = version == 12 || obj.ContainsKey("encounterQueueWeak") || obj.ContainsKey("encounterQueueStrong");
        if (version == 12) { version = 13; obj["schemaVersion"] = version; }
        if (restoreBattles)
        {
            obj["encounterQueueEarly"] ??= Clone(obj, "encounterQueueWeak") ?? new JsonArray();
            obj["encounterQueueLate"] ??= Clone(obj, "encounterQueueStrong") ?? new JsonArray();
            obj.Remove("encounterQueueWeak");
            obj.Remove("encounterQueueStrong");
        }
        if (version != RunState.CurrentSchemaVersion)
            throw new RunStateSerializerException(
                $"未対応の schemaVersion: {version} (対応: {RunState.CurrentSchemaVersion})");
        if (obj["partyMembers"] is not JsonArray { Count: > 0 })
            throw new RunStateSerializerException(
                "RunState schema v8+ requires a non-empty partyMembers array.");
        // 削除したカード（ストライク・防御など）が古いセーブに残っていたら、クラスの基本カードに置き換える・取り除く。
        Cards.RetiredCards.SanitizeRunJson(obj);

        RunState? state;
        try { state = JsonSerializer.Deserialize<RunState>(obj.ToJsonString(), JsonOptions.Default); }
        catch (Exception ex) when (ex is JsonException or NotSupportedException or InvalidOperationException)
        { throw new RunStateSerializerException("RunState JSON deserialization failed.", ex); }

        if (state is null) throw new RunStateSerializerException("RunState JSON が null でした。");
        ValidateState(state, "after deserialization");
        return restoreBattles ? NormalBattles.Restore(state) : state;
    }

    private static void MigrateV11ToV12(JsonObject root)
    {
        // 在庫・売切・保留効果は抽選し直さない。購入済みの消耗品も元の価格の10倍で返金できる。
        static void Scale(JsonObject obj, string key)
        {
            if (obj[key] is not JsonValue value) return;
            if (!value.TryGetValue<int>(out int gold) || gold > int.MaxValue / 10 || gold < 0)
                throw new RunStateSerializerException($"Invalid v11 gold amount: {key}");
            obj[key] = gold * 10;
        }

        static void ScaleEvent(JsonNode? node)
        {
            if (node is JsonArray array)
                foreach (var child in array) ScaleEvent(child);
            if (node is not JsonObject obj) return;
            if (obj["$type"]?.ToString() is "gainGold" or "payGold" or "minGold")
                Scale(obj, "amount");
            if (obj["label"] is JsonValue label)
                obj["label"] = Regex.Replace(label.ToString(),
                    @"[0-9]+(?= ?ゴールド)|(?<=ゴールド \+)[0-9]+", "$&0");
            foreach (var pair in obj) ScaleEvent(pair.Value);
        }

        static void ScaleOwner(JsonObject owner)
        {
            Scale(owner, "gold");
            if (owner["activeReward"] is JsonObject reward) Scale(reward, "gold");
            if (owner["activeMerchant"] is JsonObject shop)
            {
                Scale(shop, "discardPrice");
                foreach (var key in new[] { "cards", "relics", "potions" })
                    if (shop[key] is JsonArray offers)
                        foreach (var offer in offers.OfType<JsonObject>()) Scale(offer, "price");
            }
            ScaleEvent(owner["activeEvent"]);
        }

        ScaleOwner(root);
        if (root["partyMembers"] is JsonArray members)
            foreach (var member in members.OfType<JsonObject>()) ScaleOwner(member);
        root["schemaVersion"] = 12;
    }

    private static void MigrateV10ToV11(JsonObject root)
    {
        // イベントは選択肢・保留効果も保存済み。抽選や支払いを再実行せず、型へ戻す前に置換する。
        static void MigrateEvent(JsonNode? node)
        {
            if (node is JsonArray array)
            {
                foreach (var child in array) MigrateEvent(child);
                return;
            }
            if (node is not JsonObject obj) return;
            if (obj["$type"]?.ToString() == "modifyPotionSlots") obj["$type"] = "expandBackpack";
            if (obj["condition"] is JsonObject condition)
            {
                if (condition["$type"]?.ToString() == "hasEmptyPotionSlot") obj["condition"] = null;
                else if (condition["conditions"] is JsonArray conditions)
                    for (int i = conditions.Count - 1; i >= 0; i--)
                        if (conditions[i]?["$type"]?.ToString() == "hasEmptyPotionSlot") conditions.RemoveAt(i);
                if (obj["label"]?.ToString().Contains("ポーション枠") == true)
                {
                    obj["label"] = "バックパックを上に1行広げる（70 ゴールド）";
                    obj["resultMessage"] = "バックパックが上に1行広がった。";
                    obj["condition"] = new JsonObject
                    {
                        ["$type"] = "all",
                        ["conditions"] = new JsonArray(condition.DeepClone(),
                            new JsonObject { ["$type"] = "canExpandBackpack" }),
                    };
                }
            }
            foreach (var pair in obj) MigrateEvent(pair.Value);
        }

        static void Reset(JsonObject owner)
        {
            owner.Remove("potions");
            owner.Remove("potionSlotCount");
            owner["backpack"] = JsonSerializer.SerializeToNode(BackpackState.Empty, JsonOptions.Default);
            MigrateEvent(owner["activeEvent"]);
        }
        Reset(root);
        if (root["partyMembers"] is JsonArray members)
            foreach (var node in members.OfType<JsonObject>()) Reset(node);
        root["schemaVersion"] = 11;
    }

    private static void ValidateState(RunState state, string phase)
    {
        string? invalid;
        try
        {
            invalid = state.Validate();
        }
        catch (Exception ex) when (ex is NullReferenceException or InvalidOperationException or ArgumentException)
        {
            throw new RunStateSerializerException(
                $"RunState validation failed {phase} because required data is missing or malformed.", ex);
        }

        if (invalid is not null)
            throw new RunStateSerializerException($"RunState validation failed {phase}: {invalid}");
    }

    private static JsonObject MigrateV3ToV4(JsonObject obj)
    {
        // Deck: string[] → CardInstance[] with Upgraded=false
        if (obj["deck"] is not JsonArray deckV3)
            throw new RunStateSerializerException("v3 の deck が配列ではありません。");

        var deckV4 = new JsonArray();
        try
        {
            foreach (var idNode in deckV3)
            {
                var id = idNode?.GetValue<string>()
                    ?? throw new RunStateSerializerException("deck に null 要素が含まれています。");
                deckV4.Add(new JsonObject
                {
                    ["id"] = id,
                    ["upgraded"] = false,
                });
            }
        }
        catch (Exception ex) when (ex is InvalidOperationException or FormatException or JsonException)
        {
            throw new RunStateSerializerException("v3 の deck 要素が string ではありません。", ex);
        }
        obj["deck"] = deckV4;

        obj["activeMerchant"] ??= null;
        obj["activeEvent"] ??= null;
        obj["activeRestPending"] ??= false;
        obj["schemaVersion"] = 4;
        return obj;
    }

    private static JsonObject MigrateV4ToV5(JsonObject obj)
    {
        obj["runId"] ??= Guid.NewGuid().ToString();
        obj["activeActStartRelicChoice"] ??= null;
        // v4 セーブは Start が既に visited 済みなので VisitedNodeIds をそのまま引き継ぐ
        // (自然と act-start relic スキップとして扱われる、spec の migration ルール通り)
        // RewardState.isBossReward は JSON 側で default (false) のまま問題なし
        obj["schemaVersion"] = 5;
        return obj;
    }

    private static JsonObject MigrateV5ToV6(JsonObject obj)
    {
        obj["seenCardBaseIds"] = new JsonArray();
        obj["acquiredRelicIds"] = new JsonArray();
        obj["acquiredPotionIds"] = new JsonArray();
        obj["encounteredEnemyIds"] = new JsonArray();
        obj["schemaVersion"] = 6;
        return obj;
    }

    private static JsonObject MigrateV6ToV7(JsonObject obj)
    {
        // v6 セーブには過去アクトのマス情報が残っていないため空で開始する。
        // 以後のアクト遷移から journeyLog に追記される。
        obj["journeyLog"] = new JsonArray();
        obj["schemaVersion"] = 7;
        return obj;
    }

    private static JsonObject MigrateV7ToV8(JsonObject obj)
    {
        const string hostMemberId = RunPartyAccess.DefaultHostMemberId;
        obj["hostMemberId"] ??= hostMemberId;
        if (obj["partyMembers"] is null)
        {
            obj["partyMembers"] = new JsonArray
            {
                new JsonObject
                {
                    ["memberId"] = hostMemberId,
                    ["slotIndex"] = 0,
                    ["characterId"] = Clone(obj, "characterId"),
                    ["controlMode"] = RunMemberControlMode.Human.ToString(),
                    ["currentHp"] = Clone(obj, "currentHp"),
                    ["maxHp"] = Clone(obj, "maxHp"),
                    ["gold"] = Clone(obj, "gold"),
                    ["deck"] = Clone(obj, "deck"),
                    ["potions"] = Clone(obj, "potions"),
                    ["potionSlotCount"] = Clone(obj, "potionSlotCount"),
                    ["relics"] = Clone(obj, "relics"),
                    ["rewardRngState"] = Clone(obj, "rewardRngState"),
                    ["activeReward"] = Clone(obj, "activeReward"),
                    ["activeMerchant"] = Clone(obj, "activeMerchant"),
                    ["activeEvent"] = Clone(obj, "activeEvent"),
                    ["activeRestPending"] = obj["activeRestPending"]?.DeepClone() ?? false,
                    ["activeRestCompleted"] = obj["activeRestCompleted"]?.DeepClone() ?? false,
                    ["activeActStartRelicChoice"] = Clone(obj, "activeActStartRelicChoice"),
                    ["seenCardBaseIds"] = Clone(obj, "seenCardBaseIds"),
                    ["acquiredRelicIds"] = Clone(obj, "acquiredRelicIds"),
                    ["acquiredPotionIds"] = Clone(obj, "acquiredPotionIds"),
                    ["discardUsesSoFar"] = obj["discardUsesSoFar"]?.DeepClone() ?? 0,
                },
            };
        }
        obj["schemaVersion"] = 8;
        return obj;
    }

    /// <summary>
    /// v9: 能力値の補正（statBonuses）をメンバーごとに持つ。v8 までは直下にだけあったので、ホストのメンバーへ写す
    /// （直下はホストの写しとして残す）。
    /// </summary>
    private static JsonObject MigrateV8ToV9(JsonObject obj)
    {
        CopyRootToHostMember(obj, "statBonuses");
        obj["schemaVersion"] = 9;
        return obj;
    }

    /// <summary>
    /// v10: 次の戦闘への持ち越し（pendingBattleEffects）をメンバーごとに持つ。v9 までは直下にだけあったので、ホストのメンバーへ写す。
    /// </summary>
    private static JsonObject MigrateV9ToV10(JsonObject obj)
    {
        CopyRootToHostMember(obj, "pendingBattleEffects");
        obj["schemaVersion"] = 10;
        return obj;
    }

    /// <summary>直下にだけあった項目を、ホストのメンバーへ写す（メンバーに既にあれば触らない）。</summary>
    private static void CopyRootToHostMember(JsonObject obj, string propertyName)
    {
        if (obj[propertyName] is not { } rootValue
            || obj["partyMembers"] is not JsonArray { Count: > 0 } members)
            return;
        string? hostId = obj["hostMemberId"]?.GetValue<string>();
        JsonObject? host = null;
        foreach (var node in members)
        {
            if (node is JsonObject member
                && member["memberId"]?.GetValue<string>() == hostId)
            {
                host = member;
                break;
            }
        }
        host ??= members[0] as JsonObject;
        if (host is not null && host[propertyName] is null)
            host[propertyName] = rootValue.DeepClone();
    }

    private static JsonNode? Clone(JsonObject obj, string propertyName) =>
        obj[propertyName]?.DeepClone();
}
