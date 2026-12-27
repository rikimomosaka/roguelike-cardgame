using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Events;

namespace RoguelikeCardGame.Core.Data;

public sealed record DefinitionEdit(string Kind, string Id, string? Json, string? Owner = null, string? Group = null);

/// <summary>対象文書を一括で差し替え、参照を解決した独立のカタログを返す。</summary>
public static partial class AuthoringCandidate
{
    public static DataCatalog Create(DataCatalog basis, DefinitionEdit[] edits, bool normal,
        Func<CharacterDefinition, bool>? playable = null)
    {
        var cards = basis.Cards.ToDictionary();
        var events = basis.Events.ToDictionary();
        // 持ち主への札の追加より先に全員を読み込む。編集順では結果を変えない。
        var actors = LoadActors(basis, edits);
        var characters = actors.Characters.ToDictionary();
        var enemies = actors.Enemies.ToDictionary();
        var units = actors.Units?.ToDictionary() ?? [];
        var otherVersions = new List<CardDefinition>();
        foreach (var (kind, id, json, owner, group) in edits)
        {
            if (IsActorDocument(kind) || IsInventory(kind)) continue;
            if (kind == "events")
            {
                if (json == null) { events.Remove(id); continue; }
                var evt = EventJsonLoader.Parse(json);
                if (evt.Id != id || normal && evt.Tiers.IsDefaultOrEmpty)
                    throw new DataCatalogException($"{id} の出現層を選んでください。");
                ValidateEventGold(evt);
                events[id] = evt;
                continue;
            }
            if (kind != "cards") throw new DataCatalogException("未対応の分類です。");
            if (json == null) { cards.Remove(id); continue; }
            var doc = JsonNode.Parse(json)!.AsObject();
            var names = new HashSet<string>();
            foreach (var v in doc["versions"]?.AsArray() ?? [])
            {
                var name = v?["version"]?.GetValue<string>() ?? "";
                if (!Regex.IsMatch(name, @"\Av[1-9]\d*\z") || !names.Add(name))
                    throw new DataCatalogException($"{id} に不正または重複した版名があります。");
                doc["activeVersion"] = name;
                otherVersions.Add(CardJsonLoader.Parse(doc.ToJsonString()));
            }
            if (names.Count == 0) throw new DataCatalogException($"{id} の版がありません。");
            EmbeddedDataCatalogValidator.ValidateCards([json]);
            var card = CardJsonLoader.Parse(json);
            if (id != card.Id || id.StartsWith("enemy_", StringComparison.Ordinal) != (card.PoolClass == CardPoolClass.Enemy))
                throw new DataCatalogException($"{id} のIDと敵専用の所属を確認してください。");
            cards[id] = card;
            if (owner == null) continue;
            if (characters.TryGetValue(owner, out var hero) && !card.IsEnemyCard && CardPoolRules.IsBasic(card))
                characters[owner] = hero with { Deck = [.. hero.Deck, id] };
            else if (enemies.TryGetValue(owner, out var enemy) && card.IsEnemyCard)
                enemies[owner] = enemy with { Deck = [.. enemy.EffectiveDeck, new UnitDeckEntry(id)] };
            else if (units.TryGetValue(owner, out var unit) && !card.IsEnemyCard)
                units[owner] = unit with { Deck = [.. unit.EffectiveDeck, new UnitDeckEntry(id)] };
            else throw new DataCatalogException($"{id} の使用者と所属・用途が一致しません。");
        }
        var candidate = actors with { Cards = cards, Events = events, Characters = characters, Enemies = enemies, Units = units };
        candidate = LoadInventory(candidate, edits, normal);
        ValidateActors(candidate, edits);
        foreach (var card in cards.Values)
            foreach (var id in card.EffectiveEligibleCharacterIds)
                if (!characters.ContainsKey(id))
                    throw new DataCatalogException($"cards/{card.Id} の対象 characters/{id} がありません。");
        AssignCodes(basis, candidate, cards, edits);
        DataCatalogIntegrityValidator.Validate(candidate);
        foreach (var c in characters.Values)
            foreach (var id in c.Deck.Concat(c.EffectiveOpeningActions))
                if (!cards.ContainsKey(id)) throw new DataCatalogException($"{c.Id} のデッキで {id} を使用中です。");
        foreach (var version in otherVersions)
        {
            foreach (var effect in version.Effects.Concat(version.UpgradedEffects ?? []))
                if (effect.UnitId is { } unit && !candidate.TryGetUnit(unit, out _))
                    throw new DataCatalogException($"cards/{version.Id} の召喚先 {unit} がありません。");
            CardContentPolicyValidator.Validate(version, (where, why) => throw new DataCatalogException($"{where} {why}"));
            foreach (var effect in version.Effects.Concat(version.UpgradedEffects ?? []))
            {
                if (effect.Action == "brewItem" || effect.AugmentEffect?.Action == "brewItem")
                    DataCatalogIntegrityValidator.ValidateEffects(candidate, $"cards/{version.Id}", [effect]);
                else if (effect.CardRefId is { } target && !cards.ContainsKey(target))
                    throw new DataCatalogException($"{version.Id} の参照先 {target} がありません。");
                foreach (var change in effect.EffectiveStatusChanges().Where(s => s.Amount > 0))
                {
                    if (change.Name == "comboCarryover" && version.PoolClass != CardPoolClass.Tactician)
                        throw new DataCatalogException("連環の付与はタクティシャン限定です。");
                    if (change.Name == "afterimage" && version.CardType == CardType.Attack && version.Rarity != CardRarity.Legendary)
                        throw new DataCatalogException("アタックでの残光付与はレジェンダリー限定です。");
                }
            }
        }
        if (normal) ValidatePublication(basis, candidate, edits, playable ?? (h => !h.Preparing));
        return candidate;
    }


