using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// CPU の探索の広げ方（2026-12-13〜。docs/current-cpu-card-play-policy.md）:
/// 攻撃の対象は 1 ターンに 1 体で、予約済みの分と合わせた結果で選ぶこと・対象の候補は少しずつ増やすこと・
/// 貪欲法の続きを読んで深い手順を落とさないこと・どれだけ読んだかを数えて報告できること。
/// </summary>
public class CpuTurnSearchTargetAndRolloutTests
{
    private static readonly CardDefinition Strike = Card("t_strike", 1, CardType.Attack, Hit(6));
    private static readonly CardDefinition EnemyHit10 = Card("e_hit10", 1, CardType.Attack, Hit(10, EffectScope.All));

    private static int?[] Targets(BattleCpuPlanningResult result) =>
        result.Actions
            .Where(action => action.ParticipantId == Hero)
            .Select(action => action.TargetEnemyIndex)
            .ToArray();

    // ------------------------------------------------------------------
    // 攻撃の対象
    // ------------------------------------------------------------------

    [Fact]
    public void Stops_the_attacker_when_identical_enemies_each_show_one_intent()
    {
        var guard = Card("e_guard", 1, CardType.Skill, Block(5));
        var catalog = Catalog(new[] { Strike }, new[] { guard, EnemyHit10 });
        var state = NewBattle(catalog, hand: new[] { Strike.Id },
            enemies: new[] { new EnemySpec(6, guard.Id), new EnemySpec(6, EnemyHit10.Id) });
        Assert.All(state.Enemies, enemy => Assert.Single(enemy.PlannedEffects));

        Assert.Equal(1, Assert.Single(PlanOnce(state, catalog).Steps).TargetEnemyIndex);
        Assert.Equal(1, Assert.Single(Targets(Plan(state, catalog))));
    }

    [Fact]
    public void Enemy_summon_plans_for_the_same_front_target_it_will_hit()
    {
        var catalog = Catalog(new[] { Strike });
        var state = NewBattle(catalog, hand: [], enemies: [new EnemySpec(80), new EnemySpec(6)]);
        var summon = BattleFixtures.SummonActor("converted", EnemyId, slotIndex: 1, hp: 30) with
        {
            OwnerPlayerSlot = 0, OwnerActorInstanceId = state.Allies[0].InstanceId,
        };
        state = BattleCpuPlanningCoordinator.EnsureParticipants(
            state with { Allies = state.Allies.Add(summon) }, QuietRng(), catalog);
        var owner = state.Participants.Single(p => p.ActorInstanceId == summon.InstanceId);
        state = BattleParticipantAccess.Replace(state, owner with
        {
            Energy = 1, Hand = [new BattleCardInstance("unit", Strike.Id, false, null)], TargetEnemyIndex = 1,
        });

        var plan = CpuTurnSearch.PlanAlly(state, owner.ParticipantId, catalog,
            CpuSearchLimits.Default, int.MaxValue);
        var committed = Assert.Single(Plan(state, catalog).Actions, a => a.ParticipantId == owner.ParticipantId);
        Assert.Equal(0, committed.TargetEnemyIndex);
        Assert.Equal(committed.TargetEnemyIndex, Assert.Single(plan.Steps).TargetEnemyIndex);
    }

    [Fact]
    public void Guard_plans_for_both_hits_before_ready_even_without_a_selection()
    {
        var counter = Card("counter", 1, CardType.Attack, Block(10), Hit(6));
        var wall = Card("wall", 1, CardType.Skill, Block(20));
        var catalog = Catalog([counter, wall], [EnemyHit10]);
        var state = NewBattle(catalog, hand: [counter.Id, wall.Id], energy: 1,
            enemies: new EnemySpec(80, EnemyHit10.Id));
        var guard = state.Allies[0] with { CharacterClass = RoguelikeCardGame.Core.Data.CharacterClass.Guardian };
        var friend = BattleFixtures.Hero(slotIndex: 1) with { InstanceId = "friend" };
        state = state with { Allies = [guard, friend] };

        Assert.Equal(wall.Id, Assert.Single(StepIds(PlanOnce(state, catalog))));
        var committed = Plan(state, catalog);
        Assert.Equal(wall.Id, Assert.Single(Played(committed)));
        Assert.Equal(friend.InstanceId, committed.State.Allies[0].GuardTargetInstanceId);
        Assert.Null(state.Allies[0].GuardTargetInstanceId);
    }

