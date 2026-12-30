using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;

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
            Assert.Equal(10, (enemy.AllyDeck ?? enemy.EffectiveDeck).Sum(c => c.Count));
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
    public void Dynamo_inscribes_its_own_deck_before_the_first_draw()
    {
        var s = Start("boss_3");
        Assert.Contains(s.ChargeEvents, e => e.ActorId == s.Enemies[0].InstanceId && e.Kind == "inscribe" && e.Amount == 3);
        Assert.DoesNotContain(s.DrawPile, c => c.KeywordCount("storeCharge") > 0);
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
