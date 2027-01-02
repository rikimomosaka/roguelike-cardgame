using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;
using Kit = RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// カード 1 枚の中の対象指定は、いつも同じ 1 体（2026-12-16 決定。docs/current-battle-status-spec.md の「攻撃の対象」）:
/// 選んでいる敵が倒れていてアタックが別の敵へ向かう時は、同じカードの弱体・位相・条件も、その敵に付く。
/// 前は、アタックだけが別の敵へ移り、弱体は倒れた敵に付いたままだった。
/// </summary>
public class CardTargetUnityTests
{
    [Theory]
    [InlineData("guardian_basic_return_cut", 2, 3)]
    [InlineData("tactician_rare_two_way", 7, 8)]
    public void Support_is_immediate_but_attack_follows_the_last_enemy(string id, int block, int attack)
    {
        var data = GameCatalog();
        var state = NewBattle(data, [id], enemies: [new EnemySpec(100), new EnemySpec(100)]);
        state = state with { Allies = state.Allies.Add(BattleFixtures.SummonActor("pet", "minion", 1)) };
        state = BattleEngine.SetTarget(state, Hero, ActorSide.Ally, 1);
        (state, _) = BattleEngine.PlayCard(state, Hero, 0, 0, null, QuietRng(), data);
        state = BattleEngine.SetTarget(state, Hero, ActorSide.Ally, 0);
        state = BattleEngine.SetTarget(state, Hero, ActorSide.Enemy, 1);
        Assert.Equal(0, state.Allies[0].EffectiveBlock());
        Assert.Equal(block, state.Allies[1].EffectiveBlock());
        Assert.Equal([100, 100 - attack], EnemyHp(EndOfTurn(state, data)));
    }

    [Fact]
    public void Gate_lock_uses_both_selections_and_neither_effect_moves_after_play()
    {
        var data = GameCatalog();
        var state = NewBattle(data, ["guardian_common_gate_lock"], enemies: [new EnemySpec(100), new EnemySpec(100)]);
        state = state with { Allies = state.Allies.Add(BattleFixtures.SummonActor("pet", "minion", 1)) };
        (state, _) = BattleEngine.PlayCard(state, Hero, 0, 1, 1, QuietRng(), data);
        state = BattleEngine.SetTarget(state, Hero, ActorSide.Ally, 0);
        state = BattleEngine.SetTarget(state, Hero, ActorSide.Enemy, 0);
        Assert.Equal(3, state.Allies[1].EffectiveBlock());
        Assert.Equal(0, state.Enemies[0].GetStatus("weak"));
        Assert.Equal(1, state.Enemies[1].GetStatus("weak"));
    }

    [Fact]
    public void Unselected_targets_use_caster_and_front_enemy_independently()
    {
        var data = GameCatalog();
        var state = NewBattle(data, ["guardian_common_gate_lock"], enemies: [new EnemySpec(100), new EnemySpec(100)]);
        var ally = BattleFixtures.SummonActor("pet", "minion", 1);
        state = state with
        {
            Allies = [ally, state.Allies[0]],
            Enemies = [state.Enemies[1], state.Enemies[0]],
            Participants = [state.Participants[0] with { TargetAllyIndex = null, TargetEnemyIndex = null }],
            TargetAllyIndex = null, TargetEnemyIndex = null,
        };
        (state, _) = BattleEngine.PlayCard(state, Hero, 0, null, null, QuietRng(), data);
        Assert.Equal(3, state.Allies[1].EffectiveBlock());
        Assert.Equal(0, state.Allies[0].EffectiveBlock());
        Assert.Equal(1, state.Enemies[1].GetStatus("weak"));
    }

    private const string HeroActor = "hero_inst";

    private static CardEffect Debuff(string status, int amount) =>
        new("debuff", EffectScope.Single, EffectSide.Enemy, amount, Name: status);

    private static readonly CardEffect Expose = Debuff(BattleStatusIds.Vulnerable, 2);

