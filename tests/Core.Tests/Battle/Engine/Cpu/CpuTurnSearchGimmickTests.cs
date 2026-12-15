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
/// CPU の探索を、本物のキャラクター（セラ・シオン・カイン）と本物のカードで確かめる（2026-12-13〜。
/// docs/current-cpu-card-play-policy.md）。キャラごとの専用ロジックは無く、どれも共通の探索と評価から出る手:
/// 乗勢の条件を満たしてから使う・静で終えてアタックを残す・残光でやり直す攻撃を大きくする・コンボ 0 の軽減を活かす・
/// カースは代償や選んで除外する効果で片付ける・選ぶ効果の対象・攻撃の対象・味方 1 体を選ぶ効果の対象。
/// 特性・戦技・奥義・カードの数値は組込データの物（2026-12-13 時点）。敵だけは、予告を決めたいのでテスト用の物を使う。
/// </summary>
public class CpuTurnSearchGimmickTests
{
    private const string Sera = "default";
    private const string Shion = "striker_shion";
    private const string Cain = "striker_cain";

    private const string Attack = "universal_basic_attack";
    private const string Defense = "universal_basic_defense";
    private const string Quickdraw = "striker_basic_quickdraw";
    private const string Kesa = "striker_basic_kesa_slash";
    private const string FinishingSlash = "striker_basic_finishing_slash";
    private const string Parry = "striker_basic_parry";
    private const string CrushingFist = "striker_basic_crushing_fist";
    private const string Severance = "curse_severance";
    private const string BladeOfGuilt = "striker_basic_blade_of_guilt";
    private const string HeavyStrike = "universal_common_heavy_strike";
    private const string Jab = "universal_common_jab";
    private const string AfterimageForm = "striker_sera_ext_afterimage_form";
    private const string CrimsonDraw = "striker_sera_crimson_draw";
    private const string HazyAfterglow = "striker_sera_hazy_afterglow";
    private const string CurseWard = "striker_cain_curse_ward";
    private const string Ache = "curse_ache";
    private const string Burden = "curse_burden";
    private const string BattleBreath = "striker_epic_battle_breath";
    private const string Reconstruction = "universal_epic_reconstruction";
    private const string EquipmentCheck = "universal_rare_equipment_check";
    private const string FirstAid = "enhancer_common_first_aid";
    private const string CoveringHand = "guardian_rare_covering_hand";
    private const string Lifeline = "enhancer_epic_lifeline";

    private const string Tactical = "skill:tactical";
    private const string Ultimate = "skill:ultimate";

    private static readonly DataCatalog Game = GameCatalog(
        new[] { 6, 9, 12 }
            .Select(amount => Card("e_hit" + amount, 1, CardType.Attack, Hit(amount, EffectScope.All)))
            .ToArray());

    /// <summary>山札に置く、当たり障りの無いカード（引いても判断が変わらない物）。</summary>
    private static readonly string[] PlainDrawPile = { Defense, Defense, Defense, Parry, Attack };

    private static BattleParticipantState HeroSeat(BattleState state)
    {
        Assert.True(BattleParticipantAccess.TryGet(state, Hero, out var participant));
        return participant!;
    }

    private static CombatActor HeroOf(BattleState state) => state.Allies[0];

    /// <summary>計画した後、このターンの攻撃・敵の行動・ターン終了の処理まで進めた状態。</summary>
    private static BattleState EndOfTurn(BattleCpuPlanningResult result) =>
        BattleEngine.PreviewQueuedTurnUntilTurnStart(result.State, QuietRng(), Game);

    private static int IndexOf(string[] played, string id)
    {
        int index = Array.IndexOf(played, id);
        Assert.True(index >= 0, $"'{id}' was not played: [{string.Join(", ", played)}]");
        return index;
    }

    private static CombatActor Teammate(int slot, int hp, int maxHp = 70) =>
        BattleFixtures.SummonActor("mate" + slot, "hero", slotIndex: slot, hp: maxHp) with { CurrentHp = hp };

    private static CombatActor Summon(int slot, int hp, int maxHp = 30) =>
        BattleFixtures.SummonActor("pet" + slot, "t_pet", slotIndex: slot, hp: maxHp) with { CurrentHp = hp };

