using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using RoguelikeCardGame.Core.Tests.TestHelpers;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class CpuProxyReviewTests
{
    private const string Guest = "player:1";
    private const string Summon = "cpu:helper";

    // 代償が大きく、単独では使わない。後続の6点が予約されると合わせて勝てる。
    private static readonly CardEffect Cost = new("selfDamage", EffectScope.Self, null, 15);
    private static readonly DataCatalog Data = Catalog(
        [Card("risk", 1, CardType.Attack, Hit(4), Cost),
         Card("strike", 1, CardType.Attack, Hit(6)),
         Card("harm", 1, CardType.Skill, Cost)],
        [Card("intent", 1, CardType.Attack, Hit(2))]);

    private static BattleState Battle(params string[] hand) =>
        NewBattle(Data, hand, enemies: new EnemySpec(10, "intent"));

    private static BattleState WithGuest(BattleState state, params string[] hand)
    {
        int slot = state.Allies.Length;
        var guest = BattleFixtures.Hero(slotIndex: slot) with
        {
            InstanceId = $"guest-{slot}", OwnerPlayerSlot = slot,
        };
        return BattleParticipantAccess.Add(state with { Allies = state.Allies.Add(guest) },
            state.Participants[0] with
            {
                ParticipantId = $"player:{slot}", ActorInstanceId = guest.InstanceId, OwnerPlayerSlot = slot,
                Hand = CpuSearchTestKit.Cards(guest.InstanceId, hand),
            });
    }

    private static BattleState WithSummon(BattleState state)
    {
        var helper = BattleFixtures.SummonActor("helper", EnemyId, slotIndex: 2, hp: 50) with
        {
            OwnerPlayerSlot = 0, OwnerActorInstanceId = state.Allies[0].InstanceId,
        };
        state = BattleCpuPlanningCoordinator.EnsureParticipants(
            state with { Allies = state.Allies.Add(helper) }, QuietRng(), Data);
        var unit = state.Participants.Single(p => p.ParticipantId == Summon);
        return BattleParticipantAccess.Replace(state, unit with
        {
            Hand = CpuSearchTestKit.Cards("unit", ["risk"]), Energy = 1,
        });
    }

    private static (BattleCpuPlanningResult Result, List<string> Plans) Run(BattleState state)
    {
        var plans = new List<string>();
        using var scope = CpuSearchStatistics.Collect(new() { OnPlan = p => plans.Add(p.Participant) });
        return (Plan(state, Data), plans);
    }

    [Fact]
    public void Only_the_earlier_proxy_reconsiders_after_everyone_plans()
    {
        // 後手にも合法な温存札を残す。見直しが追加した攻撃で二巡目を始めない。
        var state = WithGuest(Battle("risk"), "strike", "harm");
        var (result, plans) = Run(state);

        Assert.Equal([Hero, Guest, Hero], plans);
        Assert.Equal(["strike", "risk"], result.Actions.Select(a => a.CardDefinitionId));
        Assert.All(result.State.Participants, p => Assert.True(p.IsReady));
        Assert.Equal(2, result.State.CpuTotalCardPlaysThisTurn);
        var review = result.Actions[1];
        Assert.Same(result.Stops[1].StateAfter, review.StateBefore);
        Assert.Contains(Hero, review.ReopenedParticipantIds);
        Assert.Same(review.StateAfter, result.Stops[2].StateBefore);
        Assert.Same(result.Stops[2].StateAfter, result.State);
        Assert.NotEmpty(state.Enemies[0].PlannedEffects);
        Assert.Equal(state.Enemies[0].PlannedEffects, result.State.Enemies[0].PlannedEffects);
        Assert.Equal(state.EnemyPlanningActions, result.State.EnemyPlanningActions);
    }

    [Fact]
    public void Ready_and_search_accounting_alone_do_not_trigger_review()
    {
        var (result, plans) = Run(WithGuest(Battle("risk"), "harm"));
        Assert.Equal([Hero, Guest], plans);
        Assert.Empty(result.Actions);
        Assert.All(result.Stops, s => Assert.Equal(CpuPlanningStopReason.PlanComplete, s.Reason));
    }

    [Theory]
    [InlineData(2, 240)]
    [InlineData(4, 180)]
    public void An_incomplete_review_only_charges_the_remaining_budget_and_keeps_ready(int size, int cap)
    {
        // 初回には6ノード。温存を決めた後は初手の候補を展開する余裕がない。
        var state = WithGuest(Battle("risk"), "strike");
        while (state.Allies.Length < size) state = WithGuest(state);
        var limits = CpuSearchLimits.Current with { MaxNodesPerPlan = 120, MaxNodesPerTurn = 240 };
        int spent = cap - 6;
        state = BattleParticipantAccess.Replace(state, state.Participants[0] with
        {
            CpuSearchNodesThisTurn = spent,
        });
        var stats = new CpuSearchStatistics();
        using var scope = CpuSearchStatistics.Collect(stats);
        var result = BattleCpuPlanningCoordinator.PlanUntilReady(state, QuietRng(), Data, limits);

        Assert.Equal(size + 1, stats.AllyPlans);
        Assert.Equal(0, stats.GreedyActions);
        Assert.Empty(Played(result));
        var hero = result.State.Participants[0];
        Assert.True(hero.IsReady);
        Assert.InRange(hero.CpuSearchNodesThisTurn,
            result.Stops[0].StateAfter!.Participants[0].CpuSearchNodesThisTurn + 1, cap);
        Assert.Equal(stats.AllyNodes + spent, result.State.Participants.Sum(p => p.CpuSearchNodesThisTurn));
        Assert.Equal(size, result.Stops.Length);
        Assert.Same(result.State, result.Stops[^1].StateAfter);
        Assert.Empty(result.ReopenedParticipantIds);
    }

    [Fact]
    public void New_legal_actions_still_reopen_but_do_not_grant_a_second_review()
    {
        var first = Plan(WithGuest(Battle("harm"), "strike"), Data);
        var state = first.State;
        Assert.True(state.Participants[0].CpuReviewedThisTurn);
        Assert.Empty(Played(first));
        // 同じターンに両者がもう1枚引いた。後手が再び動いても、先手の見直しは済んでいる。
        foreach (var owner in state.Participants)
            state = BattleParticipantAccess.Replace(state, owner with
            {
                Hand = owner.Hand.Add(new("draw-" + owner.ParticipantId,
                    owner.ParticipantId == Hero ? "harm" : "strike", false, null)),
            });
        var stats = new CpuSearchStatistics();
        using var scope = CpuSearchStatistics.Collect(stats);
        var second = BattleCpuPlanningCoordinator.PlanAfterExternalStateChange(state, QuietRng(), Data);
        Assert.Equal([Hero, Guest], second.ReopenedParticipantIds.ToArray());
        Assert.Equal(2, stats.AllyPlans);
        Assert.Equal(["strike"], Played(second, Guest));
        var reset = BattleParticipantTurnLifecycle.ResetCpuPlayCountsForAllParticipants(second.State);
        Assert.False(reset.Participants[0].CpuReviewedThisTurn);
    }

    [Fact]
    public void Summoned_enemy_reviews_in_a_party()
    {
        var (result, plans) = Run(WithSummon(WithGuest(Battle("strike"))));
        Assert.Equal([Summon, Hero, Guest, Summon], plans);
        Assert.Equal(["strike", "risk"], result.Actions.Select(a => a.CardDefinitionId));
        Assert.Equal(Summon, result.Actions[1].ParticipantId);
    }

    [Fact]
    public void Solo_keeps_the_original_decisions_even_with_a_summoned_enemy()
    {
        var (result, plans) = Run(WithSummon(Battle("strike")));
        Assert.Equal([Summon, Hero], plans);
        Assert.Equal(["strike"], Played(result));
        Assert.Empty(Played(result, Summon));
        Assert.Equal([Summon, Hero], result.Stops.Select(s => s.ParticipantId));
    }
}
