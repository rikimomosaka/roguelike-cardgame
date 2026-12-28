using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Definitions.Loaders;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Tutorial;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Data;

public static partial class AuthoringCandidate
{
    public static bool IsActorDocument(string kind) => kind is "characters" or "enemies" or "encounters" or "units";

    private static DataCatalog LoadActors(DataCatalog basis, DefinitionEdit[] edits)
    {
        Dictionary<string, T> Load<T>(string kind, IReadOnlyDictionary<string, T>? originals,
            Func<string, T> parse, Func<T, string> key)
        {
            var result = originals?.ToDictionary() ?? [];
            foreach (var edit in edits.Where(e => e.Kind == kind))
            {
                if (edit.Json == null) { result.Remove(edit.Id); continue; }
                try
                {
                    var value = parse(edit.Json);
                    if (key(value) != edit.Id) throw new DataCatalogException("ID が一致しません。");
                    result[edit.Id] = value;
                }
                catch (Exception e) when (e is not OutOfMemoryException)
                {
                    throw new DataCatalogException($"{kind}/{edit.Id}　{e.Message}");
                }
            }
            return result;
        }
        return basis with
        {
            Characters = Load("characters", basis.Characters, CharacterJsonLoader.Parse, c => c.Id),
            Enemies = Load("enemies", basis.Enemies, EnemyJsonLoader.Parse, e => e.Id),
            Units = Load("units", basis.Units, UnitJsonLoader.Parse, u => u.Id),
            Encounters = Load("encounters", basis.Encounters, EncounterJsonLoader.Parse, e => e.Id)
        };
    }

    private static void ValidateActors(DataCatalog data, DefinitionEdit[] edits)
    {
        foreach (var e in data.Encounters.Values)
            foreach (var enemyId in e.EnemyIds)
                if (!data.Enemies.ContainsKey(enemyId))
                    throw new DataCatalogException($"encounters/{e.Id} の敵 {enemyId} がありません。");
        foreach (var edit in edits.Where(e => IsActorDocument(e.Kind) && e.Json != null))
        {
            var id = edit.Id;
            var key = $"{edit.Kind}/{id}";
            if (edit.Kind != "encounters" && (id == "hero" ||
                (data.Characters.ContainsKey(id) ? 1 : 0) + (data.Enemies.ContainsKey(id) ? 1 : 0)
                + (data.Units!.ContainsKey(id) ? 1 : 0) > 1))
                throw new DataCatalogException($"{key} は別の登場人物と ID が重複しています。");
            IEnumerable<CardEffect> effects = edit.Kind switch
            {
                "characters" => SkillEffects(data.Characters[id].EffectiveSkills)
                    .Concat(data.Characters[id].Trait?.AllClauses().SelectMany(c => c.Clause.Effects) ?? []),
                "units" => SkillEffects(data.Units![id].EffectiveSkills),
                "enemies" => data.Enemies[id].Moves.SelectMany(m => m.Effects),
                _ => []
            };
            foreach (var effect in effects)
                if (!ContentAuthoringCatalog.EffectActions.Contains(effect.Action))
                    throw new DataCatalogException($"{key} の効果 {effect.Action} は未対応です。");
            if (edit.Kind == "characters")
            {
                var hero = data.Characters[id];
                if (hero.StartingGold < 0 || hero.StartingGold % 10 != 0)
                    throw new DataCatalogException($"{key} の初期ゴールドは 0 以上の 10G 単位です。");
                if (hero.Hidden && hero.Preparing)
                    throw new DataCatalogException($"{key} の教材専用と準備中はどちらか一方を選んでください。");
                foreach (var skill in hero.EffectiveSkills)
                    if (skill.Id is not ("tactical" or "ultimate") || string.IsNullOrWhiteSpace(skill.Name))
                        throw new DataCatalogException($"{key} の戦技・奥義の枠と名前を確認してください。");
                foreach (var card in hero.Deck)
                    if (data.Cards.TryGetValue(card, out var c) && c.IsEnemyCard)
                        throw new DataCatalogException($"{key} の初期デッキに敵専用札は使えません。");
            }
            if (edit.Kind == "enemies")
            {
                var enemy = data.Enemies[id];
                if (enemy.Hp <= 0 || enemy.Moves.Any(m => string.IsNullOrWhiteSpace(m.Id) || m.Effects.Count == 0))
                    throw new DataCatalogException($"{key} の HP・旧行動の ID と効果を確認してください。");
            }
            if (edit.Kind == "units" && data.Units![id].Hp <= 0)
                throw new DataCatalogException($"{key} の HP は 1 以上です。");
        }
    }

    private static IEnumerable<CardEffect> SkillEffects(IEnumerable<CharacterSkillDefinition> skills) =>
        skills.SelectMany(s => s.Effects.Concat(s.PhaseEffects?.Values.SelectMany(list => list) ?? []));

