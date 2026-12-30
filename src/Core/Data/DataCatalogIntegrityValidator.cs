using System;
using System.Collections.Generic;
using System.Diagnostics.CodeAnalysis;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Events;

namespace RoguelikeCardGame.Core.Data;

/// <summary>
/// Cross-document validation for authoring/publishing. DataCatalog.LoadFromStrings remains
/// permissive for small test fixtures; the development workbench explicitly runs this stricter
/// graph validation before committing an override.
/// </summary>
public static class DataCatalogIntegrityValidator
{
    public static void Validate(DataCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(catalog);
        CardPoolMetadataValidator.Validate(catalog.Cards, catalog.Characters);
        ValidateEventReferences(catalog.Events, catalog.Cards);
        ValidateEventCatalogReferences(catalog);

        foreach (var card in catalog.Cards.Values)
        {
            ValidateKeywords($"card '{card.Id}'", card.Keywords);
            ValidateKeywords($"card '{card.Id}' upgraded", card.UpgradedKeywords);
            ValidateEffects(catalog, $"card '{card.Id}'", card.Effects);
            if (card.UpgradedEffects is not null)
                ValidateEffects(catalog, $"card '{card.Id}' upgraded", card.UpgradedEffects);
            CardContentPolicyValidator.Validate(card, Fail);
        }
        foreach (var potion in catalog.Potions.Values.Concat(catalog.Medicines.Values))
        {
            ValidateEffects(catalog, $"potion '{potion.Id}'", potion.Effects);
            if (potion.UpgradedEffects != null) ValidateEffects(catalog, $"potion '{potion.Id}+'", potion.UpgradedEffects);
        }
        foreach (var relic in catalog.Relics.Values)
            ValidateEffects(catalog, $"relic '{relic.Id}'", relic.Effects);
        foreach (var character in catalog.Characters.Values)
        {
            if (character.Trait is { } trait)
            {
                ValidateEffects(catalog, $"character '{character.Id}' trait '{trait.Id}'", trait.EffectivePassives);
                foreach (var (key, clause) in trait.AllClauses())
                    ValidateEffects(catalog, $"character '{character.Id}' trait '{key}'", clause.Effects);
            }
            foreach (var skill in character.EffectiveSkills)
            {
                ValidateKeywords($"character '{character.Id}' skill '{skill.Id}'", skill.Keywords);
                ValidateEffects(catalog, $"character '{character.Id}' skill '{skill.Id}'", skill.Effects);
                if (skill.PhaseEffects is not null)
                    foreach (var (phase, phaseEffects) in skill.PhaseEffects)
                        ValidateEffects(catalog, $"character '{character.Id}' skill '{skill.Id}' phase '{phase}'", phaseEffects);
            }
        }
        foreach (var enemy in catalog.Enemies.Values)
            ValidateEnemy(catalog, enemy);
        if (catalog.Units is not null)
            foreach (var unit in catalog.Units.Values)
                ValidateUnit(catalog, unit);
    }

    internal static void ValidateEventReferences(
        IReadOnlyDictionary<string, EventDefinition> events,
        IReadOnlyDictionary<string, CardDefinition> cards)
    {
        foreach (var eventDefinition in events.Values)
        {
            foreach (var (location, effect) in EventEffectWalker.Effects(eventDefinition))
            {
                if (effect is EventEffect.GainCard gainCard)
                {
                    if (string.IsNullOrWhiteSpace(gainCard.CardId))
                        Fail(location, "gainCard requires a non-empty cardId.");
                    if (!cards.ContainsKey(gainCard.CardId))
                        Fail(location, $"gainCard references unknown card '{gainCard.CardId}'.");
                }
                if (effect is EventEffect.ModifyDeck { Filter.CardId: { Length: > 0 } filterCard } && !cards.ContainsKey(filterCard))
                    Fail(location, $"filter references unknown card '{filterCard}'.");
            }
        }
    }