    private static BattleState WithAllies(BattleState state, int? heroHp, params CombatActor[] others)
    {
        var allies = state.Allies;
        if (heroHp is { } hp)
            allies = allies.SetItem(0, allies[0] with { CurrentHp = hp });
        return state with { Allies = allies.AddRange(others) };
    }

    // ------------------------------------------------------------------
    // 乗勢: 条件（このターンの最大コンボ）を満たしてから使う
    // ------------------------------------------------------------------

    [Fact]
    public void Sera_uses_the_momentum_card_after_the_combo_reaches_its_number()
    {
        // 残像の型: ブロック 3。乗勢 3 なら残光 1。コンボが 3 に届く前に使うと、残光は付かない。
        // 貪欲法は「コンボが続く → 安い → 手札の左」で、コンボ 2 の所で使ってしまう。
        string[] hand = { Quickdraw, AfterimageForm, Attack, Kesa };
        BattleState NewState() => NewCharacterBattle(
            Game, Sera, hand, drawPile: PlainDrawPile, enemies: new EnemySpec(100, "e_hit6"));

        var result = Plan(NewState(), Game);

        Assert.Contains(AfterimageForm, Played(result));
        Assert.Equal(1, HeroOf(result.State).GetStatus("afterimage"));
        Assert.Equal(0, HeroOf(PlanGreedy(NewState(), Game).State).GetStatus("afterimage"));
    }

    [Fact]
    public void Sera_holds_the_draw_card_until_its_momentum_is_met()
    {
        // 紅蓮抜刀: 0 コスト・2 アタック。乗勢 3 なら 2 枚引く。0 コストなので貪欲法は最初に使い、引けない。
        string[] hand = { CrimsonDraw, Quickdraw, Attack, Kesa };
        BattleState NewState() => NewCharacterBattle(
            Game, Sera, hand, drawPile: new[] { Attack, Defense, Kesa, Defense, Parry },
            enemies: new EnemySpec(100));

        string[] played = Played(Plan(NewState(), Game));

        Assert.True(
            IndexOf(played, CrimsonDraw) >= 3,
            $"the draw card was used before the combo reached 3: [{string.Join(", ", played)}]");
        Assert.Equal(CrimsonDraw, Played(PlanGreedy(NewState(), Game))[0]);
    }

    // ------------------------------------------------------------------
    // 位相と、ターン終了時に手札に残るカード（シオンの特性: 静でターンを終えると、手札のアタック 1 枚に双究）
    // ------------------------------------------------------------------

    [Fact]
    public void Shion_stays_calm_and_keeps_an_attack_when_only_the_calm_block_holds()
    {
        // 静。敵の予告は 12。防御 2 枚のブロック 8 は、静のままなら 12 になって全部防げる。
        // アタックを使うと静が解けて 4 受ける。使わずに静で終えれば、特性でアタックに双究が付いて手札に残る。
        string[] hand = { Defense, Defense, Attack };
        BattleState NewState() => NewCharacterBattle(
            Game, Shion, hand, drawPile: PlainDrawPile, phase: ActorPhase.Calm,
            enemies: new EnemySpec(100, "e_hit12"));

        var result = Plan(NewState(), Game);
        var end = EndOfTurn(result);

        Assert.Equal(new[] { Defense, Defense }, Played(result));
        Assert.Equal(HeroOf(result.State).MaxHp, HeroOf(end).CurrentHp);
        var kept = Assert.Single(HeroSeat(end).Hand);
        Assert.Equal(Attack, kept.CardDefinitionId);
        Assert.Equal(1, kept.KeywordCount(CardKeywords.Bipolar));

        // 貪欲法は使えるカードを全部使う（アタックで静が解けて受ける）。
        var greedyEnd = EndOfTurn(PlanGreedy(NewState(), Game));
        Assert.True(HeroOf(greedyEnd).CurrentHp < HeroOf(greedyEnd).MaxHp);
    }

