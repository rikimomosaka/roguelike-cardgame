using System;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using Xunit;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// 残光の再実行のように「その時点で改めて始まる攻撃」の対象と、それを込みにした AUTO の計画
/// （2026-12-16〜。docs/current-cpu-card-play-policy.md §2 の 7）:
/// - 予約した単体アタックは、選んでいる敵 1 体へ全部当たる。倒れたら残りは無駄（<see cref="AutoTargetingParityTests"/>）。
/// - 再実行はカード 1 枚ごとに改めて始まる。始まる時に選んでいる敵がもういなければ、残っている一番前の敵へ当たる（正しい挙動）。
/// AUTO は、この 2 つを手動と同じ決まりのまま使い切る（分けられないはずの攻撃を分けない・再実行が移る分は計算に入れる）。
/// </summary>
public class AutoReplayTargetingTests
{
    private static readonly CardDefinition Strike = Card("t_strike", 1, CardType.Attack, Hit(6));
    private static readonly CardDefinition Ten = Card("t_ten", 1, CardType.Attack, Hit(10));
    private static readonly CardDefinition Twice = Card("t_twice", 1, CardType.Attack, Hit(6), Hit(6));
    private static readonly CardDefinition Big = Card("t_big", 2, CardType.Attack, Hit(14));
    private static readonly CardDefinition Echo = Card("t_echo", 1, CardType.Skill, Buff("afterimage", 1));
    private static readonly CardDefinition EchoTwo = Card("t_echo2", 1, CardType.Skill, Buff("afterimage", 2));
    private static readonly CardDefinition EnemyHit10 = Card("e_hit10", 1, CardType.Attack, Hit(10, EffectScope.All));

    private static readonly CardDefinition[] AllCards = { Strike, Ten, Twice, Big, Echo, EchoTwo };

    private static int[] EnemyHp(BattleState state) => state.Enemies.Select(enemy => enemy.CurrentHp).ToArray();

    private static BattleState EndOfTurn(BattleState state, DataCatalog catalog) =>
        BattleEngine.PreviewQueuedTurnUntilTurnStart(state, QuietRng(), catalog);

    /// <summary>手動のプレイ: 敵を選び、手札を左から全部使う（カードの使用では対象を送らない）。</summary>
    private static BattleState PlayByHand(BattleState state, DataCatalog catalog, int target)
    {
        state = BattleEngine.SetTarget(state, Hero, ActorSide.Enemy, target);
        while (HandOf(state).Length > 0)
            state = BattleEngine.PlayCard(state, Hero, 0, null, null, QuietRng(), catalog).Item1;
        return state;
    }

    private static string[] HandOf(BattleState state) =>
        state.Participants.Single(participant => participant.ParticipantId == Hero)
            .Hand.Select(card => card.CardDefinitionId).ToArray();

    // ------------------------------------------------------------------
    // エンジン: 予約した攻撃は移らない。再実行は始まる時に選び直す
    // ------------------------------------------------------------------

    [Fact]
    public void Queued_attacks_are_wasted_but_the_replay_goes_to_an_enemy_that_is_still_there()
    {
        // 6 ダメージ 2 枚 + 残光 1。敵 A（HP 6）は 1 枚目で倒れ、2 枚目は無駄。残光の 6 は敵 B へ。
        var catalog = Catalog(AllCards);
        var state = NewBattle(
            catalog, hand: new[] { "t_echo", "t_strike", "t_strike" },
            enemies: new[] { new EnemySpec(6), new EnemySpec(100) });

        var end = EndOfTurn(PlayByHand(state, catalog, target: 0), catalog);

        Assert.Equal(new[] { 0, 94 }, EnemyHp(end));
    }

    [Fact]
    public void Each_replayed_card_chooses_its_target_once_when_it_starts()
    {
        // 6 ダメージ × 2 回のカード + 残光 2。A（6）・B（6）・C（100）。
        // 予約: A が 1 回目で倒れ、2 回目は無駄。再実行 1: B が 1 回目で倒れ、2 回目は無駄。再実行 2: C へ 2 回とも。
        var catalog = Catalog(AllCards);
        var state = NewBattle(
            catalog, hand: new[] { "t_echo2", "t_twice" },
            enemies: new[] { new EnemySpec(6), new EnemySpec(6), new EnemySpec(100) });

        var end = EndOfTurn(PlayByHand(state, catalog, target: 0), catalog);

        Assert.Equal(new[] { 0, 0, 88 }, EnemyHp(end));
    }

    // ------------------------------------------------------------------
    // AUTO: 手動でできる全部の手順・全部の対象の中で、いちばん良い物を選ぶ
    // ------------------------------------------------------------------

    /// <summary>
    /// 手動のプレイの総当たり: 手札の使う順（途中で終えるのも含む）ごとに、最後に選んでいる敵を全部試す。
    /// 点は、探索が「ここで終える」に付ける物（先読みはエンジンの本物の解決）。
    /// </summary>
    private static double BestByHand(BattleState state, DataCatalog catalog)
    {
        var stopOnly = CpuSearchLimits.Default with
        {
            MaxNodesPerPlan = 1, MaxMillisecondsPerCall = 0, ThrowOnSearchError = true,
        };
        double best = double.NegativeInfinity;
        for (int target = 0; target < state.Enemies.Length; target++)
        {
            if (!state.Enemies[target].IsAlive) continue;
            var aimed = BattleEngine.SetTarget(state, Hero, ActorSide.Enemy, target);
            best = Math.Max(best, PlanOnce(aimed, catalog, stopOnly).StopValue);
        }

        var tried = new System.Collections.Generic.HashSet<string>(StringComparer.Ordinal);
        string[] hand = HandOf(state);
        for (int index = 0; index < hand.Length; index++)
        {
            if (!tried.Add(hand[index])) continue;
            BattleState next;
            try
            {
                next = BattleEngine.PlayCard(state, Hero, index, null, null, QuietRng(), catalog).Item1;
            }
            catch (InvalidOperationException)
            {
                continue; // エナジーが足りない
            }
            best = Math.Max(best, BestByHand(next, catalog));
        }
        return best;
    }

