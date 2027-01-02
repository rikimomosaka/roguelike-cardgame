using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine.Cpu;

public class CpuJustGuardTests
{
    private static readonly DataCatalog Data = GameCatalog(
        Card("shield4", 1, CardType.Skill, Block(4)),
        Card("strike1", 1, CardType.Attack, Hit(1)),
        Card("finish", 1, CardType.Attack, Hit(100)));

    private static BattleState Board(int block, int gauge, int[] hits, params string[] hand)
    {
        var state = NewCharacterBattle(Data, "guardian_sylvie", hand, gauge: gauge);
        return state with
        {
            Allies = [state.Allies[0] with { Block = BlockPool.Settled(block) }],
            Enemies = [state.Enemies[0] with
            {
                PlannedEffects = [.. hits.Select(n => new PlannedCardEffect(Hit(n), CombatSource.Unattributed))],
            }],
        };
    }

    private static string[] Auto(BattleState state)
    {
        var human = BattleParticipantAccess.Replace(state, state.Participants[0] with
            { ControllerKind = BattleParticipantControllerKind.Human });
        return BattleEngine.AutoPlayTurn(human, Hero, QuietRng(), Data).CpuActionsBeforeResolution
            .Select(a => a.SkillId ?? a.CardDefinitionId).ToArray();
    }

    [Fact]
    public void Saves_gauge_if_safe_or_if_the_attack_will_never_land()
    {
        Assert.Empty(Auto(Board(0, 10, [])));
        Assert.Empty(Auto(Board(9, 10, [7])));
        Assert.Empty(Auto(Board(7, 10, [7, 6, 7])));
        Assert.Equal(["finish"], Auto(Board(0, 10, [10], "finish")));
    }

    [Fact]
    public void Plays_cards_before_filling_only_the_gap_for_a_whole_turn_just_guard()
    {
        var actions = Auto(Board(0, 10, [6, 5, 6], "strike1", "shield4"));
        Assert.Equal(["shield4", "strike1"], actions.Take(2).Order());
        Assert.Equal(["tactical", "tactical"], actions.Skip(2));
        Assert.Equal(["ultimate"], Auto(Board(0, 10, [6, 6])));
        // 戦技2回で初撃をぴったり防げば特性で2撃目も防げる。
        Assert.Equal(["tactical", "tactical"], Auto(Board(1, 6, [3, 3])));
    }

    [Fact]
    public void Pays_for_a_needed_guard_first_only_when_the_combo_will_leave_more_gauge()
    {
        var state = Board(0, 10, [6], "strike1");
        Assert.Equal(["ultimate", "strike1"], Auto(state));
        var stalled = state with { Allies = [state.Allies[0] with
            { Statuses = state.Allies[0].Statuses.Add("stagnation", 1) }] };
        Assert.Equal(["strike1", "ultimate"], Auto(stalled));
    }

    [Fact]
    public void Prefers_no_damage_over_partial_just_guard_then_partial_over_plain_block()
    {
        // 守勢込みの戦技1回で初撃をジャスト。温存した見切で次もジャスト。
        var s = Board(1, 9, [7, 8]);
        s = s with { Allies = [s.Allies[0] with { Statuses = s.Allies[0].Statuses.Add("dexterity", 5) }] };
        Assert.Equal(["tactical", "ultimate"], Auto(s).Order());
        // ジャストできるのは戦技1回のみ。盾と戦技2回では被害は減るがジャストはない。
        Assert.Equal(["tactical"], Auto(Board(2, 2, [3, 8], "shield4")));
        Assert.Equal(["tactical", "tactical"], Auto(Board(0, 2, [5])));
    }

    [Fact]
    public void Prefers_cheaper_tactics_then_one_ultimate_for_equal_cost()
    {
        Assert.Equal(["tactical", "tactical", "tactical"], Auto(Board(0, 10, [3, 3])));
        Assert.Equal(["ultimate"], Auto(Board(0, 10, [6, 6])));
        Assert.Equal(2, Auto(Board(0, 10, [2, 2])).Length);
    }

    [Fact]
    public void Does_not_spam_defensive_skills_when_the_search_budget_runs_out()
    {
        var s = Board(8, 10, [6], "strike1");
        Assert.Equal(["strike1"], Played(PlanGreedy(s, Data)));
        Assert.Equal(["strike1"], Played(BattleCpuPlanningCoordinator.PlanUntilReady(s,
            QuietRng(), Data, CpuSearchLimits.Default with { MaxNodesPerTurn = 1 })));
    }
}
