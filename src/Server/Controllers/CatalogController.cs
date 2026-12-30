using Microsoft.Extensions.Configuration;
using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.AspNetCore.Mvc;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Server.Dtos;

namespace RoguelikeCardGame.Server.Controllers;

[ApiController]
[Route("api/v1/catalog")]
public sealed class CatalogController : ControllerBase
{
    private readonly DataCatalog _data;
    private readonly CardActorContext _textContext;

    private readonly Services.CharacterAvailability _availability;
    private readonly Services.Rooms.RoomOptions _rooms = new();

    public CatalogController(DataCatalog data, Microsoft.Extensions.Configuration.IConfiguration? configuration = null)
    {
        _data = data;
        _textContext = CardActorContext.Empty with { Catalog = data };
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
        summonCarryEnabled = true,
        feedbackEnabled = true,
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
        string? TargetSide = null,
        string Shape = "#", bool IsPotion = true,
        // 戦技・奥義の「試薬」として作られる専用薬だけ、その並び（1 から）。それ以外は null。
        // 説明文の「試薬」から、該当する品を画面に出すのに使う（2026-12-27〜）。
        int? ReagentOrder = null);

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
        // 図鑑表示用: 生息地（幕）・ポジション（Normal/Elite/Boss）・説明。
        int Act = 0,
        string Tier = "Normal",
        string? Description = null)
    {
        // Act は敵定義の生息地。絞り込みには実際に編成に含まれる層と第1層のパターンを使う。
        public IReadOnlyList<int> Layers { get; init; } = [];
        public IReadOnlyList<string> Patterns { get; init; } = [];
        // この敵が出る遭遇（編成）の ID。結果の画面で、倒れた遭遇から相手の名前を引くのに使う（2026-12-30〜）。
        public IReadOnlyList<string> Encounters { get; init; } = [];
        public bool UsesCharge { get; init; }
        public string? AllyDifference { get; init; }
        public EnemySkillDto? TacticalSkill { get; init; }
        public EnemySkillDto? UltimateSkill { get; init; }
    }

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
        int Defense = 0,
        IReadOnlyList<string>? OpeningActions = null);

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
        bool Playable = true,
        string? ClassTraitName = null,
        string? ClassTraitEffects = null);

    public sealed record CharacterSkillCatalogEntryDto(
        string Id,
        string Name,
        int EnergyCost,
        int ComboGaugeCost,
        bool OncePerTurn,
        string Description,
        bool RequiresCardsInHand,
        int UsesPerTurn = 0,
        bool RequiresPhase = false,
        bool RequiresBlock = false);

    // 開発版の通常登場分だけ。下書きと管理用メタデータを混ぜない。
    [HttpGet("art")]
    public IActionResult GetArt([FromServices] Services.AdminWorkspace workspace) =>
        workspace.Enabled ? Ok(workspace.Art) : NotFound();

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
                CardTextFormatter.Format(def, upgraded: false, _textContext),
                def.IsUpgradable ? CardTextFormatter.Format(def, upgraded: true, _textContext) : null,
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

    /// <summary>
    /// サモンカード（中身をカードの ID に持つカード）を画面で組み立てるための材料。
    /// 画面は ID を読み（summon.{誰}.r{レアリティ}.c{コスト}.h{残りHP|f}[.{追加効果+…}]）、ここの名前・最大 HP・文で 1 枚にする。
    /// 文は Core の CardTextFormatter が作った物（descriptionTemplate の {hp} に今の HP を入れ、追加効果の文を改行で足す）。
    /// </summary>
    [HttpGet("summon-cards")]
    public IActionResult GetSummonCards()
    {
        var sources = new Dictionary<string, SummonSourceDto>();
        void AddSource(string id, string name, string imageId, int hp, bool isEnemy,
            RoguelikeCardGame.Core.Battle.Definitions.EnemyTier? tier = null)
        {
            if (sources.ContainsKey(id)) return;
            string probeId = RoguelikeCardGame.Core.Summons.SummonCardId.Encode(
                new RoguelikeCardGame.Core.Summons.SummonCardSpec(
                    id, CardRarity.Common, 0, null, System.Collections.Immutable.ImmutableArray<string>.Empty));
            if (!_data.TryGetCard(probeId, out var probe)) return;
            string template = CardTextFormatter.Format(probe, upgraded: false)
                .Replace($"({hp}/{hp})", "({hp}/" + hp + ")", StringComparison.Ordinal);
            double baseCost = tier is { } t && _data.Summons.BaseCostByTier.TryGetValue(t, out var byTier) ? byTier : 1;
            int minRarity = tier is { } floorTier && _data.Summons.MinRarityByTier.TryGetValue(floorTier, out var floor)
                ? (int)floor : (int)CardRarity.Common;
            sources[id] = new SummonSourceDto(id, name, imageId, hp, isEnemy, template, tier?.ToString(), baseCost, minRarity,
                isEnemy ? _data.Enemies[id].SummonRole : null, isEnemy ? _data.Enemies[id].AllyDifference : null);
        }
        foreach (var unit in _data.Units?.Values ?? Enumerable.Empty<RoguelikeCardGame.Core.Battle.Definitions.UnitDefinition>())
            AddSource(unit.Id, unit.Name, unit.ImageId, unit.Hp, isEnemy: false);
        foreach (var enemy in _data.Enemies.Values)
            AddSource(enemy.Id, enemy.Name, enemy.ImageId, enemy.Hp, isEnemy: true, enemy.Pool.Tier);

        var bonuses = _data.Summons.Bonuses.ToDictionary(
            bonus => bonus.Id,
            bonus => CardTextFormatter.FormatEffects(bonus.Effects));
        var bonusMinRarity = _data.Summons.Bonuses.ToDictionary(bonus => bonus.Id, bonus => (int)bonus.MinRarity);
        var maxBonusCount = _data.Summons.BonusCountByRarity.ToDictionary(pair => (int)pair.Key, pair => pair.Value.Max);
        return Ok(new SummonCardCatalogDto(sources, bonuses, bonusMinRarity, maxBonusCount));
    }

    [HttpGet("potions")]
    public IActionResult GetPotions()
    {
        var result = new Dictionary<string, PotionCatalogEntryDto>(_data.Potions.Count);
        // 「試薬」= 抽選の重みが 1 以上の専用薬。並びは、試薬を作る時の抽選の並び（Alchemy.Brew）と同じ: 火花が先、あとは ID 順。
        var reagentOrder = _data.Medicines.Values
            .Where(medicine => medicine.ReagentWeight > 0)
            .OrderByDescending(medicine => medicine.Id == Alchemy.Spark)
            .ThenBy(medicine => medicine.Id, StringComparer.Ordinal)
            .Select((medicine, index) => (medicine.Id, Order: index + 1))
            .ToDictionary(pair => pair.Id, pair => pair.Order);
        foreach (var (id, def) in _data.Potions.Concat(_data.Medicines))
        {
            // 強化形態（ID・名前の末尾に "+"）も並べて返す。持ち物の ID でそのまま引ける（2026-12-05〜）。
            foreach (var entry in _data.Medicines.ContainsKey(id) ? new[] { def } : new[] { def, def.AsUpgraded() })
            {
                result[entry.Id] = new PotionCatalogEntryDto(
                    entry.Id,
                    entry.Name,
                    (int)entry.Rarity,
                    entry.IsUsableOutsideBattle,
                    entry.Describe(_textContext),
                    entry.UsesPerTurn,
                    entry.TargetsEitherSide ? "Either" : entry.TargetSide?.ToString(), entry.Shape, entry.IsPotion,
                    ReagentOrder: _data.Medicines.ContainsKey(id) && reagentOrder.TryGetValue(id, out var order) ? order : null);
            }
        }
        return Ok(result);
    }

    [HttpGet("enemies")]
    public IActionResult GetEnemies()
    {
        var encountersByEnemy = _data.Encounters.Values
            .SelectMany(encounter => encounter.EnemyIds, (encounter, id) => (id, encounter))
            .ToLookup(pair => pair.id, pair => pair.encounter, StringComparer.Ordinal);
        var result = new Dictionary<string, EnemyCatalogEntryDto>(_data.Enemies.Count);
        foreach (var (id, def) in _data.Enemies)
        {
            var encounters = encountersByEnemy[id];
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
                Description: def.Description)
            {
                Layers = encounters.Select(e => e.Pool.Act).Distinct().Order().ToArray(),
                Encounters = encounters.Select(e => e.Id).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToArray(),
                UsesCharge = def.UsesCharge,
                AllyDifference = def.AllyDifference,
                TacticalSkill = EnemySkillDto.From(def.TacticalSkill, _textContext),
                UltimateSkill = EnemySkillDto.From(def.UltimateSkill, _textContext),
                // 第2層以降の FirstActPool は読み込み時の既定値なので集計しない。
                Patterns = encounters.Where(e => e.Pool.Act == 1).Select(e => e.FirstActPool)
                    .Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToArray(),
            };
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
                    CharacterAbilityTextFormatter.FormatSkill(skill, _textContext),
                    skill.RequiresCardsInHand,
                    skill.EffectiveUsesPerTurn,
                    skill.RequiresPhase,
                    skill.RequiresBlock)).ToArray(),
                def.EffectiveOwnedRelicIds.ToArray(),
                def.EffectivePotions.ToArray(),
                def.Attack,
                def.Defense,
                def.EffectiveOpeningActions);
        }
        return Ok(result);
    }

    [HttpGet("characters")]
    public IActionResult GetCharacters()
    {
        var result = new Dictionary<string, CharacterCatalogEntryDto>(_data.Characters.Count);
        // キャラ選択とルームはこの順を保って絞り込む。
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
                    CharacterAbilityTextFormatter.FormatSkill(skill, _textContext),
                    skill.RequiresCardsInHand,
                    skill.EffectiveUsesPerTurn,
                    skill.RequiresPhase,
                    skill.RequiresBlock)).ToList(),
                def.CharacterClass.ToString(),
                playable ? def.Deck.ToArray() : Array.Empty<string>(),
                def.Description,
                def.TraitDescription,
                def.EnergyPerTurn,
                def.DrawPerTurn,
                def.Trait?.Name,
                CharacterAbilityTextFormatter.FormatTrait(def.Trait, _textContext),
                def.Attack,
                def.Defense,
                def.Hidden,
                def.ReleaseWave,
                playable,
                ClassTraitDefinition.For(def.CharacterClass).Name,
                CharacterAbilityTextFormatter.FormatClassTrait(def.CharacterClass));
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
                var auto = r.Effects is { Count: > 0 } ? CardTextFormatter.FormatEffects(r.Effects, _textContext) : string.Empty;
                if (r.UseLimit != null) auto = r.UseLimit.Text(true) + "\n" + auto;
                if (r.UsesPerTurn > 0) auto = $"戦闘中、各効果は1ターンに{r.UsesPerTurn}回まで。\n" + auto;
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
}
