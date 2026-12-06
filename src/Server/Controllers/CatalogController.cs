using Microsoft.Extensions.Configuration;
using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.AspNetCore.Mvc;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Server.Dtos;

namespace RoguelikeCardGame.Server.Controllers;

[ApiController]
[Route("api/v1/catalog")]
public sealed class CatalogController : ControllerBase
{
    private readonly DataCatalog _data;

    private readonly Services.CharacterAvailability _availability;
    private readonly Services.Rooms.RoomOptions _rooms = new();

    public CatalogController(DataCatalog data, Microsoft.Extensions.Configuration.IConfiguration? configuration = null)
    {
        _data = data;
        // 設定が無い時（テストで直接作る時など）は全員遊べる扱い。
        _availability = configuration is null
            ? new Services.CharacterAvailability(System.Array.Empty<string>())
            : Services.CharacterAvailability.FromConfiguration(configuration);
        configuration?.GetSection(Services.Rooms.RoomOptions.SectionName).Bind(_rooms);
    }

    /// <summary>
    /// 1 つのランで選べるキャラの数（キャラ選択の画面が使う）と、ルームで集まって遊べるか（メニューが入口を出すかに使う）。
    /// </summary>
    [HttpGet("party")]
    public IActionResult GetParty() => Ok(new
    {
        maxMembers = _availability.MaxPartyMembers,
        roomsEnabled = _rooms.Enabled,
        roomMaxMembers = System.Math.Clamp(_rooms.MaxMembers, 2, 4),
    });

    public sealed record CardCatalogEntryDto(
        string Id,
        string Name,
        string? DisplayName,
        int Rarity,
        string CardType,
        int? Cost,
        int? UpgradedCost,
        bool Upgradable,
        string Description,
        string? UpgradedDescription,
        int ComboGaugeCost = 0,
        int UsesPerTurn = 0,
        int? UpgradedUsesPerTurn = null,
        IReadOnlyList<string>? PoolKinds = null,
        string? PoolClass = null,
        IReadOnlyList<string>? EligibleCharacterIds = null,
        bool Permanent = false,
        // 管理番号（例 SXWCA01。docs/current-card-code-spec.md）。図鑑のカード一覧に出す。
        string? Code = null);

    public sealed record PotionCatalogEntryDto(
        string Id,
        string Name,
        int Rarity,
        bool UsableOutsideBattle,
        string Description,
        int UsesPerTurn = 0,
        // 対象を選んで使うポーションの側（"Enemy" / "Ally"）。対象を取らなければ null。
        string? TargetSide = null);

    public sealed record EnemyCatalogEntryDto(
        string Id,
        string Name,
        string ImageId,
        int Hp,
        string InitialMoveId,
        int HeightTier,
        int Attack = 0,
        int Defense = 0,
        int InitialEnergy = 0,
        int EnergyPerTurn = 0,
        int DrawPerTurn = 0,
        int HandLimit = 0,
        IReadOnlyList<UnitDeckEntryDto>? Deck = null,
        IReadOnlyList<string>? OpeningActions = null,
        // 図鑑表示用: 生息地（幕）・ポジション（Weak/Strong/Elite/Boss）・説明。
        int Act = 0,
        string Tier = "Weak",
        string? Description = null);

    public sealed record UnitCatalogEntryDto(
        string Id,
        string Name,
        string ImageId,
        int Hp,
        string InitialMoveId,
        int? LifetimeTurns,
        int HeightTier,
        IReadOnlyList<UnitDeckEntryDto>? Deck = null,
        int InitialEnergy = 0,
        int EnergyPerTurn = 0,
        int DrawPerTurn = 0,
        int HandLimit = 0,
        string? AiProfileId = null,
        string? TraitDescription = null,
        IReadOnlyList<CharacterSkillCatalogEntryDto>? Skills = null,
        IReadOnlyList<string>? OwnedRelicIds = null,
        IReadOnlyList<string>? Potions = null,
        int Attack = 0,
        int Defense = 0);

    public sealed record UnitDeckEntryDto(
        string CardId,
        int Count,
        bool Upgraded,
        int Priority);

