using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using static RoguelikeCardGame.Core.Potions.Alchemy;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;
using Outcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine.Cpu;

public partial class CpuAlchemyTests
{
    private static readonly DataCatalog Data = GameCatalog(
        Card("incoming", 1, CardType.Attack, Hit(10)),
        Card("heavy", 1, CardType.Attack, Hit(20)),
        Card("wave", 1, CardType.Attack, Hit(10, EffectScope.All)),
        Card("cover", 1, CardType.Skill, new CardEffect("block", EffectScope.Single, EffectSide.Ally, 10)),
        Card("free", 0, CardType.Skill, Block(1)),
        Card("triple", 1, CardType.Attack, Hit(4), Hit(4), Hit(4)),
        Card("double", 1, CardType.Attack, Hit(6), Hit(6)),
        Card("guard", 1, CardType.Skill, Block(10)));

    private static BattleState Board(string? attack, params string[] bottles)
    {
        var state = NewCharacterBattle(Data, Character, [], energy: 0,
            enemies: [new(100, attack == null ? [] : [attack])]);
        var bag = BackpackState.Empty.Expand(false);
        foreach (var id in bottles)
            bag = bag.Receive(id, PackShape.Bottle, true, Receipt.Stored)
                .Move(bag.NextId, bag.FindSpace(PackShape.Bottle));
        return BattleParticipantAccess.Replace(state, state.Participants[0] with
        {
            ControllerKind = BattleParticipantControllerKind.Human,
            Backpack = bag with
            {
                Items = [.. bag.Items.Select(i => i with { Brewed = Medicines.ContainsKey(i.DefinitionId) })],
            },
        });
    }

    private static BattleState Mix(BattleState s, int a, int b) =>
        BattleEngine.MixPotions(s, Hero, a, b, QuietRng(), Data);
    private static BattleState Drink(BattleState s, int id) =>
        BattleEngine.UsePotion(s, Hero, id, null, 0, QuietRng(), Data).Item1;
    private static BattleState End(BattleState s) =>
        BattleEngine.PreviewQueuedTurnUntilTurnStart(s, QuietRng(), Data);
    private static BattleReadyTransitionResult Auto(BattleState s) =>
        BattleEngine.AutoPlayTurn(s, Hero, QuietRng(), Data);

    private static BattleState WithGauge(BattleState s, int gauge) =>
        BattleParticipantAccess.Replace(s, s.Participants[0] with { ComboGauge = gauge });

    // 戦技で1本ずつ補う経路と分け、戦技を2回使った後の奥義の準備を検証する。
    private static BattleState AfterTacticals(BattleState s)
    {
        var owner = s.Participants[0];
        return BattleParticipantAccess.Replace(s, owner with
        {
            CharacterSkillUsesThisTurn = owner.CharacterSkillUsesThisTurn.SetItem("tactical", 2),
        });
    }

    [Theory]
    [InlineData(Blaze, Spark, Spark)]
    [InlineData(Ice, Frost, Frost)]
    [InlineData(Flame, Spark, Spark, Frost)]
    [InlineData(Crystal, Frost, Frost, Spark)]
    [InlineData(Dawn, Spark, Spark, Frost, Frost)]
    public void Safe_auto_mixes_and_uses_the_best_visible_recipe(string expected, params string[] materials)
    {
        var s = Board(null, materials);
        var result = Auto(s);
        var actions = result.CpuActionsBeforeResolution;
        Assert.Equal(materials.Length, actions.Length);
        Assert.All(actions.SkipLast(1), a => Assert.NotNull(a.BackpackInput?.Second));
        var use = actions.Last();
        Assert.Equal(expected, use.BackpackInput!.First.DefinitionId);
        Assert.Null(use.BackpackInput.Second);
        Assert.Equal(s.Energy + 1, use.StateAfter!.Energy);
        Assert.Empty(use.StateAfter.Backpack.Items);
    }

