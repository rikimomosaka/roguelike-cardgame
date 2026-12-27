using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Diagnostics.CodeAnalysis;
using System.Linq;
using System.Text.Json;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Definitions.Loaders;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Summons;

namespace RoguelikeCardGame.Core.Data;

public sealed class DataCatalogException : Exception
{
    public DataCatalogException(string message) : base(message) { }
}

public sealed record DataCatalog(
    IReadOnlyDictionary<string, CardDefinition> Cards,
    IReadOnlyDictionary<string, RelicDefinition> Relics,
    IReadOnlyDictionary<string, PotionDefinition> Potions,
    IReadOnlyDictionary<string, EnemyDefinition> Enemies,
    IReadOnlyDictionary<string, EncounterDefinition> Encounters,
    IReadOnlyDictionary<string, RewardTable> RewardTables,
    IReadOnlyDictionary<string, CharacterDefinition> Characters,
    IReadOnlyDictionary<string, EventDefinition> Events,
    MerchantPrices? MerchantPrices = null,
    IReadOnlyDictionary<int, ImmutableArray<string>>? ActStartRelicPools = null,
    IReadOnlyDictionary<string, UnitDefinition>? Units = null,   // 10.2.D: 召喚キャラ
    UnknownResolutionConfig? UnknownConfig = null)  // Phase 10.6.B T8: lazy Unknown resolve 用
{
    public BackpackState InitialBackpack { get; init; } = BackpackState.Empty;
    public IReadOnlyDictionary<string, PotionDefinition> Medicines { get; init; } = Alchemy.Medicines;
    public IReadOnlyList<MixRule>? Recipes { get; init; }
    public string Alchemist { get; init; } = Alchemy.Character;
    public string DrawName { get; init; } = "ポーション";

    // データにあるカード。サモンカードは ID から作るので、ここには入っていない。
    private readonly IReadOnlyDictionary<string, CardDefinition> _cards = SummonCardDictionary.Unwrap(Cards);

    /// <summary>
    /// カードの定義。並べると「データにあるカード」だけが出るが、ID で引く時はサモンカード
    /// （<see cref="SummonCardId"/>。中身を ID に持つカード）も、その場で定義を作って返す。
    /// </summary>
    public IReadOnlyDictionary<string, CardDefinition> Cards
    {
        get => new SummonCardDictionary(_cards, this);
        init => _cards = SummonCardDictionary.Unwrap(value);
    }

    /// <summary>サモンカードの抽選の数値。データを渡さなかった時は何も落ちない。</summary>
    public SummonConfig Summons { get; init; } = SummonConfig.None;

    /// <summary>人数による敵の補正。データを渡さなかった時は補正なし。</summary>
    public PartyScaling PartyScaling { get; init; } = PartyScaling.None;

    public static DataCatalog LoadFromStrings(
        IEnumerable<string> cards,
        IEnumerable<string> relics,
        IEnumerable<string> potions,
        IEnumerable<string> enemies,
        IEnumerable<string> encounters,
        IEnumerable<string> rewardTables,
        IEnumerable<string> characters,
        IEnumerable<string>? events = null,
        IEnumerable<string>? actStartRelicPools = null,
        string? merchantPricesJson = null,
        IEnumerable<string>? units = null,
        UnknownResolutionConfig? unknownConfig = null,
        string? partyScalingJson = null,
        string? summonConfigJson = null)
    {
        var cardMap = new Dictionary<string, CardDefinition>();
        foreach (var json in cards)
        {
            var def = CardJsonLoader.Parse(json);
            if (!cardMap.TryAdd(def.Id, def))
                throw new DataCatalogException($"カード ID が重複: {def.Id}");
        }

        var relicMap = new Dictionary<string, RelicDefinition>();
        foreach (var json in relics)
        {
            var def = RelicJsonLoader.Parse(json);
            if (!relicMap.TryAdd(def.Id, def))
                throw new DataCatalogException($"レリック ID が重複: {def.Id}");
        }

        var potionMap = new Dictionary<string, PotionDefinition>();
        foreach (var json in potions)
        {
            var def = PotionJsonLoader.Parse(json);
            if (!potionMap.TryAdd(def.Id, def))
                throw new DataCatalogException($"ポーション ID が重複: {def.Id}");
        }

        var enemyMap = new Dictionary<string, EnemyDefinition>();
        foreach (var json in enemies)
        {
            var def = EnemyJsonLoader.Parse(json);
            if (!enemyMap.TryAdd(def.Id, def))
                throw new DataCatalogException($"敵 ID が重複: {def.Id}");
        }

        var encMap = new Dictionary<string, EncounterDefinition>();
        foreach (var json in encounters)
        {
            var def = EncounterJsonLoader.Parse(json);
            if (!encMap.TryAdd(def.Id, def))
                throw new DataCatalogException($"encounter ID が重複: {def.Id}");
            foreach (var eid in def.EnemyIds)
                if (!enemyMap.ContainsKey(eid))
                    throw new DataCatalogException(
                        $"encounter \"{def.Id}\" が参照する敵 ID \"{eid}\" が存在しません");
        }

        var rtMap = new Dictionary<string, RewardTable>();
        foreach (var json in rewardTables)
        {
            var def = RewardTableJsonLoader.Parse(json);
            if (!rtMap.TryAdd(def.Id, def))
                throw new DataCatalogException($"reward-table ID が重複: {def.Id}");
        }

        var chMap = new Dictionary<string, CharacterDefinition>();
        foreach (var json in characters)
        {
            var def = CharacterJsonLoader.Parse(json);
            if (!chMap.TryAdd(def.Id, def))
                throw new DataCatalogException($"character ID が重複: {def.Id}");
            foreach (var cid in def.Deck)
                if (!cardMap.ContainsKey(cid))
                    throw new DataCatalogException(
                        $"character \"{def.Id}\" のデッキが参照するカード ID \"{cid}\" が存在しません");
        }

        CardPoolMetadataValidator.Validate(cardMap, chMap);

        var eventMap = new Dictionary<string, EventDefinition>();
        if (events is not null)
        {
            foreach (var json in events)
            {
                var def = EventJsonLoader.Parse(json);
                if (!eventMap.TryAdd(def.Id, def))
                    throw new DataCatalogException($"event ID が重複: {def.Id}");
            }
        }
        DataCatalogIntegrityValidator.ValidateEventReferences(eventMap, cardMap);

        MerchantPrices? mp = null;
        if (merchantPricesJson is not null)
            mp = MerchantPricesJsonLoader.Parse(merchantPricesJson);

        var pools = new Dictionary<int, ImmutableArray<string>>();
        if (actStartRelicPools is not null)
        {
            foreach (var json in actStartRelicPools)
            {
                using var doc = JsonDocument.Parse(json);
                int act = doc.RootElement.GetProperty("act").GetInt32();
                var ids = doc.RootElement.GetProperty("relicIds").EnumerateArray()
                    .Select(e => e.GetString()!).ToImmutableArray();
                if (act < 1)
                    throw new DataCatalogException($"act-start relic pool act must be positive: act={act}");
                if (ids.Length < 3)
                    throw new DataCatalogException(
                        $"act-start relic pool requires at least 3 relics: act={act}, count={ids.Length}");
                if (ids.Any(string.IsNullOrWhiteSpace))
                    throw new DataCatalogException($"act-start relic pool contains an empty ID: act={act}");
                if (ids.Distinct(StringComparer.Ordinal).Count() != ids.Length)
                    throw new DataCatalogException($"act-start relic pool contains duplicate IDs: act={act}");
                foreach (var id in ids)
                {
                    if (!relicMap.ContainsKey(id))
                        throw new DataCatalogException(
                            $"act-start relic pool references unknown relic '{id}': act={act}");
                }
                if (!pools.TryAdd(act, ids))
                    throw new DataCatalogException($"act-start relic pool 重複: act={act}");
            }
        }

        Dictionary<string, UnitDefinition>? unitMap = null;
        if (units is not null)
        {
            unitMap = new Dictionary<string, UnitDefinition>();
            foreach (var json in units)
            {
                var def = UnitJsonLoader.Parse(json);
                if (!unitMap.TryAdd(def.Id, def))
                    throw new DataCatalogException($"unit ID が重複: {def.Id}");
            }
        }

        return new DataCatalog(cardMap, relicMap, potionMap, enemyMap, encMap, rtMap, chMap, eventMap, mp, pools, unitMap, unknownConfig)
        {
            PartyScaling = partyScalingJson is null ? PartyScaling.None : PartyScaling.Parse(partyScalingJson),
            Summons = summonConfigJson is null
                ? SummonConfig.None
                : SummonConfig.Parse(summonConfigJson),
        };
    }

    public bool TryGetCard(string id, [MaybeNullWhen(false)] out CardDefinition def)
    {
        if (_cards.TryGetValue(id, out def)) return true;
        return SummonCards.TryCreateDefinition(this, id, out def);
    }
    public bool TryGetRelic(string id, [MaybeNullWhen(false)] out RelicDefinition def) => Relics.TryGetValue(id, out def);
    /// <summary>
    /// ポーションの定義。末尾に "+" の付いた ID（強化形態）は、元の定義から強化形態を作って返す
    /// （PotionDefinition.AsUpgraded。持ち物の ID をそのまま渡せば、戦闘・マップのどちらでも強化後の効果になる）。
    /// </summary>
    public bool TryGetPotion(string id, [MaybeNullWhen(false)] out PotionDefinition def)
    {
        if (Potions.TryGetValue(id, out def) || Medicines.TryGetValue(id, out def)) return true;
        if (PotionDefinition.IsUpgradedId(id)
            && Potions.TryGetValue(PotionDefinition.BaseIdOf(id), out var baseDef))
        {
            def = baseDef.AsUpgraded();
            return true;
        }
        def = null;
        return false;
    }
    public bool TryGetEnemy(string id, [MaybeNullWhen(false)] out EnemyDefinition def) => Enemies.TryGetValue(id, out def);
    public bool TryGetEncounter(string id, [MaybeNullWhen(false)] out EncounterDefinition def) => Encounters.TryGetValue(id, out def);
    public bool TryGetRewardTable(string id, [MaybeNullWhen(false)] out RewardTable def) => RewardTables.TryGetValue(id, out def);
    public bool TryGetCharacter(string id, [MaybeNullWhen(false)] out CharacterDefinition def) => Characters.TryGetValue(id, out def);
    public bool TryGetEvent(string id, [MaybeNullWhen(false)] out EventDefinition def) => Events.TryGetValue(id, out def);
    public bool TryGetUnit(string id, [MaybeNullWhen(false)] out UnitDefinition def)
    {
        if (Units is not null && Units.TryGetValue(id, out def)) return true;
        // サモンカードで呼ぶ敵: 敵の定義を、同じ能力値・同じデッキの召喚ユニットとして読む。
        if (Enemies.TryGetValue(id, out var enemy))
        {
            def = SummonCards.UnitFromEnemy(enemy);
            return true;
        }
        def = null;
        return false;
    }
}