    [Fact]
    public void Shion_turns_to_calm_with_her_skill_and_holds_the_attack()
    {
        // 動（ブロック 0.5 倍）で、敵の予告は 12。戦技「転身」で静になり（動から使うと守勢 1）、防御 2 枚で (4+1)×2×1.5 = 15。
        // その後でアタックを使うと静が解けるので、使わずに残す。
        string[] hand = { Defense, Defense, Attack };
        BattleState NewState() => NewCharacterBattle(
            Game, Shion, hand, drawPile: PlainDrawPile, gauge: 1, phase: ActorPhase.Motion,
            enemies: new EnemySpec(100, "e_hit12"));

        var result = Plan(NewState(), Game);
        var end = EndOfTurn(result);

        Assert.Equal(new[] { Tactical, Defense, Defense }, Played(result));
        Assert.Equal(ActorPhase.Calm, HeroOf(result.State).Phase);
        Assert.Equal(HeroOf(end).MaxHp, HeroOf(end).CurrentHp);
        Assert.Contains(Attack, Played(PlanGreedy(NewState(), Game)));
    }

    [Fact]
    public void Shion_leaves_calm_through_her_skill_when_no_attack_is_coming()
    {
        // 静で、敵は何もしてこない。守る理由が無いので、戦技「転身」で動になって（静から使うと攻勢 1）からアタックする。
        // 転身にはゲージ 1 が要る。アタックから使うと静が解けて転身を使えなくなるので、先にスキルでゲージを得る。
        string[] hand = { Defense, Attack, Attack };
        var state = NewCharacterBattle(
            Game, Shion, hand, drawPile: PlainDrawPile, phase: ActorPhase.Calm,
            enemies: new EnemySpec(100));

        var result = Plan(state, Game);
        string[] played = Played(result);

        Assert.Equal(2, played.Count(id => id == Attack));
        Assert.True(IndexOf(played, Tactical) < IndexOf(played, Attack));
        Assert.Equal(ActorPhase.Motion, HeroOf(result.State).Phase);
        Assert.Equal(1, HeroOf(result.State).GetStatus("strength"));
    }

    // ------------------------------------------------------------------
    // 残光と終撃（セラの特性: 終撃を使うと、そのコンボのアタックカードを全部覚える。残光はそれをもう一度実行する）
    // ------------------------------------------------------------------

    [Fact]
    public void Sera_ends_on_her_strongest_attack_when_afterimage_repeats_it()
    {
        // 朧残光（残光 1）: 終撃が無いターンは、最後に使ったアタックカードをもう一度実行する。
        // 最後のアタックを袈裟斬り（13）にする。貪欲法は攻撃の基本（5）が最後になる。
        string[] hand = { HazyAfterglow, Kesa, Attack, Quickdraw };
        BattleState NewState() => NewCharacterBattle(
            Game, Sera, hand, drawPile: new[] { Defense, Defense, Defense, Defense, Defense },
            enemies: new EnemySpec(100));
        string LastAttack(BattleCpuPlanningResult result) => Played(result)
            .Last(id => Game.TryGetCard(id, out var card) && card.CardType == CardType.Attack);

        var result = Plan(NewState(), Game);

        Assert.Equal(1, HeroOf(result.State).GetStatus("afterimage"));
        Assert.Equal(Kesa, LastAttack(result));
        Assert.Equal(Attack, LastAttack(PlanGreedy(NewState(), Game)));
    }

    [Fact]
    public void Sera_puts_the_afterimage_into_the_finisher_turn()
    {
        // 抜き打ち → 攻撃の基本 → 袈裟斬り → 決着斬り（終撃・乗勢 4 で 2 回攻撃）とつなぐと、特性がその 4 枚を覚える。
        // 同じターンに残光を得ておけば、4 枚ぶんがもう一度出る（= 与えるダメージが 2 倍）。
        string[] hand = { Quickdraw, Attack, Kesa, FinishingSlash, HazyAfterglow };
        var state = NewCharacterBattle(
            Game, Sera, hand, drawPile: PlainDrawPile, enemies: new EnemySpec(200));

        var result = Plan(state, Game);
        string[] played = Played(result);
        var end = EndOfTurn(result);

        Assert.Contains(FinishingSlash, played);
        Assert.Contains(HazyAfterglow, played);
        Assert.True(HeroSeat(result.State).MaxComboThisTurn >= 4);
        // 抜き打ち 2 + 攻撃の基本 5 + 袈裟斬り 13 + 決着斬り (12 + 6) = 38。残光でもう一度 = 76。
        Assert.True(
            end.Enemies[0].CurrentHp <= 200 - 76,
            $"enemy hp {end.Enemies[0].CurrentHp}; played [{string.Join(", ", played)}]");
    }

