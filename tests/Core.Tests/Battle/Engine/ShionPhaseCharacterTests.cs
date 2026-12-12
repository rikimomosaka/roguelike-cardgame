using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// 位相のアタック・ブロックの倍率と、転相拳士シオン（striker_shion）の特性・戦技・奥義（2026-11-28）。
/// 組込データのカタログを使う。
/// </summary>
public sealed class ShionPhaseCharacterTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    private static IRng Rng() => new FakeRng(new int[64], new double[16]);

    private static BattleCardInstance Card(string defId, string instId) => new(instId, defId, false, null);

    private static BattleState ShionState(ActorPhase phase, int gauge = 0, params BattleCardInstance[] hand) =>
        BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(BattleFixtures.Hero() with { Phase = phase }),
            hand: ImmutableArray.Create(hand),
            energy: 3) with
        {
            CharacterId = "striker_shion",
            ComboGauge = gauge,
        };

    // ---- 位相（2026-12-10 改訂）: 静はアタック 0.5 倍・ブロック 1.5 倍、動はアタック 1.5 倍・ブロック 0.5 倍 ----
    // 受けるダメージそのものには倍率を掛けない。

    private static CombatActor GoblinWithBlock(ActorPhase phase, int block, int hp = 30) =>
        BattleFixtures.Goblin(hp: hp) with { Phase = phase, Block = BlockPool.Empty.Add(block) };

    [Fact]
    public void Phase_does_not_change_damage_taken_without_block()
    {
        var calm = BattleFixtures.Goblin(hp: 30) with { Phase = ActorPhase.Calm };
        var motion = BattleFixtures.Goblin(hp: 30) with { Phase = ActorPhase.Motion };

        var (afterCalm, _, _) = DealDamageHelper.Apply(BattleFixtures.Hero(), calm, 10, "single", 0);
        var (afterMotion, _, _) = DealDamageHelper.Apply(BattleFixtures.Hero(), motion, 10, "single", 0);

        Assert.Equal(30 - 10, afterCalm.CurrentHp);
        Assert.Equal(30 - 10, afterMotion.CurrentHp);
    }

    [Fact]
    public void Calm_block_counts_one_and_a_half()
    {
        // ブロック 12 → 18。20 アタックで 2 だけ通る。
        var (updated, events, _) = DealDamageHelper.Apply(
            BattleFixtures.Hero(), GoblinWithBlock(ActorPhase.Calm, 12), 20, "single", 0);

        Assert.Equal(30 - 2, updated.CurrentHp);
        Assert.Equal(18, events.Single(e => e.Kind == BattleEventKind.DealDamage).BlockedAmount);
    }

    [Fact]
    public void Motion_block_counts_half_rounded_down()
    {
        // ブロック 13 → 6（切り捨て）。20 アタックで 14 通る。
        var (updated, _, _) = DealDamageHelper.Apply(
            BattleFixtures.Hero(), GoblinWithBlock(ActorPhase.Motion, 13), 20, "single", 0);

        Assert.Equal(30 - 14, updated.CurrentHp);
    }

    [Fact]
    public void Phase_scales_the_block_after_dexterity()
    {
        // (5 + 守勢 1) × 2 回 = 12 → 静で 18。
        var target = BattleFixtures.WithDexterity(BattleFixtures.Goblin(hp: 30) with
        {
            Phase = ActorPhase.Calm,
            Block = BlockPool.Empty.Add(5).Add(5),
        });

        Assert.Equal(18, target.EffectiveBlock());
    }

    [Fact]
    public void Block_left_after_a_hit_is_not_scaled_again()
    {
        // 静でブロック 12（= 18）。6 を防いで 12 残る。残りにもう一度 1.5 倍は掛けない。位相が解けても 12 のまま。
        var (updated, _, _) = DealDamageHelper.Apply(
            BattleFixtures.Hero(), GoblinWithBlock(ActorPhase.Calm, 12), 6, "single", 0);

        Assert.Equal(30, updated.CurrentHp);
        Assert.Equal(12, updated.EffectiveBlock());
        Assert.Equal(12, (updated with { Phase = ActorPhase.None }).EffectiveBlock());
        Assert.Equal(12, (updated with { Phase = ActorPhase.Motion }).EffectiveBlock());
    }

    [Fact]
    public void Block_gained_after_a_hit_is_scaled_on_top_of_what_was_left()
    {
        var (updated, _, _) = DealDamageHelper.Apply(
            BattleFixtures.Hero(), GoblinWithBlock(ActorPhase.Calm, 12), 6, "single", 0);

        // 残り 12 + 新しい 4 × 1.5 = 18。
        Assert.Equal(18, (updated with { Block = updated.Block.Add(4) }).EffectiveBlock());
    }

    [Fact]
    public void Block_carried_to_the_next_turn_is_not_scaled_again()
    {
        // 堅牢 5: 静のブロック 12（= 18）から 5 を持ち越す。次のターンも静でも 5 のまま（毎ターン増えない）。
        var hero = BattleFixtures.WithStatus(
            BattleFixtures.Hero() with { Phase = ActorPhase.Calm, Block = BlockPool.Empty.Add(12) },
            RoguelikeCardGame.Core.Battle.Statuses.BattleStatusIds.Fortify, 5);

        var carried = GuardianTurnEndRules.ApplyBlockCarry(hero);

        Assert.Equal(5, carried.EffectiveBlock());
    }

    [Fact]
    public void Self_block_amount_source_reads_the_scaled_block()
    {
        var hero = BattleFixtures.Hero() with { Phase = ActorPhase.Calm, Block = BlockPool.Empty.Add(12) };
        var state = BattleFixtures.MinimalState(allies: ImmutableArray.Create(hero));

        Assert.Equal(18, AmountSourceEvaluator.Evaluate("selfBlock", state, hero));
    }

    [Fact]
    public void Calm_attacker_deals_half_and_motion_attacker_deals_one_and_a_half()
    {
        var calm = BattleFixtures.Hero() with { Phase = ActorPhase.Calm };
        var motion = BattleFixtures.Hero() with { Phase = ActorPhase.Motion };

        var (fromCalm, calmEvents, _) = DealDamageHelper.Apply(calm, BattleFixtures.Goblin(hp: 30), 11, "single", 0);
        var (fromMotion, _, _) = DealDamageHelper.Apply(motion, BattleFixtures.Goblin(hp: 30), 10, "single", 0);

        // 与える側の倍率は攻撃の値（AttackFire）に入る。
        Assert.Equal(5, calmEvents.Single(e => e.Kind == BattleEventKind.AttackFire).Amount);
        Assert.Equal(30 - 5, fromCalm.CurrentHp);
        Assert.Equal(30 - 15, fromMotion.CurrentHp);
    }

    [Fact]
    public void Enemy_in_calm_keeps_one_and_a_half_block_against_the_players_attack()
    {
        // 敵（静・ブロック 4 = 6）へ 7 アタック → 1 だけ通る。
        var state = BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(BattleFixtures.Hero() with { AttackSingle = AttackPool.Empty.Add(7) }),
            enemies: ImmutableArray.Create(GoblinWithBlock(ActorPhase.Calm, 4, hp: 20)))
            with { Phase = BattlePhase.PlayerAttacking };

        var (after, _) = PlayerAttackingResolver.Resolve(state, Rng(), BattleFixtures.MinimalCatalog());

        Assert.Equal(20 - 1, after.Enemies[0].CurrentHp);
    }

    // ---- 特性: 動になった時ゲージ+1（動から動への上書きも） ----

    [Fact]
    public void Entering_motion_gains_one_combo_gauge_even_when_already_in_motion()
    {
        var setMotion = new RoguelikeCardGame.Core.Cards.CardEffect(
            "setPhase", RoguelikeCardGame.Core.Cards.EffectScope.Self, null, 0, Name: "motion");

        var fromNone = ShionState(ActorPhase.None);
        var (afterFirst, firstEvents) = EffectApplier.Apply(
            fromNone, fromNone.Allies[0], setMotion, Rng(), Catalog);
        Assert.Equal(1, afterFirst.ComboGauge);
        Assert.Contains(firstEvents, e => e.Kind == BattleEventKind.CharacterTraitTriggered);

        var (afterSecond, _) = EffectApplier.Apply(
            afterFirst, afterFirst.Allies[0], setMotion, Rng(), Catalog);
        Assert.Equal(ActorPhase.Motion, afterSecond.Allies[0].Phase);
        Assert.Equal(2, afterSecond.ComboGauge);
    }

    [Fact]
    public void Entering_calm_does_not_gain_combo_gauge()
    {
        var setCalm = new RoguelikeCardGame.Core.Cards.CardEffect(
            "setPhase", RoguelikeCardGame.Core.Cards.EffectScope.Self, null, 0, Name: "calm");
        var state = ShionState(ActorPhase.None);

        var (after, _) = EffectApplier.Apply(state, state.Allies[0], setCalm, Rng(), Catalog);

        Assert.Equal(0, after.ComboGauge);
    }

    [Fact]
    public void Other_characters_do_not_gain_combo_gauge_when_entering_motion()
    {
        var setMotion = new RoguelikeCardGame.Core.Cards.CardEffect(
            "setPhase", RoguelikeCardGame.Core.Cards.EffectScope.Self, null, 0, Name: "motion");
        var sera = ShionState(ActorPhase.None) with { CharacterId = "default" };

        var (after, _) = EffectApplier.Apply(sera, sera.Allies[0], setMotion, Rng(), Catalog);

        Assert.Equal(0, after.ComboGauge);
    }

    // ---- 戦技「転身」: ゲージ 1（2026-11-30〜）、位相を反転、位相なしでは使えない ----

    // ---- 特性「呼吸転換」: 静でターンを終えると、手札のランダムなアタック 1 枚に双究（2026-11-30〜） ----

    [Fact]
    public void Calm_turn_end_augments_only_one_attack_in_hand()
    {
        var state = ShionState(ActorPhase.Calm, 0,
            Card("universal_basic_attack", "a1"), Card("universal_basic_attack", "a2"),
            Card("universal_basic_attack", "a3"), Card("universal_basic_defense", "d1"));

        var (_, events) = TurnEndProcessor.Process(state, Rng(), Catalog);

        Assert.Single(events, e => e.Kind == BattleEventKind.CardAugmented);
    }

    [Fact]
    public void Calm_turn_end_skips_attacks_that_already_have_bipolar()
    {
        var marked = Card("universal_basic_attack", "a1").AddKeyword("bipolar", 1);
        var state = ShionState(ActorPhase.Calm, 0, marked, Card("universal_basic_attack", "a2"));

        var (after, events) = TurnEndProcessor.Process(state, Rng(), Catalog);

        var augmented = Assert.Single(events, e => e.Kind == BattleEventKind.CardAugmented);
        Assert.Equal("a2", augmented.TargetInstanceId);
        Assert.All(after.Hand, card => Assert.Equal(1, card.KeywordCount("bipolar")));
    }

    [Fact]
    public void Tactical_inverts_calm_to_motion_and_refunds_one_gauge_through_the_trait()
    {
        var (after, _) = BattleEngine.UseCharacterSkill(ShionState(ActorPhase.Calm, gauge: 2), "tactical", Catalog, Rng());

        Assert.Equal(ActorPhase.Motion, after.Allies[0].Phase);
        // ゲージ 2 − 転身 1 + 特性の払い戻し 1。
        Assert.Equal(2, after.ComboGauge);
    }

    // 2026-12-12〜: 反転した後の位相に合わせてバフを得る（静から使う = 動になって攻勢、動から使う = 静になって守勢）。
    [Fact]
    public void Tactical_from_calm_turns_to_motion_and_gains_one_strength()
    {
        var (after, _) = BattleEngine.UseCharacterSkill(ShionState(ActorPhase.Calm, gauge: 1), "tactical", Catalog, Rng());

        Assert.Equal(ActorPhase.Motion, after.Allies[0].Phase);
        Assert.Equal(1, after.Allies[0].GetStatus(BattleStatusIds.Strength));
        Assert.Equal(0, after.Allies[0].GetStatus(BattleStatusIds.Dexterity));
    }

    [Fact]
    public void Tactical_from_motion_turns_to_calm_and_gains_one_dexterity()
    {
        var (after, _) = BattleEngine.UseCharacterSkill(ShionState(ActorPhase.Motion, gauge: 1), "tactical", Catalog, Rng());

        Assert.Equal(ActorPhase.Calm, after.Allies[0].Phase);
        Assert.Equal(1, after.Allies[0].GetStatus(BattleStatusIds.Dexterity));
        Assert.Equal(0, after.Allies[0].GetStatus(BattleStatusIds.Strength));
        // 静になっただけなので、特性の払い戻しは無い。
        Assert.Equal(0, after.ComboGauge);
    }

    [Fact]
    public void Tactical_is_still_once_per_turn()
    {
        var (once, _) = BattleEngine.UseCharacterSkill(ShionState(ActorPhase.Calm, gauge: 3), "tactical", Catalog, Rng());

        Assert.Throws<InvalidOperationException>(() => BattleEngine.UseCharacterSkill(once, "tactical", Catalog, Rng()));
        Assert.Equal(1, once.Allies[0].GetStatus(BattleStatusIds.Strength));
    }

    [Fact]
    public void Tactical_cannot_be_used_without_a_phase()
    {
        Assert.Throws<InvalidOperationException>(() =>
            BattleEngine.UseCharacterSkill(ShionState(ActorPhase.None, gauge: 2), "tactical", Catalog, Rng()));
    }

    // ---- 奥義「両極拳」: ゲージ 7。どの位相でも 14 ブロック（2026-12-12 に 10 → 14）、静・動なら追加の効果 ----

    private static readonly ImmutableArray<BattleCardInstance> FiveDraws =
        Enumerable.Range(0, 5).Select(i => Card("universal_basic_attack", $"p{i}")).ToImmutableArray();

    [Fact]
    public void Ultimate_without_phase_only_blocks()
    {
        var state = ShionState(ActorPhase.None, gauge: 7) with { DrawPile = FiveDraws };

        var (after, _) = BattleEngine.UseCharacterSkill(state, "ultimate", Catalog, Rng());

        Assert.Equal(14, after.Allies[0].Block.Sum);
        Assert.Equal(ActorPhase.None, after.Allies[0].Phase);
        Assert.Empty(after.Hand);
        Assert.Equal(3, after.Energy);
        Assert.Equal(0, after.ComboGauge);
    }

    [Fact]
    public void Ultimate_in_calm_blocks_and_gains_three_energy()
    {
        var state = ShionState(ActorPhase.Calm, gauge: 7) with { DrawPile = FiveDraws };

        var (after, _) = BattleEngine.UseCharacterSkill(state, "ultimate", Catalog, Rng());

        Assert.Equal(14, after.Allies[0].Block.Sum);
        Assert.Empty(after.Hand);
        Assert.Equal(3 + 3, after.Energy);
        // 静のまま（奥義はアタックではない）。
        Assert.Equal(ActorPhase.Calm, after.Allies[0].Phase);
    }

    [Fact]
    public void Ultimate_in_motion_blocks_and_draws_three()
    {
        var state = ShionState(ActorPhase.Motion, gauge: 7) with { DrawPile = FiveDraws };

        var (after, _) = BattleEngine.UseCharacterSkill(state, "ultimate", Catalog, Rng());

        Assert.Equal(14, after.Allies[0].Block.Sum);
        Assert.Equal(3, after.Energy);
        Assert.Equal(3, after.Hand.Length);
    }

    // ---- データ ----

    [Fact]
    public void Shion_definition_matches_the_design()
    {
        var shion = Catalog.Characters["striker_shion"];

        Assert.Equal("転相拳士シオン", shion.Name);
        Assert.Equal(CharacterClass.Striker, shion.CharacterClass);
        Assert.Equal(80, shion.MaxHp);
        Assert.Equal(4, shion.Attack); // 2026-12-02 に 5 → 4
        Assert.Equal(4, shion.Defense);
        var tactical = shion.EffectiveSkills.Single(s => s.Id == "tactical");
        Assert.Equal(1, tactical.Cost.ComboGauge);
        Assert.True(tactical.RequiresPhase);
        Assert.Equal(1, tactical.EffectiveUsesPerTurn);
        Assert.Equal(7, shion.EffectiveSkills.Single(s => s.Id == "ultimate").Cost.ComboGauge);
        // 0 → 1 → 2 → 3 コストのアタックでコンボを組める初期デッキ（2026-11-28 改訂）。
        Assert.Equal(new[] { 0, 1, 1, 1, 1, 1, 1, 2, 2, 3 },
            shion.Deck.Select(id => Catalog.Cards[id].Cost ?? -1).OrderBy(cost => cost));
        Assert.Equal(1, shion.Deck.Count(id => id == "striker_basic_calm_form"));
        Assert.Equal(1, shion.Deck.Count(id => id == "striker_basic_motion_form"));
        Assert.Equal(new[] { 0, 1, 2, 3 }, shion.Deck
            .Select(id => Catalog.Cards[id])
            .Where(card => card.CardType == RoguelikeCardGame.Core.Cards.CardType.Attack)
            .Select(card => card.Cost ?? -1).Distinct().OrderBy(cost => cost));
        Assert.Equal("静の型", Catalog.Cards["striker_basic_calm_form"].Name);
        Assert.Equal("動の型", Catalog.Cards["striker_basic_motion_form"].Name);
        Assert.Equal("静水の構え", Catalog.Cards["striker_phase_calm_form"].Name);
        Assert.Equal("奔流の構え", Catalog.Cards["striker_phase_motion_form"].Name);
    }
}
