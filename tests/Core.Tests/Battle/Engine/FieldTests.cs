using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Random;
using static RoguelikeCardGame.Core.Tests.Battle.Fixtures.BattleFixtures;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class FieldTests
{
    [Theory]
    [InlineData(1, 2, 0)]
    [InlineData(4, 1, 3)]
    [InlineData(0, 0, 0)]
    public void Rain_hits_both_sides_without_waking_or_draining(int charge, int shield, int loss)
    {
        var hero = WithStatus(Hero(), "sleep", 3) with { Charge = charge, Block = BlockPool.Settled(shield) };
        var state = MinimalState(allies: [hero], enemies: [Goblin() with { Charge = 1 }]) with { FieldId = FieldRules.Rain };
        int order = 0;
        var events = new List<BattleEvent>();
        var result = FieldRules.End(state, events, ref order, new FakeRng([], []), MinimalCatalog());
        Assert.Equal(hero.CurrentHp - loss, result.Allies[0].CurrentHp);
        Assert.Equal(charge, result.Allies[0].Charge);
        Assert.Equal(3, result.Allies[0].GetStatus("sleep"));
        Assert.Equal(19, result.Enemies[0].CurrentHp);
        Assert.DoesNotContain(events, e => e.Kind == BattleEventKind.AttackFire);
    }

    [Fact]
    public void Last_enemy_dies_before_fatal_ally_lightning()
    {
        var state = MinimalState(allies: [Hero() with { Charge = 99 }],
            enemies: [Goblin() with { Charge = 20 }]) with { FieldId = FieldRules.Rain };
        int order = 0;
        var result = FieldRules.End(state, [], ref order, new FakeRng([], []), MinimalCatalog());
        Assert.True(result.Allies[0].IsAlive);
        Assert.False(result.Enemies[0].IsAlive);
    }

    [Fact]
    public void Searchlight_includes_ties_and_stacks_but_respects_resistance()
    {
        var first = WithStatus(Hero(), "marked", 1);
        var second = WithStatus(first with { InstanceId = "second" }, "resistance", 1);
        var state = MinimalState(allies: [first, second]) with { FieldId = FieldRules.Light, Turn = 2 };
        int order = 0;
        var result = FieldRules.Start(state, [], ref order, new FakeRng([], []), MinimalCatalog());
        Assert.Equal(2, result.Allies[0].GetStatus("marked"));
        Assert.Equal(1, result.Allies[1].GetStatus("marked"));
        Assert.Equal(0, result.Allies[1].GetStatus("resistance"));
    }
}
