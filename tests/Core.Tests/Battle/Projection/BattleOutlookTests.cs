using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.Projection;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using static RoguelikeCardGame.Core.Tests.Battle.Fixtures.BattleFixtures;

namespace RoguelikeCardGame.Core.Tests.Battle.Projection;

public class BattleOutlookTests
{
    private static readonly DataCatalog Data = MinimalCatalog(enemies:
        [GoblinDef() with { Deck = [new UnitDeckEntry("strike")] }]);

    private static PlannedCardEffect Hit(int amount, EffectScope scope = EffectScope.Single) =>
        new(new("attack", scope, EffectSide.Enemy, amount), CombatSource.Unattributed);

    private static CombatActor Enemy(params PlannedCardEffect[] effects) =>
        Goblin() with { PlannedEffects = [.. effects], CurrentMoveId = null };

    private static BattleOutlook Project(BattleState state) => BattleOutlookProjector.Project(state, Data)!;

    [Fact]
    public void Single_locks_lowest_living_slot_per_enemy_all_hits_everyone_random_spends_nothing()
    {
        var hero = Hero(slotIndex: 3) with { Block = BlockPool.Settled(3) };
        var pet = SummonActor("pet", "minion", 1, hp: 40);
        var down = SummonActor("down", "minion", 0) with { CurrentHp = 0 };
        var later = Enemy(Hit(9)) with { SlotIndex = 2, InstanceId = "later" };
        var first = Enemy(Hit(7), Hit(12, EffectScope.Random), Hit(4, EffectScope.All));
        var state = MinimalState([hero, down, pet], [later, first]);
        var result = Project(state);
        Assert.Equal(2, result.Allies.Count);
        var front = result.Allies.Single(a => a.InstanceId == "pet");
        Assert.Equal([7, 4, 9], front.Hits);
        Assert.Equal(20, front.IncomingTotal);
        Assert.Equal(20, front.HpLossAfterBlock);
        var back = result.Allies.Single(a => a.InstanceId == hero.InstanceId);
        Assert.Equal([4], back.Hits);
        Assert.Equal(1, back.HpLossAfterBlock);
        Assert.All(result.Allies, a => { Assert.True(a.HasUncertain); Assert.Equal(12, a.IncomingRandomTotal); });
        Assert.Equal(23, result.Enemies.Single(e => e.InstanceId == first.InstanceId).AttackTotal);
        Assert.Equal(3, state.Allies[0].EffectiveBlock());
        Assert.Equal(40, state.Allies[2].CurrentHp);
    }

    [Fact]
    public void Single_does_not_move_mid_chain_but_next_enemy_reselects()
    {
        var pet = SummonActor("pet", "minion", 0, hp: 2);
        var later = Enemy(Hit(9)) with { SlotIndex = 1, InstanceId = "later" };
        var result = Project(MinimalState([pet, Hero(slotIndex: 2)], [Enemy(Hit(5), Hit(6)), later]));
        Assert.Equal([5], result.Allies[0].Hits);
        Assert.Equal(2, result.Allies[0].HpLossAfterBlock);
        Assert.Equal([9], result.Allies[1].Hits);
    }

    [Fact]
    public void Cover_and_guard_split_only_the_remainder_and_do_not_double_vulnerable()
    {
        var hero = WithVulnerable(Hero(), 2) with { Block = BlockPool.Settled(3) };
        var guard = WithVulnerable(Hero(slotIndex: 1), 2) with
        {
            InstanceId = "guard", CharacterClass = CharacterClass.Guardian,
            GuardTargetInstanceId = hero.InstanceId, Block = BlockPool.Settled(4)
        };
        var cover = WithStatus(SummonActor("cover", "minion", 2), "cover", 1) with { Block = BlockPool.Settled(2) };
        var result = Project(MinimalState([hero, guard, cover], [Enemy(Hit(11))]));
        Assert.Equal([3], result.Allies[0].Hits);
        Assert.Equal([2], result.Allies[2].Hits);
        Assert.Equal([9], result.Allies[1].Hits);
        Assert.Equal(5, result.Allies[1].HpLossAfterBlock);
        Assert.Equal(0, result.Allies[0].HpLossAfterBlock);
        Assert.Equal(0, result.Allies[2].HpLossAfterBlock);
        // 本人は 11、護衛は残りの 8、かばう側は手薄の後の 9 と、各自のブロックを比べる（肩代わりされた分を引いた 3 とは比べない）。
        Assert.Equal([8, 5, 6], result.Allies.Select(a => a.JustGuardShortfall));
    }

