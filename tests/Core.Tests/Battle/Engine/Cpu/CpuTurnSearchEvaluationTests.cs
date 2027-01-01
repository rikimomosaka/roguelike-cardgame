using System;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// CPU の探索の評価（2026-12-13〜。docs/current-cpu-card-play-policy.md）。優先順位は
/// 「勝ち切る > 被ダメージを減らす > 与ダメージ・査定の点」。勝ち切れる時を除き、少し受けて火力を上げるより、
/// 受けずにほどほどの火力の方を選ぶ。ターン終了時の位相・残光でやり直す攻撃・次のターンへ残る物（バフ・手札に残るカード）も点に入る。
/// どのテストも、判断が分かれるカードをその場で決めて使う（ゲームのデータの数値には頼らない）。
/// </summary>
public class CpuTurnSearchEvaluationTests
{
    private static readonly CardDefinition Strike = Card("t_strike", 1, CardType.Attack, Hit(6));
    private static readonly CardDefinition Guard = Card("t_guard", 1, CardType.Skill, Block(8));
    private static readonly CardDefinition EnemyHit8 = Card("e_hit8", 1, CardType.Attack, Hit(8, EffectScope.All));
    private static readonly CardDefinition EnemyHit4 = Card("e_hit4", 1, CardType.Attack, Hit(4, EffectScope.All));
    private static readonly CardDefinition EnemyHit10 = Card("e_hit10", 1, CardType.Attack, Hit(10, EffectScope.All));
    private static readonly CardDefinition EnemyHit12 = Card("e_hit12", 1, CardType.Attack, Hit(12, EffectScope.All));

    private static CardEffect SetPhase(string phase) => new("setPhase", EffectScope.Self, null, 0, Name: phase);

    private static CombatActor HeroOf(BattleState state) => state.Allies.Single(ally => ally.DefinitionId == "hero");

    // ------------------------------------------------------------------
    // 優先順位: 勝ち切る > 被ダメージ > 与ダメージ
    // ------------------------------------------------------------------

    [Fact]
    public void Rain_makes_unusable_charge_a_liability_even_if_block_absorbs_this_strike()
    {
        var charged = Card("charged", 1, CardType.Attack, Hit(6), Block(4),
            new CardEffect("gainCharge", EffectScope.Self, null, 2));
        var catalog = Catalog([charged, Strike]);
        var state = NewBattle(catalog, hand: [charged.Id, Strike.Id], energy: 1)
            with { FieldId = FieldRules.Rain };

        Assert.Equal(Strike.Id, Assert.Single(StepIds(PlanOnce(state, catalog))));
        var immune = state.Allies[0] with { LightningImmune = true };
        Assert.Equal(charged.Id, Assert.Single(StepIds(PlanOnce(state with { Allies = [immune] }, catalog))));
    }

    [Fact]
    public void Discharge_progress_is_most_valuable_just_before_the_threshold()
    {
        var bolt = Card("bolt", 1, CardType.Attack, Hit(8, EffectScope.All) with { Discharge = 3 });
        var catalog = Catalog([], [bolt]);
        var state = NewBattle(catalog, hand: []);
        var context = CpuEvaluationContext.Create(state, ActorSide.Ally, state.Allies[0].InstanceId, Hero, catalog);
        double Threat(int charge) => -CpuStateEvaluator.Evaluate(state with
        {
            Enemies = [state.Enemies[0] with { Charge = charge }],
        }, context);

        Assert.True(Threat(3) - Threat(2) > Threat(1) - Threat(0));
        Assert.True(Threat(3) - Threat(2) > Threat(4) - Threat(3));
    }

    [Theory]
    [InlineData(0, "multi")]
    [InlineData(2, "t_strike")]
    [InlineData(3, null)]
    public void Weighs_multi_single_and_no_hit_against_reflection(int reflect, string? expected)
    {
        var multi = Card("multi", 1, CardType.Attack, Hit(4), Hit(4));
        var catalog = Catalog([multi, Strike]);
        var state = NewBattle(catalog, hand: [multi.Id, Strike.Id], energy: 1);
        var enemy = state.Enemies[0];
        if (reflect > 0)
            state = state with { Enemies = [enemy with { Statuses = enemy.Statuses.Add("reflect", reflect) }] };
        var steps = StepIds(PlanOnce(state, catalog));
        if (expected == null) Assert.Empty(steps);
        else Assert.Equal(expected, Assert.Single(steps));
    }

