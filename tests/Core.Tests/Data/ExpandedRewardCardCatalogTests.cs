using System;
using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Data;

public sealed class ExpandedRewardCardCatalogTests
{
    private static readonly string[] ApprovedBasicIds =
    [
        "universal_basic_attack",
        "universal_basic_defense",
        "striker_basic_quickdraw",
        "striker_basic_step",
        "striker_basic_finishing_slash",
        // 2026-11-28: 転相拳士シオンの初期カード（静の型・動の型）。
        "striker_basic_calm_form",
        "striker_basic_motion_form",
        "striker_basic_inch_strike",
        "striker_basic_crushing_fist",
        "striker_basic_twin_palm",
        // 2026-11-29: セラの初期カード（受け流し・袈裟斬り）。
        "striker_basic_parry",
        "striker_basic_kesa_slash",
        // 2026-12-06: 断絶鎌魔カインの初期カード。
        "striker_basic_beheading",
        "striker_basic_reaping_sweep",
        "striker_basic_blade_of_guilt",
        "striker_basic_grudge_veil",
        "striker_basic_deathly_stance",
        "guardian_basic_foothold",
        "guardian_basic_defensive_form",
        "guardian_basic_cover_line",
        "tactician_basic_disrupting_shot",
        "tactician_basic_counterplan",
        "tactician_basic_recursive_plan",
        "enhancer_basic_preparation",
        "enhancer_basic_self_attunement",
        "enhancer_basic_afterglow_hymn",
    ];

    // 2026-11-26: 位相（静・動）を使うストライカーの報酬カード。各クラス・レア度 4 枚の枠とは別に足している。
    private static readonly string[] PhaseRewardIds =
    [
        "striker_phase_calm_form",
        "striker_phase_motion_form",
        "striker_phase_calm_blade",
        "striker_phase_blazing_step",
        "striker_phase_flowing_stance",
        "striker_phase_return_edge",
        "striker_phase_honing",
        "striker_phase_quelling_shout",
    ];

    // ストライカーのキャラ別カードプール（2026-11-29〜）: セラ拡張 6 枚（共通）・セラ固有 3 枚・シオン固有 3 枚。
    private static readonly string[] CharacterPoolRewardIds =
    [
        "striker_sera_ext_afterglow_flash", "striker_sera_ext_scabbard_ring", "striker_sera_ext_swallow_return",
        "striker_sera_ext_blade_gale", "striker_sera_ext_radiant_flash", "striker_sera_ext_afterglow_dance",
        "striker_sera_crimson_draw", "striker_sera_hazy_afterglow", "striker_sera_afterglow_bloom",
        "striker_shion_twin_qi_palm", "striker_shion_still_motion", "striker_shion_heaven_earth",
    ];

    // 2026-11-30 追加: ユニバーサル 12 枚・ストライカー共有 6 枚（不足していたコスト帯を埋める）。
    private static readonly string[] AddedRewardIds =
    [
        "universal_common_jab", "universal_common_brace", "universal_common_full_force", "universal_common_hold_ground",
        "universal_rare_sweeping_cut", "universal_rare_iron_wall", "universal_rare_triple_thrust", "universal_rare_readiness",
        "universal_epic_all_in", "universal_epic_fortress_stance", "universal_epic_whirlwind", "universal_epic_second_wind",
        "striker_rare_meet_head_on", "striker_rare_spinning_slash",
        "striker_epic_immovable", "striker_epic_hundred_blows",
    ];

    // 枠の定数（docs/current-card-code-spec.md）に足りなかった分（2026-12-05）。
    private static readonly string[] QuotaFillRewardIds =
    [
        "striker_rare_fighting_spirit", "striker_sera_ext_sheathing",
        "striker_phase_surge", "striker_phase_principle", "striker_phase_yin_yang",
        "striker_shion_breath_shift", "striker_shion_whirlwind_kick", "striker_shion_clear_mirror",
    ];

    // 断絶鎌魔カインの共有 6 枚・専用 6 枚（2026-12-06）。
    private static readonly string[] CainRewardIds =
    [
        "striker_cain_ext_blood_edge", "striker_cain_ext_karma_guard", "striker_cain_ext_offering_slash",
        "striker_cain_ext_gravestone", "striker_cain_ext_funeral_march", "striker_cain_ext_sinners_prayer",
        "striker_cain_headhunt", "striker_cain_curse_ward", "striker_cain_joint_guilt",
        "striker_cain_grudge_chains", "striker_cain_condemnation", "striker_cain_netherworld",
    ];

