using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Core.Random;
using static RoguelikeCardGame.Core.Potions.Alchemy;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class AlchemyTests
{
    private static IRng Rng() => new SequentialRng(7);
    private static BattleState Start(params string[] ids) =>
        BattleEngine.Start(AllHuman(PartyRun(ids)), Encounter, Rng(), Catalog).Item1;

    private static BattleState Pack(BattleState s, int slot, params string[] ids) =>
        BattleParticipantAccess.Replace(s, s.Participants[slot] with
        {
            Backpack = BackpackState.FromItems(ids, Catalog),
        });

    private static BattleState Mix(BattleState s, int a, int b) =>
        BattleEngine.MixPotions(s, "player:0", a, b, Rng(), Catalog);

    [Fact]
    public void DiagramV5_all_110_cells()
    {
        string[] ids = [Spark, Frost, Blaze, Ice, Star, Flame, Crystal, Dawn, Smoke, Eclipse, "health_potion"];
        // 図の列順。複製=C、抽選=D、数字は完成品の列（0始まり）。
        string[] rows = [
            "2458577C884",
            "4386677C884",
            "5857577C998",
            "8676677C998",
            "5656777C998",
            "7777777C997",
            "7777777C997",
            "CCCCCCCDCCC",
            "8899999C998",
            "8899999C998",
        ];
        Assert.Equal(10, Medicines.Count);
        for (int i = 0; i < 10; i++)
        for (int j = 0; j < 11; j++)
        {
            var bag = BackpackState.FromItems([ids[i], ids[j]], Catalog);
            var result = Preview(bag.Get(1), bag.Get(2), Catalog)!;
            var expected = rows[i][j];
            Assert.Equal(expected == 'C', result.Copy);
            Assert.Equal(expected == 'D', result.Draw);
            if (char.IsDigit(expected)) Assert.Equal(ids[expected - '0'], result.ResultId);
            if (j < 10) Assert.Equal(result, Preview(bag.Get(2), bag.Get(1), Catalog));
            else Assert.Null(Preview(bag.Get(2), bag.Get(1), Catalog));
        }
    }

    [Fact]
    public void Start_tactical_and_ultimate_fill_vertical_spaces_and_full_bag_blocks_skills()
    {
        var s = Start(Character) with { ComboGauge = 10 };
        var reagent = Assert.Single(s.Backpack.Items);
        Assert.True(reagent.Brewed);
        Assert.Contains(reagent.DefinitionId, new[] { Spark, Frost });
        Assert.Equal(new PackPosition(0, 0), reagent.Position);
        var (first, _) = BattleEngine.UseCharacterSkill(s, "tactical", Catalog, Rng());
        Assert.Equal(8, first.ComboGauge);
        Assert.Equal(2, first.Backpack.Items.Length);
        var (full, _) = BattleEngine.UseCharacterSkill(s, "ultimate", Catalog, Rng());
        Assert.Equal(4, full.ComboGauge);
        Assert.Equal(3, full.Backpack.Items.Length);
        Assert.True(full.Backpack.IsValid());
        Assert.Throws<InvalidOperationException>(() => BattleEngine.UseCharacterSkill(full, "tactical", Catalog, Rng()));
        var next = BattleEngine.EndTurn(full, Rng(), Catalog).Item1;
        Assert.Equal(3, next.Backpack.Items.Length);
        Assert.Throws<InvalidOperationException>(() => BattleEngine.UseCharacterSkill(
            next with { ComboGauge = 10 }, "ultimate", Catalog, Rng()));
        Assert.Empty(next.CharacterSkillUsesThisTurn);
    }

    [Fact]
    public void Repeat_mix_preserves_first_position_and_rejects_ready_same_id_nonmedicine_and_other_characters()
    {
        var s = Pack(Start(Character), 0, Spark, Spark, Spark);
        Assert.Throws<InvalidOperationException>(() => Mix(s, 1, 1));
        Assert.Throws<InvalidOperationException>(() => Mix(BattleParticipantAccess.Replace(
            s, s.Participants[0] with { IsReady = true }), 1, 2));
        Assert.Throws<InvalidOperationException>(() => Mix(Pack(s, 0, Spark, "spark_candy"), 1, 2));
        Assert.Throws<InvalidOperationException>(() => Mix(Pack(Start("default"), 0, Spark, Spark), 1, 2));
        var result = Mix(Mix(s, 3, 1), 3, 2);
        Assert.Equal(s.Energy, result.Energy);
        Assert.Equal(s.ComboGauge, result.ComboGauge);
        var product = Assert.Single(result.Backpack.Items);
        Assert.Equal(Flame, product.DefinitionId);
        Assert.Equal(s.Backpack.Get(3).Position, product.Position);
        Assert.True(product.Brewed);
    }

    [Fact]
    public void Copy_keeps_upgraded_original_and_only_brewed_items_expire()
    {
        var s = Pack(Start(Character), 0, Dawn, "health_potion+");
        var copy = Mix(s, 1, 2);
        Assert.Equal(s.Backpack.Get(2), copy.Backpack.Get(2));
        Assert.True(copy.Backpack.Get(1).Brewed);
        Assert.Equal("health_potion+", copy.Backpack.Get(1).DefinitionId);
        var (run, _) = BattleEngine.Finalize(copy with { Phase = BattlePhase.Resolved,
            Outcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory }, PartyRun(Character));
        Assert.Equal(s.Backpack.Get(2), Assert.Single(run.Backpack.Items));
        Assert.Equal(run.Backpack, run.PartyMembers[0].Backpack);
        var reversed = Mix(Pack(s, 0, Star, Dawn), 1, 2);
        Assert.Equal(Star, reversed.Backpack.Get(2).DefinitionId);
        Assert.True(reversed.Backpack.Get(2).Brewed);
    }

    [Fact]
    public void Double_dawn_requires_discovery_and_draws_only_base_potions_with_replacement()
    {
        var s = Pack(Start(Character), 0, Dawn, Dawn);
        Assert.Throws<InvalidOperationException>(() => Mix(s, 1, 2));
        var pool = DrawPool(Catalog, ["unknown", "health_potion+", "spark_candy", "health_potion", Spark]);
        Assert.Equal("health_potion", Assert.Single(pool));
        var mixed = Mix(BattleParticipantAccess.Replace(s, s.Participants[0] with { AlchemyPool = pool }), 1, 2);
        Assert.Equal(2, mixed.Backpack.Items.Length);
        Assert.All(mixed.Backpack.Items, item =>
        {
            Assert.True(item.Brewed);
            Assert.Equal("health_potion", item.DefinitionId);
        });
    }

    [Fact]
    public void Only_the_user_gains_energy_once_even_when_another_ally_is_targeted()
    {
        var s = Start("default", Character);
        Assert.Empty(s.Backpack.Items);
        Assert.Single(s.Participants[1].Backpack.Items);
        s = Pack(Pack(s, 0, "block_potion"), 1, "block_potion", Spark, Spark);
        var other = BattleEngine.UsePotion(s, "player:0", 1, null, 1, Rng(), Catalog).Item1;
        Assert.Equal(s.Participants[1].Energy, other.Participants[1].Energy);
        var first = BattleEngine.UsePotion(other, "player:1", 1, null, 0, Rng(), Catalog).Item1;
        var second = BattleEngine.UsePotion(first, "player:1", 2, null, 0, Rng(), Catalog).Item1;
        var third = BattleEngine.UsePotion(second, "player:1", 3, null, 0, Rng(), Catalog).Item1;
        Assert.Equal(s.Energy, third.Energy);
        Assert.Equal(s.Participants[1].Energy + 1, third.Participants[1].Energy);
        Assert.Equal(2, third.Allies[0].GetStatus("strength"));
        Assert.Equal(2, third.Allies[0].GetStatus("sparkRecoil"));
        var ended = TurnEndProcessor.Process(third, Rng(), Catalog).Item1;
        Assert.Equal(0, ended.Allies[0].GetStatus("strength"));
        Assert.Equal(0, ended.Allies[0].GetStatus("sparkRecoil"));
    }

    [Fact]
    public void Candy_does_not_trigger_and_dawn_grants_all_four_buffs_then_next_turn_resets_trait()
    {
        var s = Pack(Start(Character), 0, "spark_candy", Dawn);
        var candy = BattleEngine.UsePotion(s, 1, null, 0, Rng(), Catalog).Item1;
        Assert.Equal(s.Energy + 1, candy.Energy);
        var dawn = BattleEngine.UsePotion(candy, 2, null, 0, Rng(), Catalog).Item1;
        Assert.Equal(candy.Energy + 1, dawn.Energy);
        foreach (var name in new[] { "strength", "dexterity", "barrier", "vigor" })
            Assert.Equal(1, dawn.Allies[0].GetStatus(name));
        var next = BattleEngine.EndTurn(dawn, Rng(), Catalog).Item1;
        var enemy = BattleEngine.UsePotion(Pack(next, 0, Eclipse), 1, 0, null, Rng(), Catalog).Item1;
        Assert.Equal(next.Energy + 1, enemy.Energy);
        Assert.Equal(next.Enemies[0].CurrentHp, enemy.Enemies[0].CurrentHp);
        Assert.Contains(EnemyDebuffs, id => enemy.Enemies[0].GetStatus(id) == next.Enemies[0].GetStatus(id) + 1);
    }

    private sealed class Roll(int value) : IRng
    {
        public int NextInt(int minInclusive, int maxExclusive) => value % maxExclusive;
        public double NextDouble() => value / 100d;
    }

    [Fact]
    public void Search_counts_actual_uses_even_when_starting_empty_and_replenishing()
    {
        var empty = Pack(Start(Character), 0);
        var context = CpuEvaluationContext.Create(empty, ActorSide.Ally, empty.Allies[0].InstanceId,
            "player:0", Catalog);
        Assert.True(context.CanSpendItems);
        var full = Brew(empty.Backpack, true, Rng());
        Assert.Equal(0, context.ItemsSpent(full));
        var refilled = Brew(full.UsePotion(1), false, Rng());
        Assert.Equal(1, context.ItemsSpent(refilled));
        Assert.Equal(2, context.ItemsSpent(refilled.UsePotion(2)));
    }

    [Fact]
    public void Frost_recoil_respects_resistance_and_preserves_permanent_dexterity()
    {
        var s = Pack(Start(Character), 0, Ice, Frost, Frost);
        s = s with { Allies = s.Allies.SetItem(0, s.Allies[0] with
        {
            Statuses = s.Allies[0].Statuses.Add("resistance", 1),
        }) };
        for (int id = 1; id <= 3; id++) s = BattleEngine.UsePotion(s, id, null, 0, Rng(), Catalog).Item1;
        Assert.Equal(3, s.Allies[0].GetStatus("dexterity"));
        Assert.Equal(1, s.Allies[0].GetStatus("frostRecoil"));
        var ended = TurnEndProcessor.Process(s, Rng(), Catalog).Item1;
        Assert.Equal(2, ended.Allies[0].GetStatus("dexterity"));
        Assert.Equal(0, ended.Allies[0].GetStatus("frostRecoil"));
    }

    [Fact]
    public void Random_effects_have_exact_boundaries()
    {
        Assert.Equal(30, Enumerable.Range(0, 100).Count(i => RollEffects(Medicines[Smoke], new Roll(i)).Count == 1));
        Assert.Equal(new[] { "strength", "dexterity", "barrier", "vigor" },
            Enumerable.Range(0, 4).Select(i => Assert.Single(RollEffects(Medicines[Star], new Roll(i))).Name));
        Assert.DoesNotContain("sparkRecoil", EnemyDebuffs);
        Assert.DoesNotContain("frostRecoil", EnemyDebuffs);
    }
}