    [Fact]
    public void Remaining_reflection_depends_on_survival_and_crack_on_defense()
    {
        var catalog = Catalog([]);
        var state = NewBattle(catalog, hand: []);
        var context = CpuEvaluationContext.Create(state, ActorSide.Ally, state.Allies[0].InstanceId, Hero, catalog);
        double Delta(CombatActor actor, string status)
        {
            double Score(CombatActor a) => CpuStateEvaluator.Evaluate(state with { Allies = [a] }, context);
            return Score(actor with { Statuses = actor.Statuses.Add(status, 2) }) - Score(actor);
        }
        var hero = state.Allies[0];
        Assert.True(Delta(hero, "reflect") > Delta(hero with { CurrentHp = 1 }, "reflect"));
        Assert.True(Delta(hero with { DefensePower = 12 }, "crack") < Delta(hero with { DefensePower = 3 }, "crack"));
    }

    [Fact]
    public void Prefers_no_damage_with_modest_offense_over_more_offense_with_some_damage()
    {
        // 敵の予告は 8 ダメージ。エナジー 1 で、どちらか 1 枚:
        //   14 ダメージ              = 14 与えて 8 受ける
        //   ブロック 8 + 4 ダメージ = 4 与えて 0 受ける
        // 勝ち切れないので、受けない方を選ぶ。
        var heavy = Card("t_heavy", 1, CardType.Attack, Hit(14));
        var safe = Card("t_safe", 1, CardType.Attack, Block(8), Hit(4));
        var catalog = Catalog(new[] { heavy, safe }, new[] { EnemyHit8 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_heavy", "t_safe" },
            energy: 1,
            enemies: new EnemySpec(100, "e_hit8"));

        Assert.Equal(new[] { "t_safe" }, Played(Plan(state, catalog)));
        // 貪欲法は手札の左から（比べるための確認）。
        Assert.Equal(new[] { "t_heavy" }, Played(PlanGreedy(state, catalog)));
    }

    [Fact]
    public void Goes_all_in_when_the_bigger_hit_finishes_the_battle()
    {
        // 上と同じ手札。敵の HP が 14 なら、14 ダメージで倒し切れる（倒せば 8 ダメージも来ない）。
        var heavy = Card("t_heavy", 1, CardType.Attack, Hit(14));
        var safe = Card("t_safe", 1, CardType.Attack, Block(8), Hit(4));
        var catalog = Catalog(new[] { heavy, safe }, new[] { EnemyHit8 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_safe", "t_heavy" },
            energy: 1,
            enemies: new EnemySpec(14, "e_hit8"));

        Assert.Equal(new[] { "t_heavy" }, Played(Plan(state, catalog)));
        Assert.Equal(new[] { "t_safe" }, Played(PlanGreedy(state, catalog)));
    }

    [Fact]
    public void Low_hp_makes_it_block_where_it_would_attack_at_full_hp()
    {
        // 敵の予告は 4 ダメージ。エナジー 1 で、12 ダメージを与えるか、4 ダメージを防ぐか。
        // HP が満タンなら 12 ダメージの方が得。HP が残り少ないと、同じ 4 ダメージが重くなる（防ぐ方を選ぶ）。
        var big = Card("t_big", 1, CardType.Attack, Hit(12));
        var smallGuard = Card("t_small_guard", 1, CardType.Skill, Block(4));
        var catalog = Catalog(new[] { big, smallGuard }, new[] { EnemyHit4 });

        string[] PlayedAt(int hp) => Played(Plan(
            NewBattle(
                catalog,
                hand: new[] { "t_big", "t_small_guard" },
                energy: 1,
                heroHp: hp,
                heroMaxHp: 70,
                enemies: new EnemySpec(100, "e_hit4")),
            catalog));

        Assert.Equal(new[] { "t_big" }, PlayedAt(70));
        Assert.Equal(new[] { "t_small_guard" }, PlayedAt(12));
    }

    [Fact]
    public void Kills_the_attacker_to_stop_its_attack_instead_of_blocking_it()
    {
        // 敵 A（HP 6・10 ダメージを予告）と敵 B（HP 100・何もしない）。エナジー 1 で、6 ダメージかブロック 8 か。
        // A を倒せば攻撃そのものが来ない（ブロックでは 2 受ける）。
        var catalog = Catalog(new[] { Strike, Guard }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_guard", "t_strike" },
            energy: 1,
            enemies: new[] { new EnemySpec(6, "e_hit10"), new EnemySpec(100) });

        var result = Plan(state, catalog);

        Assert.Equal(new[] { "t_strike" }, Played(result));
        Assert.Equal(0, result.Actions.Single(action => action.ParticipantId == Hero).TargetEnemyIndex);
    }

    [Fact]
    public void Does_not_spend_block_on_a_turn_without_an_attack()
    {
        // 敵は何も予告していない。ブロックしても何も防がないので、アタックを選ぶ。
        var catalog = Catalog(new[] { Strike, Guard });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_guard", "t_strike" },
            energy: 1,
            enemies: new EnemySpec(100));

        Assert.Equal(new[] { "t_strike" }, Played(Plan(state, catalog)));
        // 貪欲法は手札の左から（比べるための確認）。
        Assert.Equal(new[] { "t_guard" }, Played(PlanGreedy(state, catalog)));
    }

    // ------------------------------------------------------------------
    // 被ダメージは味方全体で数える
    // ------------------------------------------------------------------

    private static readonly CardDefinition SelfGuard = Card("t_self_guard", 1, CardType.Skill, Block(6));
    private static readonly CardDefinition PartyGuard = Card(
        "t_party_guard", 1, CardType.Skill, new CardEffect("block", EffectScope.All, EffectSide.Ally, 5));
    private static readonly CardDefinition EnemyHit6 = Card("e_hit6", 1, CardType.Attack, Hit(6, EffectScope.All));

    /// <summary>敵が全体へ 6 ダメージを予告している場面。エナジー 1 で、自分だけブロック 6 か、味方全体にブロック 5 か。</summary>
    private static BattleState GuardChoice(DataCatalog catalog, params CombatActor[] otherAllies)
    {
        var state = NewBattle(
            catalog,
            hand: new[] { "t_self_guard", "t_party_guard" },
            energy: 1,
            enemies: new EnemySpec(100, "e_hit6"));
        return state with { Allies = state.Allies.AddRange(otherAllies) };
    }

    [Fact]
    public void Blocks_only_for_itself_when_it_is_alone()
    {
        // 1 人なら、自分のブロックが多い方（6 を全部防ぐ）。
        var catalog = Catalog(new[] { SelfGuard, PartyGuard }, new[] { EnemyHit6 });

        Assert.Equal(new[] { "t_self_guard" }, Played(Plan(GuardChoice(catalog), catalog)));
    }

    [Fact]
    public void Counts_the_damage_a_summon_takes_when_choosing_what_to_block()
    {
        // 召喚がいると、自分だけ防げば召喚が 6 受ける。全体にブロック 5 なら、自分が 1・召喚が 1 受けるだけ。
        // 召喚の HP は主人公の半分の重みで数える。それでも、合計では全体を守る方が受けるダメージが少ない。
        var catalog = Catalog(new[] { SelfGuard, PartyGuard }, new[] { EnemyHit6 });
        var summon = BattleFixtures.SummonActor("pet_inst", "t_pet", slotIndex: 1, hp: 30);

        var result = Plan(GuardChoice(catalog, summon), catalog);

        Assert.Equal(new[] { "t_party_guard" }, Played(result));
    }

    [Fact]
    public void Counts_the_damage_another_hero_takes_as_much_as_its_own()
    {
        // もう 1 人の主人公（パーティのメンバー）は、自分と同じ重みで数える。
        var catalog = Catalog(new[] { SelfGuard, PartyGuard }, new[] { EnemyHit6 });
        var teammate = BattleFixtures.SummonActor("hero_b_inst", "hero", slotIndex: 1, hp: 70);

        var result = Plan(GuardChoice(catalog, teammate), catalog);

        Assert.Equal(new[] { "t_party_guard" }, Played(result));
    }

    // ------------------------------------------------------------------
    // ターン終了時の位相
    // ------------------------------------------------------------------

    [Fact]
    public void Ends_the_turn_in_calm_when_only_the_calm_block_holds_the_attack()
    {
        // 敵の予告は 12 ダメージ。ブロック 8 は、静（ブロック 1.5 倍）で終えれば 12 になって受け切れる。
        // アタックを使うと静が解除されるので、ブロック + 静で終える（アタックは使わない）。
        var calm = Card("t_calm", 1, CardType.Skill, SetPhase("calm"));
        var catalog = Catalog(new[] { Strike, Guard, calm }, new[] { EnemyHit12 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_guard", "t_calm" },
            energy: 2,
            enemies: new EnemySpec(100, "e_hit12"));

        var result = Plan(state, catalog);

        Assert.Equal(
            new[] { "t_calm", "t_guard" },
            Played(result).OrderBy(id => id, StringComparer.Ordinal).ToArray());
        Assert.Equal(ActorPhase.Calm, HeroOf(result.State).Phase);
    }

    [Fact]
    public void Leaves_calm_to_attack_when_no_attack_is_coming()
    {
        // 同じ手札でも、敵が何も予告していなければ、静で終える理由が無い（静のアタックは 0.5 倍）。
        // 静のままアタックを予約すると弱くなるので、静にするカードは使わずにアタックを使う。
        var calm = Card("t_calm", 1, CardType.Skill, SetPhase("calm"));
        var catalog = Catalog(new[] { Strike, calm });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_calm", "t_strike", "t_strike" },
            energy: 2,
            enemies: new EnemySpec(100));

        var result = Plan(state, catalog);

        Assert.Equal(new[] { "t_strike", "t_strike" }, Played(result));
        Assert.Equal(ActorPhase.None, HeroOf(result.State).Phase);
    }

    [Fact]
    public void Keeps_motion_until_the_end_of_the_turn_by_using_the_skill_first()
    {
        // 動（アタック 1.5 倍）は、アタック以外を使うと解除される。倍率は攻撃を当てる時（ターンの終わり）の位相で決まるので、
        // スキルは動になる前に使い、動のままターンを終える。貪欲法は安い順なので、先に動になってからスキルで解除してしまう。
        var motion = Card("t_motion", 0, CardType.Attack, Hit(4), SetPhase("motion"));
        var focus = Card("t_focus", 1, CardType.Skill, Buff("dexterity", 1));
        var catalog = Catalog(new[] { Strike, motion, focus });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_motion", "t_focus", "t_strike", "t_strike" },
            energy: 3,
            enemies: new EnemySpec(200));

        var search = Plan(state, catalog);
        var greedy = PlanGreedy(state, catalog);

        Assert.Equal(ActorPhase.None, HeroOf(greedy.State).Phase);
        Assert.Equal(ActorPhase.Motion, HeroOf(search.State).Phase);
        var played = Played(search);
        Assert.Equal(4, played.Length);
        Assert.True(Array.IndexOf(played, "t_focus") < Array.IndexOf(played, "t_motion"));
    }

