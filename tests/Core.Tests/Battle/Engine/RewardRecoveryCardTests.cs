using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using static RoguelikeCardGame.Core.Tests.Battle.Fixtures.BattleFixtures;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class RewardRecoveryCardTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Moonwell_recovers_a_barrier_card_and_is_itself_exhausted(bool upgraded)
    {
        var rng = new FakeRng(new int[20], []);
        var moon = MakeBattleCard("universal_epic_moonwell", "moon", upgraded);
        var dawn = MakeBattleCard("universal_legend_golden_dawn", "dawn");
        var state = MinimalState(hand: [moon]) with
        {
            ExhaustPile = [dawn, MakeBattleCard("universal_basic_attack", "other")],
        };

        var (paused, _) = BattleEngine.PlayCard(state, 0, null, null, rng, Catalog);
        Assert.Equal("recoverFromExhaust", paused.PendingCardPlay!.Choice.Action);
        var (after, _) = BattleEngine.ResolveCardChoice(paused, ["dawn"], rng, Catalog);

        Assert.Equal("dawn", Assert.Single(after.Hand).InstanceId);
        Assert.Contains(after.ExhaustPile, c => c.InstanceId == "moon");
        Assert.DoesNotContain(after.ExhaustPile, c => c.InstanceId == "dawn");
        Assert.Equal(2, after.Allies[0].Block.Sum);
        Assert.Equal(1, Catalog.Cards[moon.CardDefinitionId].EffectiveUsesPerTurn(upgraded));
    }

    [Theory]
    [InlineData(false, 1, 2)]
    [InlineData(false, 2, 3)]
    [InlineData(true, 1, 2)]
    [InlineData(true, 2, 3)]
    public void Wind_gate_always_recovers_and_blocks_but_refunds_energy_only_at_momentum_two(
        bool upgraded, int maxCombo, int expectedEnergy)
    {
        var rng = new FakeRng(new int[20], []);
        var state = MinimalState(
            hand: [MakeBattleCard("striker_epic_wind_gate", "gate", upgraded)],
            discard: [MakeBattleCard("universal_basic_attack", "a"), MakeBattleCard("universal_basic_defense", "b")],
            energy: 3) with { MaxComboThisTurn = maxCombo };

        var (paused, _) = BattleEngine.PlayCard(state, 0, null, null, rng, Catalog);
        var (after, _) = BattleEngine.ResolveCardChoice(paused, ["b"], rng, Catalog);

        Assert.Equal("b", Assert.Single(after.Hand).InstanceId);
        Assert.Equal(upgraded ? 4 : 2, after.Allies[0].Block.Sum);
        Assert.Equal(expectedEnergy, after.Energy);
    }
}
