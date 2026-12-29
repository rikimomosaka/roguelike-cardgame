using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle;

public class BattlePlaceholderTests
{
    [Fact]
    public void Start_SetsActiveBattleWithEnemiesAndPendingOutcome()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        var state = TestRunStates.FreshDefault(cat);
        var pool = new EncounterPool(1, EncounterGroup.Early);
        state = state with { EncounterQueueEarly = EncounterQueue.Initialize(pool, cat, new SystemRng(1)) };

        var next = BattlePlaceholder.Start(state, pool, cat, new SystemRng(1));

        Assert.NotNull(next.ActiveBattle);
        Assert.Equal(BattleOutcome.Pending, next.ActiveBattle!.Outcome);
        Assert.NotEmpty(next.ActiveBattle.Enemies);
        foreach (var e in next.ActiveBattle.Enemies)
        {
            var def = cat.Enemies[e.EnemyDefinitionId];
            Assert.Equal(def.Hp, e.CurrentHp);
            Assert.Equal(e.CurrentHp, e.MaxHp);
            Assert.Equal(def.InitialMoveId, e.CurrentMoveId);
        }
        Assert.NotEqual(state.EncounterQueueEarly.AsEnumerable(), next.EncounterQueueEarly.AsEnumerable());
    }

    [Fact]
    public void Win_SetsOutcomeToVictory()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        var state = TestRunStates.FreshDefault(cat) with
        {
            ActiveBattle = new BattlePlaceholderState("enc_w_jaw_worm",
                ImmutableArray.Create(new PlaceholderEnemyInstance("jaw_worm", 42, 42, "chomp")),
                BattleOutcome.Pending)
        };

        var next = BattlePlaceholder.Win(state);
        Assert.Equal(BattleOutcome.Victory, next.ActiveBattle!.Outcome);
    }
}
