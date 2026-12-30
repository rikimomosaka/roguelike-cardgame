using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.Projection;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using static RoguelikeCardGame.Core.Tests.Battle.Fixtures.BattleFixtures;

namespace RoguelikeCardGame.Core.Tests.Battle.Projection;

public class TargetDamagePreviewTests
{
    [Fact]
    public void Single_debuff_before_all_attack_changes_only_front_viewers_forecast()
    {
        var front = Hero();
        var back = Hero(slotIndex: 1) with { InstanceId = "back" };
        var enemy = Goblin() with
        {
            PlannedEffects = [
                new(new("debuff", EffectScope.Single, EffectSide.Enemy, 1, Name: "vulnerable"), CombatSource.Unattributed),
                new(new("attack", EffectScope.All, EffectSide.Enemy, 10), CombatSource.Unattributed)],
        };
        var data = MinimalCatalog(enemies: [GoblinDef() with { Deck = [new UnitDeckEntry("strike")] }]);
        var state = MinimalState(allies: [front, back], enemies: [enemy]);
        var (_, events) = EnemyAttackingResolver.Resolve(state, new FakeRng([], []), data);
        foreach (var viewer in state.Allies)
        {
            var intent = CombatIntentProjector.Project(state, enemy, data, viewer)!;
            Assert.Equal(viewer == front ? 15 : 10, intent.AttackAll);
            Assert.Equal(intent.AttackAll, events.Single(e => e.Kind == BattleEventKind.DealDamage
                && e.TargetInstanceId == viewer.InstanceId).Amount);
        }
    }

    [Theory]
    [InlineData(0, 11, 13, 16)]
    [InlineData(1, 8, 9, 11)]
    public void Changing_target_matches_each_scope_in_resolved_turn(int index, int single, int random, int all)
    {
        var hero = Hero() with
        {
            AttackSingle = AttackPool.Empty.Add(3).Add(5),
            AttackRandom = AttackPool.Empty.Add(3).Add(6),
            AttackAll = AttackPool.Empty.Add(11),
        };
        var state = MinimalState(allies: [hero], enemies: [WithVulnerable(Goblin(0, 200)), WithWeak(Goblin(1, 200))]);
        state = BattleEngine.SetTarget(state, ActorSide.Enemy, index);
        var data = MinimalCatalog();
        var intent = CombatIntentProjector.Project(state, state.Allies[0], data)!;
        Assert.Equal(single, intent.AttackSingle);
        Assert.Equal(random, intent.AttackRandom);
        Assert.Equal(all, intent.AttackAll);
        Assert.Equal(5, intent.AttackHits);

        // 防御なし。ランダムは選択中の敵へ全弾当たる列に固定する。
        var (_, events) = BattleEngine.EndTurn(state, new FakeRng([index, index], []), data);
        int Actual(string scope) => events.Where(e => e.Kind == BattleEventKind.DealDamage &&
            e.TargetInstanceId == state.Enemies[index].InstanceId && e.Note == scope).Sum(e => e.Amount ?? 0);
        Assert.Equal(Actual("single"), intent.AttackSingle);
        Assert.Equal(Actual("random"), intent.AttackRandom);
        Assert.Equal(Actual("all"), intent.AttackAll);
    }

    [Theory]
    [InlineData("omnistrike", ActorPhase.Motion)]
    [InlineData("disruption", ActorPhase.Calm)]
    public void Pursuit_and_converted_hits_round_individually(string status, ActorPhase phase)
    {
        var hero = WithStatus(WithStatus(WithStatus(WithStrength(Hero(), 2), "vigor", 1), "pursuit", 5), status, 1)
            with { Phase = phase, AttackSingle = AttackPool.Empty.Add(3), AttackAll = AttackPool.Empty.Add(7) };
        var state = MinimalState(allies: [hero], enemies: [WithVulnerable(Goblin(hp: 200))]);
        var data = MinimalCatalog();
        var intent = CombatIntentProjector.Project(state, hero, data)!;
        var (_, events) = BattleEngine.EndTurn(state, new FakeRng([0, 0, 0], []), data);
        var damage = events.Where(e => e.Kind == BattleEventKind.DealDamage && e.CasterInstanceId == hero.InstanceId).ToList();
        Assert.Equal(3, damage.Count);
        Assert.Equal(3, intent.AttackHits);
        Assert.Equal(damage.Sum(e => e.Amount), status == "omnistrike" ? intent.AttackAll : intent.AttackRandom);
    }

