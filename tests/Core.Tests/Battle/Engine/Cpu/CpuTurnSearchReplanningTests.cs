using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using Xunit;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// CPU の逐次再計画（2026-12-13〜。docs/current-cpu-card-play-policy.md §6）:
/// ターンの最初に計画し、1 手使うごとに、読みどおりかを確かめる。カードを引いた・ランダムな効果が出た・
/// 読みと違う結果になった・誰かが倒れた／増えた・位相が変わった時は、残りの計画を捨てて、今の状態から計画し直す。
/// 何も起きなければ、最初の計画のまま進める（毎手、作り直さない）。
/// </summary>
public class CpuTurnSearchReplanningTests
{
    private static readonly CardDefinition Strike = Card("t_strike", 1, CardType.Attack, Hit(6));
    private static readonly CardDefinition EnemyHit8 = Card("e_hit8", 1, CardType.Attack, Hit(8, EffectScope.All));

    /// <summary>行動の記録に残る「計画の何手目か」（"step=2/3" なら (2, 3)）。貪欲法で決めた手は (0, 0)。</summary>
    private static (int Step, int Of)[] PlanSteps(BattleCpuPlanningResult result) =>
        result.Actions
            .Where(action => action.ParticipantId == Hero)
            .Select(action =>
            {
                var match = System.Text.RegularExpressions.Regex.Match(action.DebugReason, @"step=(\d+)/(\d+)");
                return match.Success
                    ? (int.Parse(match.Groups[1].Value), int.Parse(match.Groups[2].Value))
                    : (0, 0);
            })
            .ToArray();

    private static long AllyPlans(System.Action act)
    {
        var statistics = new CpuSearchStatistics();
        using (CpuSearchStatistics.Collect(statistics))
            act();
        return statistics.AllyPlans;
    }

    // ------------------------------------------------------------------
    // 何も起きなければ、最初の計画のまま
    // ------------------------------------------------------------------

    [Fact]
    public void Follows_one_plan_to_the_end_when_everything_goes_as_read()
    {
        var catalog = Catalog(new[] { Strike });
        var state = NewBattle(
            catalog, hand: new[] { "t_strike", "t_strike", "t_strike" }, enemies: new EnemySpec(100));

        BattleCpuPlanningResult? result = null;
        long plans = AllyPlans(() => result = Plan(state, catalog));

        Assert.Equal(new[] { (1, 3), (2, 3), (3, 3) }, PlanSteps(result!));
        Assert.Equal(1, plans);
    }

    // ------------------------------------------------------------------
    // 引いたら計画し直す
    // ------------------------------------------------------------------

    private static readonly CardDefinition Peek = Card("t_peek", 0, CardType.Skill, Draw(1));
    private static readonly CardDefinition Wall = Card("t_wall", 1, CardType.Skill, Block(8));
    private static readonly CardDefinition Poke = Card("t_poke", 1, CardType.Attack, Hit(1));

    /// <summary>
    /// エナジー 0。手札は「1 枚引く」（0 コスト）と 6 ダメージ（1 コスト）。0 コストの次の 1 コストは、コンボで 0 になる
    /// = 引いた後に使えるのは、1 コストのカードのどれか 1 枚だけ。敵は 8 ダメージを予告している。
    /// </summary>
    private static BattleState PeekBattle(RoguelikeCardGame.Core.Data.DataCatalog catalog, params string[] drawPile) => NewBattle(
        catalog,
        hand: new[] { "t_peek", "t_strike" },
        drawPile: drawPile,
        energy: 0,
        enemies: new EnemySpec(100, "e_hit8"));

    [Fact]
    public void Replans_after_a_draw_and_switches_to_the_card_it_drew_when_that_is_better()
    {
        // 引いたのがブロック 8（8 ダメージを全部防ぐ）なら、予定していた 6 ダメージをやめて、そちらを使う。
        var catalog = Catalog(new[] { Strike, Peek, Wall, Poke }, new[] { EnemyHit8 });
        var state = PeekBattle(catalog, "t_wall", "t_poke", "t_poke");

        var result = Plan(state, catalog);

        Assert.Equal(new[] { "t_peek", "t_wall" }, Played(result));
        // 引いた後の 1 手は、作り直した計画の 1 手目。
        Assert.Equal(1, PlanSteps(result)[1].Step);
    }