    [Fact]
    public void Does_not_end_in_motion_when_that_lets_the_attack_through()
    {
        // 敵の予告は 8 ダメージ。ブロック 8 で受け切れるが、動（ブロック 0.5 倍）で終えると 4 しか防げない。
        // 動にするアタック（4 ダメージ）は使わず、ふつうのアタックとブロックにする。
        var motion = Card("t_motion", 1, CardType.Attack, Hit(4), SetPhase("motion"));
        var catalog = Catalog(new[] { Strike, Guard, motion }, new[] { EnemyHit8 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_motion", "t_guard", "t_strike" },
            energy: 2,
            enemies: new EnemySpec(100, "e_hit8"));

        var result = Plan(state, catalog);

        Assert.Equal(
            new[] { "t_guard", "t_strike" },
            Played(result).OrderBy(id => id, StringComparer.Ordinal).ToArray());
        Assert.Equal(ActorPhase.None, HeroOf(result.State).Phase);
    }

    // ------------------------------------------------------------------
    // 残光（最後のアタックカードをもう一度実行する）
    // ------------------------------------------------------------------

    [Fact]
    public void Puts_its_strongest_attack_last_when_afterimage_will_repeat_it()
    {
        // 残光 1 = このターン最後のアタックカードをもう一度実行する。12 ダメージを最後のアタックにすれば、やり直しも 12。
        // 貪欲法は手札の左から（12 → 6 の順）なので、やり直すのは 6 の方。
        var big = Card("t_big", 1, CardType.Attack, Hit(12));
        var afterglow = Card("t_afterglow", 1, CardType.Skill, Buff("afterimage", 1));
        var catalog = Catalog(new[] { Strike, big, afterglow });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_big", "t_strike", "t_afterglow" },
            energy: 3,
            enemies: new EnemySpec(200));

        static string LastAttack(string[] played) => played.Last(id => id is "t_big" or "t_strike");
        var search = Played(Plan(state, catalog));
        var greedy = Played(PlanGreedy(state, catalog));

        Assert.Equal("t_strike", LastAttack(greedy));
        Assert.Equal(3, search.Length);
        Assert.Equal("t_big", LastAttack(search));
    }

