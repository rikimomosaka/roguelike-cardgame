using System.Text.Json;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Random;
using static RoguelikeCardGame.Core.Potions.Alchemy;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;
using Outcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine.Cpu;

public partial class CpuAlchemyTests
{
    private const string Attack = "universal_basic_attack";

    private static BattleState Position(string? warning, int hp, int energy, int gauge, string[] cards,
        params string[] bottles)
    {
        var s = Board(warning, bottles);
        s = s with { Enemies = [s.Enemies[0] with { CurrentHp = hp }] };
        return BattleParticipantAccess.Replace(s, s.Participants[0] with
        {
            Hand = TestHelpers.CpuSearchTestKit.Cards("hand", cards), Energy = energy, ComboGauge = gauge,
        });
    }

    // 1対1、選択・ドローなしの固定例だけ。途中終了と各個体の順序、実際に要求された整数抽選を全列挙。
    // 抽選後の手は結果別に選べるが、抽選前に選んだ手は全結果で目標を満たす必要がある。
    private sealed class Branch(int min, int max) : Exception
    {
        internal IEnumerable<int> Values => Enumerable.Range(min, max - min);
    }
    private sealed class Rolls(int[] path) : IRng
    {
        private int _next;
        public int NextInt(int min, int max) => max - min <= 1 ? min :
            _next < path.Length ? path[_next++] : throw new Branch(min, max);
        public double NextDouble() => throw new NotSupportedException();
    }
    private static IEnumerable<BattleState> Outcomes(Func<IRng, BattleState> play, params int[] path)
    {
        try { return [play(new Rolls(path))]; }
        catch (Branch b) { return b.Values.SelectMany(i => Outcomes(play, [.. path, i])); }
    }

    private static IEnumerable<Func<IRng, BattleState>> Moves(BattleState s)
    {
        var actor = Assert.Single(s.Allies);
        Assert.Single(s.Enemies);
        Assert.Null(s.PendingCardPlay);
        foreach (var skill in CpuCardPlayPolicy.UsableSkills(s, Character, actor, Data))
            yield return rng => BattleEngine.UseCharacterSkill(s, Hero, skill.Id, Data, rng).Item1;
        foreach (var index in Enumerable.Range(0, s.Hand.Length))
        {
            var card = s.Hand[index];
            Assert.True(card.CardDefinitionId is Attack or "guard");
            var def = Data.Cards[card.CardDefinitionId];
            if (BattleCardCostCalculator.EvaluateForHand(s, card, def, actor).PayableCost <= s.Energy
                && s.ComboGauge >= def.ComboGaugeCost
                && !CardUsageTracker.HasReachedLimit(s, def.Id, def.EffectiveUsesPerTurn(card.IsUpgraded))
                && BattleCardCostCalculator.GetPlayRestrictionReason(s, actor, def) == null)
                yield return rng => BattleEngine.PlayCard(s, Hero, index, 0, 0, rng, Data).Item1;
        }
        foreach (var a in s.Backpack.Items)
        {
            Assert.True(a.Brewed);
            if (BattleEngine.BackpackRestriction(s, actor, a, Data) == null)
                yield return rng => BattleEngine.UsePotion(s, Hero, a.Id,
                    a.DefinitionId is Smoke or Eclipse ? 0 : null,
                    a.DefinitionId is Smoke or Eclipse ? null : 0, rng, Data).Item1;
            foreach (var b in s.Backpack.Items)
                if (Preview(a, b, Data) is { } recipe && (!recipe.Draw || !s.Participants[0].AlchemyPool.IsDefaultOrEmpty))
                    yield return rng => BattleEngine.MixPotions(s, Hero, a.Id, b.Id, rng, Data);
        }
    }

    [Flags] private enum Goal { None = 0, Safe = 1, Win = 2 }
    private static Goal Solve(BattleState s, int hp, int depth = 0)
    {
        var end = s.Outcome == Outcome.Pending
            ? BattleEngine.PreviewQueuedTurnUntilTurnStart(s, new Rolls([]), Data) : s;
        var goals = (end.Allies[0].CurrentHp >= hp ? Goal.Safe : Goal.None)
            | (end.Outcome == Outcome.Victory ? Goal.Win : Goal.None);
        if (s.Outcome != Outcome.Pending) return goals;
        Assert.True(depth < 30);
        foreach (var move in Moves(s))
        {
            var guaranteed = Goal.Win | Goal.Safe;
            foreach (var next in Outcomes(move)) guaranteed &= Solve(next, hp, depth + 1);
            goals |= guaranteed;
        }
        return goals;
    }