    [Fact]
    public void Each_participant_uses_own_selection_and_falls_back_to_first_living_slot()
    {
        var hero = Hero() with { AttackSingle = AttackPool.Empty.Add(5) };
        var summon = SummonActor("pet", "minion", 1) with { AttackAll = AttackPool.Empty.Add(5) };
        var unit = MinionDef() with { Deck = [new UnitDeckEntry("strike")] };
        var data = MinimalCatalog(units: [unit]);
        var state = BattleParticipantAccess.InitializePrimary(MinimalState(allies: [hero, summon],
            enemies: [Goblin(2), WithVulnerable(Goblin(0)), Goblin(1) with { CurrentHp = 0 }]));
        var pet = state.Participants[0] with { ParticipantId = "pet", ActorInstanceId = summon.InstanceId, TargetEnemyIndex = 2 };
        state = state with { Participants = [state.Participants[0], pet] };
        Assert.Equal(5, CombatIntentProjector.Project(state, hero, data)!.AttackSingle);
        Assert.Equal(7, CombatIntentProjector.Project(state, summon, data)!.AttackAll);
        Assert.Equal(5, CombatIntentProjector.Project(state with { Enemies = [] }, summon, data)!.AttackAll);
    }

    [Fact]
    public void Forecast_ignores_block_barrier_and_hp_cap()
    {
        var hero = Hero() with { AttackSingle = AttackPool.Empty.Add(9) };
        var enemy = WithStatus(WithVulnerable(Goblin(hp: 1)), "barrier", 1) with { Block = BlockPool.Settled(15) };
        var state = MinimalState(allies: [hero], enemies: [enemy]) with { TargetEnemyIndex = null };
        Assert.Equal(13, CombatIntentProjector.Project(state, hero, MinimalCatalog())!.AttackSingle);
    }

    [Theory]
    [InlineData(0, 7)]
    [InlineData(1, 7)]
    [InlineData(2, 10)]
    public void Enemy_weak_and_viewer_vulnerable_match_turn_after_countdown(int stacks, int expected)
    {
        var hero = stacks == 0 ? Hero() : WithVulnerable(Hero(), stacks);
        var other = Hero(slotIndex: 1) with { InstanceId = "other" };
        var enemy = WithWeak(Goblin());
        var state = MinimalState(allies: [hero, other], enemies: [enemy]);
        var data = MinimalCatalog(enemies: [GoblinDef(attack: 10)]);
        var intent = CombatIntentProjector.Project(state, enemy, data, hero)!;
        Assert.Equal(expected, intent.AttackAll);
        Assert.Equal(7, CombatIntentProjector.Project(state, enemy, data, other)!.AttackAll);
        var (_, events) = BattleEngine.EndTurn(state, new FakeRng([], []), data);
        Assert.Equal(intent.AttackAll, events.Single(e => e.Kind == BattleEventKind.DealDamage &&
            e.TargetInstanceId == hero.InstanceId).Amount);
    }