    [Fact]
    public void Sera_spends_the_ultimate_on_the_finisher_turn()
    {
        // ゲージ 6 = 奥義「残光乱舞」（残光 1）に届く。終撃までつながるターンなら、奥義で 4 枚ぶんをもう一度出す。
        string[] hand = { Quickdraw, Attack, Kesa, FinishingSlash };
        var state = NewCharacterBattle(
            Game, Sera, hand, drawPile: PlainDrawPile, gauge: 6, enemies: new EnemySpec(200));

        var result = Plan(state, Game);
        var end = EndOfTurn(result);

        Assert.Contains(Ultimate, Played(result));
        Assert.Contains(FinishingSlash, Played(result));
        Assert.True(end.Enemies[0].CurrentHp <= 200 - 76, $"enemy hp {end.Enemies[0].CurrentHp}");
    }

    // ------------------------------------------------------------------
    // コンボ軽減（カインの特性: 現在コンボが 0 の時、手札のコスト −1）とワイルド
    // ------------------------------------------------------------------

    [Fact]
    public void Cain_starts_with_the_expensive_card_while_the_combo_is_zero()
    {
        // エナジー 3。小突き（0）・重い一撃（2）×2。0 コストから始めると軽減が無駄になり、重い一撃は 1 枚しか使えない。
        // 重い一撃から始めれば 1 + 0 + 2 = 3 で全部使える。
        string[] hand = { Jab, HeavyStrike, HeavyStrike };
        BattleState NewState() => NewCharacterBattle(
            Game, Cain, hand, drawPile: PlainDrawPile, enemies: new EnemySpec(100));

        string[] played = Played(Plan(NewState(), Game));

        Assert.Equal(HeavyStrike, played[0]);
        Assert.Equal(2, played.Count(id => id == HeavyStrike));
        Assert.Contains(Jab, played);
        Assert.Equal(1, Played(PlanGreedy(NewState(), Game)).Count(id => id == HeavyStrike));
    }

    [Fact]
    public void Sera_bridges_the_combo_with_the_wild_card_in_the_middle()
    {
        // 抜き打ち（ワイルド）を最初に使うと、コンボは 3 で途切れる。攻撃の基本 → 袈裟斬り → 抜き打ち → 袈裟斬りなら、
        // ワイルドが 2 枚目の袈裟斬りをつないでコンボ 4（ゲージが多く貯まる）。
        string[] hand = { Quickdraw, Kesa, Kesa, Attack };
        BattleState NewState() => NewCharacterBattle(
            Game, Sera, hand, drawPile: new[] { Defense, Defense, Defense, Defense, Defense },
            enemies: new EnemySpec(100));

        int searched = HeroSeat(Plan(NewState(), Game).State).MaxComboThisTurn;
        int greedy = HeroSeat(PlanGreedy(NewState(), Game).State).MaxComboThisTurn;

        Assert.True(searched >= 4, $"max combo {searched}");
        Assert.True(searched > greedy, $"search {searched} vs greedy {greedy}");
    }

    // ------------------------------------------------------------------
    // カース
    // ------------------------------------------------------------------

    [Fact]
    public void Cain_feeds_the_severance_to_a_sacrifice_card_instead_of_playing_it_first()
    {
        // 断絶を先に使うと、その後の罪科の刃（代償）が重い一撃を除外してしまう。
        // 罪科の刃から使えば代償は断絶を除外し（カースが先）、現在コンボが 0 に戻って次のカードも軽くなる。
        string[] hand = { Severance, BladeOfGuilt, HeavyStrike, HeavyStrike };
        BattleState NewState() => NewCharacterBattle(
            Game, Cain, hand, drawPile: new[] { Defense, Defense, Defense, Attack, Attack },
            enemies: new EnemySpec(100));

        string[] played = Played(Plan(NewState(), Game));

        Assert.Equal(BladeOfGuilt, played[0]);
        Assert.Equal(2, played.Count(id => id == HeavyStrike));
        string[] greedy = Played(PlanGreedy(NewState(), Game));
        Assert.Equal(Severance, greedy[0]);
        Assert.True(greedy.Count(id => id == HeavyStrike) < 2);
    }