    /// <summary>イベントが参照するレリック・ポーション・エンカウント・状態異常・キャラクターが存在するか。</summary>
    private static void ValidateEventCatalogReferences(DataCatalog catalog)
    {
        foreach (var eventDefinition in catalog.Events.Values)
        {
            foreach (var (location, effect) in EventEffectWalker.Effects(eventDefinition))
            {
                switch (effect)
                {
                    case EventEffect.GainRelic relic:
                        if (relic.Mode == EventPickMode.Specific && (relic.RelicId is null || !catalog.Relics.ContainsKey(relic.RelicId)))
                            Fail(location, $"gainRelic references unknown relic '{relic.RelicId}'.");
                        if (!relic.RelicIds.IsDefaultOrEmpty)
                            foreach (var id in relic.RelicIds.Where(id => !catalog.Relics.ContainsKey(id)))
                                Fail(location, $"gainRelic relicIds references unknown relic '{id}'.");
                        break;
                    case EventEffect.LoseRelic { Mode: EventPickMode.Specific } lose
                        when lose.RelicId is null || !catalog.Relics.ContainsKey(lose.RelicId):
                        Fail(location, $"loseRelic references unknown relic '{lose.RelicId}'.");
                        break;
                    case EventEffect.GainPotion { Mode: EventPickMode.Specific } potion
                        when potion.PotionId is null || !catalog.Potions.ContainsKey(potion.PotionId):
                        Fail(location, $"gainPotion references unknown potion '{potion.PotionId}'.");
                        break;
                    case EventEffect.StartBattle battle when !catalog.Encounters.ContainsKey(battle.EncounterId):
                        Fail(location, $"startBattle references unknown encounter '{battle.EncounterId}'.");
                        break;
                    case EventEffect.NextBattle next:
                        foreach (var id in (next.Effect.SelfStatuses?.Keys ?? Enumerable.Empty<string>())
                            .Concat(next.Effect.EnemyStatuses?.Keys ?? Enumerable.Empty<string>()))
                        {
                            if (!StatusDefinition.All.Any(status => status.Id == id))
                                Fail(location, $"nextBattle references unknown status '{id}'.");
                        }
                        break;
                }
            }
            foreach (var (location, condition) in EventEffectWalker.Conditions(eventDefinition))
            {
                switch (condition)
                {
                    case EventCondition.HasRelic c when !catalog.Relics.ContainsKey(c.RelicId):
                        Fail(location, $"hasRelic references unknown relic '{c.RelicId}'.");
                        break;
                    case EventCondition.LacksRelic c when !catalog.Relics.ContainsKey(c.RelicId):
                        Fail(location, $"lacksRelic references unknown relic '{c.RelicId}'.");
                        break;
                    case EventCondition.Character c:
                        foreach (var id in c.CharacterIds.Where(id => !catalog.Characters.ContainsKey(id)))
                            Fail(location, $"character references unknown character '{id}'.");
                        break;
                }
            }
        }
    }

    private static void ValidateEnemy(DataCatalog catalog, EnemyDefinition enemy)
    {
        var location = $"enemy '{enemy.Id}'";
        void ValidateSkill(string key, EnemySkillDefinition? skill)
        {
            if (skill is null) return;
            if (!enemy.IsCardControlled) Fail(location, $"{key} requires a card-controlled deck.");
            if (skill.ValidationError() is { } error) Fail(location, $"{key}: {error}");
            ValidateEffects(catalog, $"{location} {key}", skill.Effects);
        }
        ValidateSkill("tacticalSkill", enemy.TacticalSkill);
        ValidateSkill("ultimateSkill", enemy.UltimateSkill);
        ValidateSkill("allyTacticalSkill", enemy.AllyTacticalSkill);
        ValidateSkill("allyUltimateSkill", enemy.AllyUltimateSkill);
        if (enemy.AllyDeck != null) ValidateEnemy(catalog, enemy with { Deck = enemy.AllyDeck, AllyDeck = null });
        if (enemy.Attack < 0 || enemy.Defense < 0)
            Fail(location, "attack and defense must be non-negative.");
        foreach (var openingCardId in enemy.EffectiveOpeningActions)
        {
            // 登場時行動はどの効果のカードでも使える（2026-11-28 から攻撃も可）。
            if (!catalog.Cards.ContainsKey(openingCardId))
                Fail(location, $"openingActions references unknown card '{openingCardId}'.");
        }
        if (!enemy.IsCardControlled)
        {
            if (enemy.Deck is not null)
                Fail(location, "deck must contain at least one entry.");
            if (!string.IsNullOrWhiteSpace(enemy.AiProfileId))
                Fail(location, "aiProfileId requires a card-controlled deck.");
            ValidateMoves(catalog, location, enemy.Moves);
            return;
        }

        if (enemy.Moves.Count > 0 || !string.IsNullOrEmpty(enemy.InitialMoveId))
            Fail(location, "deck and moves/initialMoveId cannot be configured together.");
        if (string.IsNullOrWhiteSpace(enemy.AiProfileId))
            Fail(location, "a card-controlled enemy requires aiProfileId.");
        if (!UnitAiProfileIds.IsKnown(enemy.AiProfileId))
            Fail(location, $"references unknown aiProfileId '{enemy.AiProfileId}'.");
        if (enemy.InitialEnergy < 0 || enemy.EnergyPerTurn < 0
            || enemy.DrawPerTurn < 0 || enemy.HandLimit < 1)
            Fail(location, "card resources are outside their valid ranges.");

        var entries = new HashSet<(string CardId, bool Upgraded)>();
        foreach (var entry in enemy.EffectiveDeck)
        {
            if (string.IsNullOrWhiteSpace(entry.CardId))
                Fail(location, "deck contains an empty cardId.");
            if (entry.Count < 1)
                Fail(location, $"deck card '{entry.CardId}' has a non-positive count.");
            if (!catalog.Cards.TryGetValue(entry.CardId, out var card))
                Fail(location, $"deck references unknown card '{entry.CardId}'.");
            if (entry.Upgraded && !card.IsUpgradable)
                Fail(location, $"deck marks non-upgradable card '{entry.CardId}' as upgraded.");
            if (!entries.Add((entry.CardId, entry.Upgraded)))
                Fail(location, $"deck contains duplicate card '{entry.CardId}' (upgraded={entry.Upgraded}).");
            // 敵の計画は人間の選択待ちを持てないため、選択効果を持つカードは現段階では使用不可。
            var effects = entry.Upgraded && card.UpgradedEffects is not null
                ? card.UpgradedEffects
                : card.Effects;
            foreach (var effect in effects)
            {
                if (effect.Select == "choose" || effect.Action == "summon")
                    Fail(location,
                        $"deck card '{entry.CardId}' uses '{effect.Action}' (select={effect.Select}), which enemy card play does not support yet.");
            }
        }
    }

