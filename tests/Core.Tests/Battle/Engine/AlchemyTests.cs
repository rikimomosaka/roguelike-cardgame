using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Random;
using static RoguelikeCardGame.Core.Potions.Alchemy;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class AlchemyTests
{
    private static IRng Rng() => new SequentialRng(7);
    private static BattleState Start(params string[] ids) =>
        BattleEngine.Start(AllHuman(PartyRun(ids)), Encounter, Rng(), Catalog).Item1;

    private static BattleState Pack(BattleState s, int slot, params string[] ids)
    {
        var bag = BackpackState.FromItems(ids, Catalog);
        return BattleParticipantAccess.Replace(s, s.Participants[slot] with
        {
            Backpack = bag with
            {
                Height = s.Participants[slot].Backpack.Height,
                Items = [.. bag.Items.Select(i => i with { Brewed = Medicines.ContainsKey(i.DefinitionId) })],
            },
        });
    }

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
        Assert.Empty(s.Backpack.Items);
        Assert.Equal(4, s.Backpack.Height);
        var (first, _) = BattleEngine.UseCharacterSkill(s, "tactical", Catalog, Rng());
        Assert.Equal(8, first.ComboGauge);
        var reagent = Assert.Single(first.Backpack.Items);
        Assert.True(reagent.Brewed);
        Assert.Contains(reagent.DefinitionId, new[] { Spark, Frost });
        Assert.Equal(new PackPosition(0, 0), reagent.Position);
        var (second, _) = BattleEngine.UseCharacterSkill(first, "tactical", Catalog, Rng());
        Assert.Equal(6, second.ComboGauge);
        Assert.Equal(2, second.Backpack.Items.Length);
        Assert.Throws<InvalidOperationException>(() => BattleEngine.UseCharacterSkill(second, "tactical", Catalog, Rng()));
        Assert.Throws<InvalidOperationException>(() => BattleEngine.UseCharacterSkill(second, "ultimate", Catalog, Rng()));
        var (full, _) = BattleEngine.UseCharacterSkill(second with { ComboGauge = 8 }, "ultimate", Catalog, Rng());
        Assert.Equal(0, full.ComboGauge);
        Assert.Equal(6, full.Backpack.Items.Length);
        Assert.True(full.Backpack.IsValid());
        var space = Mix(full, 1, 2) with { ComboGauge = 10 };
        Assert.Throws<InvalidOperationException>(() => BattleEngine.UseCharacterSkill(space, "ultimate", Catalog, Rng()));
        var next = BattleEngine.EndTurn(space, Rng(), Catalog).Item1;
        Assert.Equal(5, next.Backpack.Items.Length);
        Assert.Equal(4, next.Backpack.Height);
        Assert.Empty(next.CharacterSkillUsesThisTurn);
        var refilled = BattleEngine.UseCharacterSkill(next with { ComboGauge = 10 }, "tactical", Catalog, Rng()).Item1;
        Assert.Throws<InvalidOperationException>(() => BattleEngine.UseCharacterSkill(refilled, "tactical", Catalog, Rng()));
        Assert.Throws<InvalidOperationException>(() => BattleEngine.UseCharacterSkill(refilled, "ultimate", Catalog, Rng()));
    }

    [Fact]
    public void Shrinking_preserves_original_positions_for_recovery_but_only_unpacks_overflow()
    {
        var bag = BackpackState.FromItems(["health_potion", "block_potion"], Catalog).Expand(false);
        var run = WithMember(AllHuman(PartyRun("default", Character)), "player:1", m => m with { Backpack = bag });
        var s = BattleEngine.Start(run, Encounter, Rng(), Catalog).Item1;
        var guest = s.Participants[1];
        Assert.Equal(3, s.Backpack.Height);
        Assert.Equal(5, guest.Backpack.Height);
        var moved = guest.Backpack.Move(1, new(0, 3)).Move(2, new(0, 0));
        s = BattleParticipantAccess.Replace(s, guest with { Backpack = Brew(moved, true, Rng()) });
        var (after, _) = BattleEngine.Finalize(s with { Phase = BattlePhase.Resolved,
            Outcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory }, run);
        var restored = after.PartyMembers[1].Backpack;
        Assert.Equal(4, restored.Height);
        Assert.True(restored.IsValid());
        Assert.True(restored.NeedsSorting);
        Assert.Equal(2, restored.Items.Length);
        Assert.Null(restored.Get(1).Position);
        Assert.Equal(new PackPosition(0, 0), restored.Get(2).Position);
        Assert.Equal(bag.Get(1).Position, restored.Get(1).LastStored);
        Assert.Throws<InvalidOperationException>(() => restored.Close([]));
        Assert.False(restored.Move(1, new(1, 0)).NeedsSorting);
        Assert.Equal(2, restored.SettleCpu().Items.Length);
        Assert.Single(restored.Close([1]).Items);
    }

    [Fact]
    public void Expansion_stops_at_nine()
    {
        var bag = BackpackState.Empty.Expand(false, 6);
        var run = WithMember(PartyRun(Character), "player:0", m => m with { Backpack = bag }) with { Backpack = bag };
        var s = BattleEngine.Start(run, Encounter, Rng(), Catalog).Item1;
        Assert.Equal(9, s.Backpack.Height);
        Assert.Empty(s.Backpack.Items);
    }

    [Fact]
    public void Translation_groups_adjacent_same_target_statuses_only()
    {
        var buff = new CardEffect("buff", EffectScope.Single, EffectSide.Ally, 2, "strength");
        var debuff = buff with { Action = "debuff", Name = "weak", Amount = 1 };
        Assert.Equal("味方単体に[S:strength][N:2]・[S:weak][N:1]を付与。",
            CardTextFormatter.FormatEffects([buff, debuff]));
        Assert.Contains("\n", CardTextFormatter.FormatEffects([buff, debuff with { Side = EffectSide.Enemy }]));
        Assert.Contains("\n", CardTextFormatter.FormatEffects([buff, debuff with { ChancePercent = 50 }]));
        Assert.Contains("\n", CardTextFormatter.FormatEffects([buff with { Scope = EffectScope.Random },
            debuff with { Scope = EffectScope.Random }]));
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
    public void Only_the_user_gains_energy_for_the_first_brewed_item_even_when_another_ally_is_targeted()
    {
        var s = Start("default", Character);
        Assert.Empty(s.Backpack.Items);
        Assert.Empty(s.Participants[1].Backpack.Items);
        s = Pack(Pack(s, 0, "block_potion"), 1, "block_potion", Spark, Spark);
        var other = BattleEngine.UsePotion(s, "player:0", 1, null, 1, Rng(), Catalog).Item1;
        Assert.Equal(s.Participants[1].Energy, other.Participants[1].Energy);
        var first = BattleEngine.UsePotion(other, "player:1", 1, null, 0, Rng(), Catalog).Item1;
        var second = BattleEngine.UsePotion(first, "player:1", 2, null, 0, Rng(), Catalog).Item1;
        var third = BattleEngine.UsePotion(second, "player:1", 3, null, 0, Rng(), Catalog).Item1;
        Assert.Equal(s.Energy, third.Energy);
        Assert.Equal(s.Participants[1].Energy, first.Participants[1].Energy);
        Assert.Equal(first.Participants[1].Energy + 1, second.Participants[1].Energy);
        Assert.Equal(second.Participants[1].Energy, third.Participants[1].Energy);
        Assert.True(CpuAlchemy.CanGainBrewEnergy(first.Participants[1], Catalog));
        Assert.False(CpuAlchemy.CanGainBrewEnergy(second.Participants[1], Catalog));
        Assert.Equal(2, third.Allies[0].GetStatus("strength"));
        Assert.Equal(2, third.Allies[0].GetStatus("sparkRecoil"));
        var ended = TurnEndProcessor.Process(third, Rng(), Catalog).Item1;
        Assert.Equal(0, ended.Allies[0].GetStatus("strength"));
        Assert.Equal(0, ended.Allies[0].GetStatus("sparkRecoil"));
    }

    [Fact]
    public void Candy_does_not_trigger_and_brewed_dawn_and_enemy_poison_trigger()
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
