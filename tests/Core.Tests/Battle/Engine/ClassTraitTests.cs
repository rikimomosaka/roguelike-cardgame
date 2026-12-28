using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class ClassTraitTests
{
    private const string Guardian = "guardian_mireille";
    private const string Enhancer = "enhancer_lyra";
    private const string Tactician = "tactician_theo";
    private static SequentialRng Rng() => new(7UL);

    private static BattleState Party(params string[] ids)
    {
        var (state, _) = BattleEngine.Start(AllHuman(PartyRun(ids)), Encounter, Rng(), Catalog);
        return state with { Enemies = [BattleFixtures.Goblin() with { CurrentHp = 100, MaxHp = 100 }] };
    }

    private static BattleState Gauge(BattleState state, int slot, int amount) =>
        BattleParticipantAccess.Replace(state, state.Participants[slot] with { ComboGauge = amount });

    [Fact]
    public void Renamed_card_retains_both_versions_of_the_attack()
    {
        var card = Catalog.Cards["striker_common_step_in"];
        Assert.Equal("速突き", card.Name);
        Assert.Equal("SXWCA01", card.Code);
        Assert.Equal(0, card.Cost);
        Assert.Equal(0, card.UpgradedCost ?? card.Cost);
        Assert.Equal(new CardEffect("attack", EffectScope.Single, EffectSide.Enemy, 4), Assert.Single(card.Effects));
        Assert.Equal(new CardEffect("attack", EffectScope.Single, EffectSide.Enemy, 5), Assert.Single(card.UpgradedEffects!));
    }

    [Fact]
    public void Stagnation_stops_gains_but_not_spending()
    {
        var s = Gauge(Party("default", Guardian), 0, 2);
        var owner = s.Allies[0] with { Statuses = s.Allies[0].Statuses.Add("stagnation", 1) };
        s = s with { Allies = s.Allies.SetItem(0, owner) };
        var gain = new CardEffect("gainComboGauge", EffectScope.Self, null, 1);
        var (blocked, events) = EffectApplier.Apply(s, owner, gain, Rng(), Catalog);
        Assert.Empty(events);
        Assert.Equal(2, blocked.ComboGauge);
        var (spent, _) = EffectApplier.Apply(blocked, owner, gain with { Amount = -1 }, Rng(), Catalog);
        Assert.Equal(1, spent.ComboGauge);
    }

    [Fact]
    public void Vanguard_counts_actual_damage_once_per_attacker_and_resets()
    {
        var s = Party(Guardian, "default", "striker_shion", Enhancer);
        s = Gauge(s, 3, 9);
        s = s with
        {
            Allies = [s.Allies[0], s.Allies[1] with { AttackSingle = AttackPool.Empty.Add(4).Add(2) },
                s.Allies[2] with { AttackAll = AttackPool.Empty.Add(3) }, s.Allies[3]],
        };
        var (hit, events) = PlayerAttackingResolver.Resolve(s, Rng(), Catalog);
        Assert.Equal(2, hit.ComboGauge);
        var (end, _) = TurnEndProcessor.Process(hit, Rng(), Catalog);
        Assert.Equal(new[] { 2, 0, 0, 10 }, end.Participants.Select(p => p.ComboGauge));
        Assert.Equal(2, end.ComboGauge);
        Assert.Equal(2, events.Count(e => e.Note == "class_vanguard"));
        Assert.All(events.Where(e => e.Kind == BattleEventKind.ComboGaugeChanged),
            e => Assert.Equal("class_vanguard", e.Source?.DefinitionId));
        var (again, _) = TurnEndProcessor.Process(end, Rng(), Catalog);
        Assert.Equal(2, again.ComboGauge);
    }

    [Fact]
    public void Vanguard_ignores_blocked_hits_and_attacks_by_a_summon()
    {
        var s = Party("default", Enhancer);
        var summon = BattleFixtures.SummonActor("pet", "wisp", 2, hp: 4) with
        {
            OwnerActorInstanceId = s.Allies[0].InstanceId, OwnerPlayerSlot = 0,
            CurrentMoveId = null, AttackSingle = AttackPool.Empty.Add(3),
        };
        s = s with
        {
            Allies = [s.Allies[0] with { AttackSingle = AttackPool.Empty.Add(4) }, s.Allies[1], summon],
            Enemies = [s.Enemies[0] with { Block = BlockPool.Settled(4) }],
        };
        var (hit, _) = PlayerAttackingResolver.Resolve(s, Rng(), Catalog);
        Assert.Equal(97, hit.Enemies[0].CurrentHp);
        var (end, events) = TurnEndProcessor.Process(hit, Rng(), Catalog);
        Assert.Equal(0, end.Participants[1].ComboGauge);
        Assert.DoesNotContain(events, e => e.Note == "class_vanguard");
    }

    [Fact]
    public void Only_selected_guard_in_front_takes_the_shortfall_until_downed()
    {
        var s = Party("default", Guardian, "guardian_baldo");
        var target = s.Allies[0] with { Block = BlockPool.Settled(2) };
        var rear = s.Allies[1] with { Block = BlockPool.Settled(10) };
        var front = s.Allies[2] with { Block = BlockPool.Settled(1), CurrentHp = 3 };
        s = s with { Allies = [target, rear, front] };
        BattleState Hit(BattleState state) => GuardianCombatRules.ApplyEnemyAttack(
            state, s.Enemies[0], target.InstanceId, 7, "single", 0, Catalog, Rng()).State;
        Assert.Equal(target.CurrentHp - 5, Hit(s).Allies[0].CurrentHp);
        foreach (var p in s.Participants.Skip(1))
            s = BattleEngine.SetTarget(s, p.ParticipantId, ActorSide.Ally, 0);
        var after = Hit(s);
        Assert.Equal(target.CurrentHp, after.Allies[0].CurrentHp);
        Assert.Equal(10, after.Allies[1].EffectiveBlock());
        Assert.False(after.Allies[2].IsAlive);
        Assert.Null(after.Allies[2].GuardTargetInstanceId);
        Assert.Equal(3, Hit(after).Allies[1].EffectiveBlock());
    }

    [Fact]
    public void Guard_follows_each_operators_ally_selection_and_ignores_enemy_selection()
    {
        var s = Party(Guardian, "default", "guardian_baldo", Tactician);
        string id = s.Participants[0].ParticipantId;
        string other = s.Participants[2].ParticipantId;
        Assert.Null(s.Allies[0].GuardTargetInstanceId);
        s = BattleEngine.SetTarget(s, ActorSide.Ally, 1);
        s = BattleEngine.SetTarget(s, other, ActorSide.Ally, 3);
        s = BattleEngine.SetTarget(s, id, ActorSide.Enemy, 0);
        Assert.Equal(1, s.TargetAllyIndex);
        Assert.Equal(3, s.Participants[2].TargetAllyIndex);
        Assert.Equal(s.Allies[1].InstanceId, s.Allies[0].GuardTargetInstanceId);
        Assert.Equal(s.Allies[3].InstanceId, s.Allies[2].GuardTargetInstanceId);
        s = BattleEngine.SetTarget(s, id, ActorSide.Ally, 3);
        Assert.Equal(s.Allies[3].InstanceId, s.Allies[0].GuardTargetInstanceId);
        foreach (int index in new[] { 0, 2 })
        {
            var released = BattleEngine.SetTarget(s, id, ActorSide.Ally, index);
            Assert.Null(released.Allies[0].GuardTargetInstanceId);
            Assert.Equal(index, released.Participants[0].TargetAllyIndex);
            Assert.Equal(s.Allies[3].InstanceId, released.Allies[2].GuardTargetInstanceId);
        }
        Assert.Throws<InvalidOperationException>(() => BattleEngine.SetTarget(s, id, ActorSide.Ally, -1));
        Assert.Throws<InvalidOperationException>(() => BattleEngine.SetTarget(s with
            { Allies = s.Allies.SetItem(1, s.Allies[1] with { CurrentHp = 0 }) }, id, ActorSide.Ally, 1));
    }

    [Fact]
    public void Guard_locks_at_ready_until_attacks_end_then_follows_retained_selection()
    {
        var s = Party(Guardian, "default");
        string id = s.Participants[0].ParticipantId;
        s = BattleEngine.SetTarget(s, id, ActorSide.Ally, 1);
        (s, _) = BattleEngine.SetParticipantReady(s, id, true, Rng(), Catalog);
        Assert.True(s.Participants[0].IsReady);
        Assert.Throws<InvalidOperationException>(() => BattleEngine.SetTarget(s, id, ActorSide.Ally, 0));
        var attacking = s with { Phase = BattlePhase.EnemyAttacking };
        Assert.Throws<InvalidOperationException>(() => BattleEngine.SetTarget(attacking, id, ActorSide.Ally, 0));
        for (int hit = 0; hit < 2; hit++)
        {
            attacking = GuardianCombatRules.ApplyEnemyAttack(attacking, s.Enemies[0],
                s.Allies[1].InstanceId, 4, "single", hit, Catalog, Rng()).State;
            Assert.Equal(s.Allies[1].InstanceId, attacking.Allies[0].GuardTargetInstanceId);
            Assert.Equal(s.Allies[1].CurrentHp, attacking.Allies[1].CurrentHp);
        }
        Assert.Equal(s.Allies[0].CurrentHp - 8, attacking.Allies[0].CurrentHp);
        var end = BattleEngine.PreviewQueuedTurnUntilTurnStart(s, Rng(), Catalog);
        Assert.Null(end.Allies[0].GuardTargetInstanceId);
        (s, _) = BattleEngine.SetParticipantReady(s, s.Participants[1].ParticipantId, true, Rng(), Catalog);
        Assert.Equal(BattlePhase.PlayerInput, s.Phase);
        Assert.Equal(2, s.Turn);
        Assert.Equal(s.Allies[1].InstanceId, s.Allies[0].GuardTargetInstanceId);
        Assert.Null(BattleEngine.SetTarget(s, id, ActorSide.Ally, 0).Allies[0].GuardTargetInstanceId);
        var terminal = BattleOutcomeResolver.ApplyIfTerminal(s with { Enemies = [] }).State;
        Assert.Null(terminal.Allies[0].GuardTargetInstanceId);
    }

    [Fact]
    public void Guard_can_select_a_summon_and_does_not_switch_to_another_ally_when_it_dies()
    {
        var s = Party("default", Guardian, Tactician);
        var pet = BattleFixtures.SummonActor("pet", "wisp", 3, hp: 4) with { RemainingLifetimeTurns = 1 };
        s = BattleEngine.SetTarget(s with { Allies = s.Allies.Add(pet) }, s.Participants[1].ParticipantId, ActorSide.Ally, 3);
        Assert.Equal(pet.InstanceId, s.Allies[1].GuardTargetInstanceId);
        var cpu = GuardianCombatRules.SelectForCpu(s, s.Allies[1].InstanceId);
        Assert.Equal(pet.InstanceId, cpu.Allies[1].GuardTargetInstanceId);
        int order = 0;
        var removed = SummonCleanup.Apply(s with { Allies = s.Allies.SetItem(3, pet with { CurrentHp = 0 }) }, [], ref order);
        Assert.Null(removed.Allies[1].GuardTargetInstanceId);
        Assert.Null(removed.Participants[1].TargetAllyIndex);
        var fallback = GuardianCombatRules.SelectForCpu(removed, s.Allies[1].InstanceId);
        Assert.Equal(2, fallback.Participants[1].TargetAllyIndex);
        Assert.Equal(s.Allies[2].InstanceId, fallback.Allies[1].GuardTargetInstanceId);
    }

    [Fact]
    public void Guard_intercepts_after_barrier_and_vulnerability_and_clears_on_non_attack_death()
    {
        var s = Party(Guardian, "default");
        var target = s.Allies[1] with { Statuses = s.Allies[1].Statuses.Add("barrier", 1).Add("vulnerable", 1) };
        s = s with { Allies = [s.Allies[0], target] };
        s = BattleEngine.SetTarget(s, s.Participants[0].ParticipantId, ActorSide.Ally, 1);
        BattleState Hit(BattleState state) => GuardianCombatRules.ApplyEnemyAttack(
            state, s.Enemies[0], target.InstanceId, 6, "single", 0, Catalog, Rng()).State;
        var blocked = Hit(s);
        Assert.Equal(s.Allies[0].CurrentHp, blocked.Allies[0].CurrentHp);
        Assert.Equal(0, blocked.Allies[1].GetStatus("barrier"));
        var after = Hit(blocked);
        Assert.Equal(s.Allies[0].CurrentHp - 9, after.Allies[0].CurrentHp);
        Assert.Equal(target.CurrentHp, after.Allies[1].CurrentHp);
        var (down, _) = EffectApplier.Apply(after, after.Allies[1],
            new CardEffect("selfDamage", EffectScope.Self, null, 999), Rng(), Catalog);
        Assert.False(down.Allies[1].IsAlive);
        Assert.Null(down.Allies[0].GuardTargetInstanceId);
    }

    [Fact]
    public void Auto_guard_retains_a_selected_rear_ally_and_manual_unready_can_release_it()
    {
        var s = Party(Guardian, "default", Tactician);
        var id = s.Participants[0].ParticipantId;
        s = BattleEngine.SetTarget(s, id, ActorSide.Ally, 1);
        var auto = BattleEngine.AutoPlayTurn(s, id, Rng(), Catalog).State;
        Assert.Equal(1, auto.Participants[0].TargetAllyIndex);
        Assert.Equal(s.Allies[1].InstanceId, auto.Allies[0].GuardTargetInstanceId);
        (auto, _) = BattleEngine.SetParticipantReady(auto, id, false, Rng(), Catalog);
        Assert.Null(BattleEngine.SetTarget(auto, id, ActorSide.Ally, 0).Allies[0].GuardTargetInstanceId);
        var handedOver = BattleEngine.HandOverToCpu(s, id, Rng(), Catalog).State;
        Assert.True(handedOver.Participants[0].IsReady);
        Assert.Equal(s.Allies[1].InstanceId, handedOver.Allies[0].GuardTargetInstanceId);
    }

    [Fact]
    public void Playing_a_card_with_an_ally_selection_also_moves_guard()
    {
        var s = Party("default", Guardian);
        var p = s.Participants[1];
        s = BattleParticipantAccess.Replace(s, p with
        {
            Hand = [p.Hand[0] with { CardDefinitionId = "universal_basic_defense" }],
        });
        (s, _) = BattleEngine.PlayCard(s, p.ParticipantId, 0, null, 0, Rng(), Catalog);
        Assert.Equal(0, s.Participants[1].TargetAllyIndex);
        Assert.Equal(s.Allies[0].InstanceId, s.Allies[1].GuardTargetInstanceId);
    }

    [Fact]
    public void A_potion_target_updates_guard_and_a_downed_target_does_not_redirect_it()
    {
        var s = Party("default", Guardian, Tactician);
        var p = s.Participants[1];
        s = BattleParticipantAccess.Replace(s, p with
        {
            Backpack = BackpackState.FromItems(["block_potion"], Catalog),
        });
        (s, _) = BattleEngine.UsePotion(s, p.ParticipantId, 1, null, 2, Rng(), Catalog);
        Assert.Equal(2, s.Participants[1].TargetAllyIndex);
        Assert.Equal(s.Allies[2].InstanceId, s.Allies[1].GuardTargetInstanceId);
        (s, _) = EffectApplier.Apply(s, s.Allies[2],
            new CardEffect("selfDamage", EffectScope.Self, null, 999), Rng(), Catalog);
        s = TargetingAutoSwitch.Apply(s);
        Assert.Null(s.Participants[1].TargetAllyIndex);
        Assert.Null(s.Allies[1].GuardTargetInstanceId);
    }

    [Fact]
    public void Auto_guard_reaches_the_ready_state_with_a_target()
    {
        var s = Party(Guardian, "default");
        var next = BattleEngine.AutoPlayTurn(s, s.Participants[0].ParticipantId, Rng(), Catalog).State;
        Assert.Equal(s.Allies[1].InstanceId, next.Allies[0].GuardTargetInstanceId);
        Assert.True(next.Participants[0].IsReady);
    }

    [Fact]
    public void Command_shares_the_limit_across_skills_but_not_across_owners()
    {
        var s = Party("default", Tactician, Guardian, Enhancer);
        // テオの奥義用に現在コンボを用意し、3人目も同クラスの戦技使用者にする。
        s = BattleParticipantAccess.Replace(s, s.Participants[1] with { ComboCount = 1, MaxComboThisTurn = 1, LastPlayedOrigCost = 0 });
        s = s with { Allies = s.Allies.SetItem(2, s.Allies[2] with { CharacterClass = CharacterClass.Tactician }) };
        BattleState Use(BattleState state, int slot, string skill) =>
            BattleEngine.UseCharacterSkill(Gauge(state, slot, 10), state.Participants[slot].ParticipantId,
                skill, Catalog, Rng()).Item1;
        s = Use(s, 1, "ultimate");
        s = Use(s, 1, "tactical");
        Assert.Equal(1, s.Allies[0].GetStatus("insight"));
        s = Use(s, 2, "tactical");
        Assert.Equal(new[] { 2, 0, 0, 2 }, s.Allies.Select(a => a.GetStatus("insight")));
        Assert.Equal(0, s.ComboGauge);
        var (end, _) = TurnEndProcessor.Process(s, Rng(), Catalog);
        end = BattleParticipantTurnLifecycle.CommitPrimaryRoot(end);
        end = BattleParticipantTurnLifecycle.ApplyEndToSecondaryParticipants(end, Catalog);
        var (next, _) = TurnStartProcessor.Process(end, Rng(), Catalog);
        Assert.Equal(0, next.Allies[0].GetStatus("insight"));
        Assert.Equal(1, Use(next, 1, "tactical").Allies[0].GetStatus("insight"));
    }

    [Fact]
    public void Rescue_is_shared_by_all_enhancers_and_skips_summons_and_enhancers()
    {
        var s = Party("default", Enhancer, "striker_shion");
        var summon = BattleFixtures.SummonActor("pet", "wisp", 3, hp: 1);
        s = s with { Allies = [.. s.Allies, summon, s.Allies[1] with { InstanceId = "other", SlotIndex = 4 }] };
        GuardianCombatRules.EnemyAttackResolution Hit(BattleState state, string target) =>
            GuardianCombatRules.ApplyEnemyAttack(state, state.Enemies[0], target, 999, "single", 0, Catalog, Rng(), 0);
        Assert.True(Hit(s, "pet").DiedNow);
        Assert.True(Hit(s, "other").DiedNow);
        var saved = Hit(s, s.Allies[0].InstanceId);
        Assert.False(saved.DiedNow);
        Assert.Equal(1, saved.UpdatedTarget.CurrentHp);
        Assert.DoesNotContain(saved.Events, e => e.Kind == BattleEventKind.ActorDeath);
        Assert.Single(saved.Events, e => e.Kind == BattleEventKind.CharacterTraitTriggered);
        Assert.True(Hit(saved.State, s.Allies[2].InstanceId).DiedNow);
        Assert.True(Hit(saved.State, s.Allies[0].InstanceId).DiedNow);
    }

    [Theory]
    [InlineData("poison")]
    [InlineData("burn")]
    public void Ongoing_damage_bypasses_cover_but_can_trigger_rescue(string status)
    {
        var s = Party("default", Guardian, Enhancer);
        s = s with
        {
            Allies = [s.Allies[0] with { CurrentHp = 1, Statuses = ImmutableDictionary<string, int>.Empty.Add(status, 1) },
                s.Allies[1] with { Block = BlockPool.Settled(8) }, s.Allies[2]],
        };
        s = BattleEngine.SetTarget(s, s.Participants[1].ParticipantId, ActorSide.Ally, 0);
        var (next, events) = TurnStartProcessor.Process(s, Rng(), Catalog);
        Assert.True(next.RescueUsed);
        Assert.Equal(1, next.Allies[0].CurrentHp);
        Assert.Equal(8, next.Allies[1].EffectiveBlock());
        Assert.DoesNotContain(events, e => e.Kind == BattleEventKind.ActorDeath);
    }

    [Fact]
    public void Personal_revive_precedes_rescue_on_self_damage_and_reflect()
    {
        var s = Party("default", Enhancer);
        var hero = s.Allies[0] with { Statuses = s.Allies[0].Statuses.Add("revive", 3),
            AttackSingle = AttackPool.Empty.Add(1) };
        s = s with { Allies = [hero, s.Allies[1]], Enemies = [s.Enemies[0] with
            { Statuses = s.Enemies[0].Statuses.Add("reflect", 5) }] };
        var (revived, _) = EffectApplier.Apply(s, hero, new CardEffect("selfDamage", EffectScope.Self, null, 999),
            Rng(), Catalog);
        Assert.False(revived.RescueUsed);
        Assert.Equal(3, revived.Allies[0].CurrentHp);
        revived = revived with { Allies = [revived.Allies[0] with { Block = BlockPool.Settled(2) }, revived.Allies[1]] };
        var (saved, events) = PlayerAttackingResolver.Resolve(revived, Rng(), Catalog);
        Assert.DoesNotContain(events, e => e.Kind == BattleEventKind.ActorDeath);
        Assert.Equal(0, saved.Allies[0].EffectiveBlock());
        Assert.True(saved.RescueUsed);
        Assert.Equal(1, saved.Allies[0].CurrentHp);
    }

    [Theory]
    [InlineData(CharacterClass.Striker, "先駆け", "ゲージ+[N:1]", "味方にゲージ+1")]
    [InlineData(CharacterClass.Guardian, "かばう", "現在選択中の味方", "1ダメージを肩代わり")]
    [InlineData(CharacterClass.Tactician, "号令", "[S:insight][N:1]", "味方に洞察1")]
    [InlineData(CharacterClass.Enhancer, "救護", "HP[N:1]", "HP1で復活")]
    public void Descriptions_and_notices_follow_class_data(CharacterClass owner, string name, string token, string message)
    {
        var trait = ClassTraitDefinition.For(owner);
        Assert.Equal(name, trait.Name);
        Assert.Contains(token, CharacterAbilityTextFormatter.FormatClassTrait(owner));
        Assert.Equal($"{name}\n{message}", CharacterAbilityTextFormatter.ClassTraitNotice(trait.Id, 1));
    }
}
