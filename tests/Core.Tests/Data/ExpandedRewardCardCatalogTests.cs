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
        "guardian_basic_brace_bridge", "guardian_basic_return_cut",
        "guardian_basic_slip_past", "guardian_basic_needle_point",
        "guardian_basic_leg_sweep", "guardian_basic_light_step",
        "guardian_basic_blade_bind", "guardian_basic_shoulder_ram",
        "guardian_basic_war_cry", "guardian_basic_set_fist",
        "guardian_basic_hammer_fist", "guardian_basic_brave_face",
        "tactician_basic_flank_shot", "tactician_basic_read_wind",
        "tactician_basic_ring_dive", "tactician_basic_jingle",
        "tactician_basic_handstand", "tactician_basic_sleight_of_hand",
        "tactician_basic_interlude", "tactician_basic_kindle",
        "tactician_basic_appraisal", "tactician_basic_gather_herbs",
        "tactician_basic_quick_shake", "tactician_basic_smoke_trick",
        "enhancer_basic_morning_note", "enhancer_basic_petal_dance",
        "enhancer_basic_lamplight", "enhancer_basic_flower_prayer",
        "enhancer_basic_guiding_light", "enhancer_basic_clear_path",
        "enhancer_basic_sunshine", "enhancer_basic_spark_kick",
        "enhancer_basic_night_veil", "enhancer_basic_lure_flame",
        "enhancer_basic_tail_sweep", "enhancer_basic_dusk_vigil",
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
        "guardian_mireille_shield_shove", "guardian_sylvie_swallow_turn",
        "guardian_sylvie_deflect", "guardian_baldo_headbutt",
        "guardian_baldo_towering_stance", "guardian_mireille_white_wing",
        "guardian_sylvie_skipping_stone", "guardian_sylvie_turning_moon",
        "guardian_baldo_iron_breath", "guardian_baldo_tremor",
        "guardian_mireille_star_gate", "guardian_sylvie_moon_walk",
        "guardian_sylvie_thousand_points", "guardian_baldo_bull_charge",
        "guardian_baldo_catch_lightning", "guardian_mireille_ext_polish_shield",
        "guardian_mireille_ext_blue_knot", "guardian_mireille_ext_watchtower",
        "guardian_sylvie_ext_light_steps", "guardian_sylvie_ext_bouncing_buckler",
        "guardian_baldo_ext_rewrap", "guardian_baldo_ext_weight",
        "guardian_mireille_ext_feather_light", "guardian_mireille_ext_sword_oath",
        "guardian_mireille_ext_azure_route", "guardian_sylvie_ext_mirror_moon",
        "guardian_sylvie_ext_wind_scarf", "guardian_baldo_ext_temper",
        "guardian_baldo_ext_pierce_rock", "guardian_mireille_ext_azure_wings",
        "guardian_mireille_ext_lightning_sword", "guardian_mireille_ext_wind_citadel",
        "guardian_sylvie_ext_lunar_leap", "guardian_sylvie_ext_silver_gale",
        "guardian_baldo_ext_golden_horns", "guardian_baldo_ext_crimson_sash",
        "guardian_common_gate_lock", "guardian_common_stone_stack",
        "guardian_common_shelter", "guardian_common_harden",
        "guardian_common_sand_dike", "guardian_common_footing",
        "guardian_common_seam", "guardian_common_windbreak",
        "guardian_rare_steel_chain", "guardian_rare_firebreak",
        "guardian_rare_layered_wall", "guardian_rare_snow_fence",
        "guardian_rare_groundwork", "guardian_rare_shock_absorber",
        "guardian_rare_foundation", "guardian_rare_elasticity",
        "guardian_epic_canopy", "guardian_epic_split_sea",
        "guardian_epic_heaven_gate", "guardian_epic_still_peak",
        "guardian_epic_star_anvil", "guardian_epic_great_tree",
        "guardian_epic_ancient_ice", "guardian_epic_cliff_city",
        "tactician_yuno_mark_target", "tactician_theo_spinning_finger",
        "tactician_theo_flip", "tactician_arle_titration",
        "tactician_arle_pulverize", "tactician_yuno_ricochet",
        "tactician_theo_switcheroo", "tactician_theo_fire_ring",
        "tactician_arle_frozen_drop", "tactician_arle_boiling_point",
        "tactician_yuno_volley", "tactician_theo_star_crossing",
        "tactician_theo_curtain_call", "tactician_arle_stellar_distillation",
        "tactician_arle_great_blast", "tactician_yuno_ext_aim_point",
        "tactician_yuno_ext_spare_arrow", "tactician_yuno_ext_trap_wire",
        "tactician_theo_ext_bell_signal", "tactician_theo_ext_puzzle_ring",
        "tactician_arle_ext_bubble_hue", "tactician_arle_ext_test_break",
        "tactician_yuno_ext_double_trap", "tactician_yuno_ext_night_sight",
        "tactician_yuno_ext_arrow_wind", "tactician_theo_ext_spark_ring",
        "tactician_theo_ext_applause", "tactician_arle_ext_reaction_heat",
        "tactician_arle_ext_separation", "tactician_yuno_ext_meteor_arrow",
        "tactician_yuno_ext_forest_eye", "tactician_yuno_ext_long_sight",
        "tactician_theo_ext_endless_ring", "tactician_theo_ext_night_stage",
        "tactician_arle_ext_crystal_tree", "tactician_arle_ext_aurora_drop",
        "tactician_common_observe", "tactician_common_shortcut",
        "tactician_common_fork", "tactician_common_pin_trap",
        "tactician_common_marker", "tactician_common_tripwire",
        "tactician_common_relay", "tactician_common_wind_shift",
        "tactician_rare_decoy", "tactician_rare_aqueduct",
        "tactician_rare_two_way", "tactician_rare_guide",
        "tactician_rare_rearrange", "tactician_rare_night_raid",
        "tactician_rare_vital_point", "tactician_rare_tracks",
        "tactician_epic_reversal", "tactician_epic_star_reading",
        "tactician_epic_decisive_move", "tactician_epic_distant_thunder",
        "tactician_epic_tip_scales", "tactician_epic_blockade",
        "tactician_epic_future_door", "tactician_epic_storm_circuit",
        "enhancer_lyra_whispering_strings", "enhancer_ceres_sunlit_garden",
        "enhancer_ceres_white_breath", "enhancer_lilith_gaze",
        "enhancer_lilith_finger_flame", "enhancer_lyra_ripple_song",
        "enhancer_ceres_flower_light", "enhancer_ceres_light_weaver",
        "enhancer_lilith_bat_swarm", "enhancer_lilith_soul_mirror",
        "enhancer_lyra_sky_ensemble", "enhancer_ceres_morning_star",
        "enhancer_ceres_spring_miracle", "enhancer_lilith_blood_moon",
        "enhancer_lilith_soul_torrent", "enhancer_lyra_ext_pluck",
        "enhancer_lyra_ext_star_charm", "enhancer_lyra_ext_melody_trace",
        "enhancer_ceres_ext_small_lamp", "enhancer_ceres_ext_dew_crown",
        "enhancer_lilith_ext_soul_spark", "enhancer_lilith_ext_moon_earring",
        "enhancer_lyra_ext_echo_string", "enhancer_lyra_ext_violet_breeze",
        "enhancer_lyra_ext_nocturne", "enhancer_ceres_ext_lily_lantern",
        "enhancer_ceres_ext_dew_drop", "enhancer_lilith_ext_dusk_jewel",
        "enhancer_lilith_ext_crescent_shadow", "enhancer_lyra_ext_star_harp",
        "enhancer_lyra_ext_celestial_score", "enhancer_lyra_ext_unravel_night",
        "enhancer_ceres_ext_solar_cradle", "enhancer_ceres_ext_light_path",
        "enhancer_lilith_ext_soul_storm", "enhancer_lilith_ext_eclipse_gem",
        "enhancer_common_deep_breath", "enhancer_common_warmth",
        "enhancer_common_moisture", "enhancer_common_fresh_wind",
        "enhancer_common_nourishment", "enhancer_common_sprout",
        "enhancer_common_clear_tone", "enhancer_common_repose",
        "enhancer_rare_living_water", "enhancer_rare_waking_wind",
        "enhancer_rare_spread_flame", "enhancer_rare_duet",
        "enhancer_rare_migrating_wings", "enhancer_rare_graft",
        "enhancer_rare_harvest", "enhancer_rare_pure_spring",
        "enhancer_epic_heartbeat", "enhancer_epic_eternal_spring",
        "enhancer_epic_high_tide", "enhancer_epic_blessed_rain",
        "enhancer_epic_star_legacy", "enhancer_epic_sun_seed",
        "enhancer_epic_world_breath", "enhancer_epic_miracle_cocoon",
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
        Assert.Equal(380, approved.Length);
        Assert.Equal(380, approved.Select(card => card.Id).Distinct(StringComparer.Ordinal).Count());
        Assert.Equal(380, approved.Select(card => card.Name).Distinct(StringComparer.Ordinal).Count());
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
        var heroes = catalog.Characters.Values.Where(c => !c.Hidden).ToArray();
        Assert.Equal(12, heroes.Length);
        foreach (var hero in heroes)
        {
            var legends = catalog.Cards.Values.Where(card => CardPoolRules.IsLegendRewardFor(card, hero)).ToArray();
            Assert.Equal(3, legends.Length);
            Assert.Single(legends, c => c.PoolClass == CardPoolClass.Universal);
            Assert.Single(legends, c => c.EffectiveEligibleCharacterIds.Contains(hero.Id));
        }
        foreach (var rarity in new[] { CardRarity.Common, CardRarity.Rare, CardRarity.Epic })
        {
            var tier = rewardCards.Where(card => card.Rarity == rarity).ToArray();
            foreach (var character in heroes)
            {
                var choices = tier.Where(card => CardPoolRules.IsClassRewardFor(card, character)).ToArray();
                Assert.Equal(20, choices.Length);
                Assert.Equal(2, choices.Count(card => card.EffectiveEligibleCharacterIds.Count == 1));
                Assert.Equal(2, choices.Count(card => card.Code![2] == 'P'));
                var shared = choices.Where(card => card.Code![2] == 'K');
                Assert.Equal("1112233", new string(shared.Select(c => c.Code![1]).Order().ToArray()));
                Assert.Equal(11, choices.Count(card => card.Code![2] == 'W'));
            }
            foreach (var character in catalog.Characters.Values)
            {
                Assert.Equal(10, tier.Count(card => CardPoolRules.IsUniversalRewardFor(card, character)));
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
        Assert.Equal(["tactician_epic_bind_time",
            "tactician_epic_star_reading",
            "tactician_rare_chain_plan",
            "tactician_rare_dawn_scheme",
            "tactician_theo_ext_endless_ring",
            "tactician_theo_legend_grand_orbit"],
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
    public void Arle_has_no_direct_poison_or_burn_in_starters_or_any_reward()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        var arle = catalog.Characters["tactician_arle"];
        var pool = catalog.Cards.Values.Where(c => arle.Deck.Contains(c.Id)
            || CardPoolRules.IsClassRewardFor(c, arle) || CardPoolRules.IsUniversalRewardFor(c, arle)
            || CardPoolRules.IsLegendRewardFor(c, arle)).ToArray();
        Assert.Equal(100, pool.Length);
        foreach (var card in pool)
        foreach (var effect in card.Effects.Concat(card.UpgradedEffects ?? []))
            Assert.False(Direct(effect), card.Id);

        static bool Direct(CardEffect e) =>
            e.Action == "debuff" && e.EffectiveStatusChanges().Any(c => c.Name is
                BattleStatusIds.Poison or BattleStatusIds.VirulentPoison or BattleStatusIds.Burn)
            || e.AugmentEffect is { } child && Direct(child);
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

    [Theory]
    [InlineData("guardian_rare_covering_hand", 5, 7)]
    [InlineData("guardian_basic_cover_line", 12, 16)]
    [InlineData("guardian_common_support_posture", 2, 3)]
    [InlineData("guardian_sylvie_deflect", 2, 3)]
    [InlineData("guardian_baldo_catch_lightning", 6, 10)]
    [InlineData("guardian_baldo_ext_temper", 6, 10)]
    [InlineData("guardian_sylvie_ext_silver_gale", 6, 6)]
    [InlineData("guardian_epic_guarding_zone", 6, 8)]
    [InlineData("guardian_legend_bastion", 30, 40)]
    public void Guardian_support_block_targets_one_ally_in_both_forms_and_descriptions(
        string id, int normal, int upgraded)
    {
        var card = EmbeddedDataLoader.LoadCatalog().Cards[id];
        foreach (var plus in new[] { false, true })
        {
            var effects = plus ? card.UpgradedEffects! : card.Effects;
            var block = Assert.Single(effects, e => e.Action == "block" && e.Condition is null);
            Assert.Equal(EffectScope.Single, block.Scope);
            Assert.Equal(EffectSide.Ally, block.Side);
            Assert.Equal(plus ? upgraded : normal, block.Amount);
            Assert.Contains($"味方単体に[N:{block.Amount}]ブロック。", CardTextFormatter.Format(card, plus));
        }
    }

    [Fact]
    public void Cards_with_enemy_effects_direct_support_to_allies_in_both_forms()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        int guardianBlocks = 0;
        foreach (var card in catalog.Cards.Values.Where(c => !c.IsEnemyCard))
        foreach (var effects in new[] { card.Effects, card.UpgradedEffects ?? [] })
        {
            if (!effects.Any(e => e.Side == EffectSide.Enemy && e.Scope != EffectScope.Self)) continue;
            foreach (var effect in effects.Where(e => e.Action is "block" or "heal"))
            {
                Assert.True(effect.Side == EffectSide.Ally && effect.Scope is EffectScope.Single or EffectScope.All, card.Id);
                if (effect.Action == "block" && card.PoolClass == CardPoolClass.Guardian
                    && effects.Any(e => e.Side == EffectSide.Enemy && e.Scope == EffectScope.Single))
                    guardianBlocks++;
            }
        }
        Assert.Equal(12 * 2, guardianBlocks);
    }

    [Fact]
    public void Non_guardian_support_without_an_enemy_target_matches_the_redesigned_pool()
    {
        var support = EmbeddedDataLoader.LoadCatalog().Cards.Values
            .Where(c => c.PoolClass is not (null or CardPoolClass.Guardian) && !c.IsEnemyCard)
            .Where(c => !c.Effects.Any(e => e.Side == EffectSide.Enemy && e.Scope != EffectScope.Self))
            .Where(c => c.Effects.Concat(c.UpgradedEffects ?? []).Any(e =>
                e.Action == "block" && e.Side == EffectSide.Ally && e.Scope != EffectScope.Self));
        Assert.Equal([
            "enhancer_basic_afterglow_hymn", "enhancer_ceres_ext_lily_lantern",
            "enhancer_common_sprout", "enhancer_epic_blessed_rain", "enhancer_epic_lifeline",
            "enhancer_epic_sun_seed", "tactician_arle_ext_crystal_tree",
            "tactician_arle_ext_separation", "tactician_rare_chain_plan"
        ], support.Select(c => c.Id).Order());
    }

    [Theory]
    [InlineData("guardian_basic_needle_point", "attack", 3, 5)]
    [InlineData("guardian_basic_light_step", "block", 2, 5)]
    [InlineData("guardian_basic_blade_bind", "attack", 11, 14)]
    [InlineData("guardian_basic_blade_bind", "nextAttackBlock", 3, 4)]
    [InlineData("guardian_basic_leg_sweep", "attack", 7, 10)]
    [InlineData("guardian_basic_shoulder_ram", "attack", 3, 5)]
    [InlineData("guardian_basic_shoulder_ram", "block", 1, 1)]
    [InlineData("guardian_basic_hammer_fist", "attack", 13, 17)]
    [InlineData("guardian_basic_brave_face", "block", 6, 9)]
    [InlineData("guardian_basic_brave_face", "buff", 1, 1)]
    [InlineData("tactician_basic_gather_herbs", "block", 3, 5)]
    [InlineData("tactician_basic_smoke_trick", "block", 9, 12)]
    [InlineData("enhancer_basic_lamplight", "attack", 4, 7)]
    public void Starters_have_the_revised_normal_and_upgraded_values(
        string id, string action, int basic, int upgraded)
    {
        var card = EmbeddedDataLoader.LoadCatalog().Cards[id];
        Assert.Equal(basic, Assert.Single(card.Effects, e => e.Action == action).Amount);
        Assert.Equal(upgraded, Assert.Single(card.UpgradedEffects!, e => e.Action == action).Amount);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Ceres_starts_without_extra_gauge_or_healing_light_and_exhausts_her_wild(bool upgraded)
    {
        var data = EmbeddedDataLoader.LoadCatalog();
        var cards = data.Characters["enhancer_ceres"].Deck.Select(id => data.Cards[id]).ToArray();
        foreach (var card in cards)
            Assert.DoesNotContain(upgraded ? card.UpgradedEffects ?? card.Effects : card.Effects,
                e => e.Action == "gainComboGauge" || e.Name == "healingLight");
        var wild = Assert.Single(cards, c =>
            c.EffectiveKeywords(upgraded)?.Contains(upgraded ? "superwild" : "wild") == true);
        Assert.Equal("enhancer_basic_sunshine", wild.Id);
        Assert.Contains("exhaust", wild.EffectiveKeywords(upgraded)!);
    }

    [Theory]
    [InlineData("default")]
    [InlineData("striker_shion")]
    [InlineData("striker_cain")]
    [InlineData("guardian_mireille")]
    [InlineData("guardian_sylvie")]
    [InlineData("guardian_baldo")]
    [InlineData("tactician_yuno")]
    [InlineData("tactician_theo")]
    [InlineData("tactician_arle")]
    [InlineData("enhancer_lyra")]
    [InlineData("enhancer_ceres")]
    [InlineData("enhancer_lilith")]
    public void Starter_deck_covers_original_costs_zero_through_three(string characterId)
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        var cards = catalog.Characters[characterId].Deck.Select(id => catalog.Cards[id]).ToArray();
        // コンボが参照する元コスト。特性の軽減や戦闘中に生成する札は数えない。
        Assert.Equal(new int?[] { 0, 1, 2, 3 }, cards.Select(c => c.Cost).Distinct().Order());
        Assert.Single(cards, c => c.Cost == 3);
        Assert.All(cards, c => Assert.Equal(c.Cost, c.UpgradedCost ?? c.Cost));
    }

    [Fact]
    public void Every_character_has_approved_resources_deck_and_wild_basic()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();

        // 選べるキャラだけが対象（チュートリアル専用の非表示キャラは固定の手札で戦うので除く）。
        Assert.Equal(12, catalog.Characters.Values.Count(character => !character.Hidden));
        foreach (var character in catalog.Characters.Values.Where(character => !character.Hidden))
        {
            Assert.Equal(character.CharacterClass == CharacterClass.Enhancer ? 4 : 3, character.EnergyPerTurn);
            Assert.Equal(character.CharacterClass == CharacterClass.Tactician ? 6 : 5, character.DrawPerTurn);
            Assert.Equal(10, character.Deck.Count);
            Assert.NotNull(character.Trait);

            var ownedCards = character.Deck.Select(id => catalog.Cards[id]).ToArray();
            Assert.Equal(2, ownedCards.Count(c => c.Id == "universal_basic_attack"));
            Assert.Equal(2, ownedCards.Count(c => c.Id == "universal_basic_defense"));
            var personal = ownedCards.Where(c => c.EffectiveEligibleCharacterIds.Contains(character.Id)).ToArray();
            Assert.Equal(6, personal.Length);
            Assert.Equal(5, personal.DistinctBy(c => c.Id).Count());
            Assert.All(personal, c => Assert.True(CardPoolRules.IsBasic(c)));
            Assert.Contains(personal, c => c.CardType == CardType.Attack);
            // 断絶鎌魔カインはコンボを繋がないキャラなので、初期デッキにワイルドを持たない（2026-12-06）。
            if (character.Id == "striker_cain") continue;
            Assert.Contains(ownedCards, card =>
                card.EffectiveKeywords(upgraded: false)?.Contains("wild") == true &&
                card.EffectiveKeywords(upgraded: true)?.Contains("superwild") == true);
        }

        var preparation = catalog.Cards["enhancer_basic_preparation"];
        Assert.DoesNotContain("wild", preparation.EffectiveKeywords(false) ?? []);
        Assert.DoesNotContain("superwild", preparation.EffectiveKeywords(true) ?? []);

        var hymn = catalog.Cards["enhancer_basic_afterglow_hymn"];
        Assert.Equal(2, hymn.Cost);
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
}
