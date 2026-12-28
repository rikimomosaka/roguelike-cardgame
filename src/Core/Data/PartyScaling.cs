using System;
using System.Collections.Generic;
using System.Text.Json;

namespace RoguelikeCardGame.Core.Data;

/// <summary>
/// 人数による敵の補正（<c>Data/Party/scaling.json</c>）。人数（1〜4）ごとの倍率（%）。
/// 人数は戦闘を始めた時のメンバーの数（CPU が動かすメンバーも数える）。
/// </summary>
public sealed record PartyScaling(
    IReadOnlyDictionary<int, int> EnemyHpPercent,
    IReadOnlyDictionary<int, int> EnemyBlockPercent)
{
    public const int MaxMembers = 4;
    public IReadOnlyDictionary<int, int> EnemyAttackPercent { get; init; } = Flat();
    public int EnemyAttackPercentFor(int members) => Lookup(EnemyAttackPercent, members);

    /// <summary>補正なし（データを渡さずに作ったカタログ用。全人数 100%）。</summary>
    public static PartyScaling None { get; } = new(Flat(), Flat());

    public int EnemyHpPercentFor(int members) => Lookup(EnemyHpPercent, members);
    public int EnemyBlockPercentFor(int members) => Lookup(EnemyBlockPercent, members);

    /// <summary>値に倍率を掛ける。100% はそのまま、それ以外は切り上げ。</summary>
    public static int Apply(int value, int percent)
    {
        if (percent == 100 || value <= 0) return value;
        long scaled = ((long)value * percent + 99) / 100;
        return (int)Math.Min(scaled, int.MaxValue);
    }

    public static PartyScaling Parse(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            return new PartyScaling(
                ReadTable(doc.RootElement, "enemyHpPercent"),
                ReadTable(doc.RootElement, "enemyBlockPercent"))
            {
                EnemyAttackPercent = doc.RootElement.TryGetProperty("enemyAttackPercent", out _)
                    ? ReadTable(doc.RootElement, "enemyAttackPercent") : Flat(),
            };
        }
        catch (JsonException ex)
        {
            throw new DataCatalogException($"party scaling の JSON が読めません: {ex.Message}");
        }
    }

    private static IReadOnlyDictionary<int, int> ReadTable(JsonElement root, string name)
    {
        if (root.ValueKind != JsonValueKind.Object
            || !root.TryGetProperty(name, out var table)
            || table.ValueKind != JsonValueKind.Object)
            throw new DataCatalogException($"party scaling に \"{name}\" がありません");
        var result = new Dictionary<int, int>();
        for (int members = 1; members <= MaxMembers; members++)
        {
            if (!table.TryGetProperty(members.ToString(), out var value)
                || value.ValueKind != JsonValueKind.Number
                || !value.TryGetInt32(out int percent))
                throw new DataCatalogException(
                    $"party scaling \"{name}\" に {members} 人の値がありません（1〜{MaxMembers} 人ぶん要ります）");
            if (percent < 1)
                throw new DataCatalogException(
                    $"party scaling \"{name}\" の {members} 人の値は 1 以上にします: {percent}");
            result[members] = percent;
        }
        return result;
    }

    private static int Lookup(IReadOnlyDictionary<int, int> table, int members) =>
        table.TryGetValue(Math.Clamp(members, 1, MaxMembers), out int percent) ? percent : 100;

    private static IReadOnlyDictionary<int, int> Flat()
    {
        var table = new Dictionary<int, int>();
        for (int members = 1; members <= MaxMembers; members++) table[members] = 100;
        return table;
    }
}
