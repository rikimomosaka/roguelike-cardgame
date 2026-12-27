using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Random;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class CharacterTrialTests
{
    private const string Yuno = "tactician_yuno", Theo = "tactician_theo", Lilith = "enhancer_lilith";
    private static IRng Rng() => new SequentialRng(7);
    private static BattleState Start(params string[] ids) =>
        BattleEngine.Start(AllHuman(PartyRun(ids)), Encounter, Rng(), Catalog).Item1 with { ComboGauge = 10 };

    [Fact]
    public void Ceres_supports_the_whole_party_at_start_and_with_her_ultimate()
    {
        var s = Start("enhancer_ceres", "default");
        Assert.All(s.Allies, a => Assert.Equal(1, a.GetStatus("regeneration")));
        s = s with { Allies = [.. s.Allies.Select(a => a with { CurrentHp = 20 })] };
        var after = Use(s, "ultimate");
        Assert.All(after.Allies, a => Assert.Equal(29, a.CurrentHp));
        Assert.Equal(3, after.ComboGauge);
    }

    [Fact]
    public void Mireille_covers_the_party_and_counterattacks_with_the_new_block()
    {
        var s = Start("guardian_mireille", "default");
        Assert.Equal(1, s.Allies[0].GetStatus("steadfast"));
        s = Use(s, "tactical");
        Assert.Equal(8, s.Allies[0].EffectiveBlock());
        Assert.Equal(1, s.Allies[0].GetStatus("cover"));
        s = Use(s, "ultimate");
        Assert.Equal(1, s.ComboGauge);
        Assert.Equal(13, s.Allies[0].EffectiveBlock());
        Assert.Equal(5, s.Allies[1].EffectiveBlock());
        Assert.Equal(13, s.Allies[0].AttackSingle.Sum);
    }

    [Fact]
    public void Lyra_heals_shares_her_self_buff_and_protects_everyone_with_harmony()
    {
        var s = Start("enhancer_lyra", "default");
        s = Use(s with { Allies = [.. s.Allies.Select(a => a with { CurrentHp = 20 })] }, "tactical");
        Assert.Equal(46, s.Allies.Sum(a => a.CurrentHp));
        Assert.Equal(1, s.Allies[0].GetStatus("resonance"));
        s = Play(s with { Hand = [Card("song", "enhancer_basic_self_attunement")] });
        Assert.Equal(0, s.Allies[0].GetStatus("resonance"));
        Assert.Equal(1, s.Allies[1].GetStatus("strength"));
        Assert.All(s.Allies, a => Assert.Equal(3, a.EffectiveBlock()));
        var after = Use(s, "ultimate");
        Assert.Equal(s.ComboGauge - 8, after.ComboGauge);
        Assert.Equal(4, after.Allies.Sum(a => a.GetStatus("regeneration")));
        Assert.Equal(s.Allies.Sum(a => a.GetStatus("vigor")) + 1, after.Allies.Sum(a => a.GetStatus("vigor")));
    }

    private const string Counter = "tactician_basic_counterplan", Dawn = "tactician_rare_dawn_scheme";
    private const string Wild = "universal_common_immediate_response", Basic = "universal_basic_attack";
    private static BattleCardInstance Card(string id, string def = Basic, bool upgraded = false) =>
        new(id, def, upgraded, null);
    private static BattleState Use(BattleState state, string skill) =>
        BattleEngine.UseCharacterSkill(state, skill, Catalog, Rng()).Item1;
    private static BattleState Play(BattleState state, int index = 0) =>
        BattleEngine.PlayCard(state, index, 0, null, Rng(), Catalog).Item1;

    private sealed class PickSecond : IRng
    {
        public int NextInt(int minInclusive, int maxExclusive)
        {
            Assert.Equal((0, 2), (minInclusive, maxExclusive));
            return 1;
        }
        public double NextDouble() => throw new InvalidOperationException();
    }

    [Fact]
    public void Search_skips_non_contingencies_and_never_shuffles_or_copies_the_result()
    {
        var found = Card("second", Counter, true).AddKeyword("wait", 1);
        var s = Start(Yuno) with
        {
            DrawPile = [Card("a"), Card("first", Dawn), Card("b"), found],
            DiscardPile = [Card("ignored", Counter)],
        };
        var (after, _) = BattleEngine.UseCharacterSkill(s, "tactical", Catalog, new PickSecond());
        Assert.Equal(found, after.Hand[^1]);
        Assert.Equal(new[] { "a", "first", "b" }, after.DrawPile.Select(c => c.InstanceId));
        Assert.Equal(s.DiscardPile, after.DiscardPile);
    }

    [Fact]
    public void Steal_rolls_once_by_kind_and_keeps_the_other_buff()
    {
        var s = Start(Lilith);
        var enemy = s.Enemies[0];
        s = s with { Enemies = [enemy with { Statuses = enemy.Statuses.Add("strength", 4).Add("dexterity", 1) }] };
        var (after, _) = BattleEngine.UseCharacterSkill(s, "ultimate", Catalog, new PickSecond());
        Assert.Equal(4, after.Enemies[0].GetStatus("strength"));
        Assert.Equal(0, after.Enemies[0].GetStatus("dexterity"));
        Assert.Equal(1, after.Allies[0].GetStatus("dexterity"));
    }

    [Fact]
    public void Copies_are_separate_clean_cards_and_remain_exhausted_after_triggering()
    {
        var original = Card("original", Counter, true).AddEffect(new CardEffect("gainEnergy", EffectScope.Self, null, 1));
        var s = Play(Start(Yuno) with { Hand = [original], Energy = 6 });
        var before = s.Energy;
        s = Use(s, "ultimate");
        Assert.Single(s.ArmedContingencies);
        var copy = Assert.Single(s.Hand);
        Assert.True(copy.IsUpgraded && copy.IntrinsicExhaust);
        Assert.Empty(copy.EffectiveAugments);
        Assert.NotEqual(original.InstanceId, copy.InstanceId);
        Assert.Equal(0, s.Allies[0].EffectiveBlock());
        s = Play(s);
        Assert.Equal(before - 1, s.Energy); // 直前のスーパーワイルドによる軽減
        var result = ContingencyResolutionEngine.ResolveBeforeEnemyAttack(s, Rng(), Catalog);
        s = result.State;
        Assert.Empty(s.ArmedContingencies);
        Assert.Equal(22, s.Allies[0].EffectiveBlock());
        Assert.Equal(1, s.Allies[0].GetStatus("haste"));
        Assert.Equal(before, s.Energy);
        Assert.Equal(copy.InstanceId, Assert.Single(s.ExhaustPile).InstanceId);
        Assert.Equal(original.InstanceId, Assert.Single(s.DiscardPile).InstanceId);
        Assert.DoesNotContain(s.DrawPile, c => c.InstanceId == copy.InstanceId);
        Assert.Single(result.Events, ev => ev.Kind == BattleEventKind.CharacterTraitTriggered);
    }

    [Fact]
    public void Copies_use_arming_order_available_space_and_same_definition_usage_limits()
    {
        var s = Play(Play(Start(Yuno) with { Hand = [Card("first", Dawn), Card("second", Counter)] }));
        var full = s with { Hand = [.. Enumerable.Range(0, 9).Select(i => Card(i.ToString()))] };
        s = Use(full, "ultimate");
        Assert.Equal(10, s.Hand.Length);
        Assert.Equal(Dawn, s.Hand[^1].CardDefinitionId);
        Assert.Equal(2, s.ArmedContingencies.Length);
        Assert.Throws<InvalidOperationException>(() => Play(s with { Energy = 5 }, 9));
    }

    [Theory]
    [InlineData(Yuno, "tactical")]
    [InlineData(Yuno, "ultimate")]
    [InlineData(Theo, "tactical")]
    [InlineData(Theo, "ultimate")]
    [InlineData(Lilith, "ultimate")]
    public void Empty_candidates_block_manual_and_cpu_use(string id, string skill)
    {
        var s = Start(id) with { DrawPile = [], DiscardPile = [], Hand = [] };
        Assert.Throws<InvalidOperationException>(() => Use(s, skill));
        Assert.DoesNotContain(CpuCardPlayPolicy.UsableSkills(s, id, s.Allies[0], Catalog), x => x.Id == skill);
    }

    [Theory]
    [InlineData(Yuno)]
    [InlineData(Theo)]
    public void Full_hand_prevents_search_or_draw(string id)
    {
        var s = Start(id) with { Hand = [.. Enumerable.Range(0, 10).Select(i => Card(i.ToString()))],
            DrawPile = [Card("found", Counter)] };
        Assert.Throws<InvalidOperationException>(() => Use(s, "tactical"));
    }

    [Fact]
    public void Wild_activation_is_distinct_from_incoming_protection_and_superwild_draws_once()
    {
        var s = Start(Theo) with { Hand = [Card("a", Wild), Card("b", Wild),
            Card("c", Counter, true).AddKeyword("wild", 1)], DrawPile = [Card("d"), Card("e"), Card("f")] };
        s = Play(s);
        Assert.Equal("d", s.Hand[^1].InstanceId);
        s = Play(s);
        Assert.Equal(2, s.ComboCount);
        Assert.False(s.NextCardComboFreePass);
        Assert.Equal(2, s.Hand.Length);
        s = Play(s);
        Assert.Equal("d", Assert.Single(s.Hand).InstanceId);
        Assert.Equal(2, s.DrawPile.Length);
        Assert.Equal(1, s.Allies[0].GetStatus("comboCarryover"));
        Assert.True(s.NextCardComboFreePass);
    }

    [Fact]
    public void Draw_grants_wild_only_to_the_drawn_card_and_consumes_it_on_play()
    {
        var s = Start(Theo) with { Hand = [Card("a")], DrawPile = [], DiscardPile = [Card("b")],
            ComboCount = 2, MaxComboThisTurn = 2, LastPlayedOrigCost = 2 };
        s = Use(s, "tactical");
        Assert.Empty(s.Hand[0].EffectiveAugments);
        var drawn = s.Hand[1];
        Assert.Equal(1, drawn.KeywordCount("wild"));
        Assert.True(BattleCardCostCalculator.IsComboContinuationWithoutContinuity(s, drawn, Catalog.Cards[Basic]));
        s = Play(s with { DrawPile = [Card("next")] }, 1);
        Assert.Equal(3, s.ComboCount);
        Assert.True(s.WildUsedInCurrentCombo);
        Assert.Equal("next", s.Hand[^1].InstanceId);
        Assert.Empty(Assert.Single(s.DiscardPile).EffectiveAugments);
    }

    [Theory]
    [InlineData(Wild, false)]
    [InlineData(Counter, true)]
    public void Engraves_over_existing_wild_but_super_takes_priority(string def, bool upgraded)
    {
        var s = Use(Start(Theo) with { DrawPile = [Card("b", def, upgraded)] }, "tactical");
        var card = s.Hand[^1];
        Assert.Equal(1, card.KeywordCount("wild"));
        Assert.Equal((!upgraded, upgraded), BattleCardCostCalculator.ActiveWild(s, card, Catalog.Cards[def]));
        Assert.Equal((false, upgraded), BattleCardCostCalculator.ActiveWild(
            s with { WildUsedInCurrentCombo = true }, card, Catalog.Cards[def]));
        var played = Play(s with { DrawPile = [Card("one"), Card("two")] }, s.Hand.Length - 1);
        Assert.Single(played.DrawPile);
        Assert.Equal(!upgraded, played.WildUsedInCurrentCombo);
        Assert.Equal(1, played.Allies[0].GetStatus("comboCarryover"));
    }

    [Fact]
    public void Great_wheel_locks_power_before_reset_and_preserves_maximum()
    {
        var s = Use(Start(Theo) with { ComboCount = 10, MaxComboThisTurn = 11,
            WildUsedInCurrentCombo = true, NextCardComboFreePass = true, LastPlayedOrigCost = 2 }, "ultimate");
        Assert.Equal(30, s.Allies[0].AttackAll.Sum);
        Assert.Equal(0, s.ComboCount);
        Assert.Equal(11, s.MaxComboThisTurn);
        Assert.Equal(2, s.ComboGauge);
        Assert.Null(s.LastPlayedOrigCost);
        Assert.False(s.WildUsedInCurrentCombo || s.NextCardComboFreePass || s.ComboCarryoverPending);
        Assert.Empty(s.CurrentComboCardHistory);
    }

    [Fact]
    public void Soul_share_heals_every_living_ally_per_hit_after_block_and_overkill()
    {
        var s = Start("default", Lilith);
        var first = s.Allies[0] with { CurrentHp = 20 };
        var second = s.Allies[1] with { CurrentHp = 20, AttackAll = AttackPool.Empty.Add(13).Add(7) };
        var enemy = s.Enemies[0] with { CurrentHp = 17, Block = BlockPool.Settled(2) };
        s = s with { Allies = [first, second], Enemies = [enemy] };
        var (next, events) = PlayerAttackingResolver.Resolve(s, Rng(), Catalog);
        Assert.All(next.Allies, actor => Assert.Equal(28, actor.CurrentHp));
        Assert.Equal(new[] { 5, 5, 3, 3 }, events.Where(ev => ev.Kind == BattleEventKind.Heal).Select(ev => ev.Amount!.Value));
        Assert.Equal("default", next.CharacterId);
    }

    [Fact]
    public void Ally_damage_and_blocked_hits_do_not_heal()
    {
        var s = Start(Lilith, "default");
        var first = s.Allies[0] with { CurrentHp = 10, AttackAll = AttackPool.Empty.Add(4) };
        var second = s.Allies[1] with { CurrentHp = 20, AttackAll = AttackPool.Empty.Add(10) };
        s = s with { Allies = [first, second], Enemies = [s.Enemies[0] with { Block = BlockPool.Settled(4) }] };
        var (_, events) = PlayerAttackingResolver.Resolve(s, Rng(), Catalog);
        Assert.DoesNotContain(events, ev => ev.Kind == BattleEventKind.Heal);
    }

    [Fact]
    public void Steal_targets_only_positive_buffs_on_selected_enemy_and_resonates()
    {
        var s = Start(Lilith, "default");
        var enemy = s.Enemies[0];
        var selected = enemy with { InstanceId = "other", SlotIndex = 1,
            Statuses = enemy.Statuses.Add("strength", 4).Add("dexterity", -1).Add("poison", 2) };
        var caster = s.Allies[0] with { Statuses = s.Allies[0].Statuses.Add("resonance", 1) };
        s = s with { Allies = s.Allies.SetItem(0, caster), Enemies = [enemy, selected], TargetEnemyIndex = 1 };
        s = Use(s, "tactical");
        Assert.Equal(1, s.Enemies[1].GetStatus("weak"));
        Assert.Equal(1, s.Enemies[1].GetStatus("vulnerable"));
        s = Use(s, "ultimate");
        Assert.Equal(0, s.ComboGauge);
        Assert.Equal(0, s.Enemies[1].GetStatus("strength"));
        Assert.Equal(-1, s.Enemies[1].GetStatus("dexterity"));
        Assert.Equal(2, s.Enemies[1].GetStatus("poison"));
        Assert.Equal(8, s.Allies[0].GetStatus("strength"));
        Assert.Equal(4, s.Allies[1].GetStatus("strength"));
        Assert.Equal(0, s.Enemies[0].GetStatus("weak"));
    }
}