    [Theory]
    [InlineData(false, 10, 7)]
    [InlineData(true, 7, 10)]
    public void Enemy_single_is_hypothetical_for_viewer_and_guard_receives_original_targets_power_once(
        bool guardVulnerable, int original, int direct)
    {
        var hero = guardVulnerable ? Hero() : WithVulnerable(Hero(), 2);
        var guard = Hero(slotIndex: 1) with { InstanceId = "guard", CharacterClass = CharacterClass.Guardian,
            GuardTargetInstanceId = hero.InstanceId };
        if (guardVulnerable) guard = WithVulnerable(guard, 2);
        var enemy = WithWeak(Goblin()) with
        {
            PlannedEffects = [new PlannedCardEffect(new CardEffect("attack", EffectScope.Single, EffectSide.Enemy, 10),
                CombatSource.Unattributed)],
        };
        var data = MinimalCatalog(enemies: [GoblinDef() with { Deck = [new UnitDeckEntry("strike")] }]);
        var state = MinimalState(allies: [hero, guard], enemies: [enemy]);
        Assert.Equal(direct, CombatIntentProjector.Project(state, enemy, data, guard)!.AttackSingle);
        var intent = CombatIntentProjector.Project(state, enemy, data, hero)!;
        Assert.Equal(original, intent.AttackSingle);
        var (_, events) = EnemyAttackingResolver.Resolve(state, new FakeRng([], []), data);
        Assert.Equal(intent.AttackSingle, events.Single(e => e.Kind == BattleEventKind.DealDamage &&
            e.TargetInstanceId == guard.InstanceId).Amount);
    }

    [Theory]
    [InlineData(0, 14)]
    [InlineData(1, 10)]
    public void Earlier_planned_debuff_respects_resistance_and_affects_each_later_hit(int resistance, int expected)
    {
        var hero = resistance == 0 ? Hero() : WithStatus(Hero(), "resistance", resistance);
        var first = Goblin() with
        {
            PlannedEffects = [new(new("debuff", EffectScope.All, EffectSide.Enemy, 2, Name: "vulnerable"),
                CombatSource.Unattributed)],
        };
        var hit = new PlannedCardEffect(new("attack", EffectScope.Single, EffectSide.Enemy, 5), CombatSource.Unattributed);
        var second = Goblin(1) with { PlannedEffects = [hit, hit] };
        var data = MinimalCatalog(enemies: [GoblinDef() with { Deck = [new UnitDeckEntry("strike")] }]);
        var state = MinimalState(allies: [hero], enemies: [first, second]);
        var intent = CombatIntentProjector.Project(state, second, data)!;
        Assert.Equal(expected, intent.AttackSingle);
        var (_, events) = EnemyAttackingResolver.Resolve(state, new FakeRng([], []), data);
        Assert.Equal(intent.AttackSingle, events.Where(e => e.Kind == BattleEventKind.DealDamage).Sum(e => e.Amount));
    }

    [Theory]
    [InlineData(false, 14)]
    [InlineData(true, 10)]
    public void Replayed_card_applies_target_status_before_hits(bool resisted, int expected)
    {
        var hero = WithStatus(Hero(), "afterimage", 1);
        var enemy = resisted ? WithStatus(Goblin(), "resistance", 1) : Goblin();
        var state = MinimalState(allies: [hero], enemies: [enemy]) with
        {
            LastFinisherRecord = [new PlayedCardEffectSnapshot("strike", "used", hero.InstanceId, CardType.Attack,
                1, 1, false, [], [new("debuff", EffectScope.Single, EffectSide.Enemy, 2, Name: "vulnerable"),
                    new("attack", EffectScope.Single, EffectSide.Enemy, 5),
                    new("attack", EffectScope.Single, EffectSide.Enemy, 5)], 1)],
        };
        var data = MinimalCatalog();
        var intent = CombatIntentProjector.Project(state, hero, data)!;
        Assert.Equal(expected, intent.AttackSingle);
        var (_, events) = PlayerAttackingResolver.Resolve(state, new FakeRng([], []), data);
        Assert.Equal(intent.AttackSingle, events.Where(e => e.Kind == BattleEventKind.DealDamage).Sum(e => e.Amount));
    }
}