    private static void ValidateUnit(DataCatalog catalog, UnitDefinition unit)
    {
        var location = $"unit '{unit.Id}'";
        // 呼び出すモンスター・キャラクターも、敵や使用キャラと同じく能力値とデッキを持つ（2026-12-04 決定）。
        // デッキの無い（旧 Move 方式の）ユニットは手札・エナジーを持たず、味方を対象にする効果が効かないので作らせない。
        if (!unit.IsCardControlled)
            Fail(location, "a summoned unit requires a deck (summons are card-controlled like enemies and playable characters).");

        if (unit.Moves.Count > 0 || !string.IsNullOrEmpty(unit.InitialMoveId))
            Fail(location, "deck and moves/initialMoveId cannot be configured together.");
        if (string.IsNullOrWhiteSpace(unit.AiProfileId))
            Fail(location, "a card-controlled unit requires aiProfileId.");
        if (!UnitAiProfileIds.IsKnown(unit.AiProfileId))
            Fail(location, $"references unknown aiProfileId '{unit.AiProfileId}'.");
        if (unit.InitialEnergy < 0 || unit.EnergyPerTurn < 0 || unit.DrawPerTurn < 0 || unit.HandLimit < 1)
            Fail(location, "card resources are outside their valid ranges.");

        var entries = new HashSet<(string CardId, bool Upgraded)>();
        foreach (var entry in unit.EffectiveDeck)
        {
            if (string.IsNullOrWhiteSpace(entry.CardId))
                Fail(location, "deck contains an empty cardId.");
            if (entry.Count < 1)
                Fail(location, $"deck card '{entry.CardId}' has a non-positive count.");
            if (!catalog.Cards.TryGetValue(entry.CardId, out var card))
                Fail(location, $"deck references unknown card '{entry.CardId}'.");
            if (entry.Upgraded && !card.IsUpgradable)
                Fail(location, $"deck marks non-upgradable card '{entry.CardId}' as upgraded.");
            if (!entries.Add((entry.CardId, entry.Upgraded)))
                Fail(location, $"deck contains duplicate card '{entry.CardId}' (upgraded={entry.Upgraded}).");
        }

        foreach (var id in unit.EffectiveOpeningActions)
            if (!catalog.Cards.ContainsKey(id))
                Fail(location, $"openingActions references unknown card '{id}'.");
        ValidateUnitSkills(catalog, location, unit.EffectiveSkills);

        var relicIds = new HashSet<string>(StringComparer.Ordinal);
        foreach (var relicId in unit.EffectiveOwnedRelicIds)
        {
            if (string.IsNullOrWhiteSpace(relicId))
                Fail(location, "ownedRelicIds contains an empty relic ID.");
            if (!catalog.Relics.ContainsKey(relicId))
                Fail(location, $"ownedRelicIds references unknown relic '{relicId}'.");
            if (!relicIds.Add(relicId))
                Fail(location, $"ownedRelicIds contains duplicate relic '{relicId}'.");
        }

        foreach (var potionId in unit.EffectivePotions)
        {
            if (string.IsNullOrWhiteSpace(potionId))
                Fail(location, "potions contains an empty potion ID.");
            if (!catalog.TryGetPotion(potionId, out _))
                Fail(location, $"potions references unknown potion '{potionId}'.");
        }
    }