    public sealed record CharacterCatalogEntryDto(
        string Id,
        string Name,
        int MaxHp,
        int StartingGold,
        int PotionSlotCount,
        int HeightTier,
        IReadOnlyList<CharacterSkillCatalogEntryDto>? Skills = null,
        string CharacterClass = "Striker",
        IReadOnlyList<string>? Deck = null,
        string? Description = null,
        string? TraitDescription = null,
        int EnergyPerTurn = 3,
        int DrawPerTurn = 5,
        string? TraitName = null,
        string? TraitEffects = null,
        int Attack = 0,
        int Defense = 0,
        bool Hidden = false,
        int ReleaseWave = 1,
        // false = 準備中（表示はするが選べない。初期デッキも渡さない）。
        bool Playable = true);

    public sealed record CharacterSkillCatalogEntryDto(
        string Id,
        string Name,
        int EnergyCost,
        int ComboGaugeCost,
        bool OncePerTurn,
        string Description,
        bool RequiresCardsInHand,
        int UsesPerTurn = 0,
        bool RequiresPhase = false);

    [HttpGet("cards")]
    public IActionResult GetCards()
    {
        var result = new Dictionary<string, CardCatalogEntryDto>(_data.Cards.Count);
        foreach (var (id, def) in _data.Cards)
        {
            result[id] = new CardCatalogEntryDto(
                def.Id,
                def.Name,
                def.DisplayName,
                (int)def.Rarity,
                def.CardType.ToString(),
                def.Cost,
                def.UpgradedCost,
                def.IsUpgradable,
                CardTextFormatter.Format(def, upgraded: false),
                def.IsUpgradable ? CardTextFormatter.Format(def, upgraded: true) : null,
                def.ComboGaugeCost,
                def.UsesPerTurn,
                def.UpgradedUsesPerTurn,
                def.EffectivePoolKinds.Select(kind => kind.ToString()).ToArray(),
                def.PoolClass?.ToString(),
                def.EffectiveEligibleCharacterIds.ToArray(),
                CardKeywords.IsPermanent(def),
                def.Code);
        }
        return Ok(result);
    }

    [HttpGet("potions")]
    public IActionResult GetPotions()
    {
        var result = new Dictionary<string, PotionCatalogEntryDto>(_data.Potions.Count);
        foreach (var (id, def) in _data.Potions)
        {
            // 強化形態（ID・名前の末尾に "+"）も並べて返す。持ち物の ID でそのまま引ける（2026-12-05〜）。
            foreach (var entry in new[] { def, def.AsUpgraded() })
            {
                result[entry.Id] = new PotionCatalogEntryDto(
                    entry.Id,
                    entry.Name,
                    (int)entry.Rarity,
                    entry.IsUsableOutsideBattle,
                    DescribePotionEffects(entry),
                    entry.UsesPerTurn,
                    entry.TargetSide?.ToString());
            }
        }
        return Ok(result);
    }

    [HttpGet("enemies")]
    public IActionResult GetEnemies()
    {
        var result = new Dictionary<string, EnemyCatalogEntryDto>(_data.Enemies.Count);
        foreach (var (id, def) in _data.Enemies)
        {
            result[id] = new EnemyCatalogEntryDto(
                def.Id, def.Name, def.ImageId, def.Hp, def.InitialMoveId, def.HeightTier,
                Attack: def.Attack,
                Defense: def.Defense,
                InitialEnergy: def.InitialEnergy,
                EnergyPerTurn: def.EnergyPerTurn,
                DrawPerTurn: def.DrawPerTurn,
                HandLimit: def.HandLimit,
                Deck: def.IsCardControlled
                    ? def.EffectiveDeck.Select(entry => new UnitDeckEntryDto(
                        entry.CardId, entry.Count, entry.Upgraded, entry.Priority)).ToArray()
                    : null,
                OpeningActions: def.EffectiveOpeningActions.ToArray(),
                Act: def.Pool.Act,
                Tier: def.Pool.Tier.ToString(),
                Description: def.Description);
        }
        return Ok(result);
    }

