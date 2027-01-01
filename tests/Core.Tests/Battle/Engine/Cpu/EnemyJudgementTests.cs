using System;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Projection;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// 敵が「攻撃しない方が得」と読み違えて止まらないこと（2027-01-02〜。docs/current-cpu-card-play-policy.md §5.5）。
/// 敵は引いた札を全部使えるので、賢さの差は「使わずに残す」を正しく選べるかにほぼ尽きる。
/// </summary>
public class EnemyJudgementTests
{
    private static readonly CardDefinition Strike = Card("t_strike", 1, CardType.Attack, Hit(6));
    private static readonly CardDefinition Guard = Card("t_guard", 1, CardType.Skill, Block(8));
    private static readonly CardDefinition EnemyHit6 = Card("e_hit6", 1, CardType.Attack, Hit(6, EffectScope.All));
    private static readonly CardDefinition EnemyHit8 = Card("e_hit8", 1, CardType.Attack, Hit(8, EffectScope.All));
    private static readonly DataCatalog Small = Catalog([Strike, Guard], [EnemyHit6, EnemyHit8]);

    private static IDisposable Limits(bool heroWeights) => CpuSearchLimits.Use(CpuSearchLimits.Default with
    {
        MaxMillisecondsPerCall = 0, ThrowOnSearchError = true, EnemyUsesHeroWeights = heroWeights,
    });

    private static CombatActor With(CombatActor hero, string status, int amount) =>
        hero with { Statuses = hero.Statuses.Add(status, amount) };

    /// <summary>敵が予約する直前へ戻し、主人公の状態だけを変えて計画し直した時に使うカード。</summary>
    private static string[] EnemySteps(string status, int amount, bool heroWeights)
    {
        using var limits = Limits(heroWeights);
        var planned = NewBattle(Small, hand: [], enemies: new EnemySpec(100, EnemyHit6.Id));
        var before = Assert.Single(planned.EnemyPlanningActions).StateBefore!;
        before = before with { Allies = [With(before.Allies[0], status, amount)] };
        return StepIds(CpuTurnSearch.PlanEnemy(
            before, before.Enemies[0].InstanceId, Small.Enemies[EnemyId], Small,
            CpuSearchLimits.Current, int.MaxValue));
    }

    [Theory]
    [InlineData("revive", 12)] // 暁翼の宝冠
    [InlineData("revive", 25)] // 復活ポーション
    [InlineData("regeneration", 20)]
    public void Attacks_a_hero_whose_buff_matters_more_as_they_lose_hp(string status, int amount)
    {
        // 主人公の HP が減るほど上がるバフの点が、与えたダメージの点を打ち消さない（敵の重みを戻しても同じ）。
        Assert.Equal(new[] { EnemyHit6.Id }, EnemySteps(status, amount, heroWeights: false));
        Assert.Equal(new[] { EnemyHit6.Id }, EnemySteps(status, amount, heroWeights: true));
    }

    [Fact]
    public void Attacks_into_reflection_when_it_deals_more_than_it_takes()
    {
        // 6 与えて 5 受ける。主人公と同じ重み（自分の HP 1 = 2.5 点）では、反射が続く限り攻撃しなかった。
        Assert.Equal(new[] { EnemyHit6.Id }, EnemySteps("reflect", 5, heroWeights: false));
        Assert.Empty(EnemySteps("reflect", 5, heroWeights: true));
    }

    [Fact]
    public void Still_holds_an_attack_that_costs_far_more_than_it_deals()
    {
        // 6 与えて 20 受ける。「使わない」は残っている。
        Assert.Empty(EnemySteps("reflect", 20, heroWeights: false));
    }

    [Fact]
    public void The_intent_is_the_attack_that_lands()
    {
        using var limits = Limits(heroWeights: false);
        var state = NewBattle(Small, hand: [], enemies: new EnemySpec(100, EnemyHit6.Id));
        state = state with { Allies = [With(state.Allies[0], "reflect", 5)] };

        var (planned, _) = EnemyCardPlanner.StartTurnAndPlan(state, QuietRng(), Small);
        var intent = CombatIntentProjector.Project(planned, planned.Enemies[0], Small);
        Assert.Equal(6, intent!.AttackAll);

        var (after, _) = EnemyAttackingResolver.Resolve(
            planned with { Phase = BattlePhase.EnemyAttacking }, QuietRng(), Small);
        Assert.Equal(planned.Allies[0].CurrentHp - 6, after.Allies[0].CurrentHp);
        Assert.Equal(planned.Enemies[0].CurrentHp - 5, after.Enemies[0].CurrentHp);
    }

    [Fact]
    public void Only_the_enemy_side_uses_the_enemy_weights()
    {
        using var limits = Limits(heroWeights: false);
        var state = NewBattle(Small, hand: [], enemies: new EnemySpec(100, EnemyHit6.Id));
        var enemy = state.Enemies[0].InstanceId;
        var ally = CpuEvaluationContext.Create(state, ActorSide.Ally, state.Allies[0].InstanceId, Hero, Small);
        var foe = CpuEvaluationContext.Create(
            state, ActorSide.Enemy, enemy, EnemyCardPlanner.ParticipantIdPrefix + enemy, Small);

        Assert.Equal(CpuEvaluationWeights.Default, ally.Weights);
        Assert.Equal(CpuEvaluationWeights.Default.EnemyOwnHp, foe.Weights.OwnHp);
        Assert.True(foe.Weights.OpponentHp > foe.Weights.OwnHp * (1 + foe.Weights.OwnHpLowBoost));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(12)]
    [InlineData(25)]
    public void A_hero_with_revive_still_guards(int revive)
    {
        // エナジー 1 で、6 ダメージか、予告の 8 を防ぐか。復活を持っていても、傷つく方を得にしない。
        using var limits = Limits(heroWeights: false);
        var state = NewBattle(
            Small, hand: [Strike.Id, Guard.Id], energy: 1, enemies: new EnemySpec(100, EnemyHit8.Id));
        if (revive > 0)
            state = state with { Allies = [With(state.Allies[0], "revive", revive)] };

        Assert.Equal(new[] { Guard.Id }, StepIds(PlanOnce(state, Small)));
    }
}