    private static void ValidateEventGold(EventDefinition evt)
    {
        static void Check(string location, int amount)
        {
            if (amount < 0 || amount % 10 != 0)
                throw new DataCatalogException($"{location} の金額は0以上の10G単位で入力してください。");
        }
        foreach (var (location, condition) in EventEffectWalker.Conditions(evt))
            if (condition is EventCondition.MinGold min) Check(location, min.Amount);
        foreach (var (location, effect) in EventEffectWalker.Effects(evt))
        {
            if (effect is EventEffect.GainGold gain) Check(location, gain.Amount);
            if (effect is EventEffect.PayGold pay) Check(location, pay.Amount);
        }
    }

    // tools/card-codes.mjs と同じく、同じ区分に残る札を先に並べ、移動・新規を後ろに置く。
    private static void AssignCodes(DataCatalog basis, DataCatalog data, Dictionary<string,CardDefinition> cards,
        DefinitionEdit[] edits)
    {
        var groups = edits.Where(e => e.Kind == "cards").ToDictionary(e => e.Id, e => e.Group);
        string Prefix(CardDefinition card, CardDefinition? old)
        {
            var shared = groups.GetValueOrDefault(card.Id);
            if (shared != null)
            {
                if (!data.Characters.TryGetValue(shared, out var hero))
                    throw new DataCatalogException($"cards/{card.Id} の共有元 characters/{shared} がありません。");
                if (hero.Hidden || hero.Id == "tutorial_tsukasa") throw new DataCatalogException("共有元を選び直してください。");
                return $"{CardCode.ClassLetter(hero.CharacterClass)}{hero.CardCodeNumber}K";
            }
            var eligible = card.EffectiveEligibleCharacterIds;
            if (old?.Code is { Length:7 } code && card.PoolClass == old.PoolClass &&
                eligible.SequenceEqual(old.EffectiveEligibleCharacterIds) &&
                card.EffectivePoolKinds.SequenceEqual(old.EffectivePoolKinds) &&
                (card.PoolClass != null || old.CardType == card.CardType)) return code[..3];
            if (card.PoolClass == CardPoolClass.Enemy)
            {
                var users = data.Enemies.Values.Where(e => e.EffectiveDeck.Any(d => d.CardId == card.Id) ||
                    e.EffectiveOpeningActions.Contains(card.Id)).ToArray();
                if (users.Length != 1) return "MXW";
                var tier = users[0].Pool.Tier switch { EnemyTier.Elite => 'F', EnemyTier.Boss => 'B', _ => 'Z' };
                return $"M{users[0].Pool.Act}{tier}";
            }
            if (card.PoolClass == null)
                return card.CardType switch
                {
                    CardType.Curse => "XXH", CardType.Status => "XXJ",
                    _ => data.Units!.Values.Any(u => u.EffectiveDeck.Any(d => d.CardId == card.Id)) ? "MXZ" : "XXN"
                };
            var owner = eligible.Count == 1 ? data.Characters[eligible[0]] : null;
            var who = owner == null ? "X" : owner.CardCodeNumber.ToString();
            var scope = card.EffectivePoolKinds.Contains(CardPoolKind.Basic) ? "D" :
                card.EffectivePoolKinds.Contains(CardPoolKind.Reward) ? owner == null ? "W" : "P" :
                owner == null ? "V" : "N";
            return $"{card.PoolClass.ToString()![0]}{who}{scope}";
        }
        var rows = cards.Values.Select(card =>
        {
            var old = basis.Cards.GetValueOrDefault(card.Id);
            string prefix = Prefix(card, old);
            var rarity = prefix[0] is 'M' or 'X' ? 'X' : CardCode.RarityLetter(card.Rarity);
            string bucket = prefix + rarity + CardCode.TypeLetter(card.CardType);
            int order = CardCode.TryParse(old?.Code, out var previous) && previous.Bucket == bucket
                ? previous.Serial : 1000 + (card.Cost ?? 0);
            return (card, bucket, order);
        }).ToArray();
        foreach (var group in rows.GroupBy(x => x.bucket))
        {
            int serial = 0;
            foreach (var row in group.OrderBy(x => x.order).ThenBy(x => x.card.Id, StringComparer.Ordinal))
                cards[row.card.Id] = row.card with { Code = $"{row.bucket}{++serial:00}" };
        }
        CardCodeValidator.Validate(cards, data.Characters);
    }