    [Fact]
    public void Cain_uses_the_sacrifice_card_last_when_there_is_no_curse_to_feed_it()
    {
        // 呪詛の護り（代償・ブロック 9）: 手札がそれ 1 枚ならデメリットなし。カースが無い時は、最後に使う。
        string[] hand = { CurseWard, Attack, HeavyStrike };
        BattleState NewState() => NewCharacterBattle(
            Game, Cain, hand, enemies: new EnemySpec(100, "e_hit9"));

        string[] played = Played(Plan(NewState(), Game));

        Assert.Equal(new[] { Attack, HeavyStrike, CurseWard }, played.OrderBy(id => IndexOf(played, id)).ToArray());
        Assert.Equal(CurseWard, played[^1]);
        Assert.Equal(CurseWard, Played(PlanGreedy(NewState(), Game))[0]);
    }

    [Fact]
    public void Cain_lets_the_sacrifice_take_the_curse_while_it_holds_one()
    {
        // 鈍痛（使うと自分に 3 ダメージ）を持っている。呪詛の護りを先に使えば、代償が鈍痛を除外する（自分で使わずに済む）。
        string[] hand = { Ache, CurseWard, Attack, HeavyStrike };
        var state = NewCharacterBattle(
            Game, Cain, hand, drawPile: PlainDrawPile, enemies: new EnemySpec(100, "e_hit9"));

        var result = Plan(state, Game);
        string[] played = Played(result);

        Assert.Equal(CurseWard, played[0]);
        Assert.DoesNotContain(Ache, played);
        Assert.Contains(HeroSeat(result.State).ExhaustPile, card => card.CardDefinitionId == Ache);
    }

    [Fact]
    public void Keeps_a_harmful_curse_in_hand_rather_than_paying_hp_to_exile_it()
    {
        // 鈍痛は使えば除外できるが、自分に 3 ダメージ。被ダメージを減らす方が先なので、使わずに持っておく
        // （除外する手段が手札にあれば、そちらで片付ける = 上と下のテスト）。
        string[] hand = { Ache, Attack, Defense };
        var state = NewCharacterBattle(
            Game, Sera, hand, drawPile: PlainDrawPile, enemies: new EnemySpec(100, "e_hit6"));

        string[] played = Played(Plan(state, Game));

        Assert.DoesNotContain(Ache, played);
        Assert.Contains(Attack, played);
    }

    [Fact]
    public void Exiles_a_curse_that_only_costs_energy_when_energy_is_spare()
    {
        // 重荷（2 コスト・効果なし・使うと除外）。エナジーが余るなら、使って山から抜く。
        string[] hand = { Burden, Attack };
        var state = NewCharacterBattle(
            Game, Sera, hand, drawPile: PlainDrawPile, enemies: new EnemySpec(100));

        string[] played = Played(Plan(state, Game));

        Assert.Contains(Burden, played);
        Assert.Contains(Attack, played);
    }

    [Fact]
    public void Exiles_the_curse_when_a_card_lets_it_choose_what_to_exile()
    {
        // 闘気循環+（3 枚引き、手札から 1 枚を選んで除外）。候補の先頭（攻撃の基本）ではなく、鈍痛を選ぶ。
        string[] hand = { BattleBreath + "+", Attack, Kesa, Ache };
        var state = NewCharacterBattle(
            Game, Sera, hand, drawPile: PlainDrawPile, enemies: new EnemySpec(100));

        var result = Plan(state, Game);

        var first = result.Actions.First(action => action.ParticipantId == Hero);
        Assert.Equal(BattleBreath, first.CardDefinitionId);
        string exiled = Assert.Single(first.SelectedInstanceIds);
        Assert.Contains(HeroSeat(result.State).ExhaustPile, card =>
            card.InstanceId == exiled && card.CardDefinitionId == Ache);
    }

    // ------------------------------------------------------------------
    // 選ぶ効果の対象（候補の先頭から機械的に選ばない）
    // ------------------------------------------------------------------