    // 入口から参照をたどる。到達不能な召喚同士の循環だけでは登場先にならない。
    private static void ValidateRoutes(DataCatalog basis, DataCatalog data, DefinitionEdit[] edits,
        Func<CharacterDefinition, bool> playable)
    {
        foreach (var pattern in FirstActPattern.All)
        foreach (var pool in basis.Encounters.Values.Where(e => e.InRotation(pattern)).Select(e => e.Pool).Distinct())
            if (!data.Encounters.Values.Any(e => e.InRotation(pattern) && e.Pool == pool))
                throw new DataCatalogException($"第{pool.Act}層 {pool.Tier} の通常抽選に編成がありません。");

        var eventEffects = data.Events.Values.Where(e => !e.Tiers.IsDefaultOrEmpty)
            .SelectMany(e => EventEffectWalker.Effects(e)).Select(x => x.Effect).ToArray();
        var encounters = eventEffects.OfType<EventEffect.StartBattle>().Select(e => e.EncounterId).ToHashSet();
        encounters.UnionWith(data.Encounters.Values.Where(e => !e.EventOnly).Select(e => e.Id));
        var enemies = encounters.SelectMany(id => data.Encounters[id].EnemyIds).ToHashSet();

        var cards = new HashSet<string>();
        var units = new HashSet<string>();
        var pending = new Queue<string>();
        void Include(IEnumerable<string> ids)
        {
            foreach (var id in ids) if (cards.Add(id)) pending.Enqueue(id);
        }
        void Follow(IEnumerable<CardEffect> effects)
        {
            foreach (var effect in effects)
            {
                if (effect.Action != "brewItem" && effect.CardRefId is { } card) Include([card]);
                if (effect.AugmentEffect != null) Follow([effect.AugmentEffect]);
                if (effect.Action != "summon" || effect.UnitId is not { } id || !units.Add(id)
                    || !data.TryGetUnit(id, out var unit)) continue;
                Include(unit.EffectiveDeck.Select(e => e.CardId).Concat(unit.EffectiveOpeningActions));
                Follow(SkillEffects(unit.EffectiveSkills));
            }
        }
        Include(eventEffects.OfType<EventEffect.GainCard>().Select(e => e.CardId));
        foreach (var relic in data.Relics.Values.Where(r => r.Implemented)) Follow(relic.Effects);
        foreach (var item in data.Potions.Values)
        {
            Follow(item.Effects);
            if (item.IsPotion && item.UpgradedEffects != null) Follow(item.UpgradedEffects);
        }
        foreach (var hero in data.Characters.Values.Where(h => h.Id == TutorialBattle.CharacterId || !h.Hidden && playable(h)))
        {
            Include(hero.Deck.Concat(hero.EffectiveOpeningActions));
            Include(data.Cards.Values.Where(c => CardPoolRules.IsClassRewardFor(c, hero)
                || CardPoolRules.IsUniversalRewardFor(c, hero) || CardPoolRules.IsLegendRewardFor(c, hero)).Select(c => c.Id));
            Follow(SkillEffects(hero.EffectiveSkills));
            if (hero.Trait != null) Follow(hero.Trait.AllClauses().SelectMany(c => c.Clause.Effects));
        }
        foreach (var id in enemies)
        {
            var enemy = data.Enemies[id];
            Include(enemy.EffectiveDeck.Select(x => x.CardId).Concat(enemy.EffectiveOpeningActions));
            Follow(enemy.Moves.SelectMany(m => m.Effects));
        }
        while (pending.TryDequeue(out var id))
            if (data.Cards.TryGetValue(id, out var card)) Follow(card.Effects.Concat(card.UpgradedEffects ?? []));

        foreach (var edit in edits)
        {
            var id = edit.Id;
            var key = $"{edit.Kind}/{id}";
            if (edit.Json == null)
            {
                if (edit.Kind == "characters" && id is "default" or TutorialBattle.CharacterId ||
                    edit.Kind == "encounters" && id == TutorialBattle.EncounterId ||
                    edit.Kind == "enemies" && id == TutorialBattle.EnemyId)
                    throw new DataCatalogException($"{key} は開始時または教材で使用中です。");
                continue;
            }
            switch (edit.Kind)
            {
                case "characters":
                    var hero = data.Characters[id];
                    if (hero.Hidden != (id == TutorialBattle.CharacterId))
                        throw new DataCatalogException($"{key} の教材への割当を確認してください。新しい教材の割当は段階10です。");
                    if (!hero.Hidden && !hero.Preparing && !playable(hero))
                        throw new DataCatalogException($"{key} は選択許可（Characters:PlayableIds に {id}）が必要です。準備中での登録もできます。");
                    break;
                case "encounters" when !encounters.Contains(id):
                    throw new DataCatalogException($"{key} を開始するイベントがありません。");
                case "enemies" when !enemies.Contains(id):
                    throw new DataCatalogException($"{key} を編成に登録してください。");
                case "units" when !units.Contains(id):
                    throw new DataCatalogException($"{key} を呼ぶ召喚効果と、その入手先を指定してください。");
                case "cards" when !cards.Contains(id) && !basis.Cards.ContainsKey(id):
                    throw new DataCatalogException($"{key} の入手先がありません。イベント、デッキ、生成元または取得枠も指定してください。");
            }
        }
    }
}