    [Fact]
    public void Replans_after_a_draw_and_keeps_its_first_idea_when_the_drawn_card_is_worse()
    {
        // 同じ山札でも、引いたのが 1 ダメージなら、予定どおり 6 ダメージを使う（引く前の計画は、どちらが来るかを知らない）。
        var catalog = Catalog(new[] { Strike, Peek, Wall, Poke }, new[] { EnemyHit8 });
        var state = PeekBattle(catalog, "t_poke", "t_wall", "t_poke");

        var result = Plan(state, catalog);

        Assert.Equal(new[] { "t_peek", "t_strike" }, Played(result));
        Assert.Equal(1, PlanSteps(result)[1].Step);
    }

    [Fact]
    public void Plans_once_more_for_every_draw()
    {
        // 「1 枚引く」を 2 回使えば、最初の計画 + 引くたびに 1 回 = 3 回以上計画する。引かなければ 1 回。
        var peekTwice = Card("t_peek_b", 0, CardType.Skill, Draw(1));
        var catalog = Catalog(new[] { Strike, Peek, peekTwice, Poke });
        var drawing = NewBattle(
            catalog,
            hand: new[] { "t_peek", "t_peek_b", "t_strike" },
            drawPile: new[] { "t_poke", "t_poke", "t_poke" },
            enemies: new EnemySpec(100));
        var plain = NewBattle(
            catalog, hand: new[] { "t_strike", "t_strike", "t_strike" }, enemies: new EnemySpec(100));

        Assert.True(AllyPlans(() => Plan(drawing, catalog)) >= 3);
        Assert.Equal(1, AllyPlans(() => Plan(plain, catalog)));
    }

    // ------------------------------------------------------------------
    // 位相が変わったら・場が変わったら計画し直す
    // ------------------------------------------------------------------

    [Fact]
    public void Replans_when_its_own_phase_changes()
    {
        // 動になるカードを使った後は、残りの手を今の状態から読み直す（計画の 1 手目に戻る）。
        var motion = Card(
            "t_motion", 0, CardType.Attack, Hit(1),
            new CardEffect("setPhase", EffectScope.Self, null, 0, Name: "motion"));
        var catalog = Catalog(new[] { Strike, motion });
        var state = NewBattle(
            catalog, hand: new[] { "t_motion", "t_strike", "t_strike" }, enemies: new EnemySpec(100));

        var result = Plan(state, catalog);
        var played = Played(result);
        var steps = PlanSteps(result);

        int motionAt = System.Array.IndexOf(played, "t_motion");
        Assert.True(motionAt >= 0 && motionAt < played.Length - 1, "動になるカードの後にも手が続くこと");
        Assert.Equal(1, steps[motionAt + 1].Step);
    }

    [Fact]
    public void Replans_when_an_ally_joins_the_field()
    {
        // 召喚で味方が増えたら（場が変わったら）、残りの手を読み直す。
        var call = Card(
            "t_call", 0, CardType.Skill,
            new CardEffect("summon", EffectScope.Self, null, 0, UnitId: "minion"));
        var catalog = Catalog(new[] { Strike, call });
        var state = NewBattle(
            catalog, hand: new[] { "t_call", "t_strike", "t_strike" }, enemies: new EnemySpec(100));

        var result = Plan(state, catalog);
        var played = Played(result);
        var steps = PlanSteps(result);

        int callAt = System.Array.IndexOf(played, "t_call");
        Assert.True(callAt >= 0 && callAt < played.Length - 1, "召喚の後にも手が続くこと");
        Assert.Contains(result.State.Allies, ally => ally.DefinitionId == "minion");
        Assert.Equal(1, steps[callAt + 1].Step);
    }

    // ------------------------------------------------------------------
    // 読みと違う結果になったら計画し直す（判定そのもの）
    // ------------------------------------------------------------------

    private static CpuPlannedStep StepPredicting(BattleState predicted, bool revealsHiddenInfo = false) => new(
        CpuPlannedStepKind.Card, "card", "t_strike", 0, 0, null,
        ImmutableArray<ImmutableArray<string>>.Empty,
        CpuStateFingerprint.Compute(predicted),
        revealsHiddenInfo);

    [Fact]
    public void The_replan_check_passes_a_result_that_matches_the_prediction()
    {
        var catalog = Catalog(new[] { Strike });
        var before = NewBattle(catalog, hand: new[] { "t_strike", "t_strike" }, enemies: new EnemySpec(100));
        var after = BattleEngine.PlayCard(before, Hero, 0, 0, 0, QuietRng(), catalog).Item1;

        Assert.False(CpuPlanningSession.NeedsReplan(
            before, after, StepPredicting(after), before.Allies[0].InstanceId, isEnemy: false));
    }

