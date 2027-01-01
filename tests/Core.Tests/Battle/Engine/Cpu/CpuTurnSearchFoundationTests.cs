using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using System.Reflection;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// CPU のターン内探索の土台（2026-12-13〜。docs/current-cpu-card-play-policy.md）:
/// 状態を進めて比べること・「使わない」も選べること・知らない物（山札の順番・本番の乱数）を使わないこと・
/// 計算量の上限と貪欲法への切り替え・味方も敵も同じ探索であること。
/// </summary>
public class CpuTurnSearchFoundationTests
{
    private static readonly CardDefinition Strike = Card("t_strike", 1, CardType.Attack, Hit(6));
    private static readonly CardDefinition Guard = Card("t_guard", 1, CardType.Skill, Block(8));
    private static readonly CardDefinition EnemyHit10 = Card("e_hit10", 1, CardType.Attack, Hit(10, EffectScope.All));

    // ------------------------------------------------------------------
    // 状態を進めて比べる
    // ------------------------------------------------------------------

    [Fact]
    public void Blocks_the_announced_attack_where_the_greedy_order_only_attacks()
    {
        // 敵の予告は 10 ダメージ。エナジー 3 で、アタック 3 枚とブロック 1 枚。
        var catalog = Catalog(new[] { Strike, Guard }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_strike", "t_strike", "t_guard" },
            enemies: new EnemySpec(100, "e_hit10"));

        var search = Played(Plan(state, catalog));
        var greedy = Played(PlanGreedy(state, catalog));

        // 貪欲法は安い順・手札の左からなので、アタック 3 枚でエナジーを使い切る。
        Assert.Equal(new[] { "t_strike", "t_strike", "t_strike" }, greedy);
        // 探索は、8 ダメージを防ぐ方が 6 ダメージを与えるより得と数える。
        Assert.Contains("t_guard", search);
        Assert.Equal(2, search.Count(id => id == "t_strike"));
    }

    [Fact]
    public void Takes_the_win_instead_of_blocking()
    {
        // 敵の HP は 12。アタック 2 枚（6 + 6）で倒し切れる。倒せば予告の 10 ダメージも来ない。
        var catalog = Catalog(new[] { Strike, Guard }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_guard", "t_guard", "t_strike", "t_strike" },
            energy: 2,
            enemies: new EnemySpec(12, "e_hit10"));

        var search = Played(Plan(state, catalog));
        var greedy = Played(PlanGreedy(state, catalog));

        Assert.Equal(new[] { "t_guard", "t_guard" }, greedy);
        Assert.Equal(new[] { "t_strike", "t_strike" }, search);
    }

    [Fact]
    public void Leaves_a_card_unused_when_using_it_only_hurts()
    {
        // 0 コストで自分に 6 ダメージを与えるだけのカード。貪欲法は安いので真っ先に使う。探索は使わずに終える。
        var bloodlet = Card("t_bloodlet", 0, CardType.Skill, new CardEffect("selfDamage", EffectScope.Self, null, 6));
        var catalog = Catalog(new[] { Strike, bloodlet });
        var state = NewBattle(catalog, hand: new[] { "t_bloodlet", "t_strike" }, energy: 1);

        var search = Plan(state, catalog);
        var greedy = Played(PlanGreedy(state, catalog));

        Assert.Contains("t_bloodlet", greedy);
        Assert.Equal(new[] { "t_strike" }, Played(search));
        // まだ使えるカードが残っているのに終えた = 「使わない」を選んだ。
        var stop = Assert.Single(search.Stops, s => s.ParticipantId == Hero);
        Assert.Equal(CpuPlanningStopReason.PlanComplete, stop.Reason);
        Assert.True(BattleParticipantAccess.TryGet(search.State, Hero, out var hero));
        Assert.Contains(hero.Hand, card => card.CardDefinitionId == "t_bloodlet");
        Assert.True(hero.IsReady);
    }

    [Fact]
    public void Every_search_decision_is_recorded_with_the_search_reason()
    {
        var catalog = Catalog(new[] { Strike, Guard }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog, hand: new[] { "t_strike", "t_guard" }, enemies: new EnemySpec(100, "e_hit10"));

        var result = Plan(state, catalog);

        Assert.NotEmpty(result.Actions);
        Assert.All(result.Actions, action => Assert.StartsWith("search;", action.DebugReason));
    }

    // ------------------------------------------------------------------
    // 知らない物を使わない
    // ------------------------------------------------------------------

    /// <summary>山札の一番上が大当たり（0 コスト 40 ダメージ）か外れ（3 コスト）かで、引くカードを使う得が大きく変わる場面。</summary>
    private static (DataCatalog Catalog, Func<string[], BattleState> WithDrawPile) DrawGamble()
    {
        var peek = Card("t_peek", 1, CardType.Skill, Draw(1));
        var bomb = Card("t_bomb", 0, CardType.Attack, Hit(40));
        var junk = Card("t_junk", 3, CardType.Attack, Hit(1));
        var catalog = Catalog(new[] { Strike, peek, bomb, junk });
        return (catalog, drawPile => NewBattle(
            catalog, hand: new[] { "t_peek", "t_strike" }, drawPile: drawPile, energy: 1));
    }

