using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;
using Kit = RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// AUTO（探索 CPU）の攻撃対象を、手動のプレイと同じ決まりにそろえる（2026-12-16〜。docs/current-cpu-card-play-policy.md §2 の 7）:
/// 1 キャラの単体アタックは、ターンの終わりに「その時に選んでいる敵」1 体へ全部当たる。倒れたら残りは無駄になり、別の敵へは移らない。
/// 前は、CPU だけがカードごとに別の敵を指定でき、3 回の攻撃を敵 A と敵 B に分けられた。
/// </summary>
public class AutoTargetingParityTests
{
    private static readonly CardDefinition Strike = Card("t_strike", 1, CardType.Attack, Hit(6));
    private static readonly CardDefinition Guard = Card("t_guard", 1, CardType.Skill, Block(5));
    private static readonly CardDefinition Expose = Card(
        "t_expose", 1, CardType.Skill,
        new CardEffect("debuff", EffectScope.Single, EffectSide.Enemy, 1, Name: "vulnerable"));

    private static readonly CardDefinition EnemyHit10 = Card("e_hit10", 1, CardType.Attack, Hit(10, EffectScope.All));
    private static readonly CardDefinition EnemySingle9A = Card("e_single_a", 1, CardType.Attack, Hit(9));
    private static readonly CardDefinition EnemySingle9B = Card("e_single_b", 1, CardType.Attack, Hit(9));

    private static string?[] SingleTargets(BattleState state, int ally = 0) =>
        state.Allies[ally].AttackSingle.Hits.Select(hit => hit.TargetInstanceId).ToArray();

    private static int[] EnemyHp(BattleState state) => state.Enemies.Select(enemy => enemy.CurrentHp).ToArray();

    private static BattleState EndOfTurn(BattleState state, DataCatalog catalog) =>
        BattleEngine.PreviewQueuedTurnUntilTurnStart(state, QuietRng(), catalog);

    private static int?[] AttackTargets(BattleCpuPlanningResult result, string cardId, string participantId = Hero) =>
        result.Actions
            .Where(action => action.ParticipantId == participantId && action.CardDefinitionId == cardId)
            .Select(action => action.TargetEnemyIndex)
            .ToArray();

    // ------------------------------------------------------------------
    // エンジン: カードと一緒に対象を渡しても、対象の切り替えと同じ結果になる
    // ------------------------------------------------------------------

    [Fact]
    public void Playing_a_card_at_another_enemy_gives_the_same_result_as_switching_the_target_by_hand()
    {
        // 敵 A（HP 6）・敵 B（HP 12）。1 枚目を A、2・3 枚目を B へ。
        var catalog = Catalog(new[] { Strike });
        var start = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_strike", "t_strike" },
            enemies: new[] { new EnemySpec(6), new EnemySpec(12) });

        // 手動（画面）: 対象を選ぶ → カードを使う（カードの使用では対象を送らない）。
        var manual = BattleEngine.SetTarget(start, Hero, ActorSide.Enemy, 0);
        manual = BattleEngine.PlayCard(manual, Hero, 0, null, null, QuietRng(), catalog).Item1;
        manual = BattleEngine.SetTarget(manual, Hero, ActorSide.Enemy, 1);
        manual = BattleEngine.PlayCard(manual, Hero, 0, null, null, QuietRng(), catalog).Item1;
        manual = BattleEngine.PlayCard(manual, Hero, 0, null, null, QuietRng(), catalog).Item1;

        // CPU: カードの使用と一緒に対象を渡す。
        var cpu = start;
        foreach (int target in new[] { 0, 1, 1 })
            cpu = BattleEngine.PlayCard(cpu, Hero, 0, target, null, QuietRng(), catalog).Item1;