    [Fact]
    public void Recovers_the_card_it_can_use_best_from_the_discard_pile()
    {
        // 再構成（捨札から 1 枚を選んで手札へ）。残りエナジー 3 で一番効くのは袈裟斬り（13）。
        // 決着斬り（3 コスト・乗勢なしでは 12）でも、候補の先頭の防御の基本でもない。
        string[] hand = { Reconstruction };
        var state = NewCharacterBattle(
            Game, Sera, hand, discardPile: new[] { Defense, Kesa, FinishingSlash, Quickdraw },
            enemies: new EnemySpec(100));

        var result = Plan(state, Game);

        Assert.Equal(new[] { Reconstruction, Kesa }, Played(result));
    }

    [Fact]
    public void Lowers_the_cost_of_the_card_that_makes_the_turn_better()
    {
        // 装備点検（手札 1 枚のコスト −1・ブロック 3）。決着斬り（3 → 2）を軽くすれば、このターンに使える。
        // 候補の先頭（攻撃の基本）を軽くしても、決着斬りには届かない。
        string[] hand = { EquipmentCheck, Attack, Defense, FinishingSlash };
        var state = NewCharacterBattle(Game, Sera, hand, enemies: new EnemySpec(100));

        var result = Plan(state, Game);

        Assert.Equal(new[] { EquipmentCheck, FinishingSlash }, Played(result));
    }

    // ------------------------------------------------------------------
    // 攻撃の対象（倒せる敵を倒し切り、余らせない）
    // ------------------------------------------------------------------

    private const string Beheading = "striker_basic_beheading";
    private const string ReapingSweep = "striker_basic_reaping_sweep";

    /// <summary>
    /// 敵 A 28・B 20・C 32。断頭（13）・罪科の刃（10）・刈り払い（全体 7）を使える。
    /// 断頭を B・罪科の刃を A へ撃てば、刈り払いで B がちょうど倒れ、A は 11 まで減る。
    /// 両方を B へ撃つと B に 10 余り、両方を A へ撃つと倒れるのは HP の多い A だけになる。
    /// </summary>
    /// <returns>計画どおりに使って、このターンを解決した後の状態と、使った手（カード@対象）。</returns>
    private static (BattleState End, string Line) ThreeEnemiesTwoSingleAttacks(int nodesPerPlan, int targetVariants)
    {
        var state = NewCharacterBattle(
            Game, Cain,
            hand: new[] { Beheading, BladeOfGuilt, Defense, ReapingSweep, Severance },
            exhaustPile: new[] { Severance },
            energy: 2,
            enemies: new[] { new EnemySpec(28), new EnemySpec(20), new EnemySpec(32) });
        var limits = CpuSearchLimits.Default with
        {
            MaxMillisecondsPerCall = 0,
            ThrowOnSearchError = true,
            MaxNodesPerPlan = nodesPerPlan,
            MaxNodesPerTurn = nodesPerPlan * 4,
            MaxTargetVariants = targetVariants,
        };

        BattleCpuPlanningResult result;
        using (CpuSearchLimits.Use(limits))
            result = Plan(state, Game);
        string line = string.Join(", ", result.Actions.Select(
            action => action.CardDefinitionId + "@" + action.TargetEnemyIndex));
        return (EndOfTurn(result), $"[{line}]");
    }

    [Theory]
    [InlineData(60)]
    [InlineData(150)]
    [InlineData(600)]
    public void Splits_its_single_attacks_so_that_none_is_wasted_even_when_the_search_is_cut_short(int nodesPerPlan)
    {
        // 探索が上限で途中までしか読めなかった時（上限 60・150）も、決めた手順の対象を入れ替えて確かめるので取りこぼさない。
        var (end, line) = ThreeEnemiesTwoSingleAttacks(
            nodesPerPlan, CpuSearchLimits.Default.MaxTargetVariants);

        Assert.False(end.Enemies[1].IsAlive, $"enemy B survived: {line}");
        Assert.True(end.Enemies[0].CurrentHp <= 11, $"enemy A hp {end.Enemies[0].CurrentHp}: {line}");
    }

    [Fact]
    public void A_cut_short_search_wastes_an_attack_when_the_target_polish_is_off()
    {
        // 上のテストが「対象の仕上げ」を確かめていることの裏付け: 仕上げを切って上限 60 で読むと、
        // 2 枚とも B へ撃って 10 余らせる（A は刈り払いの 7 しか減らない）。
        var (end, line) = ThreeEnemiesTwoSingleAttacks(nodesPerPlan: 60, targetVariants: 0);

        Assert.True(end.Enemies[0].CurrentHp > 11, $"enemy A hp {end.Enemies[0].CurrentHp}: {line}");
    }

