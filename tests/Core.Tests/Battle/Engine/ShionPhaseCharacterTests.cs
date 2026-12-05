using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// 静のダメージ軽減と、転相拳士シオン（striker_shion）の特性・戦技・奥義（2026-11-28）。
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

    // ---- 位相のダメージ（2026-11-29）: 静は与える・受けるとも 0.5 倍、動は 1.5 倍 ----

    [Fact]
    public void Calm_target_takes_half_attack_damage_after_block()
    {
        var target = BattleFixtures.Goblin(hp: 30) with { Phase = ActorPhase.Calm };

        var (updated, events, _) = DealDamageHelper.Apply(BattleFixtures.Hero(), target, 11, "single", 0);

        // 11 × 0.5 = 5（切り捨て）。
        Assert.Equal(30 - 5, updated.CurrentHp);
        Assert.Equal(5, events.Single(e => e.Kind == BattleEventKind.DealDamage).Amount);
    }

    [Fact]
    public void Motion_target_takes_one_and_a_half_attack_damage()
    {
        var target = BattleFixtures.Goblin(hp: 30) with { Phase = ActorPhase.Motion };

        var (updated, _, _) = DealDamageHelper.Apply(BattleFixtures.Hero(), target, 10, "single", 0);

        Assert.Equal(30 - 15, updated.CurrentHp);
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
    public void Calm_and_vulnerable_multiply_in_order()
    {
        var target = BattleFixtures.Goblin(hp: 30) with
        {
            Phase = ActorPhase.Calm,
            Statuses = ImmutableDictionary<string, int>.Empty.Add("vulnerable", 1),
        };

        var (updated, _, _) = DealDamageHelper.Apply(BattleFixtures.Hero(), target, 10, "single", 0);

        // 10 × 1.5 = 15 → × 0.5 = 7（各段で切り捨て）。
        Assert.Equal(30 - 7, updated.CurrentHp);
    }

    [Fact]
    public void Calm_does_not_reduce_non_attack_damage()
    {
        var target = BattleFixtures.Goblin(hp: 30) with { Phase = ActorPhase.Calm };
        var context = new HitContext(
            DamageType.Poison, CombatSource.Unattributed,
            new DamageCauseChain(ImmutableArray<DamageCauseFrame>.Empty));

        var (updated, _, _) = DealDamageHelper.ApplyAfterBlock(
            BattleFixtures.Hero(), target, 10, 10, 0, "poison", 0, null, context);

        Assert.Equal(30 - 10, updated.CurrentHp);
    }

    // ---- 特性: 動になった時コンボゲージ+1（動から動への上書きも） ----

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

    [Fact]
    public void Tactical_cannot_be_used_without_a_phase()
    {
        Assert.Throws<InvalidOperationException>(() =>
            BattleEngine.UseCharacterSkill(ShionState(ActorPhase.None, gauge: 2), "tactical", Catalog, Rng()));
    }

    // ---- 奥義「両極拳」: ゲージ 7。どの位相でも 10 ブロック、静・動なら追加の効果 ----

    private static readonly ImmutableArray<BattleCardInstance> FiveDraws =
        Enumerable.Range(0, 5).Select(i => Card("universal_basic_attack", $"p{i}")).ToImmutableArray();

    [Fact]
    public void Ultimate_without_phase_only_blocks()
    {
        var state = ShionState(ActorPhase.None, gauge: 7) with { DrawPile = FiveDraws };

        var (after, _) = BattleEngine.UseCharacterSkill(state, "ultimate", Catalog, Rng());

        Assert.Equal(10, after.Allies[0].Block.Sum);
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

        Assert.Equal(10, after.Allies[0].Block.Sum);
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

        Assert.Equal(10, after.Allies[0].Block.Sum);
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