    public static Dictionary<string,int> Counts(DataCatalog data)
    {
        var result = new Dictionary<string,int>();
        foreach (var hero in data.Characters.Values.Where(h => !h.Hidden))
        {
            var pool = data.Cards.Values.Where(c => CardPoolRules.IsClassRewardFor(c, hero)).ToArray();
            for (int rarity = 1; rarity <= 3; rarity++)
            {
                var rows = pool.Where(c => (int)c.Rarity == rarity).ToArray();
                result[$"{hero.Id}/{rarity}"] = rows.Length;
                if (hero.CharacterClass == CharacterClass.Striker)
                    foreach (var code in "WKP") result[$"{hero.Id}/{rarity}/{code}"] =
                        rows.Count(c => c.Code is {Length:7} && c.Code[2] == code);
                result[$"Universal/{rarity}"] = data.Cards.Values.Count(c =>
                    (int)c.Rarity == rarity && CardPoolRules.IsUniversalRewardFor(c, hero));
            }
            var legends = data.Cards.Values.Where(c => CardPoolRules.IsLegendRewardFor(c, hero)).ToArray();
            result[$"{hero.Id}/Legend"] = legends.Length;
            result[$"{hero.Id}/Legend/Universal"] = legends.Count(c => c.PoolClass == CardPoolClass.Universal);
            result[$"{hero.Id}/Legend/Class"] = legends.Count(c => c.PoolClass != CardPoolClass.Universal && c.EffectiveEligibleCharacterIds.Count == 0);
            result[$"{hero.Id}/Legend/Personal"] = legends.Count(c => c.EffectiveEligibleCharacterIds.Count == 1);
        }
        return result;
    }

    private static void ValidatePublication(DataCatalog basis, DataCatalog data, DefinitionEdit[] edits, Func<CharacterDefinition, bool> playable)
    {
        foreach (var edit in edits.Where(e => e.Kind == "cards" && e.Json != null))
        {
            var card = data.Cards[edit.Id];
            var legend = card.EffectivePoolKinds.Contains(CardPoolKind.Legend);
            if (CardPoolRules.IsReward(card) && (int)card.Rarity is not (>= 1 and <= 3) ||
                legend && (card.Rarity != CardRarity.Legendary || card.EffectiveEligibleCharacterIds.Count > 1))
                throw new DataCatalogException($"{card.Id} の用途とレアリティが一致しません。");
            if ((CardPoolRules.IsReward(card) || legend) && card.EffectiveEligibleCharacterIds.Contains("tutorial_tsukasa"))
                throw new DataCatalogException("つかさ専用の報酬は設定できません。");
        }
        var before = Counts(basis);
        foreach (var (key, count) in Counts(data))
        {
            var target = key.StartsWith("Universal/") ? 10 : key.Split('/').Last() switch
            {
                "Legend" => 3, "Universal" or "Class" or "Personal" => 1, "W" => 11, "K" => 7, "P" => 2, _ => 20
            };
            var previous = before.GetValueOrDefault(key);
            var minimum = before.ContainsKey(key) ? Math.Min(target, previous)
                : playable(data.Characters[key.Split('/')[0]]) ? target : 0;
            if (count > target || count < minimum)
                throw new DataCatalogException($"{key} の取得枠 {previous} → {count}（目標 {target}）。入替先を同時に指定してください。");
        }
        ValidateRoutes(basis, data, edits, playable);
    }
}