        Assert.Equal(SingleTargets(manual), SingleTargets(cpu));
        Assert.Equal(new[] { 6, 0 }, EnemyHp(EndOfTurn(manual, catalog)));
        Assert.Equal(EnemyHp(EndOfTurn(manual, catalog)), EnemyHp(EndOfTurn(cpu, catalog)));
    }

    [Fact]
    public void A_potion_thrown_at_another_enemy_moves_the_queued_attacks_too()
    {
        var bomb = BattleFixtures.Potion(
            "t_bomb", new CardEffect("attack", EffectScope.Single, EffectSide.Enemy, 4));
        var catalog = BattleFixtures.MinimalCatalog(cards: new[] { Strike }, potions: new[] { bomb });
        var state = BattleFixtures.MinimalState(
            enemies: ImmutableArray.Create(BattleFixtures.Goblin(slotIndex: 0), BattleFixtures.Goblin(slotIndex: 1)),
            hand: Kit.Cards("hand", new[] { "t_strike" }),
            potions: ImmutableArray.Create(bomb.Id));

        state = BattleEngine.PlayCard(state, 0, 0, null, QuietRng(), catalog).Item1;
        var item = Assert.Single(state.Backpack.Items);
        state = BattleEngine.UsePotion(state, item.Id, 1, null, QuietRng(), catalog).Item1;

        string second = state.Enemies[1].InstanceId;
        Assert.Equal(new[] { second, second }, SingleTargets(state));
    }

    // ------------------------------------------------------------------
    // AUTO
    // ------------------------------------------------------------------

    [Theory]
    [InlineData(6, 12)]
    [InlineData(6, 6)]
    [InlineData(12, 6)]
    [InlineData(6, 100)]
    public void Auto_never_splits_its_single_attacks_between_enemies(int hpA, int hpB)
    {
        // 6 ダメージが 3 枚。手動では 1 ターンに 1 体しか狙えない。余っても、もう 1 体へは回らない。
        var catalog = Catalog(new[] { Strike });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_strike", "t_strike" },
            enemies: new[] { new EnemySpec(hpA), new EnemySpec(hpB) });
        var greedy = PlanGreedy(state, catalog);
        // 貪欲法は余っても 3 枚とも使う。探索は、倒し切れた後の余る 1 枚は使わないことがある。
        Assert.Equal(3, greedy.State.Allies[0].AttackSingle.AddCount);

        foreach (var result in new[] { Plan(state, catalog), greedy })
        {
            Assert.Single(SingleTargets(result.State).Distinct());
            // 画面に出る対象（行動の記録）も、途中で変わらない。
            Assert.Single(AttackTargets(result, "t_strike").Distinct());
            var end = EndOfTurn(result.State, catalog);
            Assert.Equal(1, EnemyHp(end).Zip(new[] { hpA, hpB }).Count(pair => pair.First != pair.Second));
        }
    }

    [Fact]
    public void Auto_takes_the_enemy_that_wastes_less_when_it_can_finish_only_one()
    {
        // 敵 A（HP 6）と敵 B（HP 18）。どちらか 1 体しか倒せないなら、3 枚とも無駄にならない B を倒す。
        var catalog = Catalog(new[] { Strike });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_strike", "t_strike" },
            enemies: new[] { new EnemySpec(6), new EnemySpec(18) });

        var result = Plan(state, catalog);

        Assert.Equal(new[] { 6, 0 }, EnemyHp(EndOfTurn(result.State, catalog)));
    }

    [Fact]
    public void Auto_can_weaken_one_enemy_first_and_then_attack_it_with_everything()
    {
        // 対象を選ぶ弱体とアタックが混ざっても、アタックは 1 体にまとまる。
        var catalog = Catalog(new[] { Strike, Expose }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_expose", "t_strike" },
            enemies: new[] { new EnemySpec(40), new EnemySpec(18, "e_hit10") });

        var result = Plan(state, catalog);

        Assert.Single(SingleTargets(result.State).Distinct());
        Assert.False(EndOfTurn(result.State, catalog).Enemies[1].IsAlive);
    }

    [Fact]
    public void A_card_without_a_target_keeps_the_enemy_the_player_had_chosen()
    {
        // 手動で敵 B を狙って 1 枚使ってから AUTO。残りは対象を選ばないブロックだけ。予約済みの攻撃は B のまま。
        var catalog = Catalog(new[] { Strike, Guard }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_guard" },
            enemies: new[] { new EnemySpec(100, "e_hit10"), new EnemySpec(100) });
        state = BattleEngine.SetTarget(state, Hero, ActorSide.Enemy, 1);
        state = BattleEngine.PlayCard(state, Hero, 0, null, null, QuietRng(), catalog).Item1;

        foreach (var result in new[] { Plan(state, catalog), PlanGreedy(state, catalog) })
        {
            Assert.Equal(new[] { "t_guard" }, Played(result));
            Assert.Equal(new[] { state.Enemies[1].InstanceId }, SingleTargets(result.State));
        }
    }

    [Fact]
    public void Auto_stays_on_the_enemy_the_player_attacked_when_another_one_is_just_as_good()
    {
        // 同じ敵が 2 体。手動で後ろの枠の敵を狙って 1 枚使ってから AUTO。どちらを狙っても同じなら、対象を動かさない。
        var catalog = Catalog(new[] { Strike });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_strike" },
            enemies: new[] { new EnemySpec(100), new EnemySpec(100) });
        state = BattleEngine.SetTarget(state, Hero, ActorSide.Enemy, 1);
        state = BattleEngine.PlayCard(state, Hero, 0, null, null, QuietRng(), catalog).Item1;

        Assert.Equal(new int?[] { 1 }, AttackTargets(Plan(state, catalog), "t_strike"));
        Assert.Equal(new int?[] { 1 }, AttackTargets(PlanGreedy(state, catalog), "t_strike"));
    }

    // ------------------------------------------------------------------
    // 召喚ユニット・敵
    // ------------------------------------------------------------------

    [Fact]
    public void A_summoned_unit_keeps_one_target_and_does_not_move_the_heros_attacks()
    {
        var poke = Card("u_poke", 1, CardType.Attack, Hit(6));
        var unit = new UnitDefinition(
            "search_unit", "search_unit", "search_unit", 30,
            InitialMoveId: "",
            Moves: [],
            Deck: [new UnitDeckEntry(poke.Id)],
            InitialEnergy: 3,
            EnergyPerTurn: 3,
            DrawPerTurn: 3,
            HandLimit: 5,
            AiProfileId: UnitAiProfileIds.LowCostCombo);
        var small = Catalog(new[] { Strike, poke });
        var catalog = BattleFixtures.MinimalCatalog(
            cards: small.Cards.Values, enemies: small.Enemies.Values, units: new[] { unit });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike" },
            enemies: new[] { new EnemySpec(6), new EnemySpec(12), new EnemySpec(100) });
        var summon = BattleFixtures.SummonActor("search_unit_inst", unit.Id, slotIndex: 1, hp: 30) with
        {
            OwnerPlayerSlot = 0,
            OwnerActorInstanceId = state.Allies[0].InstanceId,
        };
        state = state with { Allies = state.Allies.Add(summon) };
        state = BattleCpuPlanningCoordinator.EnsureParticipants(state, QuietRng(), catalog);
        var seat = state.Participants.Single(participant => participant.ActorInstanceId == summon.InstanceId);
        state = BattleParticipantAccess.Replace(state, seat with
        {
            Energy = 3,
            Hand = Kit.Cards("unit",new[] { "u_poke", "u_poke", "u_poke" }),
            DrawPile = ImmutableArray<BattleCardInstance>.Empty,
            DiscardPile = ImmutableArray<BattleCardInstance>.Empty,
        });
        // 主人公は手動で敵 C を狙って 1 枚使ってある。
        state = BattleEngine.SetTarget(state, Hero, ActorSide.Enemy, 2);
        state = BattleEngine.PlayCard(state, Hero, 0, null, null, QuietRng(), catalog).Item1;

        foreach (var result in new[] { Plan(state, catalog), PlanGreedy(state, catalog) })
        {
            Assert.Equal(3, result.State.Allies[1].AttackSingle.AddCount);
            Assert.Single(SingleTargets(result.State, ally: 1).Distinct());
            Assert.Equal(new[] { state.Enemies[2].InstanceId }, SingleTargets(result.State));
        }
    }

    [Fact]
    public void A_card_controlled_enemy_wastes_its_later_attacks_when_its_target_falls()
    {
        // 敵は単体 9 ダメージのカードを 2 枚予約。前の枠の召喚（HP 5）が 1 枚目で倒れても、2 枚目は主人公へ移らない。
        var catalog = Catalog(System.Array.Empty<CardDefinition>(), new[] { EnemySingle9A, EnemySingle9B });
        var state = NewBattle(
            catalog,
            hand: System.Array.Empty<string>(),
            enemies: new EnemySpec(100, "e_single_a", "e_single_b"));
        var front = BattleFixtures.SummonActor("front", "wisp", slotIndex: 0, hp: 5);
        state = state with
        {
            Allies = ImmutableArray.Create(state.Allies[0] with { SlotIndex = 1 }, front),
        };
        Assert.Equal(2, state.Enemies[0].PlannedEffects.Count(planned => planned.Effect.Action == "attack"));

        var end = EndOfTurn(state, catalog);

        Assert.Equal(state.Allies[0].CurrentHp, end.Allies.Single(ally => ally.InstanceId == state.Allies[0].InstanceId).CurrentHp);
        Assert.DoesNotContain(end.Allies, ally => ally.InstanceId == "front" && ally.IsAlive);
    }
}