    /// <summary>手札をほかに 1 枚捨てる（捨てる札を選ぶ）。手札が 2 枚以上あると選択待ちになる。</summary>
    private static readonly CardEffect ChooseDiscard =
        new("discard", EffectScope.Self, null, 1, Pile: "hand", Select: "choose");

    private static readonly CardDefinition Break = Card("t_break", 1, CardType.Attack, Expose, Hit(10));
    private static readonly CardDefinition BreakAfter = Card("t_break_after", 1, CardType.Attack, Hit(10), Expose);
    private static readonly CardDefinition Guard = Card("t_guard", 1, CardType.Skill, Block(5));
    private static readonly CardDefinition Echo = Card("t_echo", 1, CardType.Skill, Buff("afterimage", 1));

    private static int[] EnemyHp(BattleState state) => state.Enemies.Select(enemy => enemy.CurrentHp).ToArray();

    private static int[] Exposed(BattleState state) =>
        state.Enemies.Select(enemy => enemy.GetStatus(BattleStatusIds.Vulnerable)).ToArray();

    private static BattleState EndOfTurn(BattleState state, DataCatalog catalog) =>
        BattleEngine.PreviewQueuedTurnUntilTurnStart(state, QuietRng(), catalog);

    /// <summary>手動のプレイ: 敵を選び、手札を左から全部使う。</summary>
    private static BattleState PlayByHand(BattleState state, DataCatalog catalog, int target)
    {
        state = BattleEngine.SetTarget(state, Hero, ActorSide.Enemy, target);
        while (state.Participants.Single(participant => participant.ParticipantId == Hero).Hand.Length > 0)
            state = BattleEngine.PlayCard(state, Hero, 0, null, null, QuietRng(), catalog).Item1;
        return state;
    }

    private static ImmutableArray<CombatActor> Goblins(params int[] hp) =>
        hp.Select((value, index) => BattleFixtures.Goblin(slotIndex: index) with { CurrentHp = value, MaxHp = 100 })
            .ToImmutableArray();

    private static PlayedCardEffectSnapshot Record(string actorId, params CardEffect[] effects) =>
        new("t_source", "t_source_used", actorId, CardType.Attack, 1, 1, false,
            ImmutableArray<string>.Empty, effects.ToImmutableArray(), 1);