    [Fact]
    public void The_plan_is_the_same_for_every_order_of_the_draw_pile()
    {
        var (catalog, withDrawPile) = DrawGamble();
        string[][] orders =
        {
            new[] { "t_bomb", "t_junk", "t_junk", "t_junk" },
            new[] { "t_junk", "t_bomb", "t_junk", "t_junk" },
            new[] { "t_junk", "t_junk", "t_bomb", "t_junk" },
            new[] { "t_junk", "t_junk", "t_junk", "t_bomb" },
        };

        // 同じカード個体を、順番だけ入れ替えて山札にする（個体の ID は中身ごとに固定）。
        var reference = withDrawPile(orders[0]);
        Assert.True(BattleParticipantAccess.TryGet(reference, Hero, out var referenceHero));
        var pile = referenceHero.DrawPile;
        var permutations = new List<ImmutableArray<BattleCardInstance>>
        {
            pile,
            ImmutableArray.Create(pile[1], pile[0], pile[2], pile[3]),
            ImmutableArray.Create(pile[1], pile[2], pile[0], pile[3]),
            ImmutableArray.Create(pile[3], pile[2], pile[1], pile[0]),
        };

        var plans = new List<(string[] Steps, double Value)>();
        var firstActions = new List<string>();
        foreach (var permutation in permutations)
        {
            var state = BattleParticipantAccess.Replace(reference, referenceHero with { DrawPile = permutation });
            var plan = PlanOnce(state, catalog);
            plans.Add((StepIds(plan), plan.Value));
            firstActions.Add(Played(Plan(state, catalog)).First());
        }

        // 一番上が大当たりでも外れでも、計画（使う順）も点も同じ = 順番を知らない。
        Assert.All(plans, plan => Assert.Equal(plans[0].Steps, plan.Steps));
        Assert.All(plans, plan => Assert.Equal(plans[0].Value, plan.Value, precision: 9));
        Assert.All(firstActions, first => Assert.Equal(firstActions[0], first));
    }

    [Fact]
    public void A_cpu_that_knew_the_top_card_would_decide_differently()
    {
        // 上のテストが意味を持つことの確認: 山札の中身（何が入っているか）を変えると、同じ手札でも判断は変わる。
        var (catalog, withDrawPile) = DrawGamble();

        var mostlyBombs = PlanOnce(withDrawPile(new[] { "t_bomb", "t_bomb", "t_bomb", "t_junk" }), catalog);
        var onlyJunk = PlanOnce(withDrawPile(new[] { "t_junk", "t_junk", "t_junk", "t_junk" }), catalog);

        Assert.Equal("t_peek", StepIds(mostlyBombs).First());
        Assert.Equal("t_strike", StepIds(onlyJunk).First());
    }

    [Fact]
    public void A_card_drawn_inside_the_search_is_not_part_of_the_plan_until_it_is_really_drawn()
    {
        var peek = Card("t_peek0", 0, CardType.Skill, Draw(1));
        var bomb = Card("t_bomb", 0, CardType.Attack, Hit(40));
        var catalog = Catalog(new[] { peek, bomb });
        var state = NewBattle(catalog, hand: new[] { "t_peek0" }, drawPile: new[] { "t_bomb" });

        // 計画の中では、引いたカードは「まだ中身を知らないカード」なので使う手に入らない。
        var plan = PlanOnce(state, catalog);
        var step = Assert.Single(plan.Steps);
        Assert.Equal("t_peek0", step.CardDefinitionId);
        Assert.True(step.RevealsHiddenInfo);

        // 本当に引いた後は、見えた手札で計画し直して使う。
        Assert.Equal(new[] { "t_peek0", "t_bomb" }, Played(Plan(state, catalog)));
    }

    [Fact]
    public void The_first_action_is_the_same_whatever_the_real_rng_will_roll()
    {
        // 敵 2 体。ランダムな敵 1 体へ 9 ダメージか、選んだ 1 体へ 6 ダメージか。
        var wildShot = Card("t_wild_shot", 1, CardType.Attack, Hit(9, EffectScope.Random));
        var catalog = Catalog(new[] { Strike, wildShot });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_wild_shot" },
            energy: 1,
            enemies: new[] { new EnemySpec(8), new EnemySpec(40) });

        var firstActions = Enumerable.Range(1, 12)
            .Select(seed => Played(Plan(state, catalog, new SequentialRng((ulong)seed))).First())
            .Distinct()
            .ToArray();