    [Theory]
    // 予約で A を倒し切り、残光で B を倒す
    [InlineData("t_echo,t_strike,t_strike", "6,6", 3)]
    [InlineData("t_echo,t_strike,t_strike", "12,6", 3)]
    [InlineData("t_echo,t_strike,t_strike", "6,12", 3)]
    // 大きい攻撃を最後にすると、残光が別の敵を倒す
    [InlineData("t_echo,t_strike,t_big", "20,14", 4)]
    [InlineData("t_echo,t_strike,t_big", "14,20", 4)]
    [InlineData("t_echo,t_big,t_strike", "14,6,100", 4)]
    // 2 回攻撃・残光 2
    [InlineData("t_echo2,t_twice,t_strike", "6,18,12", 3)]
    [InlineData("t_echo2,t_ten,t_ten", "10,20,10", 3)]
    [InlineData("t_echo,t_echo2,t_twice", "12,6,6", 3)]
    public void Auto_matches_the_best_of_every_play_a_player_could_make(string hand, string enemyHp, int energy)
    {
        var catalog = Catalog(AllCards, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog, hand: hand.Split(','), energy: energy,
            enemies: enemyHp.Split(',').Select(hp => new EnemySpec(int.Parse(hp), "e_hit10")).ToArray());

        var plan = PlanOnce(state, catalog);
        double byHand = BestByHand(state, catalog);

        Assert.False(plan.Truncated);
        // 計画の点には、使ったカード 1 枚につき 0.05 の加点（同点の決め手）が入っている。それを除いて、ちょうど同じになる
        // （低ければ取りこぼし、高ければ手動でできない手を使っている）。
        double bonus = CpuEvaluationWeights.Default.ActionUsed * plan.Steps.Length;
        Assert.InRange(plan.Value, byHand - 1e-6, byHand + bonus + 1e-6);
    }

    [Fact]
    public void Auto_picks_the_order_of_enemies_that_lets_the_replays_finish_everyone()
    {
        // 10 ダメージ 2 枚 + 残光 2。A（10）・B（20）・C（10）。
        // A から: 予約が 10 余り、再実行 2 回で B まで。C が残る。
        // B から: 予約 2 枚でちょうど B、再実行で A と C。全滅。
        var catalog = Catalog(AllCards);
        var state = NewBattle(
            catalog, hand: new[] { "t_echo2", "t_ten", "t_ten" },
            enemies: new[] { new EnemySpec(10), new EnemySpec(20), new EnemySpec(10) });
        Assert.Equal(new[] { 0, 0, 10 }, EnemyHp(EndOfTurn(PlayByHand(state, catalog, target: 0), catalog)));
        Assert.Equal(new[] { 0, 0, 0 }, EnemyHp(EndOfTurn(PlayByHand(state, catalog, target: 1), catalog)));

        var result = Plan(state, catalog);

        Assert.Equal(new[] { 0, 0, 0 }, EnemyHp(EndOfTurn(result.State, catalog)));
        Assert.Single(result.State.Allies[0].AttackSingle.Hits.Select(hit => hit.TargetInstanceId).Distinct());
    }

    [Theory]
    [InlineData(24, true)]
    [InlineData(0, false)]
    public void The_target_polish_also_tries_enemies_that_only_fall_to_the_replays(int targetVariants, bool finishesEveryone)
    {
        // 上と同じ形で、アタックを 6 枚に増やす（合計 20 = 敵 B の HP。B だけが 10 ダメージを予告）。
        // 上限 40 ノードでは、対象の 2 番目の候補まで読めない。
        // A を狙う計画でも B は残光で倒れるので、「計画の終わりに残っている敵」だけを試すと、B から狙う手（全滅）を見落とす。
        var cards = new[] { 1, 2, 2, 2, 3, 10 }
            .Select((amount, index) => Card($"t_part_{index}", 1, CardType.Attack, Hit(amount)))
            .ToArray();
        var catalog = Catalog(cards.Append(EchoTwo), new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: cards.Select(card => card.Id).Prepend("t_echo2").ToArray(),
            energy: 7,
            enemies: new[] { new EnemySpec(10), new EnemySpec(20, "e_hit10"), new EnemySpec(10) });
        var limits = CpuSearchLimits.Default with
        {
            MaxNodesPerPlan = 40, MaxMillisecondsPerCall = 0, ThrowOnSearchError = true,
            MaxTargetVariants = targetVariants,
        };

        var plan = PlanOnce(state, catalog, limits);

        Assert.True(plan.Truncated);
        Assert.InRange(plan.NodesUsed, 1, limits.MaxNodesPerPlan);
        // 全滅 = 勝ち（評価の点が桁違いに大きい）。
        Assert.True(
            finishesEveryone == plan.Value > 500_000,
            $"value {plan.Value}; tried {plan.TargetVariantsTried}; steps "
            + string.Join(", ", plan.Steps.Select(step => $"{step.CardDefinitionId}->{step.TargetEnemyIndex}")));
    }
}