    private static void ValidateUnitSkills(
        DataCatalog catalog,
        string location,
        IReadOnlyList<CharacterSkillDefinition> skills)
    {
        var skillIds = new HashSet<string>(StringComparer.Ordinal);
        foreach (var skill in skills)
        {
            var skillLocation = $"{location} skill '{skill.Id}'";
            if (string.IsNullOrWhiteSpace(skill.Id))
                Fail(location, "skills contains an empty skill ID.");
            if (string.IsNullOrWhiteSpace(skill.Name))
                Fail(skillLocation, "name must not be empty.");
            if (!skillIds.Add(skill.Id))
                Fail(location, $"skill ID '{skill.Id}' is duplicated.");
            if (!skill.Cost.IsValid)
                Fail(skillLocation, "resource cost cannot be negative.");
            if (skill.UsesPerTurn < 0)
                Fail(skillLocation, "usesPerTurn cannot be negative.");
            if (skill.Effects.Count == 0
                && (skill.PhaseEffects is null || skill.PhaseEffects.Values.All(list => list.Count == 0)))
                Fail(skillLocation, "effects must not be empty.");

            ValidateKeywords(skillLocation, skill.Keywords);
            ValidateEffects(catalog, skillLocation, skill.Effects);
            if (skill.PhaseEffects != null)
                foreach (var (phase, list) in skill.PhaseEffects)
                    ValidateEffects(catalog, $"{skillLocation} phase '{phase}'", list);
        }
    }