        // 本番の乱数がどちらの敵を選ぶことになっていても、1 手目は同じ。
        Assert.Single(firstActions);
    }

    [Fact]
    public void The_search_entry_points_have_no_way_to_receive_the_real_rng()
    {
        var entryPoints = typeof(CpuTurnSearch)
            .GetMethods(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static)
            .Where(method => method.Name is "PlanAlly" or "PlanEnemy" or "HeuristicChoice")
            .ToArray();

        Assert.Equal(3, entryPoints.Length);
        Assert.All(entryPoints, method =>
            Assert.DoesNotContain(method.GetParameters(), parameter =>
                typeof(IRng).IsAssignableFrom(parameter.ParameterType)));
    }

    [Fact]
    public void Greedy_prefix_keeps_the_same_budget_and_random_target_samples()
    {
        var shot = Card("t_scatter", 1, CardType.Attack, Hit(9, EffectScope.Random));
        var catalog = Catalog(new[] { Strike, shot }, new[] { EnemyHit10 });
        var state = NewBattle(catalog, hand: new[] { "t_strike", "t_strike", "t_scatter" },
            energy: 3, enemies: new[] { new EnemySpec(20, "e_hit10"), new EnemySpec(40) });

        var plan = PlanOnce(state, catalog);
        // 同じ手順を貪欲法と本探索で読んでも、ノードを割り引かず、解決時の抽選は再標本化する。
        Assert.Equal(38, plan.NodesUsed);
        Assert.Equal(12, plan.ReplayNodes);
        Assert.Equal(4, plan.SampleCount);
        Assert.Equal(new[] { "t_strike", "t_strike", "t_scatter" }, plan.Steps.Select(s => s.CardDefinitionId));
        Assert.Equal(new int?[] { 0, 0, null }, plan.Steps.Select(s => s.TargetEnemyIndex));
    }

    [Fact]
    public void A_random_target_is_scored_by_its_average_over_several_samples()
    {
        // ランダムな対象は、ターン終了の攻撃の解決で決まる。探索は 1 回の当たり外れで決めず、標本の平均で比べる。
        var wildShot = Card("t_wild_shot", 1, CardType.Attack, Hit(9, EffectScope.Random));
        var catalog = Catalog(new[] { Strike, wildShot });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_wild_shot" },
            energy: 1,
            enemies: new[] { new EnemySpec(8), new EnemySpec(40) });

        var plan = PlanOnce(state, catalog);
        var withoutRandom = PlanOnce(
            NewBattle(catalog, hand: new[] { "t_strike" }, energy: 1, enemies: new EnemySpec(40)), catalog);

        Assert.Equal(CpuSearchLimits.Default.RandomSampleCount, plan.SampleCount);
        Assert.Equal(1, withoutRandom.SampleCount);
    }

    [Fact]
    public void A_step_that_rolls_dice_when_used_is_marked_so_the_cpu_replans_after_seeing_the_result()
    {
        // 使った時に手札をランダムに 1 枚捨てるカード。捨てられる候補が 3 枚あるので、結果は使うまで分からない。
        var toss = Card("t_toss", 0, CardType.Skill, Block(5),
            new CardEffect("discard", EffectScope.Self, null, 1, Select: "random"));
        var heavy = Card("t_heavy", 3, CardType.Attack, Hit(1));
        var catalog = Catalog(new[] { toss, heavy }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_toss", "t_heavy", "t_heavy", "t_heavy" },
            energy: 0,
            enemies: new EnemySpec(100, "e_hit10"));

        var plan = PlanOnce(state, catalog);

        var step = Assert.Single(plan.Steps);
        Assert.Equal("t_toss", step.CardDefinitionId);
        Assert.True(step.RevealsHiddenInfo);
    }

    [Fact]
    public void Uses_the_card_it_wants_before_a_random_discard_can_take_it()
    {
        // エナジー 1。0 コストの「ブロック 5 + 手札をランダムに 1 枚捨てる」を先に使うと、使いたい 9 ダメージを捨てるかもしれない。
        // 貪欲法は安い順なので先に使う。探索は、使いたいカードを先に使ってから捨てる。
        var toss = Card("t_toss", 0, CardType.Skill, Block(5),
            new CardEffect("discard", EffectScope.Self, null, 1, Select: "random"));
        var big = Card("t_big", 1, CardType.Attack, Hit(9));
        var catalog = Catalog(new[] { Strike, toss, big }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_toss", "t_big", "t_strike" },
            energy: 1,
            enemies: new EnemySpec(100, "e_hit10"));

        var search = Played(Plan(state, catalog));
        var greedy = Played(PlanGreedy(state, catalog));

        Assert.Equal("t_toss", greedy.First());
        Assert.Equal(new[] { "t_big", "t_toss" }, search);
    }

    [Fact]
    public void The_same_visible_state_always_gives_the_same_plan()
    {
        var catalog = Catalog(new[] { Strike, Guard }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_strike", "t_guard", "t_guard" },
            enemies: new EnemySpec(100, "e_hit10"));

        var first = PlanOnce(state, catalog);
        var second = PlanOnce(state, catalog);

        Assert.Equal(StepIds(first), StepIds(second));
        Assert.Equal(first.Value, second.Value, precision: 12);
        Assert.Equal(first.NodesUsed, second.NodesUsed);
    }

    // ------------------------------------------------------------------
    // 計算量の上限と、貪欲法への切り替え
    // ------------------------------------------------------------------

    [Fact]
    public void A_spent_node_budget_falls_back_to_the_greedy_order()
    {
        var catalog = Catalog(new[] { Strike, Guard }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_strike", "t_strike", "t_guard" },
            enemies: new EnemySpec(100, "e_hit10"));
        var tiny = CpuSearchLimits.Default with { MaxNodesPerTurn = 2, MaxMillisecondsPerCall = 0 };

        var result = BattleCpuPlanningCoordinator.PlanUntilReady(state, QuietRng(), catalog, tiny);

        Assert.Equal(new[] { "t_strike", "t_strike", "t_strike" }, Played(result));
        Assert.All(result.Actions, action => Assert.DoesNotContain("search", action.DebugReason));
        Assert.True(BattleParticipantAccess.TryGet(result.State, Hero, out var hero));
        Assert.True(hero.IsReady);
    }

    [Fact]
    public void Running_out_of_time_falls_back_to_the_greedy_order()
    {
        var catalog = Catalog(new[] { Strike, Guard }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_strike", "t_strike", "t_guard" },
            enemies: new EnemySpec(100, "e_hit10"));
        var session = new CpuPlanningSession(
            CpuSearchLimits.Default with { MaxMillisecondsPerCall = 1 }, timeUpOverride: () => true);

        var result = BattleCpuPlanningCoordinator.PlanUntilReady(state, QuietRng(), catalog, session);

        Assert.Equal(new[] { "t_strike", "t_strike", "t_strike" }, Played(result));
        Assert.All(result.Actions, action => Assert.DoesNotContain("search", action.DebugReason));
    }

    /// <summary>同じ個体 ID のカード 2 枚（起きてはいけない状態）。1 枚目はエナジーが足りず、2 枚目は使える。</summary>
    private static ImmutableArray<BattleCardInstance> TwoCardsSharingAnId(string unplayableId, string playableId) =>
        ImmutableArray.Create(
            new BattleCardInstance("dup", unplayableId, false, null),
            new BattleCardInstance("dup", playableId, false, null));

    /// <summary>本番と同じく、探索の失敗を握りつぶして貪欲法へ切り替える設定（時間の歯止めだけ外す）。</summary>
    private static readonly CpuSearchLimits Production = CpuSearchLimits.Default with { MaxMillisecondsPerCall = 0 };

    /// <summary>
    /// 探索が選んだ手を本番のエンジンが断る場面（味方）: 探索は 2 枚目（使える方）を選ぶが、
    /// 本番は個体 ID で手札を探すので、1 枚目（エナジーが足りない方）を使おうとして断られる。
    /// </summary>
    private static (BattleState State, DataCatalog Catalog) AllyStepTheEngineRejects()
    {
        var clumsy = Card("t_clumsy", 3, CardType.Attack, Hit(1));
        var catalog = Catalog(new[] { Strike, clumsy }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog, hand: new[] { "t_clumsy", "t_strike" }, energy: 1, enemies: new EnemySpec(100, "e_hit10"));
        Assert.True(BattleParticipantAccess.TryGet(state, Hero, out var hero));
        state = BattleParticipantAccess.Replace(
            state, hero with { Hand = TwoCardsSharingAnId("t_clumsy", "t_strike") });
        return (state, catalog);
    }

    /// <summary>敵も同じ場面: 引いた 2 枚が同じ個体 ID で、1 枚目（2 コスト）はエナジー 1 では使えない。</summary>
    private static (BattleState State, DataCatalog Catalog) EnemyStepTheEngineRejects()
    {
        var heavy = Card("e_heavy", 2, CardType.Attack, Hit(30, EffectScope.All));
        var slam = Card("e_slam", 1, CardType.Attack, Hit(9, EffectScope.All));
        var catalog = Catalog(new[] { Strike }, new[] { heavy, slam });
        var state = NewBattle(catalog, hand: new[] { "t_strike" }, enemies: new EnemySpec(100, "e_slam"));
        var enemy = state.EnemyParticipants[0] with
        {
            Hand = ImmutableArray<BattleCardInstance>.Empty,
            DiscardPile = ImmutableArray<BattleCardInstance>.Empty,
            DrawPile = TwoCardsSharingAnId("e_heavy", "e_slam"),
            EnergyPerTurn = 1,
            DrawPerTurn = 2,
        };
        return (state with { EnemyParticipants = state.EnemyParticipants.SetItem(0, enemy) }, catalog);
    }

    /// <summary>
    /// 探索の中から時計を見た時だけ例外を出す時計（探索の中の想定外の例外の代わり）。探索の外から見た時は「時間切れではない」と答える。
    /// </summary>
    private static bool ClockThatBreaksInsideTheSearch()
    {
        // 探索のクラス（と、その中のラムダ用のクラス）の中から呼ばれたかを、呼び出しの積み重ねで見る。
        string search = typeof(CpuTurnSearch).FullName!;
        bool insideSearch = new System.Diagnostics.StackTrace().GetFrames().Any(frame =>
            frame.GetMethod()?.DeclaringType?.FullName is { } type
            && (type == search || type.StartsWith(search + "+", StringComparison.Ordinal)));
        return insideSearch ? throw new InvalidOperationException("boom") : false;
    }

    [Fact]
    public void A_step_the_engine_rejects_falls_back_to_the_greedy_order_instead_of_stopping_the_battle()
    {
        var (state, catalog) = AllyStepTheEngineRejects();
        var production = Production;
        Assert.False(production.ThrowOnSearchError);

        // この場面が本当に「断られる」場面であること（握りつぶさない設定なら、そのまま投げる）。
        Assert.Throws<InvalidOperationException>(() => BattleCpuPlanningCoordinator.PlanUntilReady(
            state, QuietRng(), catalog, production with { ThrowOnSearchError = true }));

        var statistics = new CpuSearchStatistics();
        BattleCpuPlanningResult result;
        using (CpuSearchStatistics.Collect(statistics))
            result = BattleCpuPlanningCoordinator.PlanUntilReady(state, QuietRng(), catalog, production);

        // 戦闘は止まらず、貪欲法が使える方を使う。
        Assert.Equal(new[] { "t_strike" }, Played(result));
        Assert.Equal(1, statistics.Fallbacks(CpuSearchFallbackReason.StepRejected));
        Assert.True(BattleParticipantAccess.TryGet(result.State, Hero, out var after));
        Assert.True(after.IsReady);
    }

    [Fact]
    public void An_enemy_step_the_engine_rejects_falls_back_to_the_greedy_order_instead_of_stopping_the_battle()
    {
        var (state, catalog) = EnemyStepTheEngineRejects();
        var production = Production;

        Assert.Throws<InvalidOperationException>(() => EnemyCardPlanner.StartTurnAndPlan(
            state, QuietRng(), catalog, production with { ThrowOnSearchError = true }));

        var statistics = new CpuSearchStatistics();
        BattleState planned;
        using (CpuSearchStatistics.Collect(statistics))
            planned = EnemyCardPlanner.StartTurnAndPlan(state, QuietRng(), catalog, production).State;

        var attacks = planned.Enemies[0].PlannedEffects
            .Where(effect => effect.Effect.Action == "attack")
            .Select(effect => effect.Effect.Amount)
            .ToArray();
        Assert.Equal(new[] { 9 }, attacks);
        Assert.Equal(1, statistics.Fallbacks(CpuSearchFallbackReason.StepRejected));
    }

    [Fact]
    public void A_failure_inside_the_search_falls_back_to_the_greedy_order_instead_of_stopping_the_battle()
    {
        var catalog = Catalog(new[] { Strike, Guard }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_strike", "t_strike", "t_guard" },
            enemies: new EnemySpec(100, "e_hit10"));

        // この場面が本当に「探索の中で例外が出る」場面であること（握りつぶさない設定なら、そのまま投げる）。
        var thrown = Assert.Throws<InvalidOperationException>(() => BattleCpuPlanningCoordinator.PlanUntilReady(
            state, QuietRng(), catalog,
            new CpuPlanningSession(Production with { ThrowOnSearchError = true }, ClockThatBreaksInsideTheSearch)));
        Assert.Equal("boom", thrown.Message);

        var statistics = new CpuSearchStatistics();
        BattleCpuPlanningResult result;
        using (CpuSearchStatistics.Collect(statistics))
            result = BattleCpuPlanningCoordinator.PlanUntilReady(
                state, QuietRng(), catalog, new CpuPlanningSession(Production, ClockThatBreaksInsideTheSearch));

        // 戦闘は止まらず、貪欲法の順（安い順・手札の左から）で使い切る。
        Assert.Equal(new[] { "t_strike", "t_strike", "t_strike" }, Played(result));
        Assert.All(result.Actions, action => Assert.DoesNotContain("search", action.DebugReason));
        Assert.Equal(1, statistics.Fallbacks(CpuSearchFallbackReason.SearchError));
    }

    [Fact]
    public void A_failure_inside_an_enemy_search_falls_back_to_the_greedy_order_instead_of_stopping_the_battle()
    {
        var poke = Card("e_poke", 1, CardType.Attack, Hit(2, EffectScope.All));
        var slam = Card("e_slam", 1, CardType.Attack, Hit(9, EffectScope.All));
        var catalog = Catalog(new[] { Strike }, new[] { poke, slam });
        var state = NewBattle(catalog, hand: new[] { "t_strike" }, enemies: new EnemySpec(100, "e_poke"));
        var enemy = state.EnemyParticipants[0] with
        {
            Hand = ImmutableArray<BattleCardInstance>.Empty,
            DiscardPile = ImmutableArray<BattleCardInstance>.Empty,
            DrawPile = ImmutableArray.Create(
                new BattleCardInstance("e1", "e_poke", false, null),
                new BattleCardInstance("e2", "e_slam", false, null)),
            EnergyPerTurn = 1,
            DrawPerTurn = 2,
        };
        state = state with { EnemyParticipants = state.EnemyParticipants.SetItem(0, enemy) };

        int[] PlannedAttacks(BattleState planned) => planned.Enemies[0].PlannedEffects
            .Where(effect => effect.Effect.Action == "attack")
            .Select(effect => effect.Effect.Amount)
            .ToArray();

        // 探索が動けば、エナジー 1 で強い方（9）を選ぶ。
        Assert.Equal(new[] { 9 }, PlannedAttacks(EnemyCardPlanner.StartTurnAndPlan(
            state, QuietRng(), catalog, Production).State));
        Assert.Throws<InvalidOperationException>(() => EnemyCardPlanner.StartTurnAndPlan(
            state, QuietRng(), catalog,
            new CpuPlanningSession(Production with { ThrowOnSearchError = true }, ClockThatBreaksInsideTheSearch)));

        var statistics = new CpuSearchStatistics();
        BattleState planned;
        using (CpuSearchStatistics.Collect(statistics))
            planned = EnemyCardPlanner.StartTurnAndPlan(
                state, QuietRng(), catalog, new CpuPlanningSession(Production, ClockThatBreaksInsideTheSearch)).State;

        // 探索が失敗したら、貪欲法の順（手札の左から）で 1 枚目（2）を使う。
        Assert.Equal(new[] { 2 }, PlannedAttacks(planned));
        Assert.Equal(1, statistics.Fallbacks(CpuSearchFallbackReason.SearchError));
    }

    // ------------------------------------------------------------------
    // 探索の失敗を外へ知らせる（本番は握りつぶして続けるので、知らせないと気づけない）
    // ------------------------------------------------------------------

    [Fact]
    public void A_step_the_engine_rejects_is_reported_to_whoever_listens()
    {
        var (state, catalog) = AllyStepTheEngineRejects();
        var heard = new List<CpuSearchFallback>();

        using (CpuSearchDiagnostics.Listen(heard.Add))
            BattleCpuPlanningCoordinator.PlanUntilReady(state, QuietRng(), catalog, Production);

        var fallback = Assert.Single(heard);
        Assert.Equal(CpuSearchFallbackReason.StepRejected, fallback.Reason);
        Assert.Equal(Hero, fallback.ActorId);
        Assert.False(fallback.IsEnemy);
        Assert.True(fallback.IsBug);
        Assert.IsType<InvalidOperationException>(fallback.Exception);
    }

    [Fact]
    public void An_enemy_step_the_engine_rejects_is_reported_to_whoever_listens()
    {
        var (state, catalog) = EnemyStepTheEngineRejects();
        var heard = new List<CpuSearchFallback>();

        using (CpuSearchDiagnostics.Listen(heard.Add))
            EnemyCardPlanner.StartTurnAndPlan(state, QuietRng(), catalog, Production);

        var fallback = Assert.Single(heard);
        Assert.Equal(CpuSearchFallbackReason.StepRejected, fallback.Reason);
        Assert.Equal(state.Enemies[0].InstanceId, fallback.ActorId);
        Assert.True(fallback.IsEnemy);
        Assert.True(fallback.IsBug);
        Assert.IsType<InvalidOperationException>(fallback.Exception);
    }

    [Fact]
    public void A_failure_inside_the_search_is_reported_with_its_exception()
    {
        var catalog = Catalog(new[] { Strike, Guard }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_strike", "t_strike", "t_guard" },
            enemies: new EnemySpec(100, "e_hit10"));
        var heard = new List<CpuSearchFallback>();

        using (CpuSearchDiagnostics.Listen(heard.Add))
        {
            BattleCpuPlanningCoordinator.PlanUntilReady(
                state, QuietRng(), catalog, new CpuPlanningSession(Production, ClockThatBreaksInsideTheSearch));
            EnemyCardPlanner.StartTurnAndPlan(
                state, QuietRng(), catalog, new CpuPlanningSession(Production, ClockThatBreaksInsideTheSearch));
        }

        Assert.Equal(2, heard.Count);
        Assert.All(heard, fallback =>
        {
            Assert.Equal(CpuSearchFallbackReason.SearchError, fallback.Reason);
            Assert.True(fallback.IsBug);
            Assert.Equal("boom", fallback.Exception?.Message);
        });
        Assert.Equal(Hero, heard[0].ActorId);
        Assert.False(heard[0].IsEnemy);
        Assert.Equal(state.Enemies[0].InstanceId, heard[1].ActorId);
        Assert.True(heard[1].IsEnemy);
    }

    [Fact]
    public void Running_out_of_time_is_reported_as_not_a_bug()
    {
        var catalog = Catalog(new[] { Strike, Guard }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_strike", "t_strike", "t_guard" },
            enemies: new EnemySpec(100, "e_hit10"));
        var heard = new List<CpuSearchFallback>();

        using (CpuSearchDiagnostics.Listen(heard.Add))
        {
            BattleCpuPlanningCoordinator.PlanUntilReady(
                state, QuietRng(), catalog, new CpuPlanningSession(Production, timeUpOverride: () => true));
            EnemyCardPlanner.StartTurnAndPlan(
                state, QuietRng(), catalog, new CpuPlanningSession(Production, timeUpOverride: () => true));
        }

        Assert.Equal(2, heard.Count);
        Assert.All(heard, fallback =>
        {
            Assert.Equal(CpuSearchFallbackReason.TimeUp, fallback.Reason);
            Assert.False(fallback.IsBug);
            Assert.Null(fallback.Exception);
        });
        Assert.False(heard[0].IsEnemy);
        Assert.True(heard[1].IsEnemy);
    }

    [Fact]
    public void A_search_that_works_and_a_fallback_by_the_node_cap_report_nothing()
    {
        var catalog = Catalog(new[] { Strike, Guard }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_strike", "t_strike", "t_guard" },
            enemies: new EnemySpec(100, "e_hit10"));
        var heard = new List<CpuSearchFallback>();
        var statistics = new CpuSearchStatistics();

        using (CpuSearchDiagnostics.Listen(heard.Add))
        using (CpuSearchStatistics.Collect(statistics))
        {
            BattleCpuPlanningCoordinator.PlanUntilReady(state, QuietRng(), catalog, Production);
            EnemyCardPlanner.StartTurnAndPlan(state, QuietRng(), catalog, Production);
            // 数の上限で切り替えるのは決めたとおりの動きなので、知らせない。
            BattleCpuPlanningCoordinator.PlanUntilReady(
                state, QuietRng(), catalog, Production with { MaxNodesPerTurn = 2 });
        }

        Assert.Equal(1, statistics.Fallbacks(CpuSearchFallbackReason.TurnNodeBudget));
        Assert.Empty(heard);
    }

    [Fact]
    public void A_listener_that_throws_does_not_stop_the_battle()
    {
        var (state, catalog) = AllyStepTheEngineRejects();

        BattleCpuPlanningResult result;
        using (CpuSearchDiagnostics.Listen(_ => throw new InvalidOperationException("listener")))
            result = BattleCpuPlanningCoordinator.PlanUntilReady(state, QuietRng(), catalog, Production);

        Assert.Equal(new[] { "t_strike" }, Played(result));
    }

    [Fact]
    public void The_sink_of_the_whole_process_hears_a_failure_when_nobody_listens_in_scope()
    {
        var (state, catalog) = AllyStepTheEngineRejects();
        // ほかのテスト（別のスレッド）の知らせが混ざることがあるので、同時に足せる入れ物で受けて、自分の分を探す。
        var heard = new System.Collections.Concurrent.ConcurrentQueue<CpuSearchFallback>();
        var previous = CpuSearchDiagnostics.FallbackSink;
        CpuSearchDiagnostics.FallbackSink = heard.Enqueue;
        try
        {
            BattleCpuPlanningCoordinator.PlanUntilReady(state, QuietRng(), catalog, Production);
        }
        finally
        {
            CpuSearchDiagnostics.FallbackSink = previous;
        }

        Assert.Contains(heard, fallback =>
            fallback.Reason == CpuSearchFallbackReason.StepRejected && fallback.ActorId == Hero && !fallback.IsEnemy);
    }

    [Fact]
    public void One_plan_never_makes_more_nodes_than_its_cap()
    {
        // 手札 10 枚（全部違うカード）。読み切れない広さでも、決めた数で止まる。
        var cards = Enumerable.Range(0, 10)
            .Select(index => Card($"t_card_{index}", index % 3, CardType.Attack, Hit(3 + index)))
            .ToArray();
        var catalog = Catalog(cards, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: cards.Select(card => card.Id).ToArray(),
            energy: 6,
            enemies: new EnemySpec(500, "e_hit10"));
        var limits = CpuSearchLimits.Default with { MaxMillisecondsPerCall = 0, ThrowOnSearchError = true };

        var plan = CpuTurnSearch.PlanAlly(state, Hero, catalog, limits, nodeBudget: int.MaxValue);

        // 標本の読み直し（ランダムな効果がある時だけ）を除き、上限を超えない。ここにはランダムな効果は無い。
        Assert.InRange(plan.NodesUsed, 1, limits.MaxNodesPerPlan);
        Assert.NotEmpty(plan.Steps);
        Assert.False(plan.Incomplete);
    }

    [Fact]
    public void A_whole_turn_never_makes_more_nodes_than_the_per_turn_cap()
    {
        var cards = Enumerable.Range(0, 10)
            .Select(index => Card($"t_card_{index}", index % 3, CardType.Attack, Hit(3 + index)))
            .ToArray();
        var catalog = Catalog(cards, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: cards.Select(card => card.Id).ToArray(),
            energy: 6,
            enemies: new EnemySpec(500, "e_hit10"));
        var limits = CpuSearchLimits.Default with
        {
            MaxNodesPerPlan = 60, MaxNodesPerTurn = 150, MaxMillisecondsPerCall = 0, ThrowOnSearchError = true,
        };

        var result = BattleCpuPlanningCoordinator.PlanUntilReady(state, QuietRng(), catalog, limits);

        Assert.True(BattleParticipantAccess.TryGet(result.State, Hero, out var hero));
        Assert.True(hero.IsReady);
        // 1 回の計画が上限の手前で始まって少しはみ出すことはあるが、次の計画は始めない。
        Assert.InRange(hero.CpuSearchNodesThisTurn, 1, limits.MaxNodesPerTurn + limits.MaxNodesPerPlan);
        Assert.NotEmpty(result.Actions);
    }

    // ------------------------------------------------------------------
    // 味方も敵も同じ探索
    // ------------------------------------------------------------------

    [Fact]
    public void Ink_porter_attacks_into_Yunos_armed_contingencies_and_they_fire_only_in_battle()
    {
        // 1 ターン目は防御だけ。横撃ちと迎撃伏策を仕込んだまま、2 ターン目の敵の計画を迎える。
        const string shot = "tactician_basic_flank_shot", guard = "tactician_basic_counterplan";
        var catalog = BattlePartyStartTests.Catalog;
        var run = EnemyCardPlannerTests.MakeRun(shot, guard) with { CharacterId = "tactician_yuno" };
        var drawOrder = new Dictionary<string, IReadOnlyList<string>>
        {
            ["ink_porter"] = ["enemy_common_heavy_defend", "enemy_common_heavy_defend",
                "enemy_common_attack", "enemy_common_defend"],
        };
        var options = new BattleStartOptions(KeepDeckOrder: true, EnemyDrawOrder: drawOrder);
        var rng = new SequentialRng(7UL);
        using var limits = CpuSearchLimits.Use(Production with { ThrowOnSearchError = true });
        var (state, _) = BattleEngine.Start(run, "enc_e_quill", rng, catalog, out _, options);
        state = BattleEngine.PlayCard(state, 0, null, null, rng, catalog).Item1;
        state = BattleEngine.PlayCard(state, 0, null, null, rng, catalog).Item1;

        var (planned, _) = BattleEngine.EndTurn(state, rng, catalog);
        Assert.Equal(2, planned.Turn);
        Assert.Equal(2, planned.Participants[0].ArmedContingencies.Length);
        Assert.Contains(planned.Enemies[0].PlannedEffects, p => p.Effect.Action == "attack");

        var (after, events) = BattleEngine.EndTurn(planned, rng, catalog);
        Assert.Equal(new[] { shot, guard }, events.Where(e => e.Kind == BattleEventKind.ContingencyTriggered)
            .Select(e => e.CardId));
        Assert.Empty(after.Participants[0].ArmedContingencies);
        Assert.True(after.Enemies[0].CurrentHp < planned.Enemies[0].CurrentHp);
    }

    [Fact]
    public void Only_the_ally_search_sees_a_guests_lethal_contingency()
    {
        var catalog = GameCatalog(EnemyHit10);
        var state = NewBattle(catalog, hand: [], enemies: new EnemySpec(5, EnemyHit10.Id));
        var guest = BattleFixtures.Hero(slotIndex: 1) with { InstanceId = "guest", OwnerPlayerSlot = 1 };
        var owner = state.Participants[0] with
        {
            ParticipantId = "player:1", ActorInstanceId = guest.InstanceId, OwnerPlayerSlot = 1,
            ExhaustPile = [new BattleCardInstance("shot", "tactician_basic_flank_shot", false, null)],
        };
        BattleState WithGuest(BattleState s, bool armed) =>
            BattleParticipantAccess.Add(s with { Allies = s.Allies.Add(guest) }, armed ? owner with
            {
                ArmedContingencies = [new("shot", guest.InstanceId,
                    new ContingencyTriggerDefinition(ContingencyTriggerTiming.BeforeEnemyAttack), 1)],
            } : owner);

        // 敵が予約する直前。除外にある同じ札の発動待ちの有無だけを変える。
        var before = Assert.Single(state.EnemyPlanningActions).StateBefore!;
        var limits = Production with { ThrowOnSearchError = true };
        CpuTurnPlan EnemyPlan(bool armed) => CpuTurnSearch.PlanEnemy(
            WithGuest(before, armed), before.Enemies[0].InstanceId, catalog.Enemies[EnemyId],
            catalog, limits, int.MaxValue);
        var plain = EnemyPlan(false);
        var hidden = EnemyPlan(true);
        Assert.Equal(new[] { EnemyHit10.Id }, StepIds(hidden));
        Assert.Equal(plain.Value, hidden.Value);
        Assert.Equal(plain.StopValue, hidden.StopValue);

        // 同じ攻撃予告を見た味方は、何もせずに終えても横撃ちで勝てると読む。
        // 敵と同じ定義のサモンも、今の陣営に従う。
        var summon = BattleFixtures.SummonActor("summon", EnemyId, slotIndex: 2) with
        {
            OwnerPlayerSlot = 0, OwnerActorInstanceId = state.Allies[0].InstanceId,
        };
        state = BattleCpuPlanningCoordinator.EnsureParticipants(
            state with { Allies = state.Allies.Add(summon) }, QuietRng(), catalog);
        Assert.Contains(state.Participants, p => p.ActorInstanceId == summon.InstanceId);
        foreach (var ally in state.Participants)
        {
            double Stop(bool armed) => CpuTurnSearch.PlanAlly(
                WithGuest(state, armed), ally.ParticipantId, catalog, limits, int.MaxValue).StopValue;
            Assert.True(Stop(true) > Stop(false));
        }
    }

    [Fact]
    public void An_enemy_with_more_cards_than_energy_plans_with_the_same_search()
    {
        // 敵は 3 枚引いてエナジー 2。手札の左から 2 枚（弱い攻撃と、意味の無いブロック）ではなく、強い攻撃を選ぶ。
        var poke = Card("e_poke", 1, CardType.Attack, Hit(2, EffectScope.All));
        var wall = Card("e_wall", 1, CardType.Skill, Block(1));
        var slam = Card("e_slam", 1, CardType.Attack, Hit(9, EffectScope.All));
        var catalog = Catalog(new[] { Strike }, new[] { poke, wall, slam });
        var enemy = new EnemySpec(100, "e_poke", "e_wall", "e_slam") { Energy = 2 };

        var searched = NewBattle(catalog, hand: new[] { "t_strike" }, enemies: enemy);
        BattleState greedy;
        using (CpuSearchLimits.Use(CpuSearchLimits.GreedyOnly))
            greedy = NewBattle(catalog, hand: new[] { "t_strike" }, enemies: enemy);

        static int[] Attacks(BattleState state) => state.Enemies[0].PlannedEffects
            .Where(planned => planned.Effect.Action == "attack")
            .Select(planned => planned.Effect.Amount)
            .OrderBy(amount => amount)
            .ToArray();

        Assert.Equal(new[] { 2 }, Attacks(greedy));
        Assert.Equal(new[] { 2, 9 }, Attacks(searched));
    }

    [Fact]
    public void A_summoned_unit_plans_with_the_same_search()
    {
        // 召喚ユニット（エナジー 1・手札は弱い攻撃とブロック）。敵は全体へ 10 ダメージを予告している。
        // 貪欲法は手札の左（攻撃）を使う。探索は、先読みした後の味方の HP で比べて、ブロックを使う。
        var poke = Card("u_poke", 1, CardType.Attack, Hit(2));
        var wall = Card("u_wall", 1, CardType.Skill, Block(8));
        var unit = new UnitDefinition(
            "search_unit", "search_unit", "search_unit", 30,
            InitialMoveId: "",
            Moves: [],
            Deck: [new UnitDeckEntry(poke.Id), new UnitDeckEntry(wall.Id)],
            InitialEnergy: 1,
            EnergyPerTurn: 1,
            DrawPerTurn: 2,
            HandLimit: 5,
            AiProfileId: UnitAiProfileIds.LowCostCombo);
        var small = Catalog(new[] { Strike, poke, wall }, new[] { EnemyHit10 });
        var catalog = BattleFixtures.MinimalCatalog(
            cards: small.Cards.Values, enemies: small.Enemies.Values, units: new[] { unit });

        var state = NewBattle(catalog, hand: Array.Empty<string>(), enemies: new EnemySpec(100, "e_hit10"));
        var summon = BattleFixtures.SummonActor("search_unit_inst", unit.Id, slotIndex: 1, hp: 30) with
        {
            OwnerPlayerSlot = 0,
            OwnerActorInstanceId = state.Allies[0].InstanceId,
        };
        state = state with { Allies = state.Allies.Add(summon) };
        state = BattleCpuPlanningCoordinator.EnsureParticipants(state, QuietRng(), catalog);
        var unitParticipant = state.Participants.Single(participant =>
            participant.ActorInstanceId == summon.InstanceId);
        state = BattleParticipantAccess.Replace(state, unitParticipant with
        {
            Energy = 1,
            Hand = RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit.Cards(
                "unit", new[] { "u_poke", "u_wall" }),
            DrawPile = ImmutableArray<BattleCardInstance>.Empty,
            DiscardPile = ImmutableArray<BattleCardInstance>.Empty,
        });

        var searched = Plan(state, catalog);
        var greedy = PlanGreedy(state, catalog);

        Assert.Equal(new[] { "u_poke" }, Played(greedy, unitParticipant.ParticipantId));
        Assert.Equal(new[] { "u_wall" }, Played(searched, unitParticipant.ParticipantId));
        Assert.All(
            searched.Actions.Where(action => action.ParticipantId == unitParticipant.ParticipantId),
            action => Assert.Contains("search", action.DebugReason));
    }
}