    [HttpGet("units")]
    public IActionResult GetUnits()
    {
        if (_data.Units is null) return Ok(new Dictionary<string, UnitCatalogEntryDto>());
        var result = new Dictionary<string, UnitCatalogEntryDto>(_data.Units.Count);
        foreach (var (id, def) in _data.Units)
        {
            result[id] = new UnitCatalogEntryDto(
                def.Id,
                def.Name,
                def.ImageId,
                def.Hp,
                def.InitialMoveId,
                def.LifetimeTurns,
                def.HeightTier,
                def.IsCardControlled
                    ? def.EffectiveDeck.Select(entry => new UnitDeckEntryDto(
                        entry.CardId,
                        entry.Count,
                        entry.Upgraded,
                        entry.Priority)).ToArray()
                    : null,
                def.InitialEnergy,
                def.EnergyPerTurn,
                def.DrawPerTurn,
                def.HandLimit,
                def.AiProfileId,
                def.TraitDescription,
                def.EffectiveSkills.Select(skill => new CharacterSkillCatalogEntryDto(
                    skill.Id,
                    skill.Name,
                    skill.Cost.Energy,
                    skill.Cost.ComboGauge,
                    skill.OncePerTurn,
                    // Keep catalog descriptions static. The battle DTO owns the live
                    // per-turn counter, so embedding an initial (0/N) header here would
                    // become stale and be rendered twice by the combat controls.
                    FormatSkillDescription(skill),
                    skill.RequiresCardsInHand,
                    skill.EffectiveUsesPerTurn,
                    skill.RequiresPhase)).ToArray(),
                def.EffectiveOwnedRelicIds.ToArray(),
                def.EffectivePotions.ToArray(),
                def.Attack,
                def.Defense);
        }
        return Ok(result);
    }

    [HttpGet("characters")]
    public IActionResult GetCharacters()
    {
        var result = new Dictionary<string, CharacterCatalogEntryDto>(_data.Characters.Count);
        // 辞書の並びも表示順（実装の陣 → クラス）にしておく。
        foreach (var def in CharacterDefinition.InDisplayOrder(_data.Characters.Values))
        {
            var id = def.Id;
            var playable = _availability.IsPlayable(def);
            result[id] = new CharacterCatalogEntryDto(
                def.Id, def.Name, def.MaxHp, def.StartingGold, def.PotionSlotCount, def.HeightTier,
                def.EffectiveSkills.Select(skill => new CharacterSkillCatalogEntryDto(
                    skill.Id,
                    skill.Name,
                    skill.Cost.Energy,
                    skill.Cost.ComboGauge,
                    skill.OncePerTurn,
                    FormatSkillDescription(skill),
                    skill.RequiresCardsInHand,
                    skill.EffectiveUsesPerTurn,
                    skill.RequiresPhase)).ToList(),
                def.CharacterClass.ToString(),
                playable ? def.Deck.ToArray() : Array.Empty<string>(),
                def.Description,
                def.TraitDescription,
                def.EnergyPerTurn,
                def.DrawPerTurn,
                def.Trait?.Name,
                FormatCharacterTraitEffects(def.Trait),
                def.Attack,
                def.Defense,
                def.Hidden,
                def.ReleaseWave,
                playable);
        }
        return Ok(result);
    }

    [HttpGet("relics")]
    public IActionResult GetRelics()
    {
        var list = _data.Relics.Values
            .OrderBy(r => r.Id, StringComparer.Ordinal)
            .Select(r =>
            {
                var manual = r.Description ?? string.Empty;
                var auto = r.Effects is { Count: > 0 } ? CardTextFormatter.FormatEffects(r.Effects) : string.Empty;
                string combined =
                    manual.Length > 0 && auto.Length > 0 ? auto + "\n" + manual :
                    auto.Length > 0 ? auto :
                    manual.Length > 0 ? manual : r.Name;
                return new RelicDto(
                    Id: r.Id,
                    Name: r.Name,
                    Description: combined,
                    EffectText: auto,
                    Flavor: manual,
                    Rarity: r.Rarity.ToString());
            })
            .ToList();
        return Ok(list);
    }

    [HttpGet("events")]
    public IActionResult GetEvents()
    {
        var list = _data.Events.Values
            .OrderBy(e => e.Id, StringComparer.Ordinal)
            .Select(e => new EventDto(
                Id: e.Id,
                Name: e.Name,
                StartMessage: e.StartMessage,
                Tiers: e.Tiers.IsDefault
                    ? System.Array.Empty<int>()
                    : (IReadOnlyList<int>)e.Tiers.ToArray(),
                Rarity: e.Rarity.ToString(),
                ConditionSummary: e.Condition is null ? null : EventText.DescribeCondition(e.Condition, _data),
                Choices: e.Choices.Select(c => new EventChoiceDto(
                    Label: c.Label,
                    ConditionSummary: c.Condition is null ? null : EventText.DescribeCondition(c.Condition, _data),
                    EffectSummaries: c.Effects.Select(effect => EventText.DescribeEffect(effect, _data)).ToList(),
                    ResultMessage: c.ResultMessage))
                .ToList()))
            .ToList();
        return Ok(list);
    }

