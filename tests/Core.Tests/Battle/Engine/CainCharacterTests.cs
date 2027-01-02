using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// 断絶鎌魔カイン（striker_cain、2026-12-06）: 特性（コンボ 0 の軽減・カースの除外でゲージ。2026-12-12 に「カードの除外」から絞った）、
/// カース「断絶」、代償、戦技、奥義。組込データのカタログを使う。
/// </summary>
public sealed class CainCharacterTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    private static IRng Rng() => new FakeRng(new int[64], new double[16]);

    private static BattleCardInstance Card(string defId, string instId) => new(instId, defId, false, null);

    private static CombatActor CainHero(int attack = 5) =>
        BattleFixtures.Hero() with
        {
            TraitPassives = Catalog.Characters["striker_cain"].Trait!.EffectivePassives.ToImmutableArray(),
            AttackPower = attack,
        };

    private static BattleState CainState(int gauge = 0, int energy = 3, params BattleCardInstance[] hand) =>
        BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(CainHero()),
            hand: ImmutableArray.Create(hand),
            energy: energy) with
        {
            CharacterId = "striker_cain",
            ComboGauge = gauge,
        };

    private static int PayableCost(BattleState state, int handIndex)
    {
        var card = state.Hand[handIndex];
        return BattleCardCostCalculator.EvaluateForHand(
            state, card, Catalog.Cards[card.CardDefinitionId], state.Allies[0]).PayableCost!.Value;
    }

    // ---- 定義 ----

    [Fact]
    public void Cain_is_a_striker_with_the_severing_scythe_trait()
    {
        var cain = Catalog.Characters["striker_cain"];

        Assert.Equal(CharacterClass.Striker, cain.CharacterClass);
        Assert.Equal((66, 6, 2), (cain.MaxHp, cain.Attack, cain.Defense));
        var passive = Assert.Single(cain.Trait!.EffectivePassives);
        Assert.Equal("modifyCardCost", passive.Action);
        Assert.Equal(-1, passive.Amount);
        Assert.Equal(new EffectCondition(EffectConditions.ComboAtMost, 0), passive.Condition);
        // ゲージを得るのはカースが除外された時だけ（2026-12-12〜。前はどのカードの除外でも得ていた）。
        Assert.True(cain.Trait.HasTrigger(CharacterTraitTrigger.OnCurseExiled));
        Assert.False(cain.Trait.HasTrigger(CharacterTraitTrigger.OnCardExiled));
        Assert.Equal(10, cain.Deck.Count);
        // 基本 2 種を 2 枚ずつ + 固有 5 種（1 種だけ 2 枚）。
        Assert.Equal(7, cain.Deck.Distinct().Count());
    }

    [Fact]
    public void Battle_start_copies_the_trait_reduction_onto_the_hero()
    {
        var run = RoguelikeCardGame.Core.Run.RunState.NewSoloRun(
            Catalog, rngSeed: 1UL, startNodeId: 0,
            unknownResolutions: ImmutableDictionary<int, RoguelikeCardGame.Core.Map.TileKind>.Empty,
            encounterQueueEarly: ImmutableArray<string>.Empty,
            encounterQueueLate: ImmutableArray<string>.Empty,
            encounterQueueElite: ImmutableArray<string>.Empty,
            encounterQueueBoss: ImmutableArray<string>.Empty,
            nowUtc: System.DateTimeOffset.UnixEpoch,
            characterId: "striker_cain");
        var encounterId = Catalog.Encounters.Keys.OrderBy(id => id, System.StringComparer.Ordinal).First();

        var (state, _) = BattleEngine.Start(run, encounterId, new FakeRng(new int[400], new double[64]), Catalog);

        Assert.Equal("modifyCardCost", Assert.Single(state.Allies[0].TraitPassives).Action);
    }

    // ---- 特性: 現在コンボが 0 の時、手札のカードのコスト −1 ----

    [Fact]
    public void First_card_of_the_turn_costs_one_less_and_the_next_does_not()
    {
        var state = CainState(hand: new[]
        {
            Card("striker_basic_deathly_stance", "a"),
            Card("striker_basic_reaping_sweep", "b"),
        });

        // コンボ 0: 死出の構えは 1 → 0、刈り払いは 2 → 1。
        Assert.Equal(0, PayableCost(state, 0));
        Assert.Equal(1, PayableCost(state, 1));

        // 刈り払い（終撃なし）を使うとコンボ 1 になり、残りは元のコストに戻る。
        var (after, _) = BattleEngine.PlayCard(state, 1, 0, null, Rng(), Catalog);
        Assert.Equal(2, after.Energy);
        Assert.Equal(1, after.ComboCount);
        Assert.Equal(1, PayableCost(after, 0));
    }

    [Fact]
    public void Grudge_veil_supplies_the_curse_for_a_free_sacrifice_before_beheading()
    {
        var state = CainState(hand: new[]
        {
            Card("striker_basic_grudge_veil", "veil"),
            Card("striker_basic_blade_of_guilt", "blade"),
            Card("striker_basic_beheading", "finisher"),
        });
        var (veil, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog);
        Assert.Equal(0, veil.LastPlayedOrigCost);
        Assert.Equal(0, PayableCost(veil, 0));
        var (blade, _) = BattleEngine.PlayCard(veil, 0, 0, null, Rng(), Catalog);
        Assert.Equal("curse_severance", Assert.Single(blade.ExhaustPile).CardDefinitionId);
        Assert.Equal(0, blade.ComboCount);
        Assert.Equal(2, PayableCost(blade, 0));
        var (end, _) = BattleEngine.PlayCard(blade, 0, 0, null, Rng(), Catalog);
        Assert.Equal(1, end.Energy);
        Assert.Equal(10 + 16 + 1, end.Allies[0].AttackSingle.Sum);
    }

    [Fact]
    public void The_reduction_shows_up_as_a_trait_step_in_the_cost_breakdown()
    {
        var state = CainState(hand: new[] { Card("striker_basic_beheading", "a") });

        var cost = BattleCardCostCalculator.EvaluateForHand(
            state, state.Hand[0], Catalog.Cards["striker_basic_beheading"], state.Allies[0]);

        var step = Assert.Single(cost.Changes);
        Assert.Equal(CardCostChangeKind.Trait, step.Kind);
        Assert.Equal(-1, step.Value);
    }

    [Fact]
    public void A_character_without_the_trait_pays_the_full_cost()
    {
        var state = CainState(hand: new[] { Card("striker_basic_beheading", "a") }) with
        {
            Allies = ImmutableArray.Create(BattleFixtures.Hero()),
        };

        Assert.Equal(3, PayableCost(state, 0));
    }

    [Fact]
    public void A_finisher_resets_the_combo_so_the_next_card_is_cheaper_again()
    {
        var state = CainState(hand: new[]
        {
            Card("striker_basic_beheading", "finisher"),
            Card("striker_basic_reaping_sweep", "next"),
        });

        var (after, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog);

        Assert.Equal(0, after.ComboCount);
        Assert.Equal(1, PayableCost(after, 0));
    }

    [Fact]
    public void Zero_cost_cards_do_not_go_below_zero()
    {
        var state = CainState(hand: new[] { Card("universal_common_jab", "jab") });

        Assert.Equal(0, PayableCost(state, 0));
    }

    // ---- カース「断絶」 ----

    // 2026-12-08 に弱めた: コスト 2 → 1、使った時は「1 枚引く」→「ゲージ -1」。
    // 除外された時に現在コンボを 0 にするのは前のまま（現在コンボとゲージは別の物）。

    private static bool LosesOneGauge(BattleEvent e) =>
        e.Kind == BattleEventKind.ComboGaugeChanged && e.Amount == -1;

    [Fact]
    public void Severance_is_free_for_cain_at_combo_zero_takes_one_gauge_resets_the_combo_and_draws_nothing()
    {
        var state = CainState(gauge: 3, hand: new[]
        {
            Card("curse_severance", "sever"),
            Card("striker_basic_reaping_sweep", "next"),
        }) with { DrawPile = ImmutableArray.Create(Card("universal_basic_attack", "top")) };

        var (after, events) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog);

        Assert.Equal(3, after.Energy);                       // 元コスト 1 → 特性（コンボ 0）で 0
        Assert.DoesNotContain(after.Hand, card => card.InstanceId == "top");   // もう引かない
        Assert.Contains(after.ExhaustPile, card => card.InstanceId == "sever");
        // 使った時: ゲージ -1。
        var lost = Assert.Single(events, LosesOneGauge);
        Assert.Contains(";drained", lost.Note);
        Assert.DoesNotContain("exiled:", lost.Note);
        // 喪失で除外された時: 現在コンボを 0 に。
        Assert.Equal(0, after.ComboCount);
        Assert.Null(after.LastPlayedOrigCost);
        Assert.Contains(events, e => e.Kind == BattleEventKind.ComboReset);
        // 3 から: 最大コンボ 1 の +1、断絶の -1、特性（除外）の +1。
        Assert.Equal(4, after.ComboGauge);
        // 使った直後もコンボ 0 なので、次の 1 枚がまた −1。
        Assert.Equal(1, PayableCost(after, 0));
    }

    [Fact]
    public void Severance_breaks_a_running_combo_for_other_strikers_and_takes_one_gauge()
    {
        // セラ（特性なし）: 0 → 断絶（1）と繋がるが、使うとゲージが 1 減り、喪失でコンボが 0 に戻る。
        var state = BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(BattleFixtures.Hero()),
            hand: ImmutableArray.Create(
                Card("universal_common_jab", "zero"),
                Card("curse_severance", "sever"),
                Card("striker_basic_reaping_sweep", "two")),
            energy: 3) with { CharacterId = "default", ComboGauge = 5 };

        var (afterZero, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog);
        Assert.Equal(1, afterZero.ComboCount);
        var (afterSever, events) = BattleEngine.PlayCard(afterZero, 0, 0, null, Rng(), Catalog);

        Assert.Equal(0, afterSever.ComboCount);
        Assert.Contains(events, e => e.Kind == BattleEventKind.ComboReset);
        Assert.Single(events, LosesOneGauge);
        // 5 から: 最大コンボ 1・2 の +2、断絶の -1。
        Assert.Equal(6, afterSever.ComboGauge);
        // 2 コストは「1 の次」にならず、軽減なしの 2。
        var two = afterSever.Hand.Single(card => card.InstanceId == "two");
        Assert.Equal(2, BattleCardCostCalculator.EvaluateForHand(
            afterSever, two, Catalog.Cards[two.CardDefinitionId], afterSever.Allies[0]).PayableCost);
    }

    [Fact]
    public void Severance_as_the_first_card_costs_one_for_other_strikers()
    {
        var state = BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(BattleFixtures.Hero()),
            hand: ImmutableArray.Create(Card("curse_severance", "sever")),
            energy: 3) with { CharacterId = "default", ComboGauge = 5 };

        var (after, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog);

        Assert.Equal(2, after.Energy);
        Assert.Equal(5, after.ComboGauge);                    // 最大コンボ 1 の +1 と、断絶の -1
    }

    // ---- 「除外された時」は、使って喪失しても、代償などで除外されても発動する（ゲージが減るのは使った時だけ） ----

    [Fact]
    public void Severance_exiled_by_sacrifice_resets_the_combo_without_taking_gauge()
    {
        // 罪科の刃（代償）を使うと、手札のカース「断絶」が先に除外され、その時に現在コンボが 0 に戻る。
        var state = CainState(gauge: 3, hand: new[]
        {
            Card("striker_basic_blade_of_guilt", "blade"),
            Card("curse_severance", "sever"),
            Card("striker_basic_reaping_sweep", "next"),
        });

        var (after, events) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog);

        Assert.Contains(after.ExhaustPile, card => card.InstanceId == "sever");
        Assert.Equal(0, after.ComboCount);                    // 罪科の刃で 1 になった後、断絶の除外で 0
        Assert.Null(after.LastPlayedOrigCost);
        Assert.Equal(1, after.MaxComboThisTurn);              // 最大コンボは残る
        var reset = Assert.Single(events, e => e.Kind == BattleEventKind.ComboReset);
        Assert.Contains("exiled:curse_severance", reset.Note);
        Assert.Equal(CombatSourceKind.CardEffect, reset.Source!.Kind);
        Assert.Equal("curse_severance", reset.Source.DefinitionId);
        Assert.Equal("sever", reset.Source.InstanceId);
        Assert.DoesNotContain(events, LosesOneGauge);         // 使っていないので、ゲージは減らない
        Assert.Equal(5, after.ComboGauge);                    // 3 から: 最大コンボ 1 の +1 と、除外の +1
        Assert.Equal(10, after.Allies[0].AttackSingle.Sum);   // アタックは普通に出る
        // コンボが 0 に戻ったので、次の 1 枚がまた特性で −1。
        Assert.Equal(1, PayableCost(after, 0));
    }

    [Fact]
    public void Severance_exiled_by_an_effect_resets_the_combo_but_other_cards_do_not()
    {
        // 冥府送り（手札を全て除外）: 手札の断絶が除外されて、現在コンボが 0 に戻る。
        var withSeverance = CainState(hand: new[]
        {
            Card("striker_cain_netherworld", "nether"),
            Card("curse_severance", "sever"),
        });
        var (afterWith, eventsWith) = BattleEngine.PlayCard(withSeverance, 0, 0, null, Rng(), Catalog);
        Assert.Contains(afterWith.ExhaustPile, card => card.InstanceId == "sever");
        Assert.Equal(0, afterWith.ComboCount);
        Assert.Contains(eventsWith, e => e.Kind == BattleEventKind.ComboReset);
        Assert.DoesNotContain(eventsWith, LosesOneGauge);

        // 断絶が無ければ、除外してもコンボはそのまま。
        var without = CainState(hand: new[]
        {
            Card("striker_cain_netherworld", "nether"),
            Card("universal_basic_attack", "plain"),
        });
        var (afterWithout, eventsWithout) = BattleEngine.PlayCard(without, 0, 0, null, Rng(), Catalog);
        Assert.Equal(1, afterWithout.ComboCount);
        Assert.DoesNotContain(eventsWithout, e => e.Kind == BattleEventKind.ComboReset);
    }

    [Fact]
    public void Severance_text_says_gauge_on_use_and_combo_when_exiled()
    {
        var card = Catalog.Cards["curse_severance"];
        var text = CardTextFormatter.Format(card, false);
        Assert.Equal(1, card.Cost);
        Assert.Contains("ゲージ-[N:1]", text);
        Assert.DoesNotContain("[T:OnSelfExiled]、ゲージ", text);
        Assert.Contains("[T:OnSelfExiled]、現在コンボを[N:0]にする", text);
        Assert.Contains("[K:exhaust]", text);
        Assert.DoesNotContain("枚引く", text);
    }

    // ---- 代償 ----

    [Fact]
    public void Sacrifice_exiles_a_curse_first_when_one_is_in_hand()
    {
        var state = CainState(hand: new[]
        {
            Card("striker_basic_blade_of_guilt", "blade"),
            Card("universal_basic_attack", "plain"),
            Card("curse_regret", "curse"),
        });

        var (after, events) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog);

        Assert.Contains(after.ExhaustPile, card => card.InstanceId == "curse");
        Assert.Contains(after.Hand, card => card.InstanceId == "plain");
        Assert.Contains(after.DiscardPile, card => card.InstanceId == "blade");
        var paid = Assert.Single(events, e => e.Kind == BattleEventKind.SacrificePaid);
        Assert.Equal("curse_regret", paid.CardId);
        Assert.Equal("curse", paid.Note);
        // 除外で特性のゲージ +1（最大コンボ 1 の +1 と合わせて 2）。
        Assert.Equal(2, after.ComboGauge);
    }

    [Fact]
    public void Sacrifice_exiles_a_random_other_card_when_there_is_no_curse()
    {
        var state = CainState(hand: new[]
        {
            Card("striker_basic_blade_of_guilt", "blade"),
            Card("universal_basic_attack", "plain"),
        });

        var (after, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog);

        Assert.Contains(after.ExhaustPile, card => card.InstanceId == "plain");
        Assert.Empty(after.Hand);
        // アタックは普通に出る。
        Assert.Equal(10, after.Allies[0].AttackSingle.Sum);
        // カースではないカードの除外では、特性のゲージは得ない（最大コンボ 1 の +1 だけ）。
        Assert.Equal(1, after.ComboGauge);
    }

    // ---- 代償2・代償3（キーワードを重ねた数だけ除外する） ----

    /// <summary>罪科の刃の代償を count 個にしたカタログ。</summary>
    private static DataCatalog WithSacrifice(int count)
    {
        var keywords = Enumerable.Repeat(CardKeywords.Sacrifice, count).ToArray();
        var blade = Catalog.Cards["striker_basic_blade_of_guilt"] with { Keywords = keywords, UpgradedKeywords = keywords };
        var cards = Catalog.Cards.ToDictionary(pair => pair.Key, pair => pair.Value);
        cards[blade.Id] = blade;
        return Catalog with { Cards = cards };
    }

    [Fact]
    public void Sacrifice_two_exiles_two_cards_curses_first()
    {
        var catalog = WithSacrifice(2);
        var state = CainState(hand: new[]
        {
            Card("striker_basic_blade_of_guilt", "blade"),
            Card("universal_basic_attack", "plain1"),
            Card("curse_regret", "curse"),
            Card("universal_basic_attack", "plain2"),
        });

        var (after, events) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), catalog);

        // カース 1 枚と、残りの手札から 1 枚。
        Assert.Equal(2, after.ExhaustPile.Count());
        Assert.Contains(after.ExhaustPile, card => card.InstanceId == "curse");
        Assert.Single(after.Hand);
        var paid = events.Where(e => e.Kind == BattleEventKind.SacrificePaid).ToList();
        Assert.Equal(2, paid.Count);
        Assert.Equal("curse", paid[0].Note);
        Assert.Null(paid[1].Note);
        // 除外 2 枚のうちカース 1 枚で特性のゲージ +1（最大コンボ 1 の +1 と合わせて 2）。
        Assert.Equal(2, after.ComboGauge);
    }

    [Fact]
    public void Sacrifice_three_pays_only_as_many_cards_as_the_hand_has()
    {
        var catalog = WithSacrifice(3);
        var state = CainState(hand: new[]
        {
            Card("striker_basic_blade_of_guilt", "blade"),
            Card("universal_basic_attack", "plain1"),
            Card("universal_basic_attack", "plain2"),
        });

        var (after, events) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), catalog);

        Assert.Equal(2, after.ExhaustPile.Count());
        Assert.Empty(after.Hand);
        Assert.Equal(2, events.Count(e => e.Kind == BattleEventKind.SacrificePaid));
        Assert.Equal(10, after.Allies[0].AttackSingle.Sum);
    }

    [Fact]
    public void Card_text_shows_the_sacrifice_number_from_two_up()
    {
        Assert.DoesNotContain("[K:sacrifice|", CardTextFormatter.Format(WithSacrifice(1).Cards["striker_basic_blade_of_guilt"], false));
        Assert.StartsWith("[K:sacrifice|2]", CardTextFormatter.Format(WithSacrifice(2).Cards["striker_basic_blade_of_guilt"], false));
        Assert.StartsWith("[K:sacrifice|3]", CardTextFormatter.Format(WithSacrifice(3).Cards["striker_basic_blade_of_guilt"], true));
    }

    [Fact]
    public void Sacrifice_costs_nothing_when_it_is_the_only_card_in_hand()
    {
        var state = CainState(hand: new[] { Card("striker_basic_blade_of_guilt", "blade") });

        var (after, events) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog);

        Assert.Empty(after.ExhaustPile);
        Assert.DoesNotContain(events, e => e.Kind == BattleEventKind.SacrificePaid);
        Assert.Equal(10, after.Allies[0].AttackSingle.Sum);
    }

    [Fact]
    public void Sacrifice_works_for_a_character_without_the_trait_but_gives_no_gauge()
    {
        var state = BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(BattleFixtures.Hero()),
            hand: ImmutableArray.Create(
                Card("striker_cain_ext_offering_slash", "slash"),
                Card("curse_regret", "curse")),
            energy: 3) with { CharacterId = "default" };

        var (after, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog);

        Assert.Contains(after.ExhaustPile, card => card.InstanceId == "curse");
        Assert.Equal(1, after.ComboGauge);                    // 最大コンボ 1 の分だけ
    }

    // ---- 特性: カースが除外された時、ゲージ +1（2026-12-12〜。カース以外の除外では得ない） ----

    [Fact]
    public void Exiling_the_whole_hand_gives_one_gauge_per_curse_only()
    {
        var state = CainState(hand: new[]
        {
            Card("striker_cain_netherworld", "gate"),
            Card("universal_basic_attack", "a"),
            Card("universal_basic_defense", "b"),
            Card("curse_regret", "c"),
        });

        var (after, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog);

        Assert.Equal(3, after.ExhaustPile.Length);
        // 最大コンボ 1 の +1 と、除外 3 枚のうちカース 1 枚の +1。
        Assert.Equal(2, after.ComboGauge);
    }

    [Fact]
    public void Exiling_two_curses_at_once_gives_two_gauge()
    {
        var state = CainState(hand: new[]
        {
            Card("striker_cain_netherworld", "gate"),
            Card("curse_regret", "c1"),
            Card("universal_basic_attack", "a"),
            Card("curse_severance", "c2"),
        });

        var (after, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog);

        Assert.Equal(3, after.ExhaustPile.Length);
        // 最大コンボ 1 の +1 と、カース 2 枚の +2。
        Assert.Equal(3, after.ComboGauge);
    }

    [Fact]
    public void A_card_that_is_not_a_curse_gives_no_gauge_when_it_exhausts_itself()
    {
        // 月影の呼吸（喪失つきのスキル）を使って除外に入っても、カースではないのでゲージは増えない。
        var state = CainState(hand: new[] { Card("striker_sera_ext_moonshadow_breath", "x") });

        var (after, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), Catalog);

        Assert.Contains(after.ExhaustPile, card => card.InstanceId == "x");
        Assert.Equal(1, after.ComboGauge);                    // 最大コンボ 1 の分だけ
    }

    [Fact]
    public void Trait_text_says_curse()
    {
        Assert.Contains("カースが除外された時、", CharacterAbilityTextFormatter.FormatTrait(Catalog.Characters["striker_cain"].Trait));
    }

    // ---- 戦技・奥義 ----

    [Fact]
    public void Tactical_skill_adds_a_severance_to_hand_and_draws_a_card()
    {
        var state = CainState(gauge: 2) with
        {
            DrawPile = ImmutableArray.Create(Card("universal_basic_attack", "top")),
        };

        var (after, _) = BattleEngine.UseCharacterSkill(state, "tactical", Catalog, Rng());

        Assert.Equal(0, after.ComboGauge);
        Assert.Contains(after.Hand, card => card.CardDefinitionId == "curse_severance");
        Assert.Contains(after.Hand, card => card.InstanceId == "top");
    }

    // ---- 奥義: 執行（ある間、除外の枚数だけ攻勢が上がる。ターン終了時に 1 減る） ----

    private static ImmutableArray<BattleCardInstance> Exiled(int count) =>
        Enumerable.Range(0, count)
            .Select(index => Card("curse_severance", $"x{index}"))
            .ToImmutableArray();

    [Theory]
    [InlineData(0)]
    [InlineData(3)]
    [InlineData(6)]
    public void Ultimate_grants_execution_and_raises_strength_by_the_exiled_cards(int exiled)
    {
        var state = CainState(gauge: 6) with { ExhaustPile = Exiled(exiled) };

        var (after, _) = BattleEngine.UseCharacterSkill(state, "ultimate", Catalog, Rng());

        Assert.Equal(0, after.ComboGauge);
        Assert.Equal(1, after.Allies[0].GetStatus(BattleStatusIds.Execution));
        Assert.Equal(exiled, after.Allies[0].GetStatus(BattleStatusIds.Strength));
        Assert.Equal(0, after.Allies[0].AttackSingle.Sum);   // 奥義そのものは攻撃しない
    }

    [Fact]
    public void Execution_follows_cards_exiled_afterwards_and_keeps_other_strength()
    {
        var hero = CainHero();
        hero = hero with { Statuses = hero.Statuses.SetItem(BattleStatusIds.Strength, 2) };
        var state = CainState(gauge: 6, hand: new[]
        {
            Card("curse_severance", "sever"),
            Card("universal_basic_attack", "strike"),
        }) with { Allies = ImmutableArray.Create(hero), ExhaustPile = Exiled(3) };

        var (buffed, _) = BattleEngine.UseCharacterSkill(state, "ultimate", Catalog, Rng());
        Assert.Equal(5, buffed.Allies[0].GetStatus(BattleStatusIds.Strength));   // 元の 2 + 除外 3

        // 断絶を使う → 喪失で除外が 4 枚に → 攻勢も +1。
        var (afterSever, _) = BattleEngine.PlayCard(buffed, 0, 0, null, Rng(), Catalog);
        Assert.Equal(4, afterSever.ExhaustPile.Length);
        Assert.Equal(6, afterSever.Allies[0].GetStatus(BattleStatusIds.Strength));

        // 攻撃の基本（攻撃力 5）に、上がった攻勢が乗る。
        var (afterStrike, _) = BattleEngine.PlayCard(afterSever, 0, 0, null, Rng(), Catalog);
        Assert.Equal(5, afterStrike.Allies[0].AttackSingle.Sum);
        Assert.Equal(11, afterStrike.Allies[0].AttackSingle.Display(
            afterStrike.Allies[0].GetStatus(BattleStatusIds.Strength), 0));
    }

    [Fact]
    public void Execution_ends_at_the_end_of_the_turn_and_gives_the_strength_back()
    {
        var hero = CainHero();
        hero = hero with { Statuses = hero.Statuses.SetItem(BattleStatusIds.Strength, 2) };
        var state = CainState(gauge: 6) with { Allies = ImmutableArray.Create(hero), ExhaustPile = Exiled(4) };

        var (buffed, _) = BattleEngine.UseCharacterSkill(state, "ultimate", Catalog, Rng());
        Assert.Equal(6, buffed.Allies[0].GetStatus(BattleStatusIds.Strength));

        var (next, _) = BattleEngine.EndTurn(buffed, Rng(), Catalog);

        Assert.Equal(0, next.Allies[0].GetStatus(BattleStatusIds.Execution));
        Assert.Equal(2, next.Allies[0].GetStatus(BattleStatusIds.Strength));
        Assert.Equal(0, next.Allies[0].ExecutionStrengthBonus);
    }

    // ---- 説明文 ----

    [Fact]
    public void Card_text_shows_sacrifice_severance_and_exile_scaling()
    {
        Assert.StartsWith("[K:sacrifice]", CardTextFormatter.Format(Catalog.Cards["striker_basic_blade_of_guilt"], false));
        Assert.Contains("ゲージ-[N:1]", CardTextFormatter.Format(Catalog.Cards["curse_severance"], false));
        Assert.Contains("[C:curse_severance]を手札に[N:1]枚加える", CardTextFormatter.Format(Catalog.Cards["striker_basic_grudge_veil"], false));
        Assert.Contains("[V:X|除外の数×2]", CardTextFormatter.Format(Catalog.Cards["striker_cain_ext_offering_slash"], false));
        var ultimate = Catalog.Characters["striker_cain"].EffectiveSkills.Single(skill => skill.Id == "ultimate");
        Assert.Contains("[S:execution]", CardTextFormatter.FormatEffects(ultimate.Effects));
        // 除外の数で伸びるフィニッシュ札: 初期デッキ・コモン・レア・エピックにある。
        foreach (var id in new[] { "striker_basic_beheading", "striker_cain_headhunt", "striker_cain_ext_offering_slash", "striker_cain_condemnation" })
            Assert.Contains("除外の数", CardTextFormatter.Format(Catalog.Cards[id], false));
    }
}