    [Fact]
    public void Full_redirection_and_all_attack_are_distinct_hits_on_guard()
    {
        var guard = Hero(slotIndex: 1) with { InstanceId = "guard", CharacterClass = CharacterClass.Guardian,
            GuardTargetInstanceId = Hero().InstanceId, Block = BlockPool.Settled(6) };
        var result = Project(MinimalState([Hero(), guard], [Enemy(Hit(6), Hit(3, EffectScope.All))]));
        Assert.Empty(result.Allies[0].Hits);
        Assert.Equal([6, 3, 3], result.Allies[1].Hits);
        Assert.Equal(6, result.Allies[1].HpLossAfterBlock);
    }

    [Theory]
    [InlineData(0, 7)]
    [InlineData(4, 3)]
    [InlineData(7, 0)]
    [InlineData(9, 2)]
    [InlineData(11, 0)]
    [InlineData(12, null)]
    public void Shortfall_is_the_least_extra_block_that_makes_a_just_guard_in_the_real_turn(int block, int? expected)
    {
        BattleState With(int amount) =>
            MinimalState([Hero() with { Block = BlockPool.Settled(amount) }], [Enemy(Hit(7), Hit(4))]);
        var ally = Assert.Single(Project(With(block)).Allies);
        Assert.Equal(expected, ally.JustGuardShortfall);
        Assert.False(ally.HasUncertain);

        // 先の一撃がブロックを減らすので、2 撃めの 4 と今のブロックを直に比べても、本番では成立しない。
        bool Just(int amount) => BattleEngine.EndTurn(With(amount), new FakeRng([], []), Data).Item2
            .Any(e => e.BlockImpact?.Kind == GuardKind.JustGuard);
        Assert.Equal(expected, Enumerable.Range(0, 20).Where(extra => Just(block + extra)).Select(extra => (int?)extra).FirstOrDefault());
    }

    [Fact]
    public void Barrier_is_spent_only_once_after_block_and_hp_matches_engine()
    {
        var hero = WithStatus(WithVulnerable(Hero(), 2), "barrier", 1) with { Block = BlockPool.Settled(6) };
        var state = MinimalState([hero], [Enemy(Hit(4), Hit(5), Hit(7))]);
        var result = Project(state);
        Assert.Equal(10, result.Allies[0].HpLossAfterBlock);
        var (_, events) = BattleEngine.EndTurn(state, new FakeRng([], []), Data);
        Assert.Equal(events.Where(e => e.Kind == BattleEventKind.DealDamage).Sum(e => e.ActualHpLoss),
            result.Allies[0].HpLossAfterBlock);
        Assert.Equal(1, state.Allies[0].GetStatus("barrier"));
    }

    [Fact]
    public void Base_includes_party_attack_power_and_pursuit_but_no_per_hit_modifiers()
    {
        var hit = new PlannedCardEffect(new("attack", EffectScope.Single, EffectSide.Enemy, 0,
            AmountSource: "selfAttack", AmountScalePercent: 50), CombatSource.Unattributed);
        var enemy = WithStatus(WithStrength(WithWeak(Enemy(hit, hit)), 2), "pursuit", 3)
            with { AttackPower = 13, Phase = ActorPhase.Motion };
        var state = MinimalState([WithVulnerable(Hero(), 2)], [enemy]);
        var row = Assert.Single(Project(state).Enemies);
        Assert.Equal(17, row.AttackBaseTotal);
        Assert.Equal(7 + 13 + 13, row.AttackTotal);
        Assert.Equal(5 + 9 + 9, Project(state with { Allies = [WithVulnerable(Hero(), 1)] }).Enemies[0].AttackTotal);
    }

    [Fact]
    public void No_attack_has_null_totals_and_shortfall()
    {
        var result = Project(MinimalState(enemies: [Enemy()]));
        Assert.Null(result.Enemies[0].AttackBaseTotal);
        Assert.Null(result.Enemies[0].AttackTotal);
        Assert.Null(result.Allies[0].JustGuardShortfall);
    }

