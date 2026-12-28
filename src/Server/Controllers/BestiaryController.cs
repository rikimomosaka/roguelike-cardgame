using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Controllers;

[ApiController]
[Route("api/v1/bestiary")]
public sealed class BestiaryController : ControllerBase
{
    private readonly IAccountRepository _accounts;
    private readonly IBestiaryRepository _bestiary;
    private readonly DataCatalog _data;
    // 図鑑を最初から全部開けて見せるアカウント（確認用。設定 Bestiary:FullyUnlockedAccountIds）。
    // 保存してある図鑑の記録は書き換えない（見せる時だけ全部開いた扱いにする）。
    private readonly HashSet<string> _fullyUnlockedAccountIds;
    private readonly Core.Summons.SummonCarryRules _carry;
    private readonly CharacterAvailability _availability;

    public BestiaryController(
        IAccountRepository accounts, IBestiaryRepository bestiary, DataCatalog data, IConfiguration configuration,
        Core.Summons.SummonCarryRules carry)
    {
        _carry = carry;
        _accounts = accounts;
        _bestiary = bestiary;
        _data = data;
        _availability = CharacterAvailability.FromConfiguration(configuration);
        _fullyUnlockedAccountIds = new HashSet<string>(
            configuration.GetSection("Bestiary:FullyUnlockedAccountIds").Get<string[]>() ?? Array.Empty<string>(),
            StringComparer.OrdinalIgnoreCase);
    }

    [HttpGet("")]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        if (!TryAcc(out var acc, out var err)) return err!;
        if (!await _accounts.ExistsAsync(acc, ct))
            return Problem(statusCode: StatusCodes.Status404NotFound, title: "アカウントなし");