    private static string DescribePotionEffects(Core.Potions.PotionDefinition def)
    {
        var prefix = def.IsUsableOutsideBattle ? "" : "[戦闘中] ";
        return prefix + CardTextFormatter.FormatUsableEffects(
            def.Effects, null, CardActorContext.Empty, def.UsesPerTurn);
    }

    /// <summary>
    /// Projects a passive trait through the same marker-bearing effect formatter as cards and
    /// skills. Trigger metadata is kept here because it belongs to CharacterTraitDefinition,
    /// not to an individual CardEffect.
    /// </summary>
    internal static string? FormatCharacterTraitEffects(CharacterTraitDefinition? trait)
    {
        if (trait is null) return null;
        // 発動条件ごとに 1 行（常時の効果 → 主の条件 → 追加の条件）。
        var lines = new List<string>();
        if (trait.ZeroComboCostReduction > 0)
            lines.Add($"現在コンボが[N:0]の時、手札のカードのコスト-[N:{trait.ZeroComboCostReduction}]。");
        lines.AddRange(trait.AllClauses().Select(part => FormatTraitClause(part.Clause)));
        return string.Join("\n", lines);
    }

    private static string FormatTraitClause(CharacterTraitClause clause)
    {
        var triggerText = clause.Trigger switch
        {
            CharacterTraitTrigger.OnTurnStart => "自身のターン開始時、",
            CharacterTraitTrigger.OnComboReached =>
                $"自身の最大コンボが[N:{clause.Threshold}]以上になった時、",
            CharacterTraitTrigger.OnContingencyTriggered =>
                "自身の除外状態の[K:contingency]が発動した時、",
            CharacterTraitTrigger.OnResonanceConsumed =>
                "自身の[S:resonance]が発動した時、",
            CharacterTraitTrigger.OnCalmTurnEnd =>
                "自身の位相が[P:calm]の状態でターンを終えた時、",
            CharacterTraitTrigger.OnMotionEntered =>
                "自身の位相が[P:motion]になった時、",
            CharacterTraitTrigger.OnFinisherUsed =>
                "[K:finisher]を使用したターン、",
            CharacterTraitTrigger.OnCardExiled =>
                "カードが除外された時、",
            _ => string.Empty,
        };
        var effectText = CardTextFormatter.FormatEffectsWithKeywords(
            clause.Effects,
            keywords: null,
            CardActorContext.Empty);
        var text = triggerText + effectText;

        return clause.UsesPerTurn > 0
            ? $"{text}\n1ターンに[N:{clause.UsesPerTurn}]度だけ発動する。"
            : text;
    }

    /// <summary>
    /// 戦技・奥義の説明。共通の効果の後に、位相ごとの効果を「位相なし：」「静：」「動：」の行で並べる。
    /// </summary>
    internal static string FormatSkillDescription(CharacterSkillDefinition skill)
    {
        var common = CardTextFormatter.FormatEffectsWithKeywords(
            skill.Effects, skill.Keywords, CardActorContext.Empty);
        return AppendSkillPhaseLines(common, skill, CardActorContext.Empty);
    }

    /// <summary>位相ごとの効果の行（位相なし：／静：／動：）を説明の後ろに足す。位相ごとの効果が無ければそのまま。</summary>
    internal static string AppendSkillPhaseLines(string text, CharacterSkillDefinition skill, CardActorContext context)
    {
        if (skill.PhaseEffects is null) return text;
        var lines = new List<string>();
        if (!string.IsNullOrEmpty(text)) lines.Add(text);
        foreach (var (key, label) in new[] { ("none", "位相なし"), ("calm", "[P:calm]"), ("motion", "[P:motion]") })
        {
            if (skill.PhaseEffects.TryGetValue(key, out var effects) && effects.Count > 0)
                lines.Add($"{label}：{CardTextFormatter.FormatEffects(effects, context)}");
        }
        return string.Join("\n", lines);
    }
}