    private static void ValidateKeywords(string location, IReadOnlyList<string>? keywords)
    {
        if (keywords is null) return;
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var keyword in keywords)
        {
            if (string.IsNullOrWhiteSpace(keyword))
                Fail(location, "contains an empty keyword ID.");
            if (CardKeywords.Get(keyword) is null)
                Fail(location, $"references unknown keyword '{keyword}'.");
            if (!seen.Add(keyword))
                Fail(location, $"contains duplicate keyword '{keyword}'.");
        }
    }

    private static void ValidateMoves(DataCatalog catalog, string location, IReadOnlyList<MoveDefinition> moves)
    {
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var move in moves)
        {
            if (!ids.Add(move.Id)) Fail(location, $"move ID '{move.Id}' is duplicated.");
        }
        foreach (var move in moves)
        {
            if (!ids.Contains(move.NextMoveId))
                Fail(location, $"move '{move.Id}' references unknown nextMoveId '{move.NextMoveId}'.");
            ValidateEffects(catalog, $"{location} move '{move.Id}'", move.Effects);
        }
    }

    /// <summary>位相（setPhase）とカードの後付け能力（augmentCards）の項目チェック。</summary>
    internal static string? PhaseOrAugmentError(CardEffect effect)
    {
        if (effect.Action == "setPhase" && effect.Name is not ("none" or "calm" or "motion"))
            return $"setPhase requires phase name none|calm|motion, got '{effect.Name}'.";
        if (effect.Action != "augmentCards") return null;
        // 刻印するのはキーワード（name）か効果（effect）のどちらか。
        if (effect.AugmentEffect is null
            && (string.IsNullOrEmpty(effect.Name) || CardKeywords.Get(effect.Name) is null))
            return $"augmentCards requires a known keyword name or an effect, got '{effect.Name}'.";
        if (effect.AugmentEffect is not null && !string.IsNullOrEmpty(effect.Name))
            return "augmentCards takes either a keyword name or an effect, not both.";
        if (effect.Amount <= 0)
            return "augmentCards amount must be positive.";
        if (effect.Scope != EffectScope.Self)
            return "augmentCards requires scope self.";
        if ((effect.Pile ?? "hand") is not ("hand" or "draw" or "discard" or "exhaust" or "self"))
            return "augmentCards requires pile hand|draw|discard|exhaust|self.";
        if (effect.Pile != "self" && effect.Select is not ("all" or "random" or "choose"))
            return "augmentCards requires select all|random|choose.";
        if (!string.IsNullOrEmpty(effect.CardTypeFilter)
            && !System.Enum.TryParse<CardType>(effect.CardTypeFilter, ignoreCase: true, out _))
            return $"augmentCards cardTypeFilter '{effect.CardTypeFilter}' is not a card type.";
        return null;
    }

    private static void ValidatePhaseAndAugment(string location, CardEffect effect)
    {
        var error = PhaseOrAugmentError(effect);
        if (error is not null) Fail(location, error);
    }

    internal static void ValidateEffects(DataCatalog catalog, string location, IReadOnlyList<CardEffect> effects)
    {
        if (effects.Count(e => e.Discharge > 0) > 2) Fail(location, "放電は2つまでです。");
        for (var index = 0; index < effects.Count; index++)
        {
            var effect = effects[index];
            var effectLocation = $"{location} effects[{index}]";
            if (effect.Action == "brewItem")
            {
                if (EmbeddedDataCatalogValidator.BrewItemError(effect) is { } error) Fail(effectLocation, error);
                if (Potions.Alchemy.BrewTarget(catalog, effect.CardRefId) == null)
                    Fail(effectLocation, $"brewItem の cardRefId '{effect.CardRefId}' は通常形態の薬または専用薬ではありません。");
            }
            else if (!string.IsNullOrWhiteSpace(effect.CardRefId) && !catalog.Cards.ContainsKey(effect.CardRefId))
                Fail(effectLocation, $"references unknown cardRefId '{effect.CardRefId}'.");
            if (effect.Action == "summon" && string.IsNullOrWhiteSpace(effect.UnitId))
                Fail(effectLocation, "summon requires unitId.");
            if (!string.IsNullOrWhiteSpace(effect.UnitId) && !catalog.TryGetUnit(effect.UnitId, out _))
                Fail(effectLocation, $"references unknown unitId '{effect.UnitId}'.");
            if (effect.AmountSource is not null &&
                !ContentAuthoringCatalog.AmountSources.Contains(effect.AmountSource, StringComparer.Ordinal))
            {
                Fail(effectLocation,
                    $"amountSource '{effect.AmountSource}' is not supported by the current Core.");
            }
            if (effect.AmountSource == "currentCost" && effect.Action != "modifyCardCost")
            {
                Fail(effectLocation,
                    "amountSource 'currentCost' is supported only by action 'modifyCardCost'.");
            }
            ValidatePhaseAndAugment(effectLocation, effect);
            if (effect.Condition is { } condition)
            {
                if (EffectConditions.Validate(condition) is { } conditionError)
                    Fail(effectLocation, conditionError);
                if (EffectConditions.IsStatusType(condition.Type)
                    && !StatusDefinition.All.Any(status => status.Id == condition.Name))
                    Fail(effectLocation, $"condition references unknown status '{condition.Name}'.");
                // 命中時の効果は「命中した相手」に掛かる。条件の「対象」と食い違うので、組み合わせない。
                if (effect.Trigger == "OnHit")
                    Fail(effectLocation, "condition is not supported together with trigger 'OnHit'.");
            }
            // 刻印する効果も、カードの効果と同じ規則で確かめる。
            if (effect.AugmentEffect is { } engraved)
                ValidateEffects(catalog, $"{effectLocation} effect", new[] { engraved });
            if (effect.Action is "buff" or "debuff")
            {
                var changes = effect.EffectiveStatusChanges();
                if (changes.Count == 0)
                    Fail(effectLocation, $"action '{effect.Action}' requires a status name or statusChanges.");
                var seen = new HashSet<string>(StringComparer.Ordinal);
                foreach (var change in changes)
                {
                    if (!seen.Add(change.Name))
                        Fail(effectLocation, $"contains duplicate status '{change.Name}'.");
                    StatusDefinition status;
                    try { status = StatusDefinition.Get(change.Name); }
                    catch (InvalidOperationException) { Fail(effectLocation, $"references unknown status '{change.Name}'."); return; }
                    var expected = effect.Action == "buff" ? StatusKind.Buff : StatusKind.Debuff;
                    // A negative signed-status adjustment intentionally uses the opposite verb in
                    // existing authoring data (for example: debuff strength by -2).
                    if (status.Kind != expected && change.Amount >= 0)
                        Fail(effectLocation, $"action '{effect.Action}' cannot apply {status.Kind} status '{status.Id}'.");
                    if (change.Name == BattleStatusIds.VirulentPoison && change.Amount > 0 && change.Amount != 1)
                        Fail(effectLocation, $"status '{BattleStatusIds.VirulentPoison}' must be applied one stack at a time.");
                }
            }
        }
    }

    [DoesNotReturn]
    private static void Fail(string location, string message)
        => throw new DataCatalogException($"{location}: {message}");
}