        var state = await _bestiary.LoadAsync(acc, ct);
        if (_fullyUnlockedAccountIds.Contains(acc))
        {
            state = state with
            {
                DiscoveredCardBaseIds = state.DiscoveredCardBaseIds.Union(_data.Cards.Keys),
                DiscoveredRelicIds = state.DiscoveredRelicIds.Union(_data.Relics.Keys),
                DiscoveredPotionIds = state.DiscoveredPotionIds.Union(_data.Potions.Keys),
                EncounteredEnemyIds = state.EncounteredEnemyIds.Union(_data.Enemies.Keys),
            };
        }
        return Ok(Describe(_data, state, _availability) with
        {
            SummonCarryOptions = state.SummonCollection.Select(id =>
            {
                var error = _carry.Rejection(id, _data);
                return new SummonCarryOption(id, error == null, error);
            }).ToArray()
        });
    }

    internal static BestiaryDto Describe(DataCatalog data, BestiaryState state, CharacterAvailability availability,
        bool preview = false)
    {
        // プレイ可能キャラクターの初期デッキは開始時点から既知。
        // それ以外は図鑑で発見済みになった召喚カードから味方を開示する。
        var knownCardIds = state.DiscoveredCardBaseIds
            .Union(data.Characters.Values.SelectMany(character => character.Deck));
        var discoveredUnitIds = knownCardIds
            .Select(id => data.Cards.TryGetValue(id, out var card) ? card : null)
            .Where(card => card is not null)
            .SelectMany(card => card!.Effects
                .Concat(card.UpgradedEffects ?? Array.Empty<CardEffect>()))
            .Where(effect => effect.Action == "summon" && !string.IsNullOrWhiteSpace(effect.UnitId))
            .Select(effect => effect.UnitId!)
            .ToHashSet(StringComparer.Ordinal);

        var textContext = CardActorContext.Empty with { Catalog = data };
        var players = CharacterDefinition.InDisplayOrder(data.Characters.Values)
            .Where(character => preview || !character.Hidden)
            .Select(character => new BestiaryCharacterDto(
                character.Id,
                character.Name,
                Kind: "player",
                character.MaxHp,
                ImageId: character.Id == "default" ? "player_stand" : null,
                character.HeightTier,
                LifetimeTurns: null,
                IsDiscovered: true,
                Description: string.IsNullOrWhiteSpace(character.Description)
                    ? "まだ見ぬ力を求め、危険な塔へ足を踏み入れた冒険者。"
                    : character.Description!,
                // 特性の文は効果のデータから作る（TraitEffects）。特性の無いキャラだけ、手書きの文か「未実装」を出す。
                TraitDescription: character.Trait is not null
                    ? string.Empty
                    : string.IsNullOrWhiteSpace(character.TraitDescription)
                        ? "特性は未実装です。"
                        : character.TraitDescription!,
                Actions: character.EffectiveSkills.Select(skill =>
                    new BestiaryCharacterActionDto(
                        Category: skill.Id == "tactical" ? "戦技"
                            : skill.Id == "ultimate" ? "奥義" : "スキル",
                        skill.Name,
                        CharacterAbilityTextFormatter.FormatSkillWithUsage(skill, textContext),
                        skill.Cost.Energy,
                        skill.Cost.ComboGauge)).ToArray(),
                SummonCards: Array.Empty<BestiarySummonCardDto>(),
                CharacterClass: character.CharacterClass.ToString(),
                EnergyPerTurn: character.EnergyPerTurn,
                DrawPerTurn: character.DrawPerTurn,
                Attack: character.Attack,
                Defense: character.Defense,
                TraitName: character.Trait?.Name,
                TraitEffects: CharacterAbilityTextFormatter.FormatTrait(character.Trait, textContext),
                ClassTraitName: ClassTraitDefinition.For(character.CharacterClass).Name,
                ClassTraitEffects: CharacterAbilityTextFormatter.FormatClassTrait(character.CharacterClass),
                // 準備中のキャラ（まだ遊べないクラス）の初期デッキは見せない。
                Deck: availability.IsPlayable(character) ? character.Deck.ToArray() : Array.Empty<string>(),
                Playable: availability.IsPlayable(character)))
            .ToArray();

        var allies = (data.Units?.Values ?? Array.Empty<UnitDefinition>())
            .OrderBy(unit => unit.Id, StringComparer.Ordinal)
            .Select(unit => new BestiaryCharacterDto(
                unit.Id,
                unit.Name,
                Kind: "ally",
                unit.Hp,
                unit.ImageId,
                unit.HeightTier,
                unit.LifetimeTurns,
                IsDiscovered: preview || discoveredUnitIds.Contains(unit.Id),
                Description: string.Empty,
                TraitDescription: unit.TraitDescription ?? string.Empty,
                Actions: BuildAllyActions(data, unit),
                SummonCards: data.Cards.Values
                    .Where(card => card.Effects
                        .Concat(card.UpgradedEffects ?? Array.Empty<CardEffect>())
                        .Any(effect => effect.Action == "summon" && effect.UnitId == unit.Id))
                    .OrderBy(card => card.Id, StringComparer.Ordinal)
                    .Select(card => new BestiarySummonCardDto(
                        card.Id,
                        card.DisplayName ?? card.Name,
                        (int)card.Rarity,
                        card.CardType.ToString(),
                        card.Cost,
                        CardTextFormatter.Format(card, upgraded: false, textContext),
                        card.IsUpgradable
                            ? CardTextFormatter.Format(card, upgraded: true, textContext)
                            : null,
                        card.PoolClass?.ToString()))
                    .ToArray(),
                EnergyPerTurn: unit.EnergyPerTurn,
                DrawPerTurn: unit.DrawPerTurn,
                Attack: unit.Attack,
                Defense: unit.Defense))
            .ToArray();

        var dto = new BestiaryDto(
            SchemaVersion: state.SchemaVersion,
            DiscoveredCardBaseIds: Sorted(state.DiscoveredCardBaseIds.Except(RetiredCards.ArchivedPoolIds)),
            DiscoveredRelicIds: Sorted(state.DiscoveredRelicIds),
            DiscoveredPotionIds: Sorted(state.DiscoveredPotionIds),
            EncounteredEnemyIds: Sorted(state.EncounteredEnemyIds),
            // CPU-only token cards describe an ally's private action deck and
            // belong on that character's entry, not in the collectible-card
            // completion list. カースはレアリティが無い（Token）が、カードとして並べる。
            // 敵専用のカードも並べない（モンスターの画面の
            // 「カードを確認」で見られる。2026-12-05〜）。
            AllKnownCardBaseIds: data.Cards.Values
                .Where(card => (card.Rarity != CardRarity.Token || card.CardType == CardType.Curse)
                    && card.PoolClass != CardPoolClass.Enemy)
                .Select(card => card.Id)
                .OrderBy(k => k, StringComparer.Ordinal)
                .ToArray(),
            AllKnownRelicIds: data.Relics.Keys.OrderBy(k => k, StringComparer.Ordinal).ToArray(),
            AllKnownPotionIds: data.Potions.Keys.OrderBy(k => k, StringComparer.Ordinal).ToArray(),
            AllKnownEnemyIds: data.Enemies.Keys.OrderBy(k => k, StringComparer.Ordinal).ToArray(),
            PlayerCharacters: players,
            AllyCharacters: allies,
            SummonCollection: state.SummonCollection.IsDefault
                ? Array.Empty<string>() : state.SummonCollection.ToArray());
        return dto;
    }

    private static IReadOnlyList<BestiaryCharacterActionDto> BuildAllyActions(DataCatalog data,
        UnitDefinition unit)
    {
        var textContext = CardActorContext.Empty with { Catalog = data };
        if (!unit.IsCardControlled)
        {
            return unit.Moves.Select((move, index) =>
                new BestiaryCharacterActionDto(
                    Category: "毎ターンの行動",
                    Name: unit.Moves.Count == 1 ? "行動" : $"行動{index + 1}",
                    Description: CardTextFormatter.FormatEffects(move.Effects, textContext),
                    EnergyCost: 0,
                    ComboGaugeCost: 0)).ToArray();
        }

        var skills = unit.EffectiveSkills.Select(skill =>
            new BestiaryCharacterActionDto(
                Category: skill.Id == "tactical" ? "戦技"
                    : skill.Id == "ultimate" ? "奥義" : "スキル",
                skill.Name,
                CharacterAbilityTextFormatter.FormatSkillWithUsage(skill, textContext),
                skill.Cost.Energy,
                skill.Cost.ComboGauge));
        var cards = unit.EffectiveDeck
            .Select(entry =>
            {
                var card = data.Cards[entry.CardId];
                string displayName = card.DisplayName ?? card.Name;
                return new BestiaryCharacterActionDto(
                    Category: "行動カード",
                    Name: entry.Count > 1
                        ? $"{displayName} ×{entry.Count}"
                        : displayName,
                    Description: CardTextFormatter.Format(card, entry.Upgraded, textContext),
                    EnergyCost: (entry.Upgraded
                        ? card.UpgradedCost ?? card.Cost
                        : card.Cost) ?? 0,
                    ComboGaugeCost: card.ComboGaugeCost);
            });
        return skills.Concat(cards).ToArray();
    }

    private static IReadOnlyList<string> Sorted(System.Collections.Immutable.ImmutableHashSet<string> set)
        => set.OrderBy(k => k, StringComparer.Ordinal).ToArray();

    private bool TryAcc(out string id, out IActionResult? err)
    {
        id = string.Empty; err = null;
        if (!Request.Headers.TryGetValue(RunsController.AccountHeader, out var raw) || string.IsNullOrWhiteSpace(raw))
        {
            err = Problem(statusCode: StatusCodes.Status400BadRequest, title: "account header missing");
            return false;
        }
        id = raw.ToString();
        try { AccountIdValidator.Validate(id); }
        catch (ArgumentException ex)
        {
            err = Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
            return false;
        }
        return true;
    }
}
