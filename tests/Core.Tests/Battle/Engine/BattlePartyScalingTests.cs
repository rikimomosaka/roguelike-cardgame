using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.Projection;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>人数による敵の補正（HP とブロックに人数を掛ける。マルチプレイ段階 1）。</summary>
public class BattlePartyScalingTests
{
    private static BattleState Start(RunState run) =>
        BattleEngine.Start(run, Encounter, new SequentialRng(7UL), Catalog).Item1;

    private static RunState Party(int members) => PartyRun(Trio.Take(members).ToArray());

    private static CardEffect Block6() =>
        Catalog.Cards["enemy_big_slime_bounce"].Effects.First(e => e.Action == "block")
            with { Amount = 6, AmountSource = null };

    [Theory]
    [InlineData(1, 100)]
    [InlineData(2, 200)]
    [InlineData(3, 300)]
    public void Enemy_hp_is_multiplied_by_party_size(int members, int percent)
    {
        var state = Start(Party(members));

        Assert.Equal(percent, state.EnemyHpScalePercent);
        Assert.Equal(percent, state.EnemyBlockScalePercent);
        Assert.NotEmpty(state.Enemies);
        foreach (var enemy in state.Enemies)
        {
            int baseHp = Catalog.Enemies[enemy.DefinitionId].Hp;
            Assert.Equal(baseHp * percent / 100, enemy.MaxHp);
            Assert.Equal(enemy.MaxHp, enemy.CurrentHp);
        }
    }

    [Theory]
    [InlineData(1, 100)]
    [InlineData(2, 120)]
    [InlineData(3, 135)]
    public void Only_enemy_base_attack_scales_at_start(int size, int percent)
    {
        var (state, _) = BattleEngine.Start(Party(size), "enc_b_oaths", new SequentialRng(7), Catalog);
        var enemy = Assert.Single(state.Enemies);
        var definition = Catalog.Enemies[enemy.DefinitionId];
        Assert.Equal(PartyScaling.Apply(definition.Attack, percent), enemy.AttackPower);
        Assert.Equal(definition.Attack, Core.Summons.SummonCards.UnitFromEnemy(definition).Attack);
        Assert.Equal(150, Catalog.PartyScaling.EnemyAttackPercentFor(4));
    }

    [Fact]
    public void Event_enemy_hp_bonus_stacks_with_party_scaling()
    {
        // イベントの「敵の HP 125%」と 2 人（200%）。切り上げは最後に 1 回だけ。
        var run = Party(2) with
        {
            PendingBattleEffects = ImmutableArray.Create(new PendingBattleEffect(EnemyHpPercent: 125)),
        };

        var state = Start(run);

        foreach (var enemy in state.Enemies)
        {
            int baseHp = Catalog.Enemies[enemy.DefinitionId].Hp;
            int expected = (baseHp * 125 * 200 + 9999) / 10000;
            Assert.Equal(expected, enemy.MaxHp);
        }
    }

    [Fact]
    public void Enemy_block_gain_is_multiplied_and_ally_block_is_not()
    {
        var state = Start(Party(2));
        var enemy = state.Enemies[0];
        var hero = state.Allies[0];

        // 敵のブロックは、実行する時の値が人数ぶんになる。
        Assert.Equal(12, EffectApplier.ResolveActorStatAtExecution(Block6(), state, enemy).Amount);
        // 味方のブロックはそのまま。
        Assert.Equal(6, EffectApplier.ResolveActorStatAtExecution(Block6(), state, hero).Amount);
        // アタックなど、ほかの効果には掛けない。
        var attack = Catalog.Cards["enemy_big_slime_bounce"].Effects.First(e => e.Action == "attack");
        Assert.Equal((enemy.AttackPower * 70 + 99) / 100,
            EffectApplier.ResolveActorStatAtExecution(attack, state, enemy).Amount);
    }

    [Fact]
    public void Enemy_block_forecast_shows_the_scaled_value()
    {
        var state = Start(Party(3));
        var enemy = state.Enemies[0] with
        {
            PlannedEffects = ImmutableArray.Create(new PlannedCardEffect(
                Block6(),
                new CombatSource(
                    CombatSourceKind.EnemyMove, OwnerSlot: 0,
                    OwnerInstanceId: state.Enemies[0].InstanceId,
                    ActorInstanceId: state.Enemies[0].InstanceId,
                    DefinitionId: state.Enemies[0].DefinitionId))),
        };
        state = state with { Enemies = state.Enemies.SetItem(0, enemy) };

        var forecast = CombatIntentProjector.Project(state, enemy, Catalog);

        Assert.Equal(18, forecast!.Block);
    }

    [Fact]
    public void Solo_enemy_block_is_unchanged()
    {
        var state = Start(Party(1));

        Assert.Equal(6, EffectApplier.ResolveActorStatAtExecution(Block6(), state, state.Enemies[0]).Amount);
    }

    [Fact]
    public void Scaling_data_must_cover_one_to_four_players()
    {
        Assert.Equal(400, Catalog.PartyScaling.EnemyHpPercent[4]);
        Assert.Equal(400, Catalog.PartyScaling.EnemyBlockPercent[4]);

        const string missingFour =
            """{ "enemyHpPercent": { "1": 100, "2": 200, "3": 300 }, "enemyBlockPercent": { "1": 100, "2": 200, "3": 300, "4": 400 } }""";
        Assert.Throws<DataCatalogException>(() => PartyScaling.Parse(missingFour));
        const string zero =
            """{ "enemyHpPercent": { "1": 100, "2": 200, "3": 300, "4": 0 }, "enemyBlockPercent": { "1": 100, "2": 200, "3": 300, "4": 400 } }""";
        Assert.Throws<DataCatalogException>(() => PartyScaling.Parse(zero));
    }
}
