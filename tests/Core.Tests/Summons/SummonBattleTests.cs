using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Summons;
using BattleOutcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Summons;

/// <summary>サモンカードの戦闘: 1 人 1 枠・残り HP・追加効果・死んだらカードが消える・デッキへの書き戻し。</summary>
public class SummonBattleTests
{
    private const string Worm = "summon.jaw_worm.r2.c1.hf.own_strength_1";
    private const string HurtWorm = "summon.jaw_worm.r1.c1.h30";
    private const string Louse = "summon.louse_red.r2.c1.hf.own_strength_1";

    private static RunState SoloRun(params string[] extraCards)
    {
        var run = RunState.NewSoloRun(
            Catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 12, 9, 0, 0, 0, TimeSpan.Zero), "default", "summon-run");
        return run with { Deck = run.Deck.AddRange(extraCards.Select(id => new CardInstance(id))) };
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void Carry_is_one_per_run_and_protection_distinguishes_identical_drops(bool lose)
    {
        var rules = new SummonCarryRules(LoseOnDefeat: lose);
        var book = BestiaryState.Empty with { SummonCollection = [Worm, Worm] };
        var (run, remaining) = rules.Take(SoloRun(), book, "player:0", Worm, Catalog, false);
        Assert.Single(remaining.SummonCollection);
        var loaded = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(run));
        Assert.Single(loaded.Deck.Where(c => c.Carried));
        Assert.Throws<InvalidOperationException>(() => rules.Take(loaded, remaining, "player:0", Worm, Catalog, false));
        Assert.Single(SummonCarryRules.Returns(loaded, null, RunProgress.Returned));
        Assert.Empty(SummonCarryRules.Returns(loaded, null, RunProgress.Abandoned));
        Assert.Equal(lose ? 0 : 1, SummonCarryRules.Returns(loaded, null, RunProgress.GameOver).Length);
        var lost = loaded with { Deck = loaded.Deck.RemoveAt(loaded.Deck.Length - 1).Add(new CardInstance(Worm)) };
        Assert.Equal(lose ? 1 : 2, SummonCarryRules.Returns(lost, null, RunProgress.Cleared).Length);
        var old = System.Text.Json.Nodes.JsonNode.Parse(RunStateSerializer.Serialize(SoloRun()))!.AsObject();
        old.Remove("carriedSummons");
        Assert.Empty(RunStateSerializer.Deserialize(old.ToJsonString()).CarriedSummons);
    }

    private static BattleState Start(RunState run) =>
        BattleEngine.Start(run, Encounter, new SequentialRng(7UL), Catalog).Item1;

    /// <summary>デッキの index 番目のカード（戦闘ではどこの山にあっても）を手札へ移して使う。</summary>
    private static BattleState PlayDeckCard(BattleState state, string participantId, int slot, int deckIndex)
    {
        string instanceId = BattlePartySetup.CardInstanceId(slot, deckIndex);
        BattleParticipantAccess.TryGet(state, participantId, out var participant);
        var card = participant.DrawPile.Concat(participant.Hand).Concat(participant.DiscardPile)
            .First(c => c.InstanceId == instanceId);
        participant = participant with
        {
            DrawPile = participant.DrawPile.RemoveAll(c => c.InstanceId == instanceId),
            DiscardPile = participant.DiscardPile.RemoveAll(c => c.InstanceId == instanceId),
            Hand = participant.Hand.RemoveAll(c => c.InstanceId == instanceId).Add(card),
            Energy = 9,
        };
        state = BattleParticipantAccess.Replace(state, participant);
        if (participantId == state.Participants[0].ParticipantId)
            state = BattleParticipantAccess.ProjectToRoot(state, participantId);
        BattleParticipantAccess.TryGet(state, participantId, out participant);
        return BattleEngine.PlayCard(
            state, participantId, participant.Hand.Length - 1, null, null, new SequentialRng(3UL), Catalog).Item1;
    }

    private static CombatActor[] Summons(BattleState state) =>
        state.Allies.Where(a => a.DefinitionId != "hero").ToArray();

    private static BattleState Resolve(BattleState state) =>
        state with { Phase = BattlePhase.Resolved, Outcome = BattleOutcome.Victory };

    private static BattleState SetHp(BattleState state, string instanceId, int hp) =>
        state with
        {
            Allies = state.Allies.Select(a => a.InstanceId == instanceId ? a with { CurrentHp = hp } : a).ToImmutableArray(),
        };

    [Fact]
    public void Saved_encounter_still_starts_and_old_summon_keeps_its_hp()
    {
        // 旧ランは保存済みの抽選列・進行中の編成をそのまま参照する。
        var old = SoloRun(HurtWorm) with { EncounterQueueEarly = ["enc_w_jaw_worm", "enc_w_cave_bats"] };
        old = BattlePlaceholder.Start(old, new EncounterPool(1, EncounterGroup.Early), Catalog, new SequentialRng(8));
        // 調整前のジョウ・ワームが記録された進行中ラン。
        var battle = old.ActiveBattle!;
        old = old with { ActiveBattle = battle with
        {
            Enemies = [battle.Enemies[0] with { CurrentHp = 46, MaxHp = 46 }]
        } };
        var save = System.Text.Json.Nodes.JsonNode.Parse(RunStateSerializer.Serialize(old))!.AsObject();
        Assert.True(save.Remove("firstActPatternId"));
        var loaded = RunStateSerializer.Deserialize(save.ToJsonString());
        Assert.Equal("legacy", loaded.FirstActPatternId);

        Assert.Equal("enc_w_cave_bats", loaded.EncounterQueueEarly[0]);
        Assert.Equal("enc_w_jaw_worm", loaded.ActiveBattle!.EncounterId);
        Assert.Equal(HurtWorm, loaded.Deck[^1].Id);
        var (state, _) = BattleEngine.Start(loaded, loaded.ActiveBattle.EncounterId, new SequentialRng(9), Catalog);
        var enemy = Assert.Single(state.Enemies);
        var definition = Catalog.Enemies["jaw_worm"];
        Assert.Equal("jaw_worm", enemy.DefinitionId);
        Assert.Equal((definition.Hp, definition.Attack, definition.Defense),
            (enemy.MaxHp, enemy.AttackPower, enemy.DefensePower));
        var ally = Assert.Single(Summons(PlayDeckCard(state, "player:0", 0, loaded.Deck.Length - 1)));
        Assert.Equal(("jaw_worm", 30), (ally.DefinitionId, ally.CurrentHp));
        Assert.Equal(definition.Hp, ally.MaxHp);
    }

    [Fact]
    public void Retired_sources_still_resolve_in_discoveries_and_collection()
    {
        var saved = BestiaryStateSerializer.Deserialize("""
            {"schemaVersion":1,"discoveredCardBaseIds":[],"discoveredRelicIds":[],"discoveredPotionIds":[],
             "encounteredEnemyIds":["jaw_worm","slime_king"],
             "summonCollection":["summon.jaw_worm.r2.c1.hf.own_strength_1","summon.jaw_worm.r2.c1.hf.own_strength_1"]}
            """);
        Assert.Equal(2, saved.EncounteredEnemyIds.Count);
        Assert.All(saved.EncounteredEnemyIds, id => Assert.True(Catalog.Enemies.ContainsKey(id)));
        Assert.Equal(new[] { Worm, Worm }, saved.SummonCollection.ToArray());
        Assert.True(Catalog.TryGetCard(saved.SummonCollection[0], out _));
    }

    [Fact]
    public void Every_new_first_act_source_can_drop_be_claimed_and_return_with_damage()
    {
        var sources = Catalog.Encounters.Values.Where(e => e.Pool.Act == 1 && e.InRotation(FirstActPattern.Default))
            .SelectMany(e => e.EnemyIds).Distinct().ToArray();
        Assert.Equal(25, sources.Length);
        foreach (var id in sources)
        {
            var enemy = Catalog.Enemies[id];
            Assert.False(string.IsNullOrWhiteSpace(enemy.Description));
            Assert.False(string.IsNullOrWhiteSpace(enemy.SummonRole));
            var rewarded = PartyNodeFlow.GenerateBattleRewards(
                SoloRun() with { SummonDropPercentOverride = 100 }, Catalog.Encounters.Values.First(e => e.EnemyIds.Contains(id)).Pool, Catalog.RewardTables["act1"],
                Catalog, new SequentialRng(5), [id]);
            var card = rewarded.ActiveReward!.SummonCardId;
            Assert.True(SummonCardId.TryParse(card, out var spec));
            Assert.Equal(id, spec.SourceId);
            var run = RewardApplier.ClaimSummonCard(rewarded, Catalog) with { ActiveReward = null };
            Assert.Equal(card, run.Deck[^1].Id);
            var (start, _) = BattleEngine.Start(run, "enc_w_beat", new SequentialRng(7), Catalog);
            var state = PlayDeckCard(start, "player:0", 0, run.Deck.Length - 1);
            var ally = Assert.Single(Summons(state));
            Assert.Equal((id, enemy.Hp), (ally.DefinitionId, ally.CurrentHp));
            var damaged = SetHp(state, ally.InstanceId, enemy.Hp - 1);
            var (after, _) = BattleEngine.Finalize(Resolve(damaged), run);
            Assert.Equal(SummonCardId.WithCurrentHp(card!, enemy.Hp - 1), after.Deck[^1].Id);
        }
    }

    [Fact]
    public void Card_summons_the_enemy_as_an_ally_with_its_stats()
    {
        var run = SoloRun(Worm);
        var state = PlayDeckCard(Start(run), "player:0", 0, run.Deck.Length - 1);

        var summon = Assert.Single(Summons(state));
        var enemy = Catalog.Enemies["jaw_worm"];
        Assert.Equal("jaw_worm", summon.DefinitionId);
        Assert.Equal(ActorSide.Ally, summon.Side);
        Assert.Equal(enemy.Hp, summon.MaxHp);
        Assert.Equal(enemy.Hp, summon.CurrentHp);
        Assert.Equal(enemy.Attack, summon.AttackPower);
        Assert.Equal(enemy.Defense, summon.DefensePower);
        // 追加効果「自身の召喚ユニットに攻勢 1」は、今呼んだユニットに掛かる。
        Assert.Equal(1, summon.Statuses.GetValueOrDefault("strength"));
        Assert.DoesNotContain("strength", state.Allies.First(a => a.DefinitionId == "hero").Statuses.Keys);
    }

    [Fact]
    public void Draw_and_energy_bonuses_go_to_the_summoned_unit()
    {
        BattleParticipantState UnitOf(BattleState state)
        {
            var summon = Assert.Single(Summons(state));
            // ユニットの手札・エナジーは、CPU の計画が始まる時（READY の前）に作られる。追加効果がある時は、その時点で先に作られる。
            state = BattleCpuPlanningCoordinator.EnsureParticipants(state, new SequentialRng(9UL), Catalog);
            return state.Participants.Single(participant => participant.ActorInstanceId == summon.InstanceId);
        }
        BattleParticipantState After(string cardId)
        {
            var run = SoloRun(cardId);
            return UnitOf(PlayDeckCard(Start(run), "player:0", 0, run.Deck.Length - 1));
        }
        BattleParticipantState Hero(string cardId)
        {
            var run = SoloRun(cardId);
            var state = PlayDeckCard(Start(run), "player:0", 0, run.Deck.Length - 1);
            BattleParticipantAccess.TryGet(state, "player:0", out var hero);
            return hero;
        }

        var plain = After("summon.jaw_worm.r1.c1.hf");
        var draws = After("summon.jaw_worm.r2.c1.hf.own_draw_1");
        var energy = After("summon.jaw_worm.r2.c1.hf.own_energy_1");

        // 引くのも、エナジーを得るのも、召喚ユニット。
        Assert.Equal(plain.Hand.Length + 1, draws.Hand.Length);
        Assert.Equal(plain.Energy + 1, energy.Energy);
        // 使った人の手札・エナジーは、追加効果の無いカードを使った時と同じ。
        Assert.Equal(Hero("summon.jaw_worm.r1.c1.hf").Hand.Length, Hero("summon.jaw_worm.r2.c1.hf.own_draw_1").Hand.Length);
        Assert.Equal(Hero("summon.jaw_worm.r1.c1.hf").Energy, Hero("summon.jaw_worm.r2.c1.hf.own_energy_1").Energy);
    }

    [Fact]
    public void Summoned_unit_starts_with_the_hp_left_on_the_card()
    {
        var run = SoloRun(HurtWorm);
        var state = PlayDeckCard(Start(run), "player:0", 0, run.Deck.Length - 1);

        var summon = Assert.Single(Summons(state));
        Assert.Equal(30, summon.CurrentHp);
        Assert.Equal(Catalog.Enemies["jaw_worm"].Hp, summon.MaxHp);
    }

    [Fact]
    public void Solo_player_has_one_summon_slot_and_a_second_card_only_gives_its_bonus()
    {
        var run = SoloRun(Worm, Louse);
        var state = PlayDeckCard(Start(run), "player:0", 0, run.Deck.Length - 2);
        state = PlayDeckCard(state, "player:0", 0, run.Deck.Length - 1);

        var summon = Assert.Single(Summons(state));
        Assert.Equal("jaw_worm", summon.DefinitionId);
        Assert.Equal(2, summon.Statuses.GetValueOrDefault("strength"));
        // 使ったサモンカードは、召喚できなくても捨札へ行かない（この戦闘では使い回さない）。
        Assert.DoesNotContain(state.DiscardPile, c => SummonCardIdOf(c));
        Assert.Equal(2, state.SummonHeld.Length);
    }

    private static bool SummonCardIdOf(BattleCardInstance card) =>
        Core.Summons.SummonCardId.IsSummonCardId(card.CardDefinitionId);

    [Fact]
    public void Card_of_a_dead_summon_does_not_return_to_the_discard_pile()
    {
        var run = SoloRun(Worm);
        var state = PlayDeckCard(Start(run), "player:0", 0, run.Deck.Length - 1);
        string cardInstanceId = BattlePartySetup.CardInstanceId(0, run.Deck.Length - 1);
        state = SetHp(state, Summons(state)[0].InstanceId, 0);

        int order = 0;
        state = SummonCleanup.Apply(state, new(), ref order);

        Assert.Empty(Summons(state));
        Assert.DoesNotContain(state.DiscardPile, c => c.InstanceId == cardInstanceId);
        Assert.DoesNotContain(state.SummonHeld, c => c.InstanceId == cardInstanceId);
        Assert.Contains(cardInstanceId, state.LostSummonCardInstanceIds);
    }

    [Fact]
    public void Surviving_backpack_summon_never_adds_a_card_to_the_deck()
    {
        var run = SoloRun(Worm) with
        {
            Backpack = BackpackState.Empty.ReceiveCard(new(Worm)).Move(1, new(0, 0)).Close([]),
        };
        var rng = new SequentialRng(3UL);
        var taken = BattleEngine.AddBackpackCardToHand(Start(run), "player:0", 1, rng, Catalog);
        var (state, _) = BattleEngine.PlayCard(taken, "player:0", taken.Hand.Length - 1, null, null, rng, Catalog);
        Assert.Equal(taken.Hand[^1].InstanceId, Assert.Single(Summons(state)).AssociatedSummonHeldInstanceId);

        var (after, _) = BattleEngine.Finalize(Resolve(state), run);

        Assert.Empty(after.Backpack.Items);
        Assert.Equal<CardInstance>(run.Deck, after.Deck);
    }

    [Fact]
    public void Surviving_summon_writes_its_hp_back_to_the_deck_card()
    {
        var run = SoloRun(Worm);
        int deckIndex = run.Deck.Length - 1;
        var state = PlayDeckCard(Start(run), "player:0", 0, deckIndex);
        state = SetHp(state, Summons(state)[0].InstanceId, 17);

        var (after, _) = BattleEngine.Finalize(Resolve(state), run);

        Assert.Equal(run.Deck.Length, after.Deck.Length);
        Assert.Equal("summon.jaw_worm.r2.c1.h17.own_strength_1", after.Deck[deckIndex].Id);
    }

    [Fact]
    public void Summon_healed_to_full_in_battle_returns_as_a_full_card()
    {
        var run = SoloRun(HurtWorm);
        int deckIndex = run.Deck.Length - 1;
        var state = PlayDeckCard(Start(run), "player:0", 0, deckIndex);
        var summon = Assert.Single(Summons(state));
        state = SetHp(state, summon.InstanceId, summon.MaxHp);

        var (after, _) = BattleEngine.Finalize(Resolve(state), run);

        Assert.Equal("summon.jaw_worm.r1.c1.hf", after.Deck[deckIndex].Id);
    }

    [Fact]
    public void Card_of_a_dead_summon_is_removed_from_the_deck()
    {
        var run = SoloRun(Worm, HurtWorm);
        int deckIndex = run.Deck.Length - 2;
        var state = PlayDeckCard(Start(run), "player:0", 0, deckIndex);
        state = SetHp(state, Summons(state)[0].InstanceId, 0);
        int order = 0;
        state = SummonCleanup.Apply(state, new(), ref order);

        var (after, _) = BattleEngine.Finalize(Resolve(state), run);

        Assert.Equal(run.Deck.Length - 1, after.Deck.Length);
        Assert.DoesNotContain(after.Deck, c => c.Id == Worm);
        // 使わなかったカードはそのまま。
        Assert.Contains(after.Deck, c => c.Id == HurtWorm);
    }

    [Fact]
    public void Bonus_only_card_is_unchanged_after_the_battle()
    {
        var run = SoloRun(Worm, Louse);
        var state = PlayDeckCard(Start(run), "player:0", 0, run.Deck.Length - 2);
        state = PlayDeckCard(state, "player:0", 0, run.Deck.Length - 1);

        var (after, _) = BattleEngine.Finalize(Resolve(state), run);

        Assert.Equal(Louse, after.Deck[run.Deck.Length - 1].Id);
        Assert.Equal(Worm, after.Deck[run.Deck.Length - 2].Id);
    }

    [Fact]
    public void Party_member_gets_their_own_card_written_back()
    {
        var run = AllHuman(PartyRun(Trio));
        run = WithMember(run, "player:1", m => m with { Deck = m.Deck.Add(new CardInstance(Worm)) });
        int deckIndex = run.PartyMembers[1].Deck.Length - 1;
        var state = PlayDeckCard(Start(run), "player:1", 1, deckIndex);
        var summon = Assert.Single(Summons(state));
        Assert.Equal(1, summon.OwnerPlayerSlot);
        state = SetHp(state, summon.InstanceId, 9);

        var (after, _) = BattleEngine.Finalize(Resolve(state), run);

        Assert.Equal("summon.jaw_worm.r2.c1.h9.own_strength_1", after.PartyMembers[1].Deck[deckIndex].Id);
        Assert.DoesNotContain(after.PartyMembers[0].Deck, c => Core.Summons.SummonCardId.IsSummonCardId(c.Id));
    }

    [Fact]
    public void Summoned_enemy_uses_its_opening_action_once()
    {
        // バンディットの登場時行動は「スリ」。召喚した時にも 1 度だけ使う。
        var run = SoloRun("summon.bandit.r1.c2.hf");
        var before = Start(run);
        var (state, events) = PlayWithEvents(before, run.Deck.Length - 1);

        Assert.Single(Summons(state));
        string summonId = Summons(state)[0].InstanceId;
        Assert.Single(events, e => e.CasterInstanceId == summonId
            && e.Kind == Core.Battle.Events.BattleEventKind.OpeningAction
            && e.CardId == "enemy_bandit_pickpocket");
    }

    private static (BattleState, System.Collections.Generic.IReadOnlyList<Core.Battle.Events.BattleEvent>) PlayWithEvents(
        BattleState state, int deckIndex)
    {
        string instanceId = BattlePartySetup.CardInstanceId(0, deckIndex);
        BattleParticipantAccess.TryGet(state, "player:0", out var participant);
        var card = participant.DrawPile.Concat(participant.Hand).First(c => c.InstanceId == instanceId);
        participant = participant with
        {
            DrawPile = participant.DrawPile.RemoveAll(c => c.InstanceId == instanceId),
            Hand = participant.Hand.RemoveAll(c => c.InstanceId == instanceId).Add(card),
            Energy = 9,
        };
        state = BattleParticipantAccess.ProjectToRoot(BattleParticipantAccess.Replace(state, participant), "player:0");
        return BattleEngine.PlayCard(state, "player:0", participant.Hand.Length - 1, null, null, new SequentialRng(3UL), Catalog);
    }
}