    // ------------------------------------------------------------------
    // 味方 1 体を選ぶ効果の対象（自分固定にしない。味方全体の HP を見る）
    // ------------------------------------------------------------------

    private static int? AllyTargetOf(BattleState state) =>
        Plan(state, Game).Actions.Single(action => action.ParticipantId == Hero).TargetAllyIndex;

    private static BattleState OneCardBattle(string card, params EnemySpec[] enemies) =>
        NewCharacterBattle(Game, Sera, new[] { card }, enemies: enemies);

    [Fact]
    public void Heals_the_wounded_teammate_instead_of_itself()
    {
        // 応急処置（味方 1 体を 4 回復）。自分は満タン、仲間の主人公が 20/70。
        var state = WithAllies(OneCardBattle(FirstAid, new EnemySpec(100)), null, Teammate(1, 20));

        Assert.Equal(1, AllyTargetOf(state));
    }

    [Fact]
    public void Heals_itself_when_it_is_the_wounded_one()
    {
        var state = WithAllies(OneCardBattle(FirstAid, new EnemySpec(100)), 40, Teammate(1, 70));

        Assert.Equal(0, AllyTargetOf(state));
    }

    [Fact]
    public void Heals_the_summon_when_every_hero_is_at_full_health()
    {
        // 主人公が満タンなら、召喚ユニット（重みは主人公の半分）でも回復する意味がある。
        var state = WithAllies(OneCardBattle(FirstAid, new EnemySpec(100)), null, Summon(1, 5));

        Assert.Equal(1, AllyTargetOf(state));
    }

    [Fact]
    public void Heals_the_hero_before_the_summon_when_both_are_wounded()
    {
        // 主人公 50/70 と召喚 10/30。召喚の方が減っているが、主人公の HP は召喚の 2 倍の重みで数える。
        var state = WithAllies(OneCardBattle(FirstAid, new EnemySpec(100)), 50, Summon(1, 10));

        Assert.Equal(0, AllyTargetOf(state));
    }

    [Fact]
    public void Gives_the_block_to_the_teammate_who_is_close_to_falling()
    {
        // かばい手（味方 1 体にブロック 8）。敵は全体に 6。仲間が 15/70 なら、仲間に渡す（HP が減っているほど 1 点が重い）。
        var state = WithAllies(
            OneCardBattle(CoveringHand, new EnemySpec(100, "e_hit6")), null, Teammate(1, 15));

        Assert.Equal(1, AllyTargetOf(state));
    }

    [Fact]
    public void Keeps_the_block_for_itself_when_nobody_is_worse_off()
    {
        var state = WithAllies(
            OneCardBattle(CoveringHand, new EnemySpec(100, "e_hit6")), null, Teammate(1, 70));

        Assert.Equal(0, AllyTargetOf(state));
    }

    [Fact]
    public void Finds_the_wounded_ally_even_when_the_party_is_full()
    {
        // 主人公 4 人 + 召喚 4 体。減っているのは 7 番目の枠の仲間だけ。対象の候補は 5 体までなので、
        // 枠の順に取ると漏れる。助けが要る順に候補にする。
        var state = WithAllies(
            OneCardBattle(FirstAid, new EnemySpec(100)), null,
            Teammate(1, 70), Teammate(2, 70), Teammate(3, 70),
            Summon(4, 30), Summon(5, 30), Teammate(6, 12), Summon(7, 30));

        Assert.Equal(6, AllyTargetOf(state));
    }

    [Fact]
    public void Puts_the_revive_on_the_ally_closest_to_falling()
    {
        // 命綱（味方 1 体に復活 1）。自分は 60/70、仲間は 10/70 で、敵は全体に 6。倒れそうな仲間に付ける。
        var state = WithAllies(
            OneCardBattle(Lifeline, new EnemySpec(100, "e_hit6")), 60, Teammate(1, 10), Summon(2, 30));

        Assert.Equal(1, AllyTargetOf(state));
    }
}