    [Fact]
    public void Puts_all_its_attacks_on_the_enemy_that_wastes_the_least()
    {
        // 敵 A（HP 6）と敵 B（HP 12）。6 ダメージが 3 枚。単体アタックは 1 ターンに 1 体へまとめて当たる（手動と同じ。2026-12-16〜）ので、
        // 両方は倒せない。前は A に 1 枚・B に 2 枚と分けて、両方倒していた（手動ではできない動き）。
        var catalog = Catalog(new[] { Strike });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_strike", "t_strike" },
            enemies: new[] { new EnemySpec(6), new EnemySpec(12) });

        var search = Plan(state, catalog);
        var greedy = PlanGreedy(state, catalog);

        // 貪欲法は「最初の 1 枚で倒せる敵」に決めて、3 枚とも A へ（2 枚は空振り）。
        Assert.Equal(new int?[] { 0, 0, 0 }, Targets(greedy));
        // 探索は、2 枚でちょうど倒せる B へ。余る 3 枚目は使わない。
        Assert.Equal(new int?[] { 1, 1 }, Targets(search));
    }

    [Theory]
    [InlineData(24, 1)]
    [InlineData(0, 0)]
    public void The_target_polish_moves_the_whole_plan_when_the_search_is_cut_short(int targetVariants, int expectedTarget)
    {
        // 違うアタック 8 枚（合計 52）・敵 A（HP 50・何もしない）・敵 B（HP 52・10 ダメージを予告）。どちらも 8 枚全部で倒せる。
        // 上限 40 ノードでは、対象の 2 番目の候補まで読めない。最初の 1 枚の時点では残りの少ない A が良く見えるが、
        // B を倒せば攻撃が来ない。仕上げは、計画ごと B へ移して確かめる。
        var cards = Enumerable.Range(0, 8)
            .Select(index => Card($"t_card_{index}", 1, CardType.Attack, Hit(3 + index)))
            .ToArray();
        var catalog = Catalog(cards, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: cards.Select(card => card.Id).ToArray(),
            energy: 8,
            enemies: new[] { new EnemySpec(50), new EnemySpec(52, "e_hit10") });
        var limits = CpuSearchLimits.Default with
        {
            MaxNodesPerPlan = 40, MaxMillisecondsPerCall = 0, ThrowOnSearchError = true,
            MaxTargetVariants = targetVariants,
        };

        var plan = PlanOnce(state, catalog, limits);

        Assert.True(plan.Truncated);
        Assert.Equal(targetVariants > 0, plan.TargetsReassigned);
        Assert.InRange(plan.NodesUsed, 1, limits.MaxNodesPerPlan);
        Assert.Equal(new int?[] { expectedTarget }, plan.Steps.Select(step => step.TargetEnemyIndex).Distinct());
    }

    [Fact]
    public void Aims_at_the_enemy_whose_attack_it_can_stop_even_when_another_enemy_has_less_hp()
    {
        // 敵 A（HP 10・何もしない）と敵 B（HP 12・10 ダメージを予告）。6 ダメージが 2 枚。
        // 残り HP の少ない A から撃つと、どちらも倒せず 10 ダメージを受ける。B に 2 枚で倒せば、攻撃が来ない。
        // 「まず一番良さそうな対象 1 体だけ」では A を選ぶので、対象の候補を増やして読み直さないと見つからない。
        var catalog = Catalog(new[] { Strike }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_strike" },
            energy: 2,
            enemies: new[] { new EnemySpec(10), new EnemySpec(12, "e_hit10") });

        var search = Plan(state, catalog);
        var greedy = PlanGreedy(state, catalog);

        Assert.Equal(new int?[] { 0, 0 }, Targets(greedy));
        Assert.Equal(new int?[] { 1, 1 }, Targets(search));
    }

    // ------------------------------------------------------------------
    // 貪欲法の続き
    // ------------------------------------------------------------------

    [Fact]
    public void A_small_node_cap_still_returns_a_whole_line_and_never_exceeds_the_cap()
    {
        // 手札 8 枚（全部違うカード・全部使える）。40 ノードでは 8 手先まで木を広げられないが、
        // 「貪欲法の続き」を 1 本読んであるので、最後まで使う計画が返る。
        var cards = Enumerable.Range(0, 8)
            .Select(index => Card($"t_card_{index}", 1, CardType.Attack, Hit(3 + index)))
            .ToArray();
        var catalog = Catalog(cards);
        var state = NewBattle(
            catalog,
            hand: cards.Select(card => card.Id).ToArray(),
            energy: 8,
            enemies: new EnemySpec(500));
        var limits = CpuSearchLimits.Default with
        {
            MaxNodesPerPlan = 40, MaxMillisecondsPerCall = 0, ThrowOnSearchError = true,
        };

        var plan = PlanOnce(state, catalog, limits);

        Assert.Equal(8, plan.Steps.Length);
        Assert.True(plan.Truncated);
        Assert.False(plan.Incomplete);
        Assert.InRange(plan.NodesUsed, 1, limits.MaxNodesPerPlan);
    }

    [Fact]
    public void A_search_that_read_everything_is_not_marked_as_cut_short()
    {
        var catalog = Catalog(new[] { Strike });
        var state = NewBattle(catalog, hand: new[] { "t_strike", "t_strike" }, enemies: new EnemySpec(100));

        var plan = PlanOnce(state, catalog);

        Assert.False(plan.Truncated);
        Assert.False(plan.Incomplete);
        Assert.Equal(2, plan.Steps.Length);
    }

    // ------------------------------------------------------------------
    // 味方が多い時の上限
    // ------------------------------------------------------------------

    [Fact]
    public void The_node_caps_shrink_with_the_number_of_allies_on_the_field()
    {
        var limits = CpuSearchLimits.Default;

        // 3 体まで（1 人 + 召喚、2 人 + 召喚 1 体）は、そのまま。
        Assert.Same(limits, limits.ScaledForAllies(1));
        Assert.Same(limits, limits.ScaledForAllies(CpuSearchLimits.FullBudgetAllies));
        // 4 人 + 召喚 4 体 = 8 体なら 3/8。
        var eight = limits.ScaledForAllies(8);
        Assert.Equal(limits.MaxNodesPerPlan * 3 / 8, eight.MaxNodesPerPlan);
        Assert.Equal(limits.MaxNodesPerTurn * 3 / 8, eight.MaxNodesPerTurn);
        // ほかの値は変えない。
        Assert.Equal(limits, eight with
        {
            MaxNodesPerPlan = limits.MaxNodesPerPlan, MaxNodesPerTurn = limits.MaxNodesPerTurn,
        });
        // どれだけ多くても、決めた下限より小さくしない。元の上限より大きくもしない。
        Assert.Equal(CpuSearchLimits.MinScaledNodesPerPlan, limits.ScaledForAllies(100).MaxNodesPerPlan);
        var tiny = limits with { MaxNodesPerPlan = 40, MaxNodesPerTurn = 100 };
        Assert.Equal(40, tiny.ScaledForAllies(8).MaxNodesPerPlan);
        Assert.InRange(tiny.ScaledForAllies(8).MaxNodesPerTurn, 40, 100);
        // 探索を使わない設定は、そのまま。
        Assert.Same(CpuSearchLimits.GreedyOnly, CpuSearchLimits.GreedyOnly.ScaledForAllies(8));
    }

    [Fact]
    public void The_cpu_plans_with_the_smaller_caps_when_many_allies_are_on_the_field()
    {
        // 手札 10 枚（全部違うカード）= 上限まで読む場面。味方がもう 5 体いると（計 6 体）、1 回の計画の上限は半分になる。
        var cards = Enumerable.Range(0, 10)
            .Select(index => Card($"t_card_{index}", index % 3, CardType.Attack, Hit(3 + index)))
            .ToArray();
        var catalog = Catalog(cards, new[] { EnemyHit10 });
        var alone = NewBattle(
            catalog,
            hand: cards.Select(card => card.Id).ToArray(),
            energy: 6,
            enemies: new EnemySpec(500, "e_hit10"));
        var crowded = alone with
        {
            Allies = alone.Allies.AddRange(Enumerable.Range(1, 5)
                .Select(slot => BattleFixtures.SummonActor($"extra_{slot}", "hero", slot, hp: 30))),
        };
        var limits = CpuSearchLimits.Default with { MaxMillisecondsPerCall = 0, ThrowOnSearchError = true };
        var scaled = limits.ScaledForAllies(6);
        Assert.Equal(limits.MaxNodesPerPlan / 2, scaled.MaxNodesPerPlan);

        long MaxNodesInOnePlan(BattleState state)
        {
            var statistics = new CpuSearchStatistics();
            using (CpuSearchStatistics.Collect(statistics))
                BattleCpuPlanningCoordinator.PlanUntilReady(state, QuietRng(), catalog, limits);
            return statistics.MaxNodesInPlan;
        }

        Assert.InRange(MaxNodesInOnePlan(alone), scaled.MaxNodesPerPlan + 1, limits.MaxNodesPerPlan);
        Assert.InRange(MaxNodesInOnePlan(crowded), 1, scaled.MaxNodesPerPlan);
    }

    // ------------------------------------------------------------------
    // どれだけ読んだかの記録
    // ------------------------------------------------------------------

    [Fact]
    public void Statistics_count_the_plans_nodes_and_decisions_of_allies_and_enemies_separately()
    {
        var catalog = Catalog(new[] { Strike }, new[] { EnemyHit10 });
        var statistics = new CpuSearchStatistics();

        using (CpuSearchStatistics.Collect(statistics))
        {
            var state = NewBattle(
                catalog,
                hand: new[] { "t_strike", "t_strike" },
                enemies: new EnemySpec(100, "e_hit10"));
            Plan(state, catalog);
        }

        Assert.True(statistics.EnemyPlans >= 1);
        Assert.True(statistics.EnemyNodes >= 1);
        Assert.True(statistics.AllyPlans >= 1);
        Assert.True(statistics.AllyNodes >= statistics.AllyPlans);
        Assert.True(statistics.MaxNodesInPlan >= 1);
        // 敵の 1 枚 + 味方の 2 枚。全部、探索が決めた。
        Assert.Equal(3, statistics.SearchActions);
        Assert.Equal(0, statistics.GreedyActions);
        Assert.Equal(0, statistics.TotalFallbacks);
    }

    [Fact]
    public void Statistics_record_why_the_cpu_fell_back_to_the_greedy_order()
    {
        var catalog = Catalog(new[] { Strike });
        var state = NewBattle(catalog, hand: new[] { "t_strike", "t_strike" }, enemies: new EnemySpec(100));

        var budget = new CpuSearchStatistics();
        using (CpuSearchStatistics.Collect(budget))
        {
            BattleCpuPlanningCoordinator.PlanUntilReady(
                state, QuietRng(), catalog,
                CpuSearchLimits.Default with { MaxNodesPerTurn = 2, MaxMillisecondsPerCall = 0 });
        }

        var time = new CpuSearchStatistics();
        using (CpuSearchStatistics.Collect(time))
        {
            BattleCpuPlanningCoordinator.PlanUntilReady(
                state, QuietRng(), catalog,
                new CpuPlanningSession(
                    CpuSearchLimits.Default with { MaxMillisecondsPerCall = 1 }, timeUpOverride: () => true));
        }

        Assert.Equal(1, budget.Fallbacks(CpuSearchFallbackReason.TurnNodeBudget));
        Assert.Equal(1, budget.TotalFallbacks);
        Assert.Equal(2, budget.GreedyActions);
        Assert.Equal(1, time.Fallbacks(CpuSearchFallbackReason.TimeUp));
        Assert.Equal(1, time.TotalFallbacks);
        Assert.Equal(2, time.GreedyActions);
    }

    [Fact]
    public void Nothing_is_counted_when_no_collector_is_set()
    {
        var catalog = Catalog(new[] { Strike });
        var state = NewBattle(catalog, hand: new[] { "t_strike" }, enemies: new EnemySpec(100));
        var statistics = new CpuSearchStatistics();

        Plan(state, catalog);

        Assert.Null(CpuSearchStatistics.Current);
        Assert.Equal(0, statistics.AllyPlans);
    }
}
