using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using static RoguelikeCardGame.Core.Tests.Battle.Fixtures.BattleFixtures;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class StatusImmunityTests
{
    private static BattleState Apply(BattleState state, CardEffect effect) =>
        EffectApplier.Apply(state, state.Allies[0], effect, new FakeRng([], []), MinimalCatalog()).Item1;

    [Fact]
    public void Crack_hits_existing_and_new_block_then_cleanses_without_restoring_block()
    {
        var state = MinimalState(allies: [WithStatus(Hero(), "marked", 1) with { Block = BlockPool.Settled(11) }]);
        state = Apply(state, new("debuff", EffectScope.Self, null, 2, "crack"));
        Assert.Equal(8, state.Allies[0].EffectiveBlock());
        state = Apply(state, new("block", EffectScope.Self, null, 6));
        Assert.Equal(12, state.Allies[0].EffectiveBlock());
        state = Apply(state, new("dispelDebuff", EffectScope.Self, null, 1));
        Assert.Equal(0, state.Allies[0].GetStatus("crack"));
        Assert.Equal(0, state.Allies[0].GetStatus("marked"));
        Assert.Equal(12, state.Allies[0].EffectiveBlock());
    }

    [Fact]
    public void Ward_blocks_groups_and_signed_debuffs_before_resistance_and_ticks_only_on_own_side()
    {
        var hero = WithStatus(WithStatus(Hero(), "debuffWard", 1), "resistance", 1);
        var state = MinimalState(allies: [hero]);
        var group = new CardEffect("debuff", EffectScope.Self, null, 0,
            StatusChanges: [new("weak", 2), new("buffLock", 2)]);
        state = Apply(state, group);
        state = Apply(state, new("debuff", EffectScope.Self, null, -1, "strength"));
        Assert.Equal(hero.Statuses, state.Allies[0].Statuses);
        (state, _) = SideStatusCountdown.ApplyForSide(state, ActorSide.Enemy, 0);
        Assert.Equal(1, state.Allies[0].GetStatus("debuffWard"));
        (state, _) = SideStatusCountdown.ApplyForSide(state, ActorSide.Ally, 0);
        state = Apply(state, group);
        Assert.Empty(state.Allies[0].Statuses);
        state = Apply(state, group);
        Assert.Equal(2, state.Allies[0].GetStatus("buffLock"));
        Assert.Equal(2, state.Allies[0].GetStatus("weak"));
        Assert.True(CpuStatusValues.PerStackForHolder("debuffWard") > 0);
        Assert.True(CpuStatusValues.PerStackForHolder("buffLock") < 0);
    }

    [Fact]
    public void Lock_blocks_self_and_resonance_copies_but_not_removal_or_existing_buffs()
    {
        var locked = WithStatus(WithStrength(Hero(slotIndex: 1), 2), "buffLock", 1) with { InstanceId = "locked" };
        var state = MinimalState(allies: [WithStatus(Hero(), "resonance", 1), locked]);
        state = Apply(state, new("buff", EffectScope.Self, null, 1, "strength"));
        Assert.Equal(2, state.Allies[0].GetStatus("strength"));
        Assert.Equal(2, state.Allies[1].GetStatus("strength"));
        state = Apply(state, new("buff", EffectScope.All, EffectSide.Ally, 1, "debuffWard"));
        Assert.Equal(1, state.Allies[0].GetStatus("debuffWard"));
        Assert.Equal(0, state.Allies[1].GetStatus("debuffWard"));
        state = Apply(state, new("debuff", EffectScope.All, EffectSide.Ally, -1, "buffLock"));
        Assert.Equal(0, state.Allies[1].GetStatus("buffLock"));
        state = Apply(state, new("buff", EffectScope.All, EffectSide.Ally, 1, "debuffWard"));
        Assert.Equal(1, state.Allies[1].GetStatus("debuffWard"));
    }

    [Fact]
    public void Dispel_removes_all_positive_buffs_even_under_ward()
    {
        var hero = WithStatus(WithStrength(Hero(), 2), "debuffWard", 3)
            with { StatusDisplayOrder = ["debuffWard", "strength"] };
        var state = MinimalState(allies: [hero, WithStrength(Hero(slotIndex: 1), -1) with { InstanceId = "other" }]);
        var effect = EmbeddedDataLoader.LoadCatalog().Enemies["lost_registrar"].TacticalSkill!.Effects.Single();
        var (after, events) = EffectApplier.Apply(state, state.Enemies[0], effect, new FakeRng([], []), MinimalCatalog());
        Assert.Equal(["debuffWard", "strength"], events.Where(e => e.Kind == BattleEventKind.RemoveStatus).Select(e => e.Note));
        Assert.Equal(0, after.Allies[0].GetStatus("debuffWard"));
        Assert.Equal(0, after.Allies[0].GetStatus("strength"));
        Assert.Equal(-1, after.Allies[1].GetStatus("strength"));
    }
}