    // 残光をスキルで得るカード 3 枚（2026-12-12。アタックで残光を得るのはレジェンダリーだけにした代わり）。
    private static readonly string[] AfterimageSkillRewardIds =
    [
        "striker_sera_ext_afterimage_form", "striker_sera_ext_moonshadow_breath", "striker_sera_ext_afterglow_link",
    ];

    private static readonly string[] ExtraStrikerRewardIds = PhaseRewardIds.Concat(CharacterPoolRewardIds).Concat(AddedRewardIds).Concat(QuotaFillRewardIds).Concat(CainRewardIds).Concat(AfterimageSkillRewardIds).ToArray();

    private static readonly string[] ApprovedRewardIds =
    [
        "striker_common_step_in",
        "striker_common_chain_fang",
        "striker_common_rising_break",
        "striker_common_offensive_breath",
        "striker_rare_rising_flurry",
        "striker_rare_sunder",
        "striker_rare_converging_slash",
        "striker_rare_composure",
        "striker_epic_flash_finale",
        "striker_epic_dance_finale",
        "striker_epic_battle_breath",
        "striker_epic_form_copy",

        "guardian_common_parry",
        "guardian_common_defensive_stance",
        "guardian_common_shield_bash",
        "guardian_common_support_posture",
        "guardian_rare_endure",
        "guardian_rare_shield_line",
        "guardian_rare_counteroffensive",
        "guardian_rare_covering_hand",
        "guardian_epic_guarding_zone",
        "guardian_epic_fortification",
        "guardian_epic_fortress_breaker",
        "guardian_epic_unfallen",

        "tactician_common_smokescreen",
        "tactician_common_foresight",
        "tactician_common_prepared_shield",
        "tactician_common_hidden_blade",
        "tactician_rare_signal",
        "tactician_rare_chain_plan",
        "tactician_rare_virulent_shot",
        "tactician_rare_dawn_scheme",
        "tactician_epic_layered_defense",
        "tactician_epic_venomous_finale",
        "tactician_epic_bind_time",
        "tactician_epic_recover_scheme",

        "enhancer_common_first_aid",
        "enhancer_common_vitality_infusion",
        "enhancer_common_afterglow_guard",
        "enhancer_common_tuning",
        "enhancer_rare_regeneration_treatment",
        "enhancer_rare_afterglow_barrier",
        "enhancer_rare_excitation_wave",
        "enhancer_rare_resonation",
        "enhancer_epic_lifeline",
        "enhancer_epic_immortal_afterglow",
        "enhancer_epic_resonance_chamber",
        "enhancer_epic_grand_resonance",

        "universal_common_precise_strike",
        "universal_common_rebrace",
        "universal_common_immediate_response",
        "universal_common_heavy_strike",
        "universal_rare_deterrence",
        "universal_rare_sweep",
        "universal_rare_equipment_check",
        "universal_rare_preparatory_motion",
        "universal_epic_free_link",
        "universal_epic_breakthrough",
        "universal_epic_total_defense",
        "universal_epic_reconstruction",

        // 2026-12-19 ストライカー汎用、ユニバーサルの通常報酬。
        "striker_common_falcon_dive",
        "striker_common_morning_dew",
        "striker_rare_twin_falls",
        "striker_rare_returning_wind",
        "striker_rare_fault_line",
        "striker_rare_silk_step",
        "striker_epic_storm_front",
        "striker_epic_sunbreak",
        "striker_epic_hailstorm",
        "striker_epic_crosscurrent",
        "striker_epic_pulse",
        "striker_epic_wind_gate",
        "striker_epic_war_horn",
        "universal_common_polish",
        "universal_common_foxfire",
        "universal_rare_tailwind",
        "universal_rare_firebrand",
        "universal_epic_moonwell",
        "universal_epic_glass_bell",
    ];

    [Fact]
    public void Embedded_catalog_contains_exact_approved_basic_and_reward_sets()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        var basicIds = catalog.Cards.Values
            .Where(CardPoolRules.IsBasic)
            .Select(card => card.Id)
            .OrderBy(id => id, StringComparer.Ordinal);
        var rewardIds = catalog.Cards.Values
            .Where(CardPoolRules.IsReward)
            .Select(card => card.Id)
            .OrderBy(id => id, StringComparer.Ordinal);

