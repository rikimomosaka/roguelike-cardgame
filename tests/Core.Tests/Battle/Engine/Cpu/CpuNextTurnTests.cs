using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using Kit = RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine.Cpu;

public class CpuNextTurnTests
{
    private static readonly CpuSearchLimits On = CpuSearchLimits.Default with
        { NextTurnLookahead = true, MaxMillisecondsPerCall = 0, ThrowOnSearchError = true };
    private static readonly CpuSearchLimits Off = On with { NextTurnLookahead = false };

    // 予告だけを差し替え、敵の次の山を10点攻撃1枚に固定。奥義1回で10点防げる。
    private static (BattleState State, DataCatalog Data) Position(int incoming, bool lethalDraw)
    {
        var data = GameCatalog(Card("ten", 1, CardType.Attack, Hit(10)));
        var characters = data.Characters.ToDictionary();
        characters["default"] = characters["default"] with
        {
            MaxHp = 10, Skills = [new("ultimate", "防壁", new(ComboGauge: 6), true, [Block(10)])],
        };
        data = data with { Characters = characters };
        var state = NewCharacterBattle(data, "default", [], lethalDraw ? ["ten"] : [],
            gauge: 6, enemies: new EnemySpec(10, "ten"));
        state = BattleParticipantAccess.Replace(state, state.Participants[0] with
            { ControllerKind = BattleParticipantControllerKind.Human });
        return (state with { Enemies = [state.Enemies[0] with
            { PlannedEffects = [new(Hit(incoming), CombatSource.Unattributed)] }] }, data);
    }

    [Theory]
    [InlineData(4, false)] // 今4受けて温存すれば次の10を防げる。今使えば次で倒れる。
    [InlineData(2, true)]  // 次の1枚で勝てる。今使えば無傷で終わる。
    public void Uses_the_shield_on_the_turn_that_saves_more_hp(int incoming, bool lethalDraw)
    {
        var (state, data) = Position(incoming, lethalDraw);
        var baseline = PlanOnce(state, data, Off);
        Assert.Equal(!lethalDraw, baseline.Steps.Any(s => s.SkillId == "ultimate"));
        var stats = new CpuSearchStatistics();
        using var scope = CpuSearchStatistics.Collect(stats);
        var plan = PlanOnce(state, data, On);
        Assert.Equal(1, stats.Lookaheads);
        Assert.Equal(1, stats.ChangedPlans);
        Assert.Equal(lethalDraw ? new[] { "skill:ultimate" } : [], StepIds(plan));
        Assert.InRange(plan.NodesUsed, baseline.NodesUsed + 1, On.MaxNodesPerPlan);

        // 標本に頼らず、両方の使い方を実際の2ターンで検算する。
        BattleState Play(bool now)
        {
            var rng = QuietRng();
            BattleState Shield(BattleState s) => BattleEngine.UseCharacterSkill(s, Hero, "ultimate", data, rng).Item1;
            var next = BattleEngine.EndTurn(now ? Shield(state) : state, rng, data).Item1;
            if (!now) next = Shield(next);
            if (lethalDraw) next = BattleEngine.PlayCard(next, 0, 0, null, rng, data).Item1;
            return BattleEngine.EndTurn(next, rng, data).Item1;
        }
        Assert.Equal(lethalDraw ? 10 : 6, Play(lethalDraw).Allies[0].CurrentHp);
        Assert.Equal(lethalDraw ? 8 : 0, Play(!lethalDraw).Allies[0].CurrentHp);
    }

