using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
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
        var (hit, _) = PlayerAttackingResolver.Resolve(s, Rng(), Catalog);
        Assert.Equal(0, hit.ComboGauge);
        var (end, events) = TurnEndProcessor.Process(hit, Rng(), Catalog);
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
    public void Cover_pays_after_target_in_effective_block_order_then_lets_damage_through()
    {
        var s = Party("default", Guardian, "striker_shion");
        var target = s.Allies[0] with { Block = BlockPool.Settled(2) };
        var big = s.Allies[1] with { Block = new BlockPool(4, 1), Phase = ActorPhase.Calm };
        var small = s.Allies[2] with { CharacterClass = CharacterClass.Guardian, Block = BlockPool.Settled(5) };
        s = s with { Allies = [small, target, big] };
        var hit = GuardianCombatRules.ApplyEnemyAttack(s, s.Enemies[0], target.InstanceId, 10, "all", 0, 1);
        Assert.Equal(target.CurrentHp, hit.UpdatedTarget.CurrentHp);
        Assert.Equal(new[] { 6, 2 }, hit.Events.Where(e => e.Kind == BattleEventKind.CoverBlockSpent)
            .Select(e => e.Amount!.Value));
        Assert.Equal(new[] { big.InstanceId, small.InstanceId },
            hit.Events.Where(e => e.Note == "class_cover").Select(e => e.CasterInstanceId));
        Assert.Equal(3, hit.State.Allies[0].EffectiveBlock());
        var same = GuardianCombatRules.ApplyEnemyAttack(hit.State, s.Enemies[0], big.InstanceId, 1, "single", 0);
        Assert.Equal(big.CurrentHp - 1, same.UpdatedTarget.CurrentHp);
        var last = GuardianCombatRules.ApplyEnemyAttack(same.State, s.Enemies[0], target.InstanceId, 5, "single", 0);
        Assert.Equal(target.CurrentHp - 2, last.UpdatedTarget.CurrentHp);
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
            GuardianCombatRules.ApplyEnemyAttack(state, state.Enemies[0], target, 999, "single", 0, 0);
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
            { Statuses = s.Enemies[0].Statuses.Add("reflect", 3) }] };
        var (revived, _) = EffectApplier.Apply(s, hero, new CardEffect("selfDamage", EffectScope.Self, null, 999),
            Rng(), Catalog);
        Assert.False(revived.RescueUsed);
        Assert.Equal(3, revived.Allies[0].CurrentHp);
        var (saved, _) = PlayerAttackingResolver.Resolve(revived, Rng(), Catalog);
        Assert.True(saved.RescueUsed);
        Assert.Equal(1, saved.Allies[0].CurrentHp);
    }

    [Theory]
    [InlineData(CharacterClass.Striker, "先駆け", "ゲージ+[N:1]", "味方にゲージ+1")]
    [InlineData(CharacterClass.Guardian, "かばう", "ブロックが多い順", "ブロック1消費")]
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
