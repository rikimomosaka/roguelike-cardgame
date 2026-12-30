using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Random;
using static RoguelikeCardGame.Core.Tests.Battle.Fixtures.BattleFixtures;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class ChargeTests
{
    [Fact]
    public void Draw_counts_base_and_each_inscription_but_not_overflow()
    {
        var card = Strike() with { Keywords = ["storeCharge"] };
        var catalog = MinimalCatalog(cards: [card]);
        var hero = WithStatus(Hero(), "buffLock", 2);
        var first = MakeBattleCard(card.Id, "first").AddKeyword("storeCharge", 2);
        var state = MinimalState(allies: [hero]) with
            { Hand = [], DrawPile = [first, MakeBattleCard(card.Id, "second")] };
        state = DrawHelper.Draw(state, 2, new FakeRng([], []), 1, hero, out int count, out _, catalog: catalog);
        Assert.Equal(1, count);
        Assert.Equal(3, state.Allies[0].Charge);
        Assert.Equal(2, state.Hand[0].KeywordCount("storeCharge"));
        Assert.Equal(["store", "inscribedStore", "inscribedStore"], state.ChargeEvents.Select(e => e.Kind));
        Assert.DoesNotContain(state.Allies[0].Statuses, e => e.Key != "buffLock");
    }

    [Fact]
    public void Discharge_spends_in_order_and_skips_only_unpaid_effects()
    {
        var actor = Hero() with { Charge = 3 };
        var state = MinimalState(allies: [actor]);
        var block = new CardEffect("block", EffectScope.Self, null, 4) { Discharge = 2 };
        foreach (var effect in new[] { block, block, block with { Discharge = 0 } })
            state = EffectApplier.Apply(state, state.Allies[0], effect, new FakeRng([], []), MinimalCatalog()).Item1;
        Assert.Equal(1, state.Allies[0].Charge);
        Assert.Equal(8, state.Allies[0].EffectiveBlock());
        Assert.Equal([0, 1], ChargeRules.Preview([block, block], 3).Select(p => p.Missing));
    }
}
