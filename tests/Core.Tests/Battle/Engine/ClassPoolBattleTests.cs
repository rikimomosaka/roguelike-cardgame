using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class ClassPoolBattleTests
{
    private static readonly DataCatalog Data = GameCatalog();

    private static BattleState Start(string hero, string id, BackpackState? bag = null)
    {
        var s = NewCharacterBattle(Data, hero, [id]);
        return BattleParticipantAccess.Replace(s, s.Participants[0] with
        {
            ControllerKind = BattleParticipantControllerKind.Human,
            Backpack = bag ?? BackpackState.Empty,
        });
    }

    private static BattleState Play(BattleState s) =>
        BattleEngine.PlayCard(s, Hero, 0, null, null, QuietRng(), Data).Item1;

    [Theory]
    [InlineData("tactician_basic_kindle", 4, 0, 0, 1)]
    [InlineData("tactician_arle_ext_reaction_heat", 6, 0, 0, 1)]
    [InlineData("tactician_arle_boiling_point", 6, 0, 0, 2)]
    [InlineData("tactician_arle_ext_crystal_tree", 0, 0, 4, 2)]
    [InlineData("tactician_arle_great_blast", 0, 9, 0, 2)]
    [InlineData("tactician_arle_ext_aurora_drop", 0, 6, 0, 2)]
    [InlineData("tactician_arle_legend_prism_drop", 0, 0, 0, 3)]
    public void Backpack_references_use_the_board_at_that_step(
        string id, int single, int all, int block, int bottles)
    {
        // 開始時は薬1本と1マス品、占有3、空き6。沸騰・結晶樹は調合後の占有5を参照。
        var bag = BackpackState.Empty.Receive("potion", PackShape.Bottle, true, Receipt.Stored).Move(1, new(0, 0))
            .Receive("stone", "#", false, Receipt.Stored).Move(2, new(0, 2));
        var s = Play(Start("tactician_arle", id, bag));
        var hero = s.Allies[0];
        Assert.Equal((single, all, block, bottles),
            (hero.AttackSingle.Sum, hero.AttackAll.Sum, hero.EffectiveBlock(), s.Backpack.PotionCount));
        var card = Data.Cards[id];
        var text = CardTextFormatter.Format(card, false, CardActorContext.Empty with { Catalog = Data, Backpack = bag });
        if (card.Effects.Any(e => e.AmountSource != null))
        {
            int amount = id == "tactician_basic_kindle" ? 1 : id == "tactician_arle_ext_reaction_heat" ? 2 : single + all + block;
            Assert.Contains($"[R:{amount}|:", text);
        }
    }

    [Theory]
    [InlineData(0, 0)]
    [InlineData(1, 1)]
    public void Pulverize_brews_only_against_a_weakened_target(int weak, int bottles)
    {
        var s = Start("tactician_arle", "tactician_arle_pulverize");
        var target = s.Enemies[0];
        var after = Play(s with { Enemies = [target with { Statuses = target.Statuses.SetItem("weak", weak) }] });
        Assert.Equal(bottles, after.Backpack.PotionCount);
        Assert.Equal(4, after.Allies[0].AttackSingle.Sum);
    }

    [Fact]
    public void Guard_first_then_counter_and_keep_using_the_carried_block()
    {
        var start = Start("guardian_mireille", "guardian_basic_return_cut");
        BattleState Arm(BattleState s, int block) =>
            s with { Allies = [s.Allies[0] with { Block = BlockPool.Settled(block) }] };
        Assert.Equal(3, Play(Arm(start, 5)).Allies[0].AttackSingle.Sum);
        Assert.Equal(6, Play(Arm(start, 6)).Allies[0].AttackSingle.Sum);
        var fort = Play(Start("guardian_mireille", "guardian_mireille_ext_wind_citadel"));
        Assert.Equal(0, fort.Allies[0].AttackSingle.Sum);
        var next = PowerTriggerProcessor.Fire(Arm(fort, 10), "OnTurnStart", Data, QuietRng(), 0).Item1;
        Assert.Equal(8, next.Allies[0].AttackSingle.Sum);
    }

    [Fact]
    public void Conditional_attacks_use_the_current_hp_and_regeneration()
    {
        var baldo = Start("guardian_baldo", "guardian_baldo_headbutt");
        Assert.Equal(4, Play(baldo).Allies[0].AttackSingle.Sum);
        Assert.Equal(8, Play(baldo with { Allies = [baldo.Allies[0] with { CurrentHp = 55 }] }).Allies[0].AttackSingle.Sum);
        var ceres = Start("enhancer_ceres", "enhancer_ceres_light_weaver");
        Assert.Equal(11, Play(ceres).Allies[0].AttackSingle.Sum);
        var hero = ceres.Allies[0];
        var after = Play(ceres with { Allies = [hero with { Statuses = hero.Statuses.Add("regeneration", 1) }] });
        Assert.Equal(16, after.Allies[0].AttackSingle.Sum);
        Assert.Single(after.DiscardPile);
    }

    [Fact]
    public void Recovery_resumes_after_choice_and_searches_for_the_only_contingency()
    {
        var s = Start("tactician_yuno", "tactician_epic_recover_scheme+");
        var paused = Play(BattleParticipantAccess.Replace(s, s.Participants[0] with
        {
            ExhaustPile = TestHelpers.CpuSearchTestKit.Cards("out", ["universal_basic_attack", "universal_basic_defense"]),
            DrawPile = TestHelpers.CpuSearchTestKit.Cards("draw", ["universal_basic_defense", "tactician_basic_counterplan"]),
        }));
        var chosen = paused.PendingCardPlay!.Choice.CandidateInstanceIds[0];
        var after = BattleEngine.ResolveCardChoice(paused, Hero, [chosen], QuietRng(), Data).Item1;
        Assert.Contains(after.Hand, c => c.InstanceId == chosen);
        Assert.Contains(after.Hand, c => c.CardDefinitionId == "tactician_basic_counterplan");
        Assert.Equal(3, after.Allies[0].EffectiveBlock());
        Assert.Contains(after.ExhaustPile, c => c.CardDefinitionId == "tactician_epic_recover_scheme");
    }

    [Fact]
    public void Finale_uses_the_extended_combo_instead_of_the_turn_maximum()
    {
        var s = Start("tactician_theo", "tactician_theo_curtain_call");
        var after = Play(BattleParticipantAccess.Replace(s, s.Participants[0] with
        {
            ComboCount = 2, MaxComboThisTurn = 5, LastPlayedOrigCost = 1,
        }));
        Assert.Equal(3, after.ComboCount);
        Assert.Equal([7, 6], after.Allies[0].AttackAll.HitAmounts.ToArray());
    }

    [Fact]
    public void Lyra_chains_resonance_and_lilith_hits_each_enemy_three_times()
    {
        var s = Start("enhancer_lyra", "enhancer_lyra_whispering_strings");
        var hero = s.Allies[0];
        var after = Play(s with { Allies = [hero with { Statuses = hero.Statuses.Add("resonance", 1) }] });
        Assert.Equal(Play(s).ComboGauge + 1, after.ComboGauge);
        var swarm = Play(Start("enhancer_lilith", "enhancer_lilith_bat_swarm"));
        Assert.Equal([4, 4, 4], swarm.Allies[0].AttackAll.HitAmounts.ToArray());
    }

    [Fact]
    public void Cpu_distinguishes_pending_supplements_and_estimates_inventory_effects()
    {
        var s = Start("guardian_sylvie", "guardian_sylvie_ext_light_steps");
        var actor = s.Allies[0];
        var armed = BattleStatusRules.AddSaturating(actor, "mikiri", 3);
        Assert.NotEqual(CpuStateFingerprint.Compute(s), CpuStateFingerprint.Compute(s with { Allies = [armed] }));
        Assert.Equal(3.5, CpuStatusValues.TotalForHolder(armed) - CpuStatusValues.TotalForHolder(actor));
        Assert.Equal(3.5, CpuCardWorth.Of(s.Hand[0], actor, Data));
        Assert.Equal(10, CpuCardWorth.EffectsWorth(Data.Cards["tactician_arle_ext_reaction_heat"].Effects, actor, Data));
    }
}
