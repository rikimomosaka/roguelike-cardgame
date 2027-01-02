using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Projection;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using static RoguelikeCardGame.Core.Tests.Battle.Fixtures.BattleFixtures;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class KyoshokuTests
{
    private static readonly DataCatalog Data = EmbeddedDataLoader.LoadCatalog();
    private static BattleState Start(string id) =>
        BattleEngine.Start(TestRunStates.FreshDefault(Data), "enc_city_" + id, new SystemRng(42), Data).Item1;

    [Fact]
    public void Every_new_enemy_is_reachable_and_has_a_ten_card_deck()
    {
        var fights = Data.Encounters.Values.Where(e => e.Id.StartsWith("enc_city_")).ToList();
        Assert.Equal(17, fights.Count);
        var ids = fights.SelectMany(e => e.EnemyIds).Distinct().ToList();
        Assert.Equal(22, ids.Count);
        Assert.Equal(6, ids.Count(id => Data.Enemies[id].UsesCharge));
        foreach (var id in ids)
        {
            var enemy = Data.Enemies[id];
            Assert.True(Data.TryGetUnit(id, out var unit));
            Assert.Equal(10, enemy.EffectiveDeck.Sum(c => c.Count));
            Assert.Equal(enemy.EffectiveDeck, unit.EffectiveDeck);
            Assert.Equal(enemy.DrawPerTurn, enemy.EnergyPerTurn);
        }
        foreach (var fight in fights)
        {
            var state = Start(fight.Id["enc_city_".Length..]);
            Assert.True(state.FieldId is FieldRules.Light or FieldRules.Rain);
            Assert.Equal(fight.EnemyIds, state.Enemies.Select(a => a.DefinitionId));
        }
    }

    [Fact]
    public void Summoned_trader_keeps_two_trades_and_the_three_stagnation_actions_keep_one_stack()
    {
        Assert.True(Data.TryGetUnit("kyoshoku_c13", out var trader));
        Assert.Equal([("enemy_kyoshoku_c13_trade", 2), ("enemy_common_attack", 6), ("enemy_common_defend", 2)],
            trader.EffectiveDeck.Select(card => (card.CardId, card.Count)));
        foreach (var id in new[] { "kyoshoku_c03", "kyoshoku_c11", "kyoshoku_c17" })
        {
            Assert.True(Data.TryGetUnit(id, out var unit));
            var actions = unit.EffectiveDeck.SelectMany(entry => Data.Cards[entry.CardId].Effects)
                .Concat(unit.EffectiveSkills.SelectMany(skill => skill.Effects));
            var effect = Assert.Single(actions, e => e.Name == "stagnation");
            var caster = SummonActor("summoned", id, 1);
            var state = MinimalState(allies: [Hero(), caster], enemies: [Goblin(0), Goblin(1)]);
            var (after, _) = EffectApplier.Apply(state, caster, effect, new SystemRng(4), Data);
            Assert.All(after.Enemies, a => Assert.Equal(1, a.GetStatus("stagnation")));
            var (ended, _) = SideStatusCountdown.ApplyForSide(after, ActorSide.Enemy, 0);
            Assert.All(ended.Enemies, a => Assert.Equal(0, a.GetStatus("stagnation")));
        }
    }

    [Fact]
    public void Summoned_foes_keep_their_aim_and_do_not_stack_marks()
    {
        var caster = SummonActor("drone", "kyoshoku_c01", 1);
        var state = MinimalState(allies: [Hero(), caster], enemies: [Goblin(2), Goblin(0), Goblin(1, 5)]);
        var mark = Data.Cards["enemy_kyoshoku_c01_lock"].Effects.First(e => e.Name == "marked");
        foreach (var aim in new[] { null, "front", "lowestHp" })
            state = EffectApplier.Apply(state, caster, mark with { Aim = aim }, new SystemRng(4), Data).Item1;
        Assert.Equal([0, 1, 1], state.Enemies.Select(a => a.GetStatus("marked")));
        Assert.Equal(0, state.TargetEnemyIndex);
        state = EffectApplier.Apply(state, caster, mark with { Aim = "last" }, new SystemRng(4), Data).Item1;
        Assert.All(state.Enemies, a => Assert.Equal(1, a.GetStatus("marked")));
        state = EffectApplier.Apply(state, state.Allies[0], mark with { Aim = null }, new SystemRng(4), Data).Item1;
        Assert.Equal(2, state.Enemies[0].GetStatus("marked"));
    }

    [Fact]
    public void Cleaner_heals_the_same_other_ally_it_cleanses_on_both_sides()
    {
        var ally = SummonActor("cleaner", "kyoshoku_c07", 1);
        var enemy = Goblin(0) with { DefinitionId = "kyoshoku_c07" };
        var state = MinimalState(
            allies: [WithStatus(Hero(5, 20, 0), "weak", 1), ally],
            enemies: [enemy, WithStatus(Goblin(1) with { CurrentHp = 5 }, "weak", 1)])
            with { TargetAllyIndex = 1 };
        foreach (var actor in new[] { ally, enemy })
            foreach (var effect in Data.Cards["enemy_kyoshoku_c07_clean"].Effects)
                state = EffectApplier.Apply(state, actor, effect, new SystemRng(4), Data).Item1;
        Assert.All(new[] { state.Allies[0], state.Enemies[1] }, a =>
        {
            Assert.Equal(9, a.CurrentHp);
            Assert.Equal(0, a.GetStatus("weak"));
        });
    }

    [Fact]
    public void Dynamo_inscribes_its_own_deck_before_the_first_draw()
    {
        var s = Start("boss_3");
        Assert.Contains(s.ChargeEvents, e => e.ActorId == s.Enemies[0].InstanceId && e.Kind == "inscribe" && e.Amount == 1);
        Assert.Equal(1, Assert.Single(Data.Cards["enemy_kyoshoku_c22_plant"].Effects, e => e.Action == "inscribeCharge").Amount);
        Assert.DoesNotContain(s.DrawPile, c => c.KeywordCount("storeCharge") > 0);
    }

    [Theory]
    [InlineData(28, 1)]
    [InlineData(27, 0)]
    public void Dynamo_can_be_survived_with_block_even_on_the_turn_of_full_discharge(int block, int hp)
    {
        var state = Start("boss_3");
        var rng = new SystemRng(42);
        const string cell = "enemy_kyoshoku_c22_cell";
        // 雷雨適用済み。電池2枚で帯電4→6、通常札の後にゲージ7で全能放電。
        state = state with
        {
            Turn = 7,
            Enemies = [state.Enemies[0] with { Charge = 4, PlannedEffects = [] }],
            EnemyParticipants = [state.EnemyParticipants[0] with
            {
                ComboGauge = 6, Hand = [], DrawPile = [MakeBattleCard(cell, "a"), MakeBattleCard(cell, "b")]
            }],
            Allies = [state.Allies[0] with { MaxHp = 70, CurrentHp = 70, Charge = 7, Block = BlockPool.Settled(block) }]
        };
        var (plan, _) = EnemyCardPlanner.StartTurnAndPlan(state, rng, Data);
        Assert.Equal(0, plan.Enemies[0].Charge);
        Assert.Equal(0, plan.EnemyParticipants[0].ComboGauge);
        // (9+2)×2 + (11×6+2) = 90、さらに落雷7。
        Assert.Equal(90, CombatIntentProjector.Project(plan, plan.Enemies[0], Data)!.AttackAll);
        var (hit, _) = EnemyAttackingResolver.Resolve(plan with { Phase = BattlePhase.EnemyAttacking }, rng, Data);
        int order = 0;
        var after = FieldRules.End(hit, [], ref order, rng, Data);
        Assert.Equal(hp, after.Allies[0].CurrentHp);
    }

    [Theory]
    [InlineData("enc_b_gate", 35, 0)]
    [InlineData("enc_city_boss_2", 24, 1)]
    public void Opening_protection_is_in_place_before_the_first_player_attack(string encounter, int block, int weak)
    {
        var state = BattleEngine.Start(TestRunStates.FreshDefault(Data), encounter, new SystemRng(42), Data).Item1;
        Assert.Equal(block, Assert.Single(state.Enemies).EffectiveBlock());
        Assert.Equal(weak, Assert.Single(state.Allies).GetStatus("weak"));
    }

    [Fact]
    public void Ghosts_react_to_others_and_the_can_heals_only_heroes()
    {
        var state = Start("late_1");
        var can = Start("early_2").Enemies[0] with { InstanceId = "can" };
        var hero = state.Allies[0] with { CurrentHp = 10 };
        state = state with { Allies = [hero], Enemies = state.Enemies.Add(can) };
        int order = 0;
        state = FieldRules.EnvironmentalHit(state, can, 999, "lightning", [], ref order, new SystemRng(5), Data);
        Assert.Equal(13, state.Allies[0].CurrentHp);
        Assert.All(state.Enemies.Take(3), a => Assert.Equal(1, a.GetStatus("strength")));
        state = FieldRules.EnvironmentalHit(state, hero with { CurrentHp = 13 }, 999, "lightning", [], ref order, new SystemRng(5), Data);
        Assert.All(state.Enemies.Take(3), a => Assert.Equal(2, a.GetStatus("strength")));
    }

    [Fact]
    public void Rod_spends_five_before_lightning()
    {
        var run = TestRunStates.FreshDefault(Data) with { Relics = ["lightning_rod"] };
        var s = BattleEngine.Start(run, "enc_city_elite_1", new SystemRng(42), Data).Item1;
        var hero = s.Allies[0];
        Assert.Equal(2, hero.Charge);
        s = s with { Allies = [hero with { Charge = 5 }] };
        var (next, _) = BattleEngine.EndTurn(s, new SystemRng(42), Data);
        Assert.Contains(next.ChargeEvents, e => e.Kind == "discharge" && e.Amount == -5);
        Assert.DoesNotContain(next.ChargeEvents, e => e.Kind == "lightning" && e.ActorId == hero.InstanceId);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void Tape_selects_exactly_one_side(bool ally)
    {
        var bag = BackpackState.Empty.Receive(Data.Potions["insulating_tape"], Receipt.Reward).Move(1, new(0, 0)).Close([]);
        var run = TestRunStates.FreshDefault(Data) with { Backpack = bag };
        var s = BattleEngine.Start(run, "enc_city_elite_1", new SystemRng(42), Data).Item1;
        var (next, _) = BattleEngine.UsePotion(s, 1, ally ? null : 0, ally ? 0 : null, new SystemRng(42), Data);
        Assert.Equal(ally ? 0 : 1, next.Allies[0].Charge);
        Assert.Equal(ally ? 1 : 0, next.Enemies[0].Charge);
    }
}