    /// <summary>残光の再実行が始まる直前（HP 0 の敵はもう倒れている。選んでいるのは先頭の敵）。</summary>
    private static BattleState BeforeReplay(int replays, CardEffect[] effects, params int[] enemyHp)
    {
        return BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(
                BattleFixtures.WithStatus(BattleFixtures.Hero(), BattleStatusIds.Afterimage, replays)),
            enemies: Goblins(enemyHp),
            phase: BattlePhase.PlayerAttacking) with
        {
            LastFinisherRecord = ImmutableArray.Create(Record(HeroActor, effects)),
        };
    }

    private static BattleState Replay(BattleState state, string actorId = HeroActor)
    {
        var (next, _, paused) = BattleEngine.ResolveAfterimageAtActorEnd(
            state, actorId, QuietRng(), Catalog(new[] { Break, Guard }), 0);
        Assert.False(paused);
        return next;
    }

    // ------------------------------------------------------------------
    // 残光の再実行（手動）
    // ------------------------------------------------------------------

    [Theory]
    [InlineData("t_break")]        // 弱体 → アタック
    [InlineData("t_break_after")]  // アタック → 弱体（アタックは効果の後にまとめて当たるので、同じ結果）
    public void A_replayed_card_exposes_the_enemy_its_attack_moves_to(string cardId)
    {
        // 手薄 2 + 10 ダメージのカードと残光 1。敵 A（HP 10）は予約の攻撃で倒れる。再実行は手薄もアタックも敵 B へ（10 × 1.5 = 15）。
        var catalog = Catalog(new[] { Break, BreakAfter, Echo });
        var state = NewBattle(
            catalog, hand: new[] { "t_echo", cardId },
            enemies: new[] { new EnemySpec(10), new EnemySpec(100) });

        var end = EndOfTurn(PlayByHand(state, catalog, target: 0), catalog);

        Assert.Equal(new[] { 0, 85 }, EnemyHp(end));
        Assert.True(Exposed(end)[1] > 0);
    }

    [Fact]
    public void Every_kind_of_single_target_effect_lands_on_the_attacked_enemy()
    {
        // 毒・まとめた弱体・位相も、アタックと同じ敵 B へ。倒れた敵 A には何も付かない。
        var effects = new[]
        {
            Hit(10),
            Debuff("poison", 3),
            new CardEffect("debuff", EffectScope.Single, EffectSide.Enemy, 0, StatusChanges: new[]
            {
                new StatusChange(BattleStatusIds.Weak, 1),
                new StatusChange(BattleStatusIds.Strength, -2),
            }),
            new CardEffect("setPhase", EffectScope.Single, EffectSide.Enemy, 0, Name: "calm"),
        };

        var after = Replay(BeforeReplay(1, effects, 0, 100, 100));

        Assert.Equal(new[] { 0, 90, 100 }, EnemyHp(after));
        Assert.Equal(new[] { 0, 3, 0 }, after.Enemies.Select(enemy => enemy.GetStatus("poison")));
        Assert.Equal(new[] { 0, 1, 0 }, after.Enemies.Select(enemy => enemy.GetStatus(BattleStatusIds.Weak)));
        Assert.Equal(new[] { 0, -2, 0 }, after.Enemies.Select(enemy => enemy.GetStatus(BattleStatusIds.Strength)));
        Assert.Equal(
            new[] { ActorPhase.None, ActorPhase.Calm, ActorPhase.None },
            after.Enemies.Select(enemy => enemy.Phase));
    }

    [Fact]
    public void A_condition_on_the_target_reads_the_same_enemy()
    {
        // 「手薄 2。対象が手薄なら 10 ダメージ」。条件も、手薄を付けた敵 B を見る。
        var effects = new[]
        {
            Expose,
            Hit(10) with
            {
                Condition = new EffectCondition(EffectConditions.TargetHasStatus, Name: BattleStatusIds.Vulnerable),
            },
        };

        var after = Replay(BeforeReplay(1, effects, 0, 100));

        Assert.Equal(new[] { 0, 85 }, EnemyHp(after));
    }

    [Fact]
    public void Each_replayed_card_keeps_one_target_of_its_own()
    {
        // 残光 2。1 回目は敵 B（HP 10）に手薄 + アタックで倒す。2 回目は敵 C に手薄 + アタック。
        var after = Replay(BeforeReplay(2, new[] { Expose, Hit(10) }, 0, 10, 100));

        Assert.Equal(new[] { 0, 0, 85 }, EnemyHp(after));
        Assert.Equal(new[] { 0, 2, 2 }, Exposed(after));
    }

    [Fact]
    public void A_replayed_card_stays_on_the_chosen_enemy_while_it_lives()
    {
        var state = BeforeReplay(1, new[] { Expose, Hit(10) }, 100, 100) with { TargetEnemyIndex = 1 };

        var after = Replay(state);

        Assert.Equal(new[] { 100, 85 }, EnemyHp(after));
        Assert.Equal(new[] { 0, 2 }, Exposed(after));
    }

    [Fact]
    public void A_replayed_card_keeps_its_target_across_a_choice()
    {
        // 「手薄 2・手札を選んで 1 枚捨てる・10 ダメージ」+ 残光 2。選択待ちを挟んでも、1 枚ごとに同じ 1 体。
        var effects = new[] { Expose, ChooseDiscard, Hit(10) };
        var state = BeforeReplay(2, effects, 0, 10, 100) with
        {
            Hand = Kit.Cards("hand", new[] { "t_guard", "t_guard", "t_guard" }),
        };
        var catalog = Catalog(new[] { Break, Guard });

        var (current, _, paused) = BattleEngine.ResolveAfterimageAtActorEnd(
            state, HeroActor, QuietRng(), catalog, 0);
        Assert.True(paused);
        Assert.Equal(new[] { 0, 2, 0 }, Exposed(current));

        for (int guard = 0; guard < 4 && current.PendingCardPlay is { } pending; guard++)
        {
            current = BattleEngine.ResolveCardChoice(
                current, pending.Choice.CandidateInstanceIds.Take(1).ToImmutableArray(),
                QuietRng(), catalog).Item1;
        }

        Assert.Null(current.PendingCardPlay);
        Assert.Equal(new[] { 0, 0, 85 }, EnemyHp(current));
        Assert.Equal(new[] { 0, 2, 2 }, Exposed(current));
    }

    // ------------------------------------------------------------------
    // 伏策（敵の攻撃の前に、その場で当たる）
    // ------------------------------------------------------------------

    [Theory]
    [InlineData("plain")]
    [InlineData("choice")]    // 途中で捨てる札を選ぶ
    [InlineData("engraved")]  // 手薄はカード本来の効果ではなく、刻印した効果（発動時に、カードの効果の後で実行する）
    public void A_contingency_before_the_enemy_attack_keeps_one_target(string kind)
    {
        bool withChoice = kind == "choice";
        var trigger = new ContingencyTriggerDefinition(ContingencyTriggerTiming.BeforeEnemyAttack, null);
        var effects = kind switch
        {
            "choice" => new[] { Expose, ChooseDiscard, Hit(10) },
            "engraved" => new[] { Hit(10) },
            _ => new[] { Expose, Hit(10) },
        };
        var definition = new CardDefinition(
            "t_counter", "t_counter", null, CardRarity.Common, CardType.Skill,
            Cost: 0, UpgradedCost: null, Effects: effects, UpgradedEffects: null, Keywords: null,
            Abilities: new CardAbilityDefinition[] { new ContingencyAbilityDefinition(trigger) });
        var catalog = Catalog(new[] { definition, Guard });
        var armed = Kit.Cards("armed", new[] { "t_counter" })[0];
        if (kind == "engraved")
            armed = armed with { Augments = ImmutableArray.Create(CardAugment.ForEffect(Expose)) };
        var state = BattleFixtures.MinimalState(
            enemies: Goblins(0, 100), phase: BattlePhase.EnemyAttacking,
            hand: Kit.Cards("hand", new[] { "t_guard", "t_guard" })) with
        {
            ExhaustPile = ImmutableArray.Create(armed),
            ArmedContingencies = ImmutableArray.Create(
                new ArmedContingency("armed_0_t_counter", HeroActor, trigger, 1)),
        };

        var result = ContingencyResolutionEngine.ResolveBeforeEnemyAttack(state, QuietRng(), catalog);
        var after = result.State;
        Assert.Equal(withChoice, result.PausedForChoice);
        if (after.PendingCardPlay is { } pending)
        {
            after = BattleEngine.ResolveCardChoice(
                after, pending.Choice.CandidateInstanceIds.Take(1).ToImmutableArray(),
                QuietRng(), catalog).Item1;
        }

        Assert.Equal(new[] { 0, 85 }, EnemyHp(after));
        Assert.Equal(new[] { 0, 2 }, Exposed(after));
    }

    // ------------------------------------------------------------------
    // AUTO・召喚ユニット
    // ------------------------------------------------------------------

    [Fact]
    public void Auto_counts_on_the_debuff_that_follows_the_replayed_attack()
    {
        // HP 15 の敵が 2 体。手薄 + 10 ダメージ（= 15）と残光で、2 体とも倒せる（手薄が付いてこなければ 2 体目は 5 残る）。
        var enemyHit = Card("e_hit10", 1, CardType.Attack, Hit(10, EffectScope.All));
        var catalog = Catalog(new[] { Break, Echo, Guard }, new[] { enemyHit });
        var state = NewBattle(
            catalog, hand: new[] { "t_guard", "t_break", "t_echo" }, energy: 2,
            enemies: new[] { new EnemySpec(15, "e_hit10"), new EnemySpec(15, "e_hit10") });

        var result = Plan(state, catalog);

        Assert.Equal(new[] { 0, 0 }, EnemyHp(EndOfTurn(result.State, catalog)));
        Assert.DoesNotContain("t_guard", Played(result));
    }

    [Fact]
    public void A_summoned_units_replay_keeps_one_target_and_leaves_the_heros_choice_alone()
    {
        // 召喚ユニットは敵 A（倒れた）を、主人公は敵 C を選んでいる。ユニットの再実行は、手薄もアタックも敵 B へ。
        var unit = new UnitDefinition(
            "search_unit", "search_unit", "search_unit", 30,
            InitialMoveId: "", Moves: [], Deck: [new UnitDeckEntry("t_break")],
            InitialEnergy: 3, EnergyPerTurn: 3, DrawPerTurn: 3, HandLimit: 5,
            AiProfileId: UnitAiProfileIds.LowCostCombo);
        var small = Catalog(new[] { Break });
        var catalog = BattleFixtures.MinimalCatalog(
            cards: small.Cards.Values, enemies: small.Enemies.Values, units: new[] { unit });
        var state = NewBattle(
            catalog, hand: new string[0],
            enemies: new[] { new EnemySpec(10), new EnemySpec(100), new EnemySpec(100) });
        var summon = BattleFixtures.WithStatus(
            BattleFixtures.SummonActor("search_unit_inst", unit.Id, slotIndex: 1, hp: 30),
            BattleStatusIds.Afterimage, 1) with
        {
            OwnerPlayerSlot = 0,
            OwnerActorInstanceId = HeroActor,
        };
        state = state with { Allies = state.Allies.Add(summon) };
        state = BattleCpuPlanningCoordinator.EnsureParticipants(state, QuietRng(), catalog);
        state = BattleEngine.SetTarget(state, Hero, ActorSide.Enemy, 2);
        var seat = state.Participants.Single(participant => participant.ActorInstanceId == summon.InstanceId);
        state = BattleParticipantAccess.Replace(state, seat with
        {
            TargetEnemyIndex = 0,
            LastFinisherRecord = ImmutableArray.Create(Record(summon.InstanceId, Expose, Hit(10))),
        });
        state = state with
        {
            Phase = BattlePhase.PlayerAttacking,
            Enemies = state.Enemies.SetItem(0, state.Enemies[0] with { CurrentHp = 0 }),
        };

        var after = BattleEngine.ResolveAfterimageAtActorEnd(
            state, summon.InstanceId, QuietRng(), catalog, 0).State;

        Assert.Equal(new[] { 0, 85, 100 }, EnemyHp(after));
        Assert.Equal(new[] { 0, 2, 0 }, Exposed(after));
        Assert.Equal(2, after.Participants.Single(participant => participant.ParticipantId == Hero).TargetEnemyIndex);
    }

    // ------------------------------------------------------------------
    // 敵のカード
    // ------------------------------------------------------------------

    /// <summary>主人公（並びの先頭・枠 1）の前の枠 0 に、召喚の味方が立っている。選んでいる味方は主人公。</summary>
    private static BattleState WithFrontAlly(BattleState state, int frontHp) => state with
    {
        Allies = ImmutableArray.Create(
            state.Allies[0] with { SlotIndex = 1 },
            BattleFixtures.SummonActor("front", "wisp", slotIndex: 0, hp: frontHp)),
        TargetAllyIndex = 0,
    };

    private static CombatActor Ally(BattleState state, string id) =>
        state.Allies.Single(ally => ally.InstanceId == id);

    [Fact]
    public void An_enemy_card_weakens_the_ally_it_attacks_and_not_the_one_the_player_selected()
    {
        var curse = Card("e_curse", 1, CardType.Attack, Debuff(BattleStatusIds.Weak, 2), Hit(5));
        var catalog = Catalog(new CardDefinition[0], new[] { curse });
        var state = WithFrontAlly(
            NewBattle(catalog, hand: new string[0], enemies: new EnemySpec(100, "e_curse")), frontHp: 30);
        Assert.Equal(2, state.Enemies[0].PlannedEffects.Length);

        var end = EndOfTurn(state, catalog);

        Assert.Equal(25, Ally(end, "front").CurrentHp);
        Assert.Equal(2, Ally(end, "front").GetStatus(BattleStatusIds.Weak));
        Assert.Equal(0, Ally(end, HeroActor).GetStatus(BattleStatusIds.Weak));
        // プレイヤーが選んでいる味方は変えない。
        Assert.Equal(0, end.TargetAllyIndex);
    }

    [Fact]
    public void An_enemy_debuff_is_wasted_with_the_later_hits_when_the_attacked_ally_falls()
    {
        // 1 回の行動で「9 ダメージ → 萎縮」。前の枠の味方（HP 5）が倒れたら、萎縮も主人公へは移らない（連続攻撃の残りと同じ）。
        var enemy = new EnemyDefinition(
            "goblin", "Goblin", "img", 100, new EnemyPool(1, EnemyTier.Normal), "swing",
            new[]
            {
                new MoveDefinition(
                    "swing", MoveKind.Attack, new[] { Hit(9), Debuff(BattleStatusIds.Weak, 2) }, "swing"),
            });
        var catalog = BattleFixtures.MinimalCatalog(enemies: new[] { enemy });
        var state = WithFrontAlly(BattleFixtures.MinimalState(phase: BattlePhase.EnemyAttacking), frontHp: 5);

        var (after, events) = EnemyAttackingResolver.Resolve(state, QuietRng(), catalog);

        Assert.Equal(70, Ally(after, HeroActor).CurrentHp);
        Assert.Equal(0, Ally(after, HeroActor).GetStatus(BattleStatusIds.Weak));
        Assert.DoesNotContain(events, battleEvent => battleEvent.Kind == BattleEventKind.ApplyStatus);
    }

    // ------------------------------------------------------------------
    // アーツ・レリック・特性・登場時行動
    // ------------------------------------------------------------------

    [Fact]
    public void An_effect_fired_by_a_kill_picks_one_living_enemy_for_everything()
    {
        // ターン開始時の毒で、選んでいる敵 A が倒れる。「敵を倒した時: 手薄 2・10 ダメージ」は、どちらも敵 B へ。
        var relic = BattleFixtures.Relic("t_avenger", "OnEnemyDeath", true, Expose, Hit(10));
        var catalog = BattleFixtures.MinimalCatalog(relics: new[] { relic });
        var enemies = Goblins(3, 100);
        var state = BattleFixtures.MinimalState(
            enemies: enemies.SetItem(0, BattleFixtures.WithPoison(enemies[0], 3)),
            ownedRelicIds: ImmutableArray.Create(relic.Id));

        var (after, _) = TurnStartProcessor.Process(state, QuietRng(), catalog);

        Assert.Equal(new[] { 0, 2 }, Exposed(after));
        Assert.Equal(
            new[] { after.Enemies[1].InstanceId },
            after.Allies[0].AttackSingle.Hits.Select(hit => hit.TargetInstanceId));
    }

    [Fact]
    public void An_arts_card_and_a_trait_fired_by_a_kill_also_reach_a_living_enemy()
    {
        const string characterId = "striker_cain";
        var real = EmbeddedDataLoader.LoadCatalog();
        var arts = Card("t_arts", 1, CardType.Power, Expose with { Trigger = "OnEnemyDeath" });
        var catalog = real with
        {
            Cards = new Dictionary<string, CardDefinition>(real.Cards) { [arts.Id] = arts },
            Characters = new Dictionary<string, CharacterDefinition>(real.Characters)
            {
                [characterId] = real.Characters[characterId] with
                {
                    Trait = new CharacterTraitDefinition(
                        "t", "T", CharacterTraitTrigger.OnEnemyDeath, new[] { Debuff("poison", 3) }),
                },
            },
        };
        var state = BattleFixtures.MinimalState(enemies: Goblins(0, 100)) with
        {
            CharacterId = characterId,
            PowerCards = ImmutableArray.Create(BattleFixtures.MakeBattleCard(arts.Id, "arts_1")),
        };

        var (after, _) = PowerTriggerProcessor.FireOnEnemyDeath(
            state, state.Enemies[0].InstanceId, catalog, QuietRng(), 0);

        Assert.Equal(new[] { 0, 2 }, Exposed(after));
        Assert.Equal(new[] { 0, 3 }, after.Enemies.Select(enemy => enemy.GetStatus("poison")));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void An_on_hit_attack_that_moves_on_takes_its_debuff_along(bool asArts)
    {
        // 5 ダメージで敵 A が倒れる。「当たった時: 手薄 2・10 ダメージ」のアタックは敵 B へ移るので、手薄も敵 B へ。
        var after = ResolveHitWith(asArts, Expose, Hit(10));

        Assert.Equal(new[] { 0, 85 }, EnemyHp(after));
        Assert.Equal(new[] { 0, 2 }, Exposed(after));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void An_on_hit_debuff_alone_never_jumps_to_an_enemy_that_was_not_hit(bool asArts)
    {
        // 「当たった敵に手薄 2」だけの効果は、当たった敵の物。その敵が倒れても、当たっていない敵 B へは移らない。
        var after = ResolveHitWith(asArts, Expose);

        Assert.Equal(new[] { 0, 100 }, EnemyHp(after));
        Assert.Equal(0, Exposed(after)[1]);
    }

    private static BattleState ResolveHitWith(bool asArts, params CardEffect[] onHit)
    {
        var effects = onHit.Select(effect => effect with { Trigger = "OnHit" }).ToArray();
        var arts = Card("t_arts", 1, CardType.Power, effects);
        var relic = BattleFixtures.Relic("t_relic", "OnHit", true, effects);
        var state = BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(
                BattleFixtures.Hero() with { AttackSingle = AttackPool.Empty.Add(5) }),
            enemies: Goblins(5, 100),
            phase: BattlePhase.PlayerAttacking,
            ownedRelicIds: asArts ? ImmutableArray<string>.Empty : ImmutableArray.Create(relic.Id)) with
        {
            PowerCards = asArts
                ? ImmutableArray.Create(BattleFixtures.MakeBattleCard(arts.Id, "arts_1"))
                : ImmutableArray<BattleCardInstance>.Empty,
        };
        return PlayerAttackingResolver.Resolve(
            state, QuietRng(),
            BattleFixtures.MinimalCatalog(cards: new[] { arts }, relics: new[] { relic })).Item1;
    }

    [Fact]
    public void An_allys_opening_action_skips_an_enemy_that_already_fell()
    {
        // 敵の登場時行動の間に（反射などで）敵 A が倒れた後、味方の登場時行動「手薄 2・10 ダメージ」。どちらも敵 B へ。
        var character = new CharacterDefinition(
            "default", "Hero", 70, 99, 3, new[] { "t_break" }, OpeningActions: new[] { "t_break" });
        var catalog = BattleFixtures.MinimalCatalog(cards: new[] { Break }) with
        {
            Characters = new Dictionary<string, CharacterDefinition> { ["default"] = character },
        };
        var state = BattleFixtures.MinimalState(enemies: Goblins(0, 100)) with { CharacterId = "default" };
        var events = new List<BattleEvent>();
        int order = 0;

        var after = EnemyOpeningActions.Apply(state, events, ref order, QuietRng(), catalog);

        Assert.Equal(new[] { 0, 2 }, Exposed(after));
        Assert.Equal(
            new[] { after.Enemies[1].InstanceId },
            after.Allies[0].AttackSingle.Hits.Select(hit => hit.TargetInstanceId));
    }
}