        Assert.Equal(ApprovedBasicIds.OrderBy(id => id, StringComparer.Ordinal), basicIds);
        Assert.Equal(ApprovedRewardIds.Concat(ExtraStrikerRewardIds).OrderBy(id => id, StringComparer.Ordinal), rewardIds);

        var approved = ApprovedBasicIds.Concat(ApprovedRewardIds).Concat(ExtraStrikerRewardIds)
            .Select(id => catalog.Cards[id])
            .ToArray();
        // 攻撃の基本・防御の基本はユニバーサルの 1 枚ずつ（2026-12-05 にクラスごとの 8 枚をまとめた）。名前は重複しない。
        Assert.Equal(164, approved.Length);
        Assert.Equal(164, approved.Select(card => card.Id).Distinct(StringComparer.Ordinal).Count());
        Assert.Equal(164, approved.Select(card => card.Name).Distinct(StringComparer.Ordinal).Count());
        Assert.All(approved, card =>
        {
            Assert.NotNull(card.UpgradedEffects);
            Assert.True(card.IsUpgradable, $"{card.Id} must define an upgraded form.");
        });

        DataCatalogIntegrityValidator.Validate(catalog);
    }

    [Fact]
    public void Reward_counts_match_the_choices_available_to_each_character()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        var rewardCards = catalog.Cards.Values.Where(CardPoolRules.IsReward).ToArray();
        var strikers = catalog.Characters.Values.Where(c => c.CharacterClass == CharacterClass.Striker && !c.Hidden).ToArray();
        Assert.Equal(3, strikers.Length);
        foreach (var rarity in new[] { CardRarity.Common, CardRarity.Rare, CardRarity.Epic })
        {
            var tier = rewardCards.Where(card => card.Rarity == rarity).ToArray();
            foreach (var character in strikers)
            {
                var choices = tier.Where(card => CardPoolRules.IsClassRewardFor(card, character)).ToArray();
                Assert.Equal(20, choices.Length);
                Assert.Equal(2, choices.Count(card => card.EffectiveEligibleCharacterIds.Count == 1));
                Assert.Equal(7, choices.Count(card => card.Code![2] == 'K'));
                Assert.Equal(11, choices.Count(card => card.Code![2] == 'W'));
            }
            foreach (var character in catalog.Characters.Values)
            {
                Assert.Equal(10, tier.Count(card => CardPoolRules.IsUniversalRewardFor(card, character)));
                if (character.CharacterClass != CharacterClass.Striker)
                    Assert.Equal(character.Id is "tactician_arle" or "guardian_sylvie" or "guardian_baldo" or "tactician_theo" or "enhancer_lilith" ? 3 : 4,
                        tier.Count(card => CardPoolRules.IsClassRewardFor(card, character)));
            }
        }
        Assert.DoesNotContain(rewardCards, card =>
            card.PoolClass == CardPoolClass.Universal &&
            card.EffectiveEligibleCharacterIds.Count > 0);
    }

    [Fact]
    public void Tutorial_striker_has_no_shared_or_personal_cards()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        var tsukasa = catalog.Characters["tutorial_tsukasa"];
        Assert.True(tsukasa.Hidden);
        Assert.DoesNotContain(catalog.Cards.Values, c =>
            c.Code?.StartsWith("S0", StringComparison.Ordinal) == true ||
            c.EffectiveEligibleCharacterIds.Contains(tsukasa.Id) ||
            c.Id.StartsWith("striker_tsukasa_", StringComparison.Ordinal));
        Assert.All(tsukasa.Deck, id => Assert.Equal(CardPoolClass.Universal, catalog.Cards[id].PoolClass));
        foreach (var rarity in new[] { CardRarity.Common, CardRarity.Rare, CardRarity.Epic })
            Assert.Equal(18, catalog.Cards.Values.Count(c => c.Rarity == rarity && CardPoolRules.IsClassRewardFor(c, tsukasa)));
        Assert.Equal(["striker_legend_peerless", "universal_legend_golden_dawn"],
            catalog.Cards.Values.Where(c => CardPoolRules.IsLegendRewardFor(c, tsukasa)).Select(c => c.Id).Order());
    }

    [Fact]
    public void Only_tactician_cards_grant_combo_carryover_in_either_form()
    {
        static bool GrantsCarryover(CardEffect effect) =>
            effect.Name == BattleStatusIds.ComboCarryover ||
            effect.StatusChanges?.Any(change => change.Name == BattleStatusIds.ComboCarryover) == true ||
            (effect.AugmentEffect is not null && GrantsCarryover(effect.AugmentEffect));

        var cards = EmbeddedDataLoader.LoadCatalog().Cards.Values
            .Where(c => c.Effects.Concat(c.UpgradedEffects ?? []).Any(GrantsCarryover)).ToArray();
        Assert.All(cards, c => Assert.Equal(CardPoolClass.Tactician, c.PoolClass));
        Assert.Equal(["tactician_basic_recursive_plan", "tactician_epic_bind_time", "tactician_rare_dawn_scheme"],
            cards.Select(c => c.Id).Order());
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Fault_line_applies_both_debuffs_to_the_same_enemy(bool upgraded)
    {
        var card = EmbeddedDataLoader.LoadCatalog().Cards["striker_rare_fault_line"];
        var effects = upgraded ? card.UpgradedEffects! : card.Effects;
        var debuff = effects.Single(e => e.Action == "debuff");
        Assert.Equal((EffectScope.Single, EffectSide.Enemy), (debuff.Scope, debuff.Side));
        Assert.Equal([(BattleStatusIds.Vulnerable, 1), (BattleStatusIds.Weak, 1)],
            debuff.EffectiveStatusChanges().Select(c => (c.Name, c.Amount)));
    }

    [Fact]
    public void Reward_names_match_the_published_cards()
    {
        var cards = EmbeddedDataLoader.LoadCatalog().Cards;
        Assert.Equal("烈紅閃", cards["striker_sera_ext_afterglow_flash"].Name);
        Assert.Equal("惑わしの胞子", cards["universal_common_foxfire"].Name);
    }

    [Fact]
    public void Crosscurrent_remains_epic_with_five_attack_and_four_block()
    {
        var crosscurrent = EmbeddedDataLoader.LoadCatalog().Cards["striker_epic_crosscurrent"];
        Assert.Equal(CardRarity.Epic, crosscurrent.Rarity);
        Assert.Equal([("attack", 5), ("block", 4)], crosscurrent.Effects.Select(e => (e.Action, e.Amount)));
    }

    [Fact]
    public void Immediate_draw_attacks_and_skills_are_limited_in_both_versions()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        foreach (var id in ApprovedBasicIds.Concat(ApprovedRewardIds))
        {
            var card = catalog.Cards[id];
            if (card.CardType is not (CardType.Attack or CardType.Skill))
                continue;

            if (HasImmediateDraw(card.Effects))
                Assert.Equal(1, card.EffectiveUsesPerTurn(upgraded: false));
            if (HasImmediateDraw(card.UpgradedEffects!))
                Assert.Equal(1, card.EffectiveUsesPerTurn(upgraded: true));
        }
    }

    [Fact]
    public void Virulent_shot_applies_two_separate_legal_virulent_stacks()
    {
        var card = EmbeddedDataLoader.LoadCatalog().Cards["tactician_rare_virulent_shot"];

        AssertVirulentPair(card.Effects);
        AssertVirulentPair(card.UpgradedEffects!);
        Assert.Contains(
            "[S:virulentPoison][N:2]",
            CardTextFormatter.Format(card, upgraded: false));
        Assert.Contains(
            "[S:virulentPoison][N:2]",
            CardTextFormatter.Format(card, upgraded: true));
        Assert.DoesNotContain(
            "[S:virulentPoison][N:1]",
            CardTextFormatter.Format(card, upgraded: false));
    }

    [Fact]
    public void Player_relic_catalog_does_not_grant_lifesteal()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();

        Assert.DoesNotContain(
            catalog.Relics.Values.SelectMany(relic => relic.Effects),
            effect => effect.Action == "buff"
                && effect.Name == BattleStatusIds.Lifesteal);
    }

    [Fact]
    public void Enhancer_self_attunement_groups_each_power_buff_application()
    {
        var card = EmbeddedDataLoader.LoadCatalog().Cards["enhancer_basic_self_attunement"];

        var normal = Assert.Single(card.Effects);
        Assert.Equal(new[] { BattleStatusIds.Vigor, BattleStatusIds.Strength },
            normal.EffectiveStatusChanges().Select(change => change.Name));

        var upgraded = Assert.Single(card.UpgradedEffects!);
        Assert.Equal(
            new[]
            {
                BattleStatusIds.Vigor,
                BattleStatusIds.Strength,
                BattleStatusIds.Dexterity,
            },
            upgraded.EffectiveStatusChanges().Select(change => change.Name));
    }

    [Fact]
    public void Only_guardian_cards_grant_block_to_other_allies()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        var normalCards = ApprovedBasicIds.Concat(ApprovedRewardIds)
            .Select(id => catalog.Cards[id]);

        // 連環の計（タクティシャン）は味方全体ブロック版を採用（2026-11-30 にローカル上書きから反映）。
        Assert.DoesNotContain(normalCards, card =>
            card.PoolClass != CardPoolClass.Guardian &&
            card.Id != "tactician_rare_chain_plan" &&
            card.Effects.Concat(card.UpgradedEffects!)
                .Any(effect =>
                    effect.Action == "block" &&
                    effect.Scope != EffectScope.Self &&
                    effect.Side == EffectSide.Ally));
    }

    [Fact]
    public void Every_character_has_approved_resources_deck_and_wild_basic()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();

        // 選べるキャラだけが対象（チュートリアル専用の非表示キャラは固定の手札で戦うので除く）。
        Assert.Equal(11, catalog.Characters.Values.Count(character => !character.Hidden));
        foreach (var character in catalog.Characters.Values.Where(character => !character.Hidden))
        {
            Assert.Equal(character.Id == "striker_cain" ? 4 : 3, character.EnergyPerTurn);
            Assert.Equal(character.Id switch { "striker_cain" => 4, "tactician_yuno" => 6, _ => 5 }, character.DrawPerTurn);
            Assert.Equal(10, character.Deck.Count);
            Assert.NotNull(character.Trait);

            var ownedCards = character.Deck.Select(id => catalog.Cards[id]).ToArray();
            // 断絶鎌魔カインはコンボを繋がないキャラなので、初期デッキにワイルドを持たない（2026-12-06）。
            if (character.Id == "striker_cain") continue;
            if (character.Id is "tactician_arle" or "guardian_sylvie" or "guardian_baldo" or "tactician_theo" or "enhancer_lilith")
            {
                // ユノを除く試遊用の初期デッキは共通。専用札を含めない。
                Assert.Equal(catalog.Characters["tactician_arle"].Deck, character.Deck);
                Assert.All(ownedCards, card => Assert.Equal(CardPoolClass.Universal, card.PoolClass));
                Assert.Equal(2, ownedCards.Count(card => card.Id == "universal_common_immediate_response"));
                continue;
            }
            Assert.Contains(ownedCards, card =>
                card.EffectiveKeywords(upgraded: false)?.Contains("wild") == true &&
                card.EffectiveKeywords(upgraded: true)?.Contains("superwild") == true);
        }

        var preparation = catalog.Cards["enhancer_basic_preparation"];
        Assert.DoesNotContain("wild", preparation.EffectiveKeywords(false) ?? []);
        Assert.DoesNotContain("superwild", preparation.EffectiveKeywords(true) ?? []);

        var hymn = catalog.Cards["enhancer_basic_afterglow_hymn"];
        Assert.Equal(3, hymn.Cost);
        Assert.Null(hymn.UpgradedCost);
        Assert.Contains("wild", hymn.EffectiveKeywords(false) ?? []);
        Assert.Contains("superwild", hymn.EffectiveKeywords(true) ?? []);
    }

    [Fact]
    public void Unit_actions_stay_outside_normal_pools()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();

        foreach (var id in new[]
                 {
                     "wisp_spark",
                     "wisp_aegis",
                     "wisp_scatterflame",
                     "wisp_will_o_wisp",
                 })
        {
            Assert.Empty(catalog.Cards[id].EffectivePoolKinds);
        }

        Assert.DoesNotContain(catalog.Cards.Values, card => card.Name == "ウィスプ");
    }

    private static bool HasImmediateDraw(IEnumerable<CardEffect> effects) =>
        effects.Any(effect =>
            (effect.Action is "draw" or "drawCards") &&
            string.IsNullOrEmpty(effect.Trigger));

    private static void AssertVirulentPair(IReadOnlyList<CardEffect> effects)
    {
        var applications = effects
            .Where(effect => effect.Action == "debuff")
            .SelectMany(effect => effect.EffectiveStatusChanges())
            .Where(change => change.Name == BattleStatusIds.VirulentPoison)
            .ToArray();

        Assert.Equal(2, applications.Length);
        Assert.All(applications, change => Assert.Equal(1, change.Amount));
    }
}
