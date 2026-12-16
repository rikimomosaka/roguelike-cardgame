using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class BackpackBattleTests
{
    private static BackpackState Packed(string id) =>
        BackpackState.Empty.ReceiveCard(new(id)).Move(1, new(0, 0)).Close([]);

    private static BattleState WithBag(BattleState s, BackpackState bag) =>
        BattleParticipantAccess.Replace(s, BattleParticipantAccess.GetPrimary(s) with { Backpack = bag });

    [Fact]
    public void StoredCardPaysOnceAndDisappearsAfterChoosing()
    {
        var def = Card("choice", 2, CardType.Skill, ["exhaust"],
            new CardEffect("exhaustCard", EffectScope.Self, null, 1, Pile: "hand", Select: "choose"),
            Block(0) with { AmountSource = "backpackFreeCells" });
        var catalog = Catalog([def, BattleFixtures.Strike()]);
        var s = WithBag(NewBattle(catalog, ["strike", "strike"]), Packed(def.Id));
        var rng = new SequentialRng(1);
        var (paused, _) = BattleEngine.UseBackpack(s, Hero, 1, null, null, rng, catalog);
        Assert.Equal(1, paused.Energy);
        Assert.Equal(9, paused.Backpack.FreeCells);
        Assert.Equal(2, paused.PendingCardPlay!.Choice.CandidateInstanceIds.Length);
        var (done, _) = BattleEngine.ResolveCardChoice(paused, Hero,
            [paused.PendingCardPlay.Choice.CandidateInstanceIds[0]], rng, catalog);
        Assert.Equal(1, done.Energy);
        Assert.Equal(1, done.ComboCount);
        Assert.Equal(9, done.Allies[0].EffectiveBlock());
        Assert.Single(done.Hand);
        Assert.Empty(done.DiscardPile);
        Assert.False(Assert.Single(done.ExhaustPile).Consumable);
    }

    [Fact]
    public void OutsideLocksActionsUntilCpuRestoresItem()
    {
        var catalog = Catalog([BattleFixtures.Strike()]);
        var s = BattleParticipantAccess.InitializePrimary(BattleFixtures.MinimalState(
            hand: [BattleFixtures.MakeBattleCard("strike", "s1")], potions: ["p"]));
        var outside = BattleEngine.EditBackpack(s, Hero, 1, null, null);
        var rng = new SequentialRng(2);
        Assert.Throws<InvalidOperationException>(() => BattleEngine.PlayCard(outside, Hero, 0, 0, null, rng, catalog));
        Assert.Throws<InvalidOperationException>(() => BattleEngine.PrepareAutoPlay(outside, Hero));
        Assert.Throws<InvalidOperationException>(() => BattleEngine.SetParticipantReady(outside, Hero, true, rng, catalog));
        var (restored, _) = BattleEngine.PrepareHandOverToCpu(outside, Hero, rng, catalog);
        Assert.NotNull(restored.Backpack.Get(1).Position);
    }

    [Theory]
    [InlineData(2, false)]
    [InlineData(14, true)]
    public void SearchSpendsBlockPotionOnlyForSignificantDamage(int damage, bool spend)
    {
        var catalog = GameCatalog(Card("test_hit", 1, CardType.Attack, Hit(damage)));
        var s = WithBag(NewBattle(catalog, [], enemies: [new(100, "test_hit")]),
            BackpackState.FromItems(["block_potion"], catalog));
        var result = Plan(s, catalog);
        Assert.Equal(spend, result.State.Backpack.Items.IsEmpty);
        if (spend) Assert.Equal(1, Assert.Single(result.Actions).BackpackItemId);
    }

    [Fact]
    public void SearchUsesStoredAttackToPreventDefeat()
    {
        var catalog = Catalog([Card("finisher", 1, CardType.Attack, Hit(80))],
            [Card("lethal", 1, CardType.Attack, Hit(90))]);
        var s = WithBag(NewBattle(catalog, [], enemies: [new(40, "lethal")]), Packed("finisher"));
        var result = Plan(s, catalog);
        Assert.Empty(result.State.Backpack.Items);
        Assert.Equal(1, Assert.Single(result.Actions).PaidEnergy);
    }
}