    [Theory]
    [InlineData(0, Blaze)]
    [InlineData(1, Star)]
    public void Tactical_replans_and_mixes_the_actual_new_bottle(int roll, string expected)
    {
        var s = WithGauge(Board(null, Spark), 2);
        var stats = new CpuSearchStatistics();
        using var scope = CpuSearchStatistics.Collect(stats);
        var result = Plan(BattleEngine.PrepareAutoPlay(s, Hero), Data,
            new Core.Random.FakeRng([roll, 0], []));
        Assert.Equal("tactical", result.Actions[0].SkillId);
        Assert.True(stats.Replans > 0);
        var mix = result.Actions[1];
        Assert.NotNull(mix.BackpackInput?.Second);
        Assert.Equal(expected, Assert.Single(mix.StateAfter!.Backpack.Items).DefinitionId);
        Assert.Equal(expected, result.Actions[2].CardDefinitionId);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    public void Save_both_materials_for_a_guaranteed_dawn_instead_of_smoke(int roll)
    {
        // 紅蓮＋霜花だけなら黒煙。火花なら烈火＋霜花、霜花なら氷壁＋紅蓮で必ず暁光。
        var s = WithGauge(Board(null, Blaze, Frost), 2);
        var actions = Plan(BattleEngine.PrepareAutoPlay(s, Hero), Data,
            new Core.Random.FakeRng([roll], [])).Actions;
        Assert.Equal("tactical", actions[0].SkillId);
        Assert.Equal(s.Backpack.Items, actions[0].StateBefore!.Backpack.Items);
        Assert.Equal(Dawn, actions.Last().CardDefinitionId);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(6)]
    public void Make_room_before_filling_then_mix_the_generated_reagents(int bottles)
    {
        var s = WithGauge(Board(null, Enumerable.Repeat(Spark, bottles).ToArray()), 8);
        var stats = new CpuSearchStatistics();
        using var scope = CpuSearchStatistics.Collect(stats);
        var result = Plan(BattleEngine.PrepareAutoPlay(s, Hero), Data);
        var fill = Assert.Single(result.Actions, a => a.SkillId == "ultimate");
        Assert.Empty(fill.StateBefore!.Backpack.Items);
        Assert.Equal(6, fill.StateAfter!.Backpack.Items.Length);
        Assert.True(stats.Replans > 0);
        var after = result.Actions.Where(a => a.PlanningOrdinal > fill.PlanningOrdinal);
        Assert.Contains(after, a => a.BackpackInput?.Second != null);
        Assert.Contains(after, a => a.BackpackInput is { Second: null, First.DefinitionId: Flame or Dawn });
        Assert.InRange(stats.AllyNodes, 1, 2400);
        Assert.Equal(0, stats.GreedyActions);
    }

    [Fact]
    public void Starter_hand_can_prepare_a_full_ultimate_and_still_reach_a_divine_medicine()
    {
        var s = AfterTacticals(WithGauge(Board(null, Spark, Spark), 8));
        s = BattleParticipantAccess.Replace(s, s.Participants[0] with
        {
            Energy = 3,
            Hand = TestHelpers.CpuSearchTestKit.Cards("hand",
                ["universal_basic_attack", "universal_common_heavy_strike", "universal_basic_defense",
                    "universal_basic_attack", "universal_common_immediate_response"]),
        });
        var stats = new CpuSearchStatistics();
        using var scope = CpuSearchStatistics.Collect(stats);
        var actions = Auto(s).CpuActionsBeforeResolution;
        var fill = Assert.Single(actions, a => a.SkillId == "ultimate");
        Assert.Empty(fill.StateBefore!.Backpack.Items);
        Assert.Contains(actions, a => a.PlanningOrdinal > fill.PlanningOrdinal
            && a.BackpackInput is { Second: null, First.DefinitionId: Flame or Dawn });
        Assert.InRange(stats.AllyNodes, 1, 2400);
        Assert.Equal(0, stats.GreedyActions);
    }

    [Fact]
    public void Use_a_reagent_to_defend_then_refill_all_six_slots_under_attack()
    {
        // 手持ちの試薬で防御札を使ってゲージを7から8へ伸ばす。
        var s = WithGauge(Board("heavy", Spark), 7);
        s = BattleParticipantAccess.Replace(s, s.Participants[0] with
            { Hand = TestHelpers.CpuSearchTestKit.Cards("hand", ["guard", "guard"]) });
        var auto = Auto(s);
        var actions = auto.CpuActionsBeforeResolution;
        var fill = Assert.Single(actions, a => a.SkillId == "ultimate");
        Assert.Empty(fill.StateBefore!.Backpack.Items);
        Assert.Equal(6, fill.StateAfter!.Backpack.Items.Length);
        Assert.Contains(actions, a => a.PlanningOrdinal > fill.PlanningOrdinal && a.BackpackInput?.Second != null);
        Assert.Equal(s.Allies[0].CurrentHp, auto.State.Allies[0].CurrentHp);
    }

    [Fact]
    public void Sampling_respects_the_remaining_turn_budget()
    {
        var s = BattleEngine.PrepareAutoPlay(WithGauge(Board(null, Spark, Frost), 8), Hero);
        const int remaining = 24;
        var plan = CpuTurnSearch.PlanAlly(s, Hero, Data, CpuSearchLimits.Default, remaining);
        Assert.False(plan.Incomplete);
        Assert.InRange(plan.NodesUsed, 1, remaining);
    }

    [Fact]
    public void Full_bag_with_carried_items_opens_vertical_slots_and_keeps_the_original()
    {
        var s = AfterTacticals(WithGauge(Board("heavy", Spark, Frost, Spark, Frost, Spark, "health_potion"), 8));
        s = BattleParticipantAccess.Replace(s, s.Participants[0] with
            { Hand = TestHelpers.CpuSearchTestKit.Cards("hand", ["guard", "guard"]) });
        Assert.False(CanBrew(s.Backpack));
        var auto = Auto(s);
        var fill = Assert.Single(auto.CpuActionsBeforeResolution, a => a.SkillId == "ultimate");
        // 還元は1回。守勢を補う試薬を残しても、空けた縦枠を全て補充し、持込品は守る。
        Assert.Equal(s.Backpack.Get(6), Assert.Single(fill.StateBefore!.Backpack.Items, i => !i.Brewed));
        Assert.InRange(fill.StateBefore.Backpack.Items.Count(i => i.Brewed), 0, 1);
        Assert.Equal(5, fill.StateAfter!.Backpack.Items.Count(i => i.Brewed));
        Assert.Equal(s.Backpack.Get(6), auto.State.Backpack.Get(6));
        Assert.Equal(s.Allies[0].CurrentHp, auto.State.Allies[0].CurrentHp);
    }

    [Fact]
    public void Preparation_prefers_the_duplicate_that_connects_two_gaps()
    {
        var s = WithGauge(Board(null, Spark, Spark, Spark), 8);
        var owner = s.Participants[0] with { Backpack = s.Backpack.Move(3, new PackPosition(2, 1)) };
        Assert.Equal(2, CpuAlchemy.Slots(owner.Backpack));
        var pair = new CpuAlchemy(s, owner, Data).Ranked(owner).First();
        Assert.Equal(3, pair.Second.Id);
        var mixed = Mix(BattleParticipantAccess.Replace(s, owner), pair.First.Id, pair.Second.Id);
        Assert.Equal(4, CpuAlchemy.Slots(mixed.Backpack));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    public void Either_roll_pays_for_the_winning_card(int roll)
    {
        var s = WithGauge(Board("incoming"), 2);
        s = BattleParticipantAccess.Replace(s, s.Participants[0] with
            { Hand = TestHelpers.CpuSearchTestKit.Cards("hand", ["guard", "universal_basic_attack"]) });
        s = s with { Enemies = [s.Enemies[0] with { CurrentHp = 4 }] };
        var actions = Plan(BattleEngine.PrepareAutoPlay(s, Hero), Data, new CpuSearchRng(1, firstChoices: [roll]));
        Assert.Equal("tactical", actions.Actions[0].SkillId);
        Assert.Equal(roll == 0 ? Spark : Frost, actions.Actions[1].BackpackInput!.First.DefinitionId);
        Assert.Equal(Outcome.Victory, End(actions.State).Outcome);
    }

    [Theory]
    [InlineData("enc_b_guardian", true)]
    [InlineData("enc_b_act2_boss", true)]
    [InlineData("enc_s_act2_brute", false)]
    [InlineData("unknown", false)]
    [InlineData("enc_b_act3_boss", true)]
    [InlineData("enc_e_act2_elite", false)]
    public void Only_boss_allows_useful_carried_items_without_incoming_damage(string encounter, bool boss)
    {
        var s = Board(null, "strength_potion", "health_potion", "block_potion") with { EncounterId = encounter };
        // 攻勢2は旧来の半額でも得になる。持込1本だけを取り除き、温存点そのものを検査する。
        var context = CpuEvaluationContext.Create(s, ActorSide.Ally, s.Allies[0].InstanceId, Hero, Data);
        var without = BattleParticipantAccess.Replace(s, s.Participants[0] with { Backpack = s.Backpack.Remove(1) });
        Assert.Equal(boss ? 0d : 25d,
            CpuStateEvaluator.Evaluate(s, context) - CpuStateEvaluator.Evaluate(without, context), 8);
        var actions = Auto(s).CpuActionsBeforeResolution;
        if (boss) Assert.Equal("strength_potion", Assert.Single(actions).CardDefinitionId);
        else Assert.Empty(actions);
    }

    [Fact]
    public void Boss_uses_a_stored_attack_only_when_it_can_be_played()
    {
        var s = Board(null) with { EncounterId = "enc_b_guardian" };
        var bag = BackpackState.Empty.ReceiveCard(new CardInstance("universal_basic_attack"), Receipt.Event)
            .Move(1, new PackPosition(0, 0)).Close([]);
        var owner = s.Participants[0] with { Backpack = bag };
        Assert.Empty(PlanOnce(BattleParticipantAccess.Replace(s, owner), Data).Steps);
        var auto = Auto(BattleParticipantAccess.Replace(s, owner with { Energy = 1 }));
        Assert.Equal("universal_basic_attack", auto.CpuActionsBeforeResolution[0].BackpackInput!.First.DefinitionId);
        Assert.Equal(auto.CpuActionsBeforeResolution[0].CardInstanceId, auto.CpuActionsBeforeResolution[1].CardInstanceId);
    }

    [Fact]
    public void Full_hp_and_no_payable_cards_do_not_reward_empty_doses()
    {
        var s = Board(null, Enumerable.Repeat("health_potion", 6).ToArray());
        var bag = s.Backpack with { Items = [.. s.Backpack.Items.Select(i => i with { Brewed = true })] };
        s = BattleParticipantAccess.Replace(s, s.Participants[0] with { Backpack = bag });
        Assert.Empty(Auto(s).CpuActionsBeforeResolution);
    }

    [Theory]
    [InlineData("incoming", false)]
    [InlineData(null, false)]
    [InlineData("incoming", true)]
    public void Two_sparks_win_even_when_safe(string? attack, bool guard)
    {
        var s = Board(attack, Spark, Spark);
        var hits = AttackPool.Empty.Add(4).Add(4).Retarget(s.Enemies[0].InstanceId);
        s = s with
        {
            Allies = [s.Allies[0] with { AttackSingle = hits }],
            Enemies = [s.Enemies[0] with { CurrentHp = 12 }],
        };
        if (guard) s = BattleParticipantAccess.Replace(s, s.Participants[0] with
            { Hand = TestHelpers.CpuSearchTestKit.Cards("hand", ["guard"]), Energy = 1 });
        Assert.Equal(2, End(Drink(Mix(s, 1, 2), 1)).Enemies[0].CurrentHp);
        Assert.Equal(Outcome.Victory, End(Drink(Drink(s, 1), 2)).Outcome);
        var auto = Auto(s);
        Assert.Equal(Outcome.Victory, auto.State.Outcome);
        Assert.Equal(s.Allies[0].CurrentHp, auto.State.Allies[0].CurrentHp);
        Assert.Equal(2, auto.CpuActionsBeforeResolution.Count(a => a.StateAfter!.Backpack.UsedPotions.Length
            > a.StateBefore!.Backpack.UsedPotions.Length));
    }

    [Theory]
    [InlineData(8, 2, 0, true)]
    [InlineData(0, 0, 8, false)]
    [InlineData(0, 0, 0, false)]
    public void Frost_needs_actual_block_applications(int sum, int count, int fixedBlock, bool spend)
    {
        var s = Board("incoming", Frost);
        s = s with { Allies = [s.Allies[0] with { Block = new(sum, count, fixedBlock) }] };
        var manual = End(Drink(s, 1));
        Assert.Equal(spend ? 2 : 0, manual.Allies[0].CurrentHp - End(s).Allies[0].CurrentHp);
        var auto = Auto(s);
        Assert.Equal(spend, auto.State.Backpack.Items.IsEmpty);
        Assert.Equal(manual.Allies[0].CurrentHp, auto.State.Allies[0].CurrentHp);
    }

    [Fact]
    public void Three_mixes_guarantee_barrier_instead_of_gambling_on_star()
    {
        var s = Board("heavy", Spark, Spark, Frost, Frost);
        var dawn = Mix(Mix(Mix(s, 1, 2), 3, 4), 1, 3);
        Assert.Equal(Dawn, Assert.Single(dawn.Backpack.Items).DefinitionId);
        Assert.Equal(s.Allies[0].CurrentHp, End(Drink(dawn, 1)).Allies[0].CurrentHp);
        var auto = Auto(s);
        Assert.Equal(s.Allies[0].CurrentHp, auto.State.Allies[0].CurrentHp);
        Assert.Equal(4, auto.CpuActionsBeforeResolution.Length);
        Assert.Equal(Dawn, auto.CpuActionsBeforeResolution.Last().CardDefinitionId);
    }

    [Fact]
    public void Copy_upgraded_block_and_preserve_original()
    {
        var s = Board("double", Dawn, "block_potion+");
        var manual = Drink(Mix(s, 1, 2), 1);
        Assert.Equal(s.Allies[0].CurrentHp, End(manual).Allies[0].CurrentHp);
        var auto = Auto(s);
        Assert.Equal(s.Allies[0].CurrentHp, auto.State.Allies[0].CurrentHp);
        Assert.Equal(s.Backpack.Get(2), Assert.Single(auto.State.Backpack.Items));
        Assert.Equal("block_potion+", auto.CpuActionsBeforeResolution.Last().CardDefinitionId);
    }
    [Fact]
    public void Cpu_rechecks_control_owner_and_both_inputs_before_committing()
    {
        var human = Board("heavy", Spark, Frost);
        var s = BattleEngine.PrepareAutoPlay(human, Hero);
        var owner = s.Participants[0];
        var input = CpuBackpackInput.Of(owner, owner.Backpack.Get(1), owner.Backpack.Get(2));
        BattleState Commit(BattleState state) =>
            BattleEngine.CommitCpuBackpackAction(state, Hero, input, null, null, QuietRng(), Data).Item1;
        void Reject(BattleState state) => Assert.Throws<InvalidOperationException>(() => Commit(state));
        void RejectOwner(BattleParticipantState p) => Reject(BattleParticipantAccess.Replace(s, p));

        Assert.Throws<InvalidOperationException>(() => Mix(s, 1, 2));
        Reject(human);
        RejectOwner(owner with { OwnerPlayerSlot = 1 });
        RejectOwner(owner with { CharacterId = "default" });
        RejectOwner(owner with { IsReady = true });
        RejectOwner(owner with { PendingCardPlay = new("c", 0, [], new("discard", "hand", 1, ["x"])) });
        RejectOwner(owner with { Backpack = owner.Backpack.Move(1, null) });
        Reject(s with { Allies = [s.Allies[0] with { CurrentHp = 0 }] });
        Reject(s with { Phase = BattlePhase.Resolved });
        foreach (var item in owner.Backpack.Items)
        {
            void Changed(PackItem changed) => RejectOwner(owner with
            {
                Backpack = owner.Backpack with { Items = owner.Backpack.Items.Replace(item, changed) }
            });
            Changed(item with { Brewed = false });
            Changed(item with { DefinitionId = Ice });
        }
        var guest = owner with { ParticipantId = "player:1", ActorInstanceId = "guest", OwnerPlayerSlot = 1 };
        var party = BattleParticipantAccess.Add(s with
        {
            Allies = s.Allies.Add(s.Allies[0] with { InstanceId = "guest", SlotIndex = 1, OwnerPlayerSlot = 1 }),
        }, guest);
        Assert.False(BattleEngine.CanCommitBackpack(party, guest.ParticipantId, input, Data));
        var mixed = Commit(party);
        Assert.Equal(Mix(human, 1, 2).Backpack.Get(1), Assert.Single(mixed.Backpack.Items));
        Assert.Equal(guest.Backpack, mixed.Participants[1].Backpack);
        Assert.Equal(s.ActionRevision + 1, mixed.ActionRevision);
        Assert.Equal(s.Energy, mixed.Energy);
        Assert.Equal(s.ComboGauge, mixed.ComboGauge);
        Reject(mixed);
    }

    [Fact]
    public void Count_material_consumption_separately_from_drinking_or_replenishment()
    {
        var s = Board(null, Spark, "block_potion");
        var context = CpuEvaluationContext.Create(s, ActorSide.Ally, s.Allies[0].InstanceId, Hero, Data);
        var mixed = Mix(s, 1, 2);
        var history = new CpuItemHistory().After(CpuBackpackInput.Of(s.Participants[0],
            s.Backpack.Get(1), s.Backpack.Get(2)), mixed.Participants[0]);
        Assert.Equal(0, context.ItemsSpent(mixed.Backpack));
        Assert.Equal(1, context.CarryLoss(mixed.Backpack));
        Assert.Equal((1, 1), (history.Spent, history.Carry));
        var used = Drink(mixed, 1);
        history = history.After(CpuBackpackInput.Of(mixed.Participants[0], mixed.Backpack.Get(1)), used.Participants[0]);
        Assert.Equal((2, 1), (history.Spent, history.Carry));
        Assert.Equal(1, context.ItemsSpent(used.Backpack));
        Assert.Equal(1, context.CarryLoss(used.Backpack));
        Assert.Empty(PlanOnce(s, Data).Steps);
    }

    [Fact]
    public void Nonpublic_enemy_hand_draw_order_and_next_move_do_not_change_a_random_plan()
    {
        var s = Board("incoming", Star, Smoke);
        var enemy = s.EnemyParticipants[0];
        var other = s with
        {
            Enemies = [s.Enemies[0] with { CurrentMoveId = "another" }],
            EnemyParticipants = [enemy with
            {
                Hand = TestHelpers.CpuSearchTestKit.Cards("hidden", ["guard"]),
                DrawPile = TestHelpers.CpuSearchTestKit.Cards("hidden-draw", ["heavy", "double"]),
            }],
        };
        Assert.NotEqual(CpuStateFingerprint.Compute(s), CpuStateFingerprint.Compute(other));
        Assert.Equal(CpuStateFingerprint.Compute(s, Hero), CpuStateFingerprint.Compute(other, Hero));
        var a = PlanOnce(s, Data);
        var b = PlanOnce(other, Data);
        Assert.Equal(4, a.SampleCount);
        Assert.NotEmpty(a.Steps);
        Assert.Equal(a.Steps[0].Input, b.Steps[0].Input);
        Assert.Equal(a.Value, b.Value);
        Assert.Equal(a.StopValue, b.StopValue);
        var owner = s.Participants[0];
        void Different(BattleParticipantState p) => Assert.NotEqual(CpuStateFingerprint.Compute(s),
            CpuStateFingerprint.Compute(BattleParticipantAccess.Replace(s, p)));
        Different(owner with { Backpack = owner.Backpack with { NextId = 50 } });
        Different(owner with { PotionUsesThisTurn = owner.PotionUsesThisTurn.Add(Star, 1) });
        Different(owner with { AlchemyPool = ["health_potion"] });
        var unlocked = BattleParticipantAccess.Replace(s, owner with { AlchemyPool = ["health_potion"] });
        Assert.Equal(CpuStateFingerprint.Compute(s, enemy.ParticipantId, enemyView: true),
            CpuStateFingerprint.Compute(unlocked, enemy.ParticipantId, enemyView: true));
    }

    [Fact]
    public void Double_dawn_requires_a_pool_and_replans_after_the_draw()
    {
        // 2ヒットなら暁光2本を使っても無傷。3ヒットで抽選後の防御を確かめる。
        var s = Board("triple", Dawn, Dawn);
        Assert.Empty(CpuAlchemy.Pairs(s.Participants[0], Data));
        var p = s.Participants[0] with { AlchemyPool = ["block_potion"] };
        s = BattleParticipantAccess.Replace(s, p);
        Assert.Single(CpuAlchemy.Pairs(p, Data));
        var plan = PlanOnce(s, Data);
        Assert.Equal(CpuPlannedStepKind.Mix, plan.Steps[0].Kind);
        Assert.True(plan.Steps[0].RevealsHiddenInfo);
        var stats = new CpuSearchStatistics();
        using var scope = CpuSearchStatistics.Collect(stats);
        var result = Plan(BattleEngine.PrepareAutoPlay(s, Hero), Data);
        Assert.True(stats.Replans > 0);
        Assert.Equal(2, result.Actions.Length);
        Assert.Empty(result.Actions[0].Events);
        Assert.Equal("block_potion", result.Actions[1].CardDefinitionId);
        Assert.Equal(2, result.State.CpuTotalCardPlaysThisTurn);
    }

    [Fact]
    public void Full_bag_is_compressed_and_only_real_mixes_open_a_slot()
    {
        var s = Board(null, Spark, Spark, Spark, Spark, Spark, Spark);
        Assert.False(CanBrew(s.Backpack));
        var pairs = CpuAlchemy.Pairs(s.Participants[0], Data).ToArray();
        Assert.Equal(2, pairs.Length);
        Assert.NotEqual(pairs[0].Second.Position, pairs[1].Second.Position);
        Assert.True(CanBrew(Mix(s, 1, 2).Backpack));
        var stats = new CpuSearchStatistics();
        using var scope = CpuSearchStatistics.Collect(stats);
        var plan = PlanOnce(s, Data);
        Assert.True(stats.CompressedPairs >= 28);
        Assert.False(plan.Incomplete);
        Assert.InRange(plan.NodesUsed, 1, 600);
        Assert.Contains(plan.Steps, step => step.Kind == CpuPlannedStepKind.Backpack
            && step.CardDefinitionId is Flame or Dawn);
        Assert.DoesNotContain(plan.Steps, step => step.Kind == CpuPlannedStepKind.Backpack
            && step.CardDefinitionId == Spark);
        Assert.Empty(PlanGreedy(BattleEngine.PrepareAutoPlay(s, Hero), Data).Actions);
    }

    [Fact]
    public void Brewed_energy_unlocks_a_guard_and_mixing_itself_grants_nothing()
    {
        var s = Board("incoming", Spark);
        s = BattleParticipantAccess.Replace(s, s.Participants[0] with
            { Hand = TestHelpers.CpuSearchTestKit.Cards("hand", ["guard"]) });
        var played = BattleEngine.PlayCard(Drink(s, 1), Hero, 0, null, 0, QuietRng(), Data).Item1;
        var auto = Auto(s);
        Assert.Equal(new[] { Spark, "guard" }, auto.CpuActionsBeforeResolution.Take(2).Select(a => a.CardDefinitionId));
        Assert.Equal(End(played).Allies[0].CurrentHp, auto.State.Allies[0].CurrentHp);
    }
    [Fact]
    public void Largest_bag_and_small_budget_leave_a_defensive_card_available()
    {
        var s = Board("incoming");
        var bag = BackpackState.Empty.Expand(true, 6).Expand(false, 6);
        for (int i = 0; i < 36; i++)
        {
            var position = new PackPosition(i % 9, 2 * (i / 9));
            bag = bag.Receive(Medicines[i % 2 == 0 ? Spark : Frost], Receipt.Stored, brewed: true)
                .Move(bag.NextId, position);
        }
        s = BattleParticipantAccess.Replace(s, s.Participants[0] with
        {
            Backpack = bag, Energy = 1, Hand = TestHelpers.CpuSearchTestKit.Cards("known", ["guard"]),
        });
        var stats = new CpuSearchStatistics();
        using var scope = CpuSearchStatistics.Collect(stats);
        var plan = PlanOnce(s, Data, CpuSearchLimits.Default with { MaxNodesPerPlan = 16, MaxDepth = 2 });
        Assert.True(stats.MixPairs >= 1260);
        Assert.True(stats.CompressedPairs >= 1254);
        Assert.False(plan.Incomplete);
        Assert.True(plan.Truncated);
        Assert.InRange(plan.NodesUsed - plan.ReplayNodes, 1, 16);
        Assert.InRange(plan.ReplayNodes, 0, 4 * CpuTurnSearch.MaxReplayCandidates);
        Assert.Equal("guard", plan.Steps[0].CardDefinitionId);
        Assert.DoesNotContain(plan.Steps, step => step.Input != null);
        var tiny = BattleCpuPlanningCoordinator.PlanUntilReady(BattleEngine.PrepareAutoPlay(s, Hero),
            QuietRng(), Data, CpuSearchLimits.Default with { MaxNodesPerPlan = 2, ThrowOnSearchError = true });
        Assert.True(stats.IncompleteRoots > 0);
        Assert.All(tiny.Actions, a => Assert.Null(a.BackpackInput));
    }

    [Fact]
    public void A_carried_block_is_saved_when_two_brewed_sparks_prevent_the_same_loss()
    {
        var s = Board("incoming", Spark, Spark, "block_potion");
        var hits = AttackPool.Empty.Add(4).Add(4).Retarget(s.Enemies[0].InstanceId);
        s = s with
        {
            Allies = [s.Allies[0] with { AttackSingle = hits }],
            Enemies = [s.Enemies[0] with { CurrentHp = 12 }],
        };
        var auto = Auto(s);
        Assert.Equal(Outcome.Victory, auto.State.Outcome);
        Assert.Equal(s.Backpack.Get(3), Assert.Single(auto.State.Backpack.Items));
        Assert.Equal(2, auto.CpuActionsBeforeResolution.Length);
    }

    [Theory]
    [InlineData(Smoke, 9)]
    [InlineData(Eclipse, 8)]
    public void Poison_samples_cover_the_miss_and_every_effect_without_direct_damage(string id, int cases)
    {
        var s = Board("heavy", id);
        var plan = PlanOnce(s, Data);
        Assert.Equal(cases + 2, plan.NodesUsed); // 停止、使用、再評価
        var actor = s.Enemies[0];
        for (int i = 0; i < cases; i++)
        {
            int[] rolls = id == Eclipse ? [i] : i == 8 ? [99] : [0, i];
            var (used, _) = BattleEngine.UsePotion(s, Hero, 1, 0, null, new CpuSearchRng(1, firstChoices: rolls), Data);
            Assert.Equal(actor.CurrentHp, used.Enemies[0].CurrentHp);
            if (i < 8) Assert.Equal(1, used.Enemies[0].GetStatus(EnemyDebuffs[i]));
            else Assert.Equal(actor.Statuses, used.Enemies[0].Statuses);
        }
    }
    [Fact]
    public void Full_bag_makes_space_by_mixing_without_spending_a_carried_bottle()
    {
        var s = Board(null, Spark, Frost, "health_potion", "health_potion", "health_potion", "health_potion");
        Assert.False(CanBrew(s.Backpack));
        Assert.Equal(Star, Auto(s).CpuActionsBeforeResolution.Last().CardDefinitionId);
        s = WithGauge(s, 2);
        var result = Plan(BattleEngine.PrepareAutoPlay(s, Hero), Data);
        var first = result.Actions.First();
        Assert.NotNull(first.BackpackInput?.Second);
        Assert.True(CanBrew(first.StateAfter!.Backpack));
        Assert.Equal("tactical", result.Actions[1].SkillId);
        Assert.Equal(Flame, result.Actions.Last().CardDefinitionId);
        foreach (var original in s.Backpack.Items.Where(i => !i.Brewed))
            Assert.Equal(original, result.State.Backpack.Get(original.Id));
    }

    [Fact]
    public void A_newly_visible_roll_cannot_reuse_a_stale_single_bottle_plan()
    {
        var s = BattleEngine.PrepareAutoPlay(Board("incoming", Dawn, "block_potion+"), Hero);
        var p = s.Participants[0];
        var single = CpuBackpackInput.Of(p, p.Backpack.Get(1));
        var copy = CpuBackpackInput.Of(p, p.Backpack.Get(1), p.Backpack.Get(2));
        var mixed = BattleEngine.CommitCpuBackpackAction(s, Hero, copy, null, null, QuietRng(), Data).Item1;
        Assert.False(BattleEngine.CanCommitBackpack(mixed, Hero, single, Data));
        Assert.Throws<InvalidOperationException>(() =>
            BattleEngine.CommitCpuBackpackAction(mixed, Hero, single, null, 0, QuietRng(), Data));
        var plan = PlanOnce(mixed, Data);
        Assert.Equal("block_potion+", plan.Steps[0].Input!.First.DefinitionId);
        Assert.True(plan.Steps[0].Input!.First.Brewed);
    }
}
