using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using System.Text.Json;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Summons;

/// <summary>
/// サモンカードの追加効果 1 つ。Classes が空なら全クラス共通、書いてあればそのクラスの人が拾った時だけ候補になる。
/// 効果は普通のカード効果で、使った本人が発動する。<c>ownSummon.{action}</c> と書くと、自分の召喚ユニットに掛かる。
/// </summary>
public sealed record SummonBonusDefinition(
    string Id,
    ImmutableArray<CardPoolClass> Classes,
    int Weight,
    IReadOnlyList<CardEffect> Effects,
    CardRarity MinRarity = CardRarity.Common);

/// <summary>
/// サモンカードの抽選の数値（落ちる確率・レアリティ・コスト・追加効果の数と候補）。
/// データは <c>Data/Summons/summon-config.json</c>。どの数値もここを書き換えれば変わる。
/// </summary>
public sealed record SummonConfig(
    IReadOnlyDictionary<EnemyTier, double> DropPercentByTier,
    IReadOnlyDictionary<CardRarity, int> RarityWeights,
    IReadOnlyDictionary<EnemyTier, double> BaseCostByTier,
    IReadOnlyDictionary<CardRarity, double> CostReductionPercentByRarity,
    IReadOnlyDictionary<CardRarity, (int Min, int Max)> BonusCountByRarity,
    ImmutableArray<SummonBonusDefinition> Bonuses,
    int MinCost = 0)
{
    /// <summary>
    /// 強さの段階ごとの、落ちるサモンカードのレアリティの下限（強敵はレア以上・ボスはエピック以上。2026-12-10〜）。
    /// 書いていない段階は下限なし。レアリティは、下限以上の物だけの重みで引く。
    /// </summary>
    public IReadOnlyDictionary<EnemyTier, CardRarity> MinRarityByTier { get; init; } =
        new Dictionary<EnemyTier, CardRarity>();

    /// <summary>
    /// 確認用: 落ちる確率（%）をこの値に置き換える（段階ごとの値と、敵ごとの上書きの両方より先）。null なら置き換えない。
    /// データには書かない。テストプレイのラン（<c>RunState.SummonDropPercentOverride</c>）の抽選の時だけ入る。
    /// </summary>
    public double? DropPercentOverride { get; init; }

    /// <summary>データを渡さなかった時: 何も落ちない。</summary>
    public static SummonConfig None { get; } = new(
        new Dictionary<EnemyTier, double>(),
        new Dictionary<CardRarity, int>(),
        new Dictionary<EnemyTier, double>(),
        new Dictionary<CardRarity, double>(),
        new Dictionary<CardRarity, (int, int)>(),
        ImmutableArray<SummonBonusDefinition>.Empty);

    /// <summary>自分の召喚ユニットに掛ける効果の action の頭。</summary>
    public const string OwnSummonPrefix = "ownSummon.";

    /// <summary>自分の召喚ユニットに掛けられる効果（エンジンが対応している物）。</summary>
    public static readonly IReadOnlyList<string> OwnSummonActions = new[] { "buff", "block", "heal", "draw", "gainEnergy" };

    public bool TryGetBonus(string id, out SummonBonusDefinition bonus)
    {
        foreach (var candidate in Bonuses)
        {
            if (candidate.Id == id) { bonus = candidate; return true; }
        }
        bonus = null!;
        return false;
    }

    public static SummonConfig Parse(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        var bonuses = ImmutableArray.CreateBuilder<SummonBonusDefinition>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var el in root.GetProperty("bonuses").EnumerateArray())
        {
            string id = el.GetProperty("id").GetString()
                ?? throw new DataCatalogException("summon-config: bonus の id がありません");
            if (id.Length == 0 || id.IndexOfAny(new[] { '.', '+' }) >= 0)
                throw new DataCatalogException($"summon-config: bonus の id に . と + は使えません: {id}");
            if (!seen.Add(id))
                throw new DataCatalogException($"summon-config: bonus の id が重複: {id}");
            var classes = el.TryGetProperty("classes", out var classesEl)
                ? classesEl.EnumerateArray().Select(c => ParseEnum<CardPoolClass>(c.GetString(), id)).ToImmutableArray()
                : ImmutableArray<CardPoolClass>.Empty;
            int weight = el.TryGetProperty("weight", out var weightEl) ? weightEl.GetInt32() : 1;
            if (weight <= 0)
                throw new DataCatalogException($"summon-config: bonus の weight は 1 以上: {id}");
            var minRarity = el.TryGetProperty("minRarity", out var minEl)
                ? ParseEnum<CardRarity>(minEl.GetString(), id)
                : CardRarity.Common;
            var effects = el.GetProperty("effects").EnumerateArray()
                .Select(effectEl => CardEffectParser.ParseEffect(
                    effectEl, message => new DataCatalogException($"summon-config: bonus {id}: {message}")))
                .ToList();
            if (effects.Count == 0)
                throw new DataCatalogException($"summon-config: bonus に効果がありません: {id}");
            foreach (var effect in effects)
            {
                if (effect.Action == "summon")
                    throw new DataCatalogException($"summon-config: bonus で召喚はできません: {id}");
                if (effect.Action.StartsWith(OwnSummonPrefix, StringComparison.Ordinal)
                    && !OwnSummonActions.Contains(effect.Action[OwnSummonPrefix.Length..]))
                    throw new DataCatalogException(
                        $"summon-config: 召喚ユニットに掛けられない効果です: {id} ({effect.Action})");
            }
            bonuses.Add(new SummonBonusDefinition(id, classes, weight, effects, minRarity));
        }

        var bonusCounts = new Dictionary<CardRarity, (int, int)>();
        foreach (var prop in root.GetProperty("bonusCountByRarity").EnumerateObject())
        {
            int min = prop.Value[0].GetInt32();
            int max = prop.Value[1].GetInt32();
            if (min < 0 || max < min)
                throw new DataCatalogException($"summon-config: bonusCountByRarity が不正: {prop.Name}");
            bonusCounts[ParseEnum<CardRarity>(prop.Name, "bonusCountByRarity")] = (min, max);
        }

        return new SummonConfig(
            ReadTiers(root, "dropPercentByTier", v => v.GetDouble(), (a, b) => (a + b) / 2),
            ReadMap(root, "rarityWeights", name => ParseEnum<CardRarity>(name, "rarityWeights"), v => v.GetInt32()),
            ReadTiers(root, "baseCostByTier", v => v.GetDouble(), (a, b) => (a + b) / 2),
            ReadMap(root, "costReductionPercentByRarity",
                name => ParseEnum<CardRarity>(name, "costReductionPercentByRarity"), v => v.GetDouble()),
            bonusCounts,
            bonuses.ToImmutable(),
            root.TryGetProperty("minCost", out var minCostEl) ? minCostEl.GetInt32() : 0)
        {
            MinRarityByTier = root.TryGetProperty("minRarityByTier", out _)
                ? ReadTiers(root, "minRarityByTier", v => ParseEnum<CardRarity>(v.GetString(), "minRarityByTier"),
                    (a, b) => a < b ? a : b)
                : new Dictionary<EnemyTier, CardRarity>(),
        };
    }

    // 旧設定はキーの並びに依存させない。明示した Normal を優先する。
    private static Dictionary<EnemyTier, T> ReadTiers<T>(
        JsonElement root, string key, Func<JsonElement, T> parse, Func<T, T, T> merge)
    {
        var element = root.GetProperty(key);
        var result = new Dictionary<EnemyTier, T>();
        foreach (var property in element.EnumerateObject())
            if (property.Name is not ("Weak" or "Strong"))
                result[ParseEnum<EnemyTier>(property.Name, key)] = parse(property.Value);
        if (!result.ContainsKey(EnemyTier.Normal))
        {
            bool first = element.TryGetProperty("Weak", out var weak);
            bool second = element.TryGetProperty("Strong", out var strong);
            if (first || second)
                result[EnemyTier.Normal] = first && second ? merge(parse(weak), parse(strong)) : parse(first ? weak : strong);
        }
        return result;
    }

    private static Dictionary<TKey, TValue> ReadMap<TKey, TValue>(
        JsonElement root, string name, Func<string, TKey> key, Func<JsonElement, TValue> value)
        where TKey : notnull
    {
        var map = new Dictionary<TKey, TValue>();
        foreach (var prop in root.GetProperty(name).EnumerateObject())
            map[key(prop.Name)] = value(prop.Value);
        return map;
    }

    private static T ParseEnum<T>(string? text, string where) where T : struct, Enum =>
        Enum.TryParse<T>(text, ignoreCase: false, out var value) && Enum.IsDefined(value)
            ? value
            : throw new DataCatalogException($"summon-config: {where} の値が不正: {text}");
}
