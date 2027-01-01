using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using static RoguelikeCardGame.Core.Tests.Battle.Fixtures.BattleFixtures;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class ChargeTests
{
    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(6)]
    [InlineData(99)]
    public void Dynamo_uses_all_charge_for_one_area_attack_then_gains_strength(int charge)
    {
        var data = EmbeddedDataLoader.LoadCatalog();
        var dynamo = data.Enemies["kyoshoku_c22"];
        var caster = Hero() with { AttackPower = dynamo.Attack, Charge = charge };
        var costs = ChargeRules.Preview(dynamo.UltimateSkill!.Effects, charge);
        Assert.Equal(charge, costs.Sum(p => p.Cost));
        var state = MinimalState(allies: [caster]);
        foreach (var effect in dynamo.UltimateSkill!.Effects)
            state = EffectApplier.Apply(state, state.Allies[0], effect, new FakeRng([], []), data).Item1;
        var after = state.Allies[0];
        Assert.Equal(0, after.Charge);
        Assert.Equal(charge == 0 ? 0 : 1, after.AttackAll.AddCount);
        Assert.Equal(dynamo.Attack * charge, after.AttackAll.Sum); // 奥義は A×1.0×帯電数（敵強化で A が変わっても追従）
        Assert.Equal(2, after.GetStatus("strength"));
    }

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
