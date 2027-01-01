using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Summons;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Summons;

/// <summary>サモンカード: 中身（誰を呼ぶか・レアリティ・コスト・残り HP・追加効果）をカードの ID に持つ。</summary>
public class SummonCardTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    [Fact]
    public void Former_normal_tiers_share_drops_rarity_and_cost_for_the_same_rolls()
    {
        int hits = 0;
        for (int seed = 0; seed < 150; seed++)
        {
            string? Roll(string enemy) => SummonDropRoller.Roll(Catalog, [enemy], CardPoolClass.Striker, new SystemRng(seed));
            var worm = Roll("jaw_worm");
            var bandit = Roll("bandit");
            Assert.Equal(worm is null, bandit is null);
            if (worm is null) continue;
            hits++;
            Assert.True(SummonCardId.TryParse(worm, out var a));
            Assert.True(SummonCardId.TryParse(bandit!, out var b));
            Assert.Equal(a.Rarity, b.Rarity);
            Assert.Equal(a.Cost, b.Cost);
        }
        Assert.InRange(hits, 1, 149);
    }

    [Fact]
    public void Old_settings_merge_both_keys_and_prefer_an_explicit_normal_value()
    {
        var config = SummonConfig.Parse("""
            {
              "dropPercentByTier":{"Strong":10,"Weak":20},
              "baseCostByTier":{"Weak":1,"Normal":1.33,"Strong":2},
              "minRarityByTier":{"Strong":"Rare","Weak":"Common"},
              "rarityWeights":{}, "costReductionPercentByRarity":{}, "bonusCountByRarity":{}, "bonuses":[]
            }
            """);
        Assert.Single(config.DropPercentByTier);
        Assert.Equal(15, config.DropPercentByTier[EnemyTier.Normal]);
        Assert.Equal(1.33, config.BaseCostByTier[EnemyTier.Normal]);
        Assert.Equal(CardRarity.Common, config.MinRarityByTier[EnemyTier.Normal]);
    }

    private static SummonConfig Config(
        double dropPercent,
        CardRarity rarity,
        int costReductionPercent = 0,
        params SummonBonusDefinition[] bonuses) =>
        Catalog.Summons with
        {
            DropPercentByTier = new Dictionary<EnemyTier, double>
            {
                [EnemyTier.Normal] = dropPercent,
                [EnemyTier.Elite] = dropPercent, [EnemyTier.Boss] = dropPercent,
            },
            RarityWeights = new Dictionary<CardRarity, int> { [rarity] = 1 },
            CostReductionPercentByRarity = new Dictionary<CardRarity, double> { [rarity] = costReductionPercent },
            Bonuses = bonuses.Length == 0 ? Catalog.Summons.Bonuses : bonuses.ToImmutableArray(),
        };

    private static SummonBonusDefinition Bonus(string id, params CardPoolClass[] classes) =>
        new(id, classes.ToImmutableArray(), 1,
            new[] { new CardEffect("ownSummon.buff", EffectScope.Self, null, 1, Name: "strength") });

    [Fact]
    public void Id_round_trips_the_card_contents()
    {
        var spec = new SummonCardSpec("jaw_worm", CardRarity.Rare, 1, null, ImmutableArray.Create("own_strength_1"));

        string id = SummonCardId.Encode(spec);

        Assert.Equal("summon.jaw_worm.r2.c1.hf.own_strength_1", id);
        Assert.True(SummonCardId.TryParse(id, out var parsed));
        Assert.Equal(spec.SourceId, parsed.SourceId);
        Assert.Equal(spec.Rarity, parsed.Rarity);
        Assert.Equal(spec.Cost, parsed.Cost);
        Assert.Null(parsed.CurrentHp);
        Assert.Equal(spec.BonusIds.AsEnumerable(), parsed.BonusIds.AsEnumerable());
    }

    [Fact]
    public void Id_without_bonuses_and_with_hp_round_trips()
    {
        string id = SummonCardId.Encode(new SummonCardSpec("wisp", CardRarity.Common, 3, 12, ImmutableArray<string>.Empty));

        Assert.Equal("summon.wisp.r1.c3.h12", id);
        Assert.True(SummonCardId.TryParse(id, out var parsed));
        Assert.Equal(12, parsed.CurrentHp);
        Assert.Empty(parsed.BonusIds);
        Assert.Equal("summon.wisp.r1.c3.hf", SummonCardId.WithCurrentHp(id, null));
        Assert.Equal("summon.wisp.r1.c3.h7", SummonCardId.WithCurrentHp(id, 7));
    }

    [Theory]
    [InlineData("strike")]
    [InlineData("summon.")]
    [InlineData("summon.wisp.r1")]
    [InlineData("summon.wisp.rx.c1.hf")]
    public void Other_ids_are_not_summon_cards(string id)
    {
        Assert.False(SummonCardId.TryParse(id, out _));
    }

    [Fact]
    public void Catalog_builds_the_card_from_the_enemy()
    {
        const string id = "summon.jaw_worm.r2.c1.hf.own_strength_1";

        Assert.True(Catalog.TryGetCard(id, out var card));

        Assert.Equal(id, card.Id);
        Assert.Equal("ジョウ・ワーム", card.Name);
        Assert.Equal(CardType.Unit, card.CardType);
        Assert.Equal(CardRarity.Rare, card.Rarity);
        Assert.Equal(1, card.Cost);
        Assert.Equal("summon", card.Effects[0].Action);
        Assert.Equal("jaw_worm", card.Effects[0].UnitId);
        Assert.Equal(Catalog.Enemies["jaw_worm"].Hp, card.Effects[0].Amount);
        Assert.Equal("ownSummon.buff", card.Effects[1].Action);
        // 強化・削除・変化のどれもしない。
        Assert.False(card.IsUpgradable);
        Assert.True(CardKeywords.IsPermanent(card));
        // 削除・変化されないのはサモンカードの決まりで、キーワード「固着」は持たせない（カードの面に出さない。2026-12-10〜）。
        Assert.DoesNotContain(CardKeywords.Permanent, card.Keywords ?? Array.Empty<string>());
        Assert.Empty(card.EffectivePoolKinds);
    }

    [Fact]
    public void Catalog_card_dictionary_resolves_summon_ids_but_does_not_list_them()
    {
        const string id = "summon.jaw_worm.r1.c1.h20";

        Assert.True(Catalog.Cards.ContainsKey(id));
        Assert.True(Catalog.Cards.TryGetValue(id, out var card));
        Assert.Equal(20, Catalog.Cards[id].Effects[0].Amount);
        Assert.Equal(20, card!.Effects[0].Amount);
        Assert.DoesNotContain(Catalog.Cards.Keys, key => SummonCardId.IsSummonCardId(key));
        Assert.Equal(Catalog.Cards.Count, Catalog.Cards.Values.Count());
    }

    [Fact]
    public void Card_of_an_unknown_source_does_not_exist()
    {
        Assert.False(Catalog.TryGetCard("summon.no_such_enemy.r1.c1.hf", out _));
    }

    [Fact]
    public void Removed_bonus_ids_are_ignored()
    {
        Assert.True(Catalog.TryGetCard("summon.jaw_worm.r2.c1.hf.no_such_bonus", out var card));
        Assert.Single(card.Effects);
    }

    [Fact]
    public void Enemy_can_be_summoned_as_a_unit_with_the_same_stats_and_deck()
    {
        var enemy = Catalog.Enemies["jaw_worm"];

        Assert.True(Catalog.TryGetUnit("jaw_worm", out var unit));

        Assert.Equal(enemy.Name, unit.Name);
        Assert.Equal(enemy.ImageId, unit.ImageId);
        Assert.Equal(enemy.Hp, unit.Hp);
        Assert.Equal(enemy.Attack, unit.Attack);
        Assert.Equal(enemy.Defense, unit.Defense);
        Assert.Equal(enemy.EnergyPerTurn, unit.EnergyPerTurn);
        Assert.Equal(enemy.DrawPerTurn, unit.DrawPerTurn);
        Assert.Equal(enemy.EffectiveDeck, unit.EffectiveDeck);
        Assert.Equal(enemy.EffectiveOpeningActions, unit.EffectiveOpeningActions);
    }

    [Fact]
    public void Real_units_still_come_first()
    {
        Assert.True(Catalog.TryGetUnit("wisp", out var unit));
        Assert.Equal(30, unit.Hp);
        Assert.True(Catalog.TryGetCard("summon.wisp.r1.c3.hf", out var card));
        Assert.Equal("ウィスプ", card.Name);
    }

    [Fact]
    public void Text_names_the_unit_with_its_hp_and_the_bonus_targets_the_summon()
    {
        Assert.True(Catalog.TryGetCard("summon.jaw_worm.r2.c1.h30.own_strength_1", out var card));

        string text = CardTextFormatter.Format(card, false);

        var lines = text.Split('\n');
        int maxHp = Catalog.Enemies["jaw_worm"].Hp;
        Assert.Contains(lines, line => line.StartsWith($"「ジョウ・ワーム(30/{maxHp})」を[K:summon]"));
        string bonus = Assert.Single(lines, line => line.StartsWith("自身の召喚ユニットに[S:strength]"));
        Assert.Contains("を付与", bonus);
    }

    [Fact]
    public void Embedded_config_has_the_agreed_drop_rates()
    {
        var config = Catalog.Summons;

        Assert.Equal(13.4, config.DropPercentByTier[EnemyTier.Normal]);
        Assert.Equal(5, config.DropPercentByTier[EnemyTier.Elite]);
        Assert.Equal(2.5, config.DropPercentByTier[EnemyTier.Boss]);
        Assert.Equal((0, 0), config.BonusCountByRarity[CardRarity.Common]);
        Assert.Equal((0, 1), config.BonusCountByRarity[CardRarity.Rare]);
        Assert.Equal((1, 2), config.BonusCountByRarity[CardRarity.Epic]);
        Assert.Equal((2, 3), config.BonusCountByRarity[CardRarity.Legendary]);
        Assert.True(config.Bonuses.Length >= 20);
        Assert.Equal(config.Bonuses.Length, config.Bonuses.Select(b => b.Id).Distinct().Count());
    }

    [Fact]
    public void Nothing_drops_at_zero_percent()
    {
        var catalog = Catalog with { Summons = Config(0, CardRarity.Common) };

        Assert.Null(SummonDropRoller.Roll(catalog, new[] { "jaw_worm" }, CardPoolClass.Striker, new SequentialRng(1UL)));
    }

    [Fact]
    public void A_common_drop_has_the_tier_cost_and_no_bonus()
    {
        var catalog = Catalog with { Summons = Config(100, CardRarity.Common) };

        string? id = SummonDropRoller.Roll(catalog, new[] { "jaw_worm" }, CardPoolClass.Striker, new SequentialRng(1UL));

        Assert.NotNull(id);
        Assert.True(SummonCardId.TryParse(id!, out var spec));
        Assert.Equal("jaw_worm", spec.SourceId);
        Assert.Equal(CardRarity.Common, spec.Rarity);
        Assert.Equal(1.33, catalog.Summons.BaseCostByTier[EnemyTier.Normal]);
        Assert.InRange(spec.Cost, 1, 2);
        Assert.Null(spec.CurrentHp);
        Assert.Empty(spec.BonusIds);
    }

    [Fact]
    public void Cost_reduction_lowers_the_cost_by_one()
    {
        var catalog = Catalog with { Summons = Config(100, CardRarity.Epic, costReductionPercent: 100) };

        string? id = SummonDropRoller.Roll(catalog, new[] { "slime_king" }, CardPoolClass.Striker, new SequentialRng(1UL));

        Assert.True(SummonCardId.TryParse(id!, out var spec));
        var tier = catalog.Enemies["slime_king"].Pool.Tier;
        Assert.Equal(catalog.Summons.BaseCostByTier[tier] - 1, spec.Cost);
    }

    [Fact]
    public void Legendary_drop_has_two_or_three_different_bonuses()
    {
        var catalog = Catalog with { Summons = Config(100, CardRarity.Legendary) };

        for (ulong seed = 1; seed <= 20; seed++)
        {
            string? id = SummonDropRoller.Roll(catalog, new[] { "jaw_worm" }, CardPoolClass.Striker, new SequentialRng(seed));
            Assert.True(SummonCardId.TryParse(id!, out var spec));
            Assert.InRange(spec.BonusIds.Length, 2, 3);
            Assert.Equal(spec.BonusIds.Length, spec.BonusIds.Distinct().Count());
            Assert.True(catalog.TryGetCard(id!, out var card));
            Assert.True(card.Effects.Count > spec.BonusIds.Length);
        }
    }

    [Fact]
    public void Bonuses_of_another_class_are_not_picked()
    {
        var catalog = Catalog with
        {
            Summons = Config(100, CardRarity.Legendary, 0,
                Bonus("for_all"), Bonus("for_all_2"), Bonus("guardian_only", CardPoolClass.Guardian)),
        };

        for (ulong seed = 1; seed <= 20; seed++)
        {
            string? id = SummonDropRoller.Roll(catalog, new[] { "jaw_worm" }, CardPoolClass.Striker, new SequentialRng(seed));
            Assert.True(SummonCardId.TryParse(id!, out var spec));
            Assert.DoesNotContain("guardian_only", spec.BonusIds);
        }
    }

    [Fact]
    public void One_card_at_most_drops_from_several_enemies()
    {
        var catalog = Catalog with { Summons = Config(100, CardRarity.Common) };
        var sources = new HashSet<string>();

        for (ulong seed = 1; seed <= 30; seed++)
        {
            string? id = SummonDropRoller.Roll(
                catalog, new[] { "jaw_worm", "louse_red" }, CardPoolClass.Striker, new SequentialRng(seed));
            Assert.True(SummonCardId.TryParse(id!, out var spec));
            sources.Add(spec.SourceId);
        }

        Assert.Equal(new[] { "jaw_worm", "louse_red" }, sources.OrderBy(s => s));
    }

    [Fact]
    public void Every_bonus_benefit_goes_to_the_summoned_unit_not_to_the_player()
    {
        // 基本の決まり（2026-12-10）: 追加効果の得は、使った人ではなく「自身の召喚ユニット」に掛かる
        // （バフ・ブロック・回復・ドロー・エナジー）。敵に掛ける弱体だけは、そのまま敵に掛かる。
        foreach (var bonus in Catalog.Summons.Bonuses)
        {
            Assert.True(bonus.Classes.IsDefaultOrEmpty, $"{bonus.Id}: クラス専用の（プレイヤー向けの）追加効果は置かない");
            foreach (var effect in bonus.Effects)
            {
                bool forSummon = effect.Action.StartsWith(SummonConfig.OwnSummonPrefix, StringComparison.Ordinal);
                bool foeDebuff = effect.Action == "debuff" && effect.Scope != EffectScope.Self;
                Assert.True(forSummon || foeDebuff, $"{bonus.Id}: {effect.Action} はプレイヤーへの効果");
            }
        }
        // ドローとエナジーは、召喚ユニットの物として残す。
        Assert.Contains(Catalog.Summons.Bonuses, b => b.Effects.Any(e => e.Action == "ownSummon.draw"));
        Assert.Contains(Catalog.Summons.Bonuses, b => b.Effects.Any(e => e.Action == "ownSummon.gainEnergy"));
    }

    [Fact]
    public void Draw_and_energy_bonuses_read_as_the_units_own()
    {
        Assert.True(Catalog.TryGetCard("summon.jaw_worm.r3.c1.hf.own_draw_1+own_energy_1", out var card));

        string text = CardTextFormatter.Format(card, false);

        Assert.Contains("自身の召喚ユニットが[N:1]枚", text);
        Assert.Contains("自身の召喚ユニットのエナジー+", text);
        Assert.DoesNotContain("自身の召喚ユニットに[N:1]枚", text);
    }

    [Fact]
    public void Embedded_config_limits_elites_to_rare_and_bosses_to_epic()
    {
        var config = Catalog.Summons;

        Assert.Equal(CardRarity.Rare, config.MinRarityByTier[EnemyTier.Elite]);
        Assert.Equal(CardRarity.Epic, config.MinRarityByTier[EnemyTier.Boss]);
        Assert.Equal(CardRarity.Common, config.MinRarityByTier[EnemyTier.Normal]);
    }

    [Theory]
    [InlineData(EnemyTier.Normal, CardRarity.Common)]
    [InlineData(EnemyTier.Elite, CardRarity.Rare)]
    [InlineData(EnemyTier.Boss, CardRarity.Epic)]
    public void The_rarity_is_drawn_only_from_what_the_tier_allows(EnemyTier tier, CardRarity lowest)
    {
        // 落ちるかは 100% にして、レアリティは本物の重み（コモン 60・レア 28・エピック 10・レジェンダリー 2）で引く。
        var catalog = Catalog with
        {
            Summons = Catalog.Summons with
            {
                DropPercentByTier = Enum.GetValues<EnemyTier>().ToDictionary(t => t, _ => 100.0),
            },
        };
        string enemyId = catalog.Enemies.Values
            .Where(enemy => enemy.Pool.Tier == tier && enemy.SummonDropPercent is null)
            .Select(enemy => enemy.Id).OrderBy(id => id, StringComparer.Ordinal).First();
        var seen = new HashSet<CardRarity>();

        for (ulong seed = 1; seed <= 300; seed++)
        {
            string? id = SummonDropRoller.Roll(catalog, new[] { enemyId }, CardPoolClass.Striker, new SequentialRng(seed));
            Assert.True(SummonCardId.TryParse(id!, out var spec));
            seen.Add(spec.Rarity);
        }

        // 下限より下は出ない。下限そのものは出る（いちばん重いので）。
        Assert.Equal(lowest, seen.Min());
        Assert.True(seen.Count >= 2);
    }

    [Fact]
    public void A_test_override_makes_every_enemy_drop()
    {
        var enemies = Catalog.Enemies.ToDictionary(pair => pair.Key, pair => pair.Value);
        enemies["jaw_worm"] = enemies["jaw_worm"] with { SummonDropPercent = 0 };
        var catalog = Catalog with
        {
            Enemies = enemies,
            Summons = Config(0, CardRarity.Common) with { DropPercentOverride = 100 },
        };

        // 敵ごとの上書き（0%）よりも、確認用の上書きが先。
        Assert.NotNull(SummonDropRoller.Roll(catalog, new[] { "jaw_worm" }, CardPoolClass.Striker, new SequentialRng(1UL)));
        Assert.Null(Catalog.Summons.DropPercentOverride);
    }

    [Fact]
    public void An_enemy_can_override_its_drop_rate()
    {
        var enemies = Catalog.Enemies.ToDictionary(pair => pair.Key, pair => pair.Value);
        enemies["jaw_worm"] = enemies["jaw_worm"] with { SummonDropPercent = 100 };
        var catalog = Catalog with { Enemies = enemies, Summons = Config(0, CardRarity.Common) };

        Assert.NotNull(SummonDropRoller.Roll(catalog, new[] { "jaw_worm" }, CardPoolClass.Striker, new SequentialRng(1UL)));
    }
}
