using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using static RoguelikeCardGame.Core.Tests.Battle.Fixtures.BattleFixtures;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class StrikerPoolCardTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    [Fact]
    public void Offensive_breath_after_finisher_replays_seras_entire_attack_sequence()
    {
        var rng = new FakeRng(new int[40], []);
        var state = MinimalState(
            enemies: [Goblin(hp: 100)], energy: 10,
            hand: [
                MakeBattleCard("striker_common_falcon_dive", "opening"),
                MakeBattleCard("striker_basic_kesa_slash", "second"),
                MakeBattleCard("striker_basic_finishing_slash", "finish"),
                MakeBattleCard("striker_common_offensive_breath", "breath"),
            ], draw: [MakeBattleCard("universal_basic_defense", "drawn")]);

        for (int i = 0; i < 3; i++)
            state = BattleEngine.PlayCard(state, 0, 0, null, rng, Catalog).Item1;
        Assert.Equal(0, state.ComboCount);
        Assert.Equal(3, state.MaxComboThisTurn);
        Assert.Equal(3, state.LastFinisherRecord.Length);

        var (ready, _) = BattleEngine.PlayCard(state, 0, null, null, rng, Catalog);
        Assert.Equal("drawn", Assert.Single(ready.Hand).InstanceId);
        Assert.Equal(1, ready.Allies[0].Statuses[BattleStatusIds.Afterimage]);
        var (after, _) = PlayerAttackingResolver.Resolve(ready with { Phase = BattlePhase.PlayerAttacking }, rng, Catalog);

        Assert.Equal(100 - 2 * (5 + 13 + 12), after.Enemies[0].CurrentHp);
        Assert.False(after.Allies[0].Statuses.ContainsKey(BattleStatusIds.Afterimage));
    }

    [Theory]
    [InlineData(false, 2, false)]
    [InlineData(true, 1, false)]
    [InlineData(true, 2, true)]
    public void Offensive_breath_always_draws_but_needs_momentum_for_afterimage(bool upgraded, int maxCombo, bool echo)
    {
        var state = MinimalState(
            hand: [MakeBattleCard("striker_common_offensive_breath", "breath", upgraded)],
            draw: [MakeBattleCard("universal_basic_attack", "drawn")]) with { MaxComboThisTurn = maxCombo };
        var (after, _) = BattleEngine.PlayCard(state, 0, null, null, new FakeRng([], []), Catalog);

        Assert.Equal("drawn", Assert.Single(after.Hand).InstanceId);
        Assert.Equal(echo, after.Allies[0].Statuses.ContainsKey(BattleStatusIds.Afterimage));
    }

    [Theory]
    [InlineData(false, 2, false)]
    [InlineData(false, 3, true)]
    [InlineData(true, 1, true)]
    public void War_drum_gives_vigor_and_draw_to_user_and_resistance_to_allies(bool upgraded, int maxCombo, bool resist)
    {
        var state = MinimalState(
            allies: [Hero(), SummonActor("ally", "wisp", 1)],
            hand: [MakeBattleCard("striker_epic_pulse", "drum", upgraded)],
            draw: [MakeBattleCard("universal_basic_attack", "drawn")]) with { MaxComboThisTurn = maxCombo };
        var (after, _) = BattleEngine.PlayCard(state, 0, null, null, new FakeRng([], []), Catalog);

        Assert.Equal("drawn", Assert.Single(after.Hand).InstanceId);
        Assert.Equal(1, after.Allies[0].Statuses[BattleStatusIds.Vigor]);
        Assert.False(after.Allies[1].Statuses.ContainsKey(BattleStatusIds.Vigor));
        Assert.All(after.Allies, ally => Assert.Equal(resist ? 1 : 0, ally.Statuses.GetValueOrDefault(BattleStatusIds.Resistance)));
    }

    [Theory]
    [InlineData(false, 2, false)]
    [InlineData(false, 3, true)]
    [InlineData(true, 1, true)]
    public void Returning_wind_keeps_the_combo_while_recovering_a_chosen_card(bool upgraded, int maxCombo, bool draw)
    {
        var rng = new FakeRng(new int[20], []);
        var state = MinimalState(
            hand: [MakeBattleCard("striker_rare_returning_wind", "wind", upgraded)],
            discard: [MakeBattleCard("universal_basic_attack", "a"), MakeBattleCard("universal_basic_defense", "b")],
            draw: [MakeBattleCard("striker_common_morning_dew", "drawn")]) with
        {
            MaxComboThisTurn = maxCombo, ComboCount = 1, LastPlayedOrigCost = 2, WildUsedInCurrentCombo = true,
        };
        var (paused, _) = BattleEngine.PlayCard(state, 0, null, null, rng, Catalog);
        var (after, _) = BattleEngine.ResolveCardChoice(paused, ["b"], rng, Catalog);

        Assert.Contains(after.Hand, c => c.InstanceId == "b");
        Assert.Equal(draw, after.Hand.Any(c => c.InstanceId == "drawn"));
        Assert.Equal(2, after.ComboCount);
        Assert.True(after.NextCardComboFreePass);
    }

    [Theory]
    [InlineData(false, false, 2)]
    [InlineData(false, true, 1)]
    [InlineData(true, true, 2)]
    public void Silk_step_draws_and_only_superwild_works_after_wild(bool upgraded, bool wildUsed, int combo)
    {
        var state = MinimalState(
            hand: [MakeBattleCard("striker_rare_silk_step", "skip", upgraded)],
            draw: [MakeBattleCard("universal_basic_attack", "drawn")]) with
        {
            MaxComboThisTurn = 1, ComboCount = 1, LastPlayedOrigCost = 2, WildUsedInCurrentCombo = wildUsed,
        };

        var (after, _) = BattleEngine.PlayCard(state, 0, null, null, new FakeRng([], []), Catalog);
        Assert.Equal(combo, after.ComboCount);
        Assert.Equal("drawn", Assert.Single(after.Hand).InstanceId);
        Assert.Equal(3, after.Energy);
    }
}