    [Theory]
    [InlineData(1, 4800)]
    [InlineData(2, 4800)]
    [InlineData(3, 2400)]
    [InlineData(4, 1800)]
    [InlineData(8, 900)]
    public void Small_party_budget_only_applies_before_the_third_ally(int alive, int expected)
    {
        var limits = CpuSearchLimits.Default with { SmallPartyTurnBudget = 4800 };
        Assert.Equal(expected, limits.ScaledForAllies(alive).MaxNodesPerTurn);
        Assert.Equal(2400, limits.MaxNodesPerTurn);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    public void Both_reagents_enable_the_same_attack_and_replan(int roll)
    {
        var s = Position("incoming", 4, 0, 2, ["guard", Attack, Attack, Attack]);
        var first = PlanOnce(s, Data);
        Assert.Equal("tactical", first.Steps[0].SkillId);
        Assert.True(first.Steps[0].RevealsHiddenInfo);
        Assert.Equal(4, first.SampleCount);
        var stats = new CpuSearchStatistics();
        using var scope = CpuSearchStatistics.Collect(stats);
        var result = Plan(BattleEngine.PrepareAutoPlay(s, Hero), Data, new CpuSearchRng(1, firstChoices: [roll]));
        Assert.True(stats.Replans > 0);
        Assert.Equal(roll == 0 ? Spark : Frost, result.Actions[1].BackpackInput!.First.DefinitionId);
        Assert.Equal(Outcome.Victory, End(result.State).Outcome);
    }

    [Fact]
    public void Unused_bottle_does_not_change_which_ally_to_cover()
    {
        foreach (bool bottle in new[] { false, true })
        foreach (bool reverse in new[] { false, true })
        {
            var s = NewCharacterBattle(Data, "default", ["cover"], energy: 1, enemies: [new(100, "wave")]);
            var summon = Fixtures.BattleFixtures.SummonActor("summon", "pet", 1, hp: 5);
            var hero = s.Allies[0];
            s = s with { Allies = reverse ? [summon, hero] : [hero, summon] };
            if (bottle) s = BattleParticipantAccess.Replace(s, s.Participants[0] with
                { Backpack = Board(null, "health_potion").Backpack });
            var step = Assert.Single(PlanOnce(s, Data).Steps);
            Assert.Equal("cover", step.CardDefinitionId);
            Assert.Equal(hero.InstanceId, s.Allies[step.TargetAllyIndex!.Value].InstanceId);
        }
    }

    [Fact]
    public void Two_mushrooms_have_a_card_only_win_with_one_shared_attack_target()
    {
        const string response = "universal_common_immediate_response";
        var s = NewCharacterBattle(Data, Character, ["universal_common_heavy_strike", Attack,
            "universal_basic_defense", response, response], energy: 3,
            enemies: [new(4, "incoming"), new(13, "incoming")]);
        s = s with
        {
            EncounterId = "enc_s_mushrooms", TargetEnemyIndex = 1,
            Enemies = [s.Enemies[0] with { DefinitionId = "mushroom_a" },
                s.Enemies[1] with { DefinitionId = "mushroom_b" }],
            Allies = [s.Allies[0] with { AttackAll = AttackPool.Empty.Add(4) }],
        };
        s = BattleParticipantAccess.Replace(s, s.Participants[0] with
            { Backpack = Board(null, Spark, Frost, Spark, Frost).Backpack });
        var result = Plan(s, Data);
        Assert.Equal(Outcome.Victory, End(result.State).Outcome);
        Assert.True(result.Actions.All(a => a.BackpackInput == null),
            string.Join(",", result.Actions.Select(a => $"{a.SkillId ?? a.CardDefinitionId}/{a.TargetEnemyIndex}")));
    }

    [Fact]
    public void One_bottle_is_used_before_filling_and_the_generated_stock_is_replanned()
    {
        var s = AfterTacticals(Position("heavy", 60, 0, 7, ["guard", "guard"], Spark));
        var events = new List<CpuSearchStatistics.TurnEvent>();
        using var collect = CpuSearchStatistics.Collect(new() { OnTurn = events.Add });
        var result = Auto(s);
        var fill = Assert.Single(events, e => e.Kind == "ultimate");
        Assert.Equal(5, events[0].Slots);
        Assert.Equal((6, 6), (fill.Slots, fill.Generated));
        Assert.True(fill.Remaining > 0);
        Assert.Contains(events.Skip(events.IndexOf(fill) + 1), e => e.Kind == "use");
        Assert.Equal(s.Allies[0].CurrentHp, result.State.Allies[0].CurrentHp);
    }

    [Fact]
    public void Space_counts_vertical_slots_and_preserves_the_best_duplicate()
    {
        var s = Position(null, 100, 0, 8, [], Spark, Spark, Spark);
        var bag = s.Backpack.Move(3, new PackPosition(2, 1));
        Assert.Equal(2, CpuAlchemy.Slots(bag));
        Assert.Equal(36, CpuAlchemy.Slots(BackpackState.Empty.Expand(true, 6).Expand(false, 6)));
        var p = s.Participants[0] with { Backpack = bag };
        var alchemy = new CpuAlchemy(s, p, Data);
        Assert.Equal(3, alchemy.BySpace(bag).First().Id);
        Assert.Equal(3, alchemy.Ranked(p)[0].Second.Id);
        Assert.Equal(2, BattleEngine.UseCharacterSkill(BattleParticipantAccess.Replace(s, p),
            Hero, "ultimate", Data, QuietRng()).Item1.Backpack.NextId - bag.NextId);
    }

    [Fact]
    public void Full_bag_can_prepare_without_dropping_or_spending_a_carried_item()
    {
        var s = Position("heavy", 60, 0, 8, ["guard", "guard"], Spark, Spark, Frost, Frost, Spark, "health_potion");
        Assert.False(CanBrew(s.Backpack));
        var result = Auto(s);
        Assert.Equal(s.Backpack.Get(6), result.State.Backpack.Get(6));
        Assert.Equal(s.Allies[0].CurrentHp, result.State.Allies[0].CurrentHp);
        Assert.Contains(result.CpuActionsBeforeResolution, a => a.BackpackInput?.Second != null);
    }

    [Fact]
    public void Full_hand_must_play_before_taking_a_stored_card()
    {
        var s = Position("heavy", 60, 1, 6, []);
        var bag = BackpackState.Empty.ReceiveCard(new CardInstance("guard"), Receipt.Event)
            .Move(1, new PackPosition(0, 0)).Close([]);
        var limit = EffectApplier.ResolveHandLimit(s, s.Allies[0], Data);
        var cards = Enumerable.Repeat("free", limit).ToArray();
        s = BattleParticipantAccess.Replace(s, s.Participants[0] with
            { Backpack = bag, Hand = TestHelpers.CpuSearchTestKit.Cards("known", cards) });
        Assert.NotNull(BattleEngine.BackpackRestriction(s, s.Allies[0], bag.Get(1), Data));
        var played = BattleEngine.PlayCard(s, Hero, 0, null, 0, QuietRng(), Data).Item1;
        Assert.Null(BattleEngine.BackpackRestriction(played, played.Allies[0], bag.Get(1), Data));
        Assert.Equal(3, CpuAlchemy.Slots(BattleEngine.AddBackpackCardToHand(played, Hero, 1, QuietRng(), Data).Backpack));
        Assert.DoesNotContain(PlanOnce(s, Data).Steps, step => step.Input?.First.Card != null);
    }

    [Theory]
    [InlineData("enc_b_guardian")]
    [InlineData("enc_b_act2_boss")]
    [InlineData("enc_b_act3_boss")]
    public void Any_boss_allows_a_small_item_and_a_stored_finisher_but_no_empty_transfer(string encounter)
    {
        var s = Position(null, 4, 0, 0, [Attack]) with { EncounterId = encounter };
        var candy = BackpackState.FromItems(["spark_candy"], Data);
        var use = Auto(BattleParticipantAccess.Replace(s, s.Participants[0] with { Backpack = candy }));
        Assert.Equal(Outcome.Victory, use.State.Outcome);
        Assert.Empty(use.State.Backpack.Items);
        var stored = BackpackState.Empty.ReceiveCard(new CardInstance(Attack), Receipt.Event)
            .Move(1, new PackPosition(0, 0)).Close([]);
        var p = s.Participants[0] with { Backpack = stored, Hand = [] };
        Assert.Empty(PlanOnce(BattleParticipantAccess.Replace(s, p), Data).Steps);
        var finish = Auto(BattleParticipantAccess.Replace(s, p with { Energy = 1 }));
        Assert.Equal(Outcome.Victory, finish.State.Outcome);
        Assert.Empty(finish.State.Backpack.Items);
    }

    [Fact]
    public void Full_hp_and_no_energy_demand_do_not_justify_36_brews()
    {
        var s = Board(null);
        var bag = BackpackState.Empty.Expand(true, 6).Expand(false, 6);
        for (int i = 0; i < 36; i++)
            bag = bag.Receive(Data.Potions["health_potion"], Receipt.Stored, brewed: true)
                .Move(bag.NextId, new PackPosition(i % 9, 2 * (i / 9)));
        var p = s.Participants[0] with { Backpack = bag };
        Assert.Empty(PlanOnce(BattleParticipantAccess.Replace(s, p), Data).Steps);
    }

    [Fact]
    public void CpuBatch_fixed()
    {
        var two = Position(null, 12, 0, 0, [], Spark, Spark);
        two = two with { Allies = [two.Allies[0] with
            { AttackSingle = AttackPool.Empty.Add(4).Add(4).Retarget(two.Enemies[0].InstanceId) }] };
        var boards = new Dictionary<string, BattleState>
        {
            // Aは最初の調合品で1枚だけ使える。8点には届かず、防御なら無傷。
            ["A"] = Position("incoming", 8, 0, 3, ["guard", Attack, Attack, Attack]),
            ["A2"] = Position("incoming", 4, 0, 2, ["guard", Attack, Attack, Attack]),
            ["B"] = Position(null, 5, 0, 0, [Attack], Spark),
            ["B5"] = Position("incoming", 5, 1, 0, ["guard", Attack], Spark),
            ["two"] = two,
            ["D"] = Position(null, 100, 2, 0, [Attack, Attack], Flame),
            ["dawn"] = Board("heavy", Spark, Spark, Frost, Frost),
            ["keep"] = Position(null, 100, 1, 0, [Attack], Spark, Spark, Frost, Frost),
            ["only"] = Board("heavy", "block_potion+"),
            ["one"] = AfterTacticals(Position("heavy", 60, 0, 7, ["guard", "guard"], Spark)),
            ["full"] = AfterTacticals(Position("heavy", 60, 0, 8, ["guard", "guard"], Spark, Frost,
                "health_potion", "health_potion", "health_potion", "health_potion")),
            ["C3"] = Position("heavy", 60, 1, 10, ["guard", "guard", "guard", Attack, Attack]),
        };
        var rows = new List<string>();
        string? path = Environment.GetEnvironmentVariable("RCG_BATCH_OUT");
        foreach (var (id, s) in boards)
        {
            var hp = s.Allies[0].CurrentHp;
            var goal = id switch
            {
                "A" or "D" => Goal.Safe,
                "B" or "B5" or "A2" or "two" => Goal.Safe | Goal.Win,
                _ => (Goal?)null,
            };
            if (goal != null) Assert.Equal(goal, Solve(s, hp));
            foreach (int cap in path == null ? new[] { 2400 } : new[] { 2400, 4800 })
            foreach (int seed in Enumerable.Range(0, path != null && s.ComboGauge > 0 ? 20 : 1))
            {
                using var limits = CpuSearchLimits.Use(CpuSearchLimits.Default with
                    { MaxMillisecondsPerCall = 0, SmallPartyTurnBudget = cap, ThrowOnSearchError = true });
                var events = new List<CpuSearchStatistics.TurnEvent>();
                var plans = new List<CpuSearchStatistics.PlanCounts>();
                using var scope = CpuSearchStatistics.Collect(new() { OnTurn = events.Add, OnPlan = plans.Add });
                var result = BattleEngine.AutoPlayTurn(s, Hero, new SequentialRng(7919UL + (ulong)seed * 104729), Data);
                var end = result.State;
                if (path == null)
                {
                    // 日常の回帰検査は各1回。比較時は未達の局面も欠かさず出力する。
                    Assert.Equal(hp, end.Allies[0].CurrentHp);
                    if (goal?.HasFlag(Goal.Win) == true) Assert.Equal(Outcome.Victory, end.Outcome);
                    if (id == "D") Assert.True(end.Enemies[0].CurrentHp < 92);
                    if (id is "dawn" or "keep")
                        Assert.Contains(result.CpuActionsBeforeResolution, a => a.CardDefinitionId == Dawn);
                    Assert.Equal(id == "only" ? 1 : 0, events.Sum(e => e.CarryLost));
                    if (id is "one" or "full" or "C3")
                    {
                        var fill = Assert.Single(events, e => e.Kind == "ultimate");
                        Assert.True(fill.Generated > 0 && fill.Generated == fill.Slots && fill.Remaining > 0);
                        Assert.Contains(events.Skip(events.IndexOf(fill) + 1), e => e.Kind == "use");
                        Assert.DoesNotContain(events, e => e.Kind == "budget" || e.Greedy);
                    }
                    continue;
                }
                rows.Add(JsonSerializer.Serialize(new
                {
                    id, cap, seed, goal = goal?.ToString(), win = end.Outcome == Outcome.Victory,
                    loss = hp - end.Allies[0].CurrentHp, enemy = end.Enemies.Sum(a => a.CurrentHp),
                    events, plans, actions = result.CpuActionsBeforeResolution.Select(a => a.SkillId ?? a.CardDefinitionId),
                }));
            }
        }
        if (path != null) File.WriteAllLines(path + ".fixed.jsonl", rows);
    }
}