    [Fact]
    public void Takes_the_afterimage_before_a_plain_block_when_the_repeat_is_worth_more()
    {
        // エナジー 2。12 ダメージ + 残光（もう一度 12）か、12 ダメージ + 使い道の無いブロックか。
        var big = Card("t_big", 1, CardType.Attack, Hit(12));
        var afterglow = Card("t_afterglow", 1, CardType.Skill, Buff("afterimage", 1));
        var catalog = Catalog(new[] { Guard, big, afterglow });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_guard", "t_big", "t_afterglow" },
            energy: 2,
            enemies: new EnemySpec(200));

        var played = Played(Plan(state, catalog));

        Assert.Equal(
            new[] { "t_afterglow", "t_big" },
            played.OrderBy(id => id, StringComparer.Ordinal).ToArray());
    }

    // ------------------------------------------------------------------
    // 次のターンへ残る物
    // ------------------------------------------------------------------

    [Fact]
    public void Takes_a_buff_that_lasts_over_a_small_hit_now()
    {
        // エナジー 1。攻勢 +1（この先ずっとアタックが 1 ずつ増える）か、今 6 ダメージか。
        var power = Card("t_power", 1, CardType.Skill, Buff("strength", 1));
        var catalog = Catalog(new[] { Strike, power });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_strike", "t_power" },
            energy: 1,
            enemies: new EnemySpec(200));

        Assert.Equal(new[] { "t_power" }, Played(Plan(state, catalog)));
        Assert.Equal(new[] { "t_strike" }, Played(PlanGreedy(state, catalog)));
    }

    [Fact]
    public void Keeps_the_card_that_stays_in_hand_and_uses_the_one_that_would_be_discarded()
    {
        // エナジー 1 で、7 ダメージか 6 ダメージのどちらか 1 枚。
        // 7 ダメージが「待機」（ターン終了時に捨てられず、手札に残る）なら、6 ダメージを使って 7 ダメージは次のターンへ残す。
        // 待機が無ければ、残らない（捨てられる）ので、大きい方の 7 ダメージを使う。
        var waiting = Card("t_wait_hit", 1, CardType.Attack, new[] { "wait" }, Hit(7));
        var plain = Card("t_plain_hit", 1, CardType.Attack, Hit(7));
        var catalog = Catalog(new[] { Strike, waiting, plain });

        BattleCpuPlanningResult PlanWith(string sevenId) => Plan(
            NewBattle(catalog, hand: new[] { sevenId, "t_strike" }, energy: 1, enemies: new EnemySpec(200)),
            catalog);

        var withWaiting = PlanWith("t_wait_hit");
        Assert.Equal(new[] { "t_strike" }, Played(withWaiting));
        Assert.True(BattleParticipantAccess.TryGet(withWaiting.State, Hero, out var hero));
        Assert.Contains(hero.Hand, card => card.CardDefinitionId == "t_wait_hit");
        Assert.Equal(new[] { "t_plain_hit" }, Played(PlanWith("t_plain_hit")));
    }

    [Fact]
    public void Uses_a_card_that_would_stay_in_hand_when_it_is_needed_now()
    {
        // 同じ「待機」のブロックでも、敵が 10 ダメージを予告しているなら、今使う。
        var waiting = Card("t_wait_guard", 1, CardType.Skill, new[] { "wait" }, Block(10));
        var catalog = Catalog(new[] { Strike, waiting }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog,
            hand: new[] { "t_wait_guard", "t_strike" },
            energy: 2,
            enemies: new EnemySpec(200, "e_hit10"));

        Assert.Contains("t_wait_guard", Played(Plan(state, catalog)));
    }

    [Fact]
    public void Plays_an_art_that_could_wait_in_hand_when_nothing_else_needs_the_energy()
    {
        // アーツ（待機つき）: 場に出すと、毎ターンの開始時に攻勢 +1。エナジー 1 の使い道は、ほかに無い。
        // 手札に残しても次のターンに出すだけなので、今出す（場に出すのは、デッキから失うことではない）。
        var drill = Card(
            "t_drill", 1, CardType.Power, new[] { "wait" },
            Buff("strength", 1) with { Trigger = "OnTurnStart" });
        var catalog = Catalog(new[] { Strike, drill }, new[] { EnemyHit10 });
        var state = NewBattle(
            catalog, hand: new[] { "t_drill" }, energy: 1, enemies: new EnemySpec(200, "e_hit10"));

        var result = Plan(state, catalog);

        Assert.Equal(new[] { "t_drill" }, Played(result));
        Assert.True(BattleParticipantAccess.TryGet(result.State, Hero, out var hero));
        Assert.Contains(hero.PowerCards, card => card.CardDefinitionId == "t_drill");
    }
}