    [Theory]
    [InlineData(2, true)]
    [InlineData(3, false)]
    public void Queued_hits_and_real_afterimage_share_defenses_before_enemy_turn(int block, bool killed)
    {
        var hero = WithStatus(Hero(), "afterimage", 1) with { AttackSingle = AttackPool.Empty.Add(6) };
        var enemy = Enemy(Hit(7)) with { CurrentHp = 10, Block = BlockPool.Settled(block) };
        var state = MinimalState([hero], [enemy]) with
        {
            LastFinisherRecord = [new PlayedCardEffectSnapshot("strike", "used", hero.InstanceId, CardType.Attack,
                1, 1, false, [], [Hit(6).Effect], 1)]
        };
        var result = Project(state);
        Assert.Equal(killed, result.Enemies[0].KillableByReserved);
        Assert.Equal(12 - block, result.Enemies[0].ReservedHpLoss);
        Assert.Equal(killed ? 0 : 7, result.Allies[0].IncomingTotal);
        Assert.Equal(7, result.Enemies[0].AttackTotal);
        Assert.Equal(10, state.Enemies[0].CurrentHp);
        Assert.Equal(1, state.Allies[0].GetStatus("afterimage"));
    }

    [Fact]
    public void Random_reservation_cannot_confirm_a_kill_on_either_enemy()
    {
        var hero = Hero() with { AttackRandom = AttackPool.Empty.Add(99) };
        var result = Project(MinimalState([hero], [Enemy(Hit(3)), Goblin(1) with { CurrentMoveId = null }]));
        Assert.All(result.Enemies, e =>
        {
            Assert.False(e.KillableByReserved);
            Assert.Equal(0, e.ReservedHpLoss);
        });
        Assert.True(result.Allies[0].HasUncertain);
        Assert.Equal(3, result.Allies[0].IncomingTotal);
    }

    [Fact]
    public void Single_and_all_spend_defenses_hit_by_hit_and_cap_loss_at_current_hp()
    {
        var hero = Hero() with
        {
            AttackSingle = AttackPool.Empty.Add(4).Add(5),
            AttackAll = AttackPool.Empty.Add(7),
        };
        var target = WithStatus(WithVulnerable(Goblin(1), 2), "barrier", 1) with { Block = BlockPool.Settled(6) };
        var state = MinimalState([hero], [Goblin() with { CurrentHp = 3 }, target, Goblin(2) with { CurrentHp = 0 }])
            with { TargetEnemyIndex = 1 };
        var rows = Project(state).Enemies;
        Assert.Equal([3, 10, 0], rows.Select(e => e.ReservedHpLoss));
        Assert.Equal([true, false, false], rows.Select(e => e.KillableByReserved));
        Assert.Equal(6, target.EffectiveBlock());
        Assert.Equal(1, target.GetStatus("barrier"));
    }

    [Fact]
    public void Random_even_with_one_survivor_does_not_spend_block_before_all_or_afterimage()
    {
        var hero = WithStatus(Hero(), "afterimage", 1) with
        {
            AttackRandom = AttackPool.Empty.Add(99), AttackAll = AttackPool.Empty.Add(5),
        };
        var state = MinimalState([hero], [Enemy() with { Block = BlockPool.Settled(4) }]) with
        {
            LastFinisherRecord = [new PlayedCardEffectSnapshot("strike", "used", hero.InstanceId, CardType.Attack,
                1, 1, false, [], [Hit(99, EffectScope.Random).Effect], 1)]
        };
        var row = Assert.Single(Project(state).Enemies);
        Assert.Equal(1, row.ReservedHpLoss);
        Assert.False(row.KillableByReserved);
    }

    [Fact]
    public void Party_kill_includes_others_but_personal_attack_starts_with_intact_defenses()
    {
        var first = Hero() with { AttackSingle = AttackPool.Empty.Add(6) };
        var second = Hero(slotIndex: 1) with { InstanceId = "other", AttackSingle = AttackPool.Empty.Add(7) };
        var pet = SummonActor("pet", "minion", 2) with { AttackAll = AttackPool.Empty.Add(99) };
        var state = MinimalState([first, second, pet], [Enemy() with { Block = BlockPool.Settled(5) }, Goblin(1)]);
        var primary = BattleParticipantAccess.GetPrimary(state);
        var guest = primary with { ParticipantId = "player:1", ActorInstanceId = second.InstanceId, OwnerPlayerSlot = 1 };
        var rows = Project(state with { Participants = [primary, guest] }).Enemies;
        Assert.All(rows, e => Assert.True(e.KillableByReserved));
        Assert.Equal([1, 0], rows.Select(e => e.ReservedHpLoss));
        Assert.Equal(2, rows[0].ByMember!["player:1"].ReservedHpLoss);
    }