    [Fact]
    public void The_replan_check_catches_a_result_that_differs_from_the_prediction()
    {
        // 読みでは 6 ダメージを予約したはずが、実際の状態は違う（ほかの人が動いた・ランダムな結果が違った等）。
        var catalog = Catalog(new[] { Strike });
        var before = NewBattle(catalog, hand: new[] { "t_strike", "t_strike" }, enemies: new EnemySpec(100));
        var predicted = BattleEngine.PlayCard(before, Hero, 0, 0, 0, QuietRng(), catalog).Item1;
        var hero = predicted.Allies[0];
        var actual = predicted with
        {
            Allies = predicted.Allies.SetItem(0, hero with { CurrentHp = hero.CurrentHp - 5 }),
        };

        Assert.True(CpuPlanningSession.NeedsReplan(
            before, actual, StepPredicting(predicted), hero.InstanceId, isEnemy: false));
    }

    [Fact]
    public void The_replan_check_always_replans_after_a_step_that_showed_hidden_information()
    {
        // 引いた・ランダムな効果が出た手の後は、状態が読みと同じに見えても計画し直す（探索の中の結果は当てにしない）。
        var catalog = Catalog(new[] { Strike });
        var before = NewBattle(catalog, hand: new[] { "t_strike", "t_strike" }, enemies: new EnemySpec(100));
        var after = BattleEngine.PlayCard(before, Hero, 0, 0, 0, QuietRng(), catalog).Item1;

        Assert.True(CpuPlanningSession.NeedsReplan(
            before, after, StepPredicting(after, revealsHiddenInfo: true),
            before.Allies[0].InstanceId, isEnemy: false));
    }

    [Fact]
    public void The_replan_check_catches_a_defeated_enemy_and_a_phase_change()
    {
        var catalog = Catalog(new[] { Strike });
        var before = NewBattle(
            catalog, hand: new[] { "t_strike" }, enemies: new[] { new EnemySpec(10), new EnemySpec(10) });
        var hero = before.Allies[0];

        // 敵が 1 体倒れた（読みの中でも倒れていた = 指紋は合う）。それでも、場が大きく変わったので計画し直す。
        var enemyDown = before with
        {
            Enemies = before.Enemies.SetItem(1, before.Enemies[1] with { CurrentHp = 0 }),
        };
        Assert.True(CpuPlanningSession.NeedsReplan(
            before, enemyDown, StepPredicting(enemyDown), hero.InstanceId, isEnemy: false));

        // 本人の位相が変わった。
        var phaseChanged = before with
        {
            Allies = before.Allies.SetItem(0, hero with { Phase = ActorPhase.Calm }),
        };
        Assert.True(CpuPlanningSession.NeedsReplan(
            before, phaseChanged, StepPredicting(phaseChanged), hero.InstanceId, isEnemy: false));
    }

    // ------------------------------------------------------------------
    // 計画を使い切っても続きがありそうなら、計画し直す
    // ------------------------------------------------------------------

    [Fact]
    public void Plans_again_when_the_plan_ran_out_before_the_hand_did()
    {
        // 0 コストのカードが 16 枚。1 回の計画が返せる手数には限りがあるので（読む手数の上限 + 貪欲法の続きの手数）、
        // 計画を使い切った所で続きを計画して、最後の 1 枚まで使う。
        var jab = Card("t_jab", 0, CardType.Attack, Hit(1));
        var catalog = Catalog(new[] { jab });
        var state = NewBattle(
            catalog,
            hand: Enumerable.Repeat("t_jab", 16).ToArray(),
            energy: 0,
            enemies: new EnemySpec(100));
        var limits = CpuSearchLimits.Default with
        {
            MaxDepth = 2, MaxMillisecondsPerCall = 0, ThrowOnSearchError = true,
        };

        BattleCpuPlanningResult? result = null;
        long plans = AllyPlans(() =>
            result = BattleCpuPlanningCoordinator.PlanUntilReady(state, QuietRng(), catalog, limits));

        var steps = PlanSteps(result!);
        Assert.Equal(16, steps.Length);
        Assert.True(plans >= 2);
        // 最初の計画は 16 手に届いていない（途中で、続きの計画の 1 手目に戻っている）。
        Assert.InRange(steps[0].Of, 1, 15);
        Assert.Contains(steps.Skip(1), step => step.Step == 1);
    }
}