    [Fact]
    public void Real_draw_order_and_enemy_hand_do_not_affect_the_comparison()
    {
        var (state, data) = Position(2, true);
        var p = state.Participants[0];
        var deck = Kit.Cards("draw", ["ten", "universal_basic_attack", "ten", "universal_basic_defense", "ten", "ten"]);
        var a = BattleParticipantAccess.Replace(state, p with { DrawPile = deck });
        var b = BattleParticipantAccess.Replace(state, p with { DrawPile = [.. deck.Reverse()] });
        b = b with { EnemyParticipants = [b.EnemyParticipants[0] with { Hand = Kit.Cards("hidden", ["ten", "ten"]) }] };
        var stats = new CpuSearchStatistics();
        using var scope = CpuSearchStatistics.Collect(stats);
        var left = PlanOnce(a, data, On);
        var right = PlanOnce(b, data, On);
        Assert.Equal(2, stats.Lookaheads);
        Assert.Equal(StepIds(left), StepIds(right));
        Assert.Equal(left.NodesUsed, right.NodesUsed);
        Assert.Equal(left.Value, right.Value);
    }

    [Fact]
    public void One_favorable_draw_is_not_enough_to_reverse_the_plan()
    {
        var (state, data) = Position(4, false);
        // 二択の山で、片方の標本だけが敵を倒せる1枚を引く局面を作る。
        var split = Enumerable.Range(0, 32).Select(i => BattleParticipantAccess.Replace(state,
            state.Participants[0] with { DrawPerTurn = 1, DrawPile = Kit.Cards($"pile{i}", ["ten", "search_enemy_idle"]) }))
            .First(s =>
            {
                var seed = CpuSearchRng.Mix(CpuStateFingerprint.Compute(s, Hero), 0xC0FFEEUL);
                int Pick(ulong sample) => new CpuSearchRng(CpuSearchRng.Mix(seed, sample)).NextInt(0, 2);
                return Pick(0xD000) != Pick(0xD001);
            });
        var stats = new CpuSearchStatistics();
        using var scope = CpuSearchStatistics.Collect(stats);
        Assert.Equal("ultimate", Assert.Single(PlanOnce(split, data, On).Steps).SkillId);
        Assert.Equal(1, stats.Lookaheads);
        Assert.Equal(0, stats.ChangedPlans);
    }

    [Fact]
    public void Changes_with_the_public_enemy_deck_even_when_current_intent_is_identical()
    {
        var (state, data) = Position(4, false);
        var enemies = data.Enemies.ToDictionary();
        enemies[EnemyId] = enemies[EnemyId] with { Deck = [new("search_enemy_idle")] };
        Assert.Empty(PlanOnce(state, data, On).Steps);
        Assert.Equal("ultimate", Assert.Single(PlanOnce(state, data with { Enemies = enemies }, On).Steps).SkillId);
    }

    [Theory]
    [InlineData(0, 1)]
    [InlineData(1, 0)]
    public void Only_close_scores_trigger_without_a_reserve_difference(int block, int attempts)
    {
        var data = Catalog([Card("a", 3, CardType.Attack, Hit(5))]);
        var state = NewBattle(data, ["a"], enemies: [new(30), new(30)]);
        // 対象によって同点または1ダメージ差。敵の手番に消えるブロックは温存差にはならない。
        state = state with { Enemies = [state.Enemies[0], state.Enemies[1] with { Block = BlockPool.Settled(block) }] };
        var stats = new CpuSearchStatistics();
        using var scope = CpuSearchStatistics.Collect(stats);
        PlanOnce(state, data, On);
        Assert.Equal(attempts, stats.LookaheadAttempts);
        Assert.Equal(attempts, stats.Lookaheads);
    }

    [Fact]
    public void Skips_when_budget_is_small_or_current_turn_is_lethal()
    {
        var (state, data) = Position(4, false);
        var stats = new CpuSearchStatistics();
        using var scope = CpuSearchStatistics.Collect(stats);
        var tiny = On with { MaxNodesPerPlan = 20 };
        Assert.Equal(StepIds(PlanOnce(state, data, Off)), StepIds(PlanOnce(state, data, tiny)));
        var win = BattleParticipantAccess.Replace(state, state.Participants[0] with { Hand = Kit.Cards("win", ["ten"]) });
        Assert.Contains("ten", StepIds(PlanOnce(win, data, On)));
        Assert.Equal(0, stats.Lookaheads);
    }
}