    [Fact]
    public void Self_and_ally_effects_are_not_enemy_damage()
    {
        var hero = WithStatus(Hero(), "afterimage", 1);
        var state = MinimalState([hero], [Enemy()]) with
        {
            LastFinisherRecord = [new PlayedCardEffectSnapshot("strike", "used", hero.InstanceId, CardType.Attack,
                1, 1, false, [], [new("block", EffectScope.Self, null, 8),
                    new("block", EffectScope.All, EffectSide.Ally, 6)], 1)]
        };
        Assert.Equal(0, Assert.Single(Project(state).Enemies).ReservedHpLoss);
    }

    [Fact]
    public void Afterimage_draw_is_uncertain_and_does_not_depend_on_deck_order()
    {
        var hero = WithStatus(Hero(), "afterimage", 1);
        var state = MakeStateWithDrawPile(["strike", "defend"]) with
        {
            Allies = [hero], Enemies = [Enemy(Hit(5))],
            LastFinisherRecord = [new PlayedCardEffectSnapshot("strike", "used", hero.InstanceId, CardType.Attack,
                1, 1, false, [], [new("draw", EffectScope.Self, null, 1), Hit(5).Effect], 1)]
        };
        foreach (var test in new[] { state, state with { DrawPile = [.. state.DrawPile.Reverse()] } })
        {
            var result = Project(test);
            Assert.True(result.Allies[0].HasUncertain);
            Assert.Equal(5, result.Allies[0].HpLossAfterBlock);
            Assert.False(result.Enemies[0].KillableByReserved);
            Assert.Equal(2, test.DrawPile.Length);
        }
    }

    [Fact]
    public void Omnistrike_overrides_random_and_disruption_otherwise_moves_hits_out_of_certain_total()
    {
        var hero = Hero() with { Block = BlockPool.Settled(4) };
        var enemy = WithStatus(Enemy(Hit(4), Hit(6, EffectScope.All)), "disruption", 1);
        var disrupted = Project(MinimalState([hero], [enemy])).Allies[0];
        Assert.Equal(10, disrupted.IncomingRandomTotal);
        Assert.True(disrupted.HasUncertain);
        Assert.Empty(disrupted.Hits);
        Assert.Null(disrupted.JustGuardShortfall);
        var omni = WithStatus(Enemy(Hit(4, EffectScope.Random)), "omnistrike", 1);
        var certain = Project(MinimalState([hero], [omni])).Allies[0];
        Assert.Equal(0, certain.IncomingRandomTotal);
        Assert.Equal([4], certain.Hits);
        Assert.False(certain.HasUncertain);
    }

    [Fact]
    public void A_reserved_kill_retargets_the_next_afterimage_card_and_respects_enemy_barrier()
    {
        var hero = WithStatus(Hero(), "afterimage", 1) with { AttackSingle = AttackPool.Empty.Add(20) };
        var state = MinimalState([hero], [Enemy(Hit(10)), WithStatus(Goblin(1), "barrier", 1)]) with
        {
            LastFinisherRecord = [new PlayedCardEffectSnapshot("strike", "used", hero.InstanceId, CardType.Attack,
                1, 1, false, [], [Hit(20).Effect], 1)]
        };
        Assert.True(Project(state).Enemies[0].KillableByReserved);
        Assert.False(Project(state).Enemies[1].KillableByReserved);
        Assert.Equal([20, 0], Project(state).Enemies.Select(e => e.ReservedHpLoss));
        var unguarded = Project(state with { Enemies = [state.Enemies[0], Goblin(1)] });
        Assert.True(unguarded.Enemies[1].KillableByReserved);
        Assert.Equal([20, 20], unguarded.Enemies.Select(e => e.ReservedHpLoss));
    }

    [Fact]
    public void Legacy_move_uses_the_same_defense_rules()
    {
        var result = BattleOutlookProjector.Project(MinimalState(), MinimalCatalog(enemies: [GoblinDef(attack: 5)]))!;
        Assert.Equal([5], result.Allies[0].Hits);
        Assert.Equal(5, result.Enemies[0].AttackBaseTotal);
    }
}
