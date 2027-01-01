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
    public void Prefers_no_damage_over_partial_just_guard_then_partial_over_plain_block()
    {
        // 7なら初撃だけジャスト。守勢で1回につき6増え、19なら全て防ぐがジャストなし。
        var s = Board(1, 9, [7, 8]);
        s = s with { Allies = [s.Allies[0] with { Statuses = s.Allies[0].Statuses.Add("dexterity", 5) }] };
        Assert.Equal(3, Auto(s).Length);
        // 3なら2撃目に5受ける。盾の札を使って8まで積めば3受けるが、ジャストは一度もない。
        Assert.Equal(["tactical"], Auto(Board(2, 5, [3, 8], "shield4")));
        Assert.Equal(["tactical", "tactical"], Auto(Board(0, 6, [5])));
    }

    [Fact]
    public void Prefers_one_reserve_to_repeated_casts_for_the_same_cost_and_result()
    {
        Assert.Equal(["ultimate"], Auto(Board(0, 10, [3, 3])));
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
