using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Summons;

/// <summary>
/// 呼んだユニットは、呼んだターンから行動する（2026-12-24〜）。
/// 敵のデータの初期エナジーは「最初の回復の前」の値で、全員 0。敵はターン開始時の回復を受けてから動くが、
/// 呼んだ時はその回復が無いので、同じ値をそのまま写すと 1 コストの行動が 1 つも使えなかった。
/// </summary>
public class SummonActsAtOnceTests
{
    private const string Hero = "player:0";

    public static IEnumerable<object[]> EnemyIds() =>
        Catalog.Enemies.Keys.OrderBy(id => id, StringComparer.Ordinal).Select(id => new object[] { id });

    private static BattleState Start() => BattleEngine.Start(
        RunState.NewSoloRun(
            Catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 12, 24, 0, 0, 0, TimeSpan.Zero), "default", "summon-now"),
        Encounter, new SequentialRng(7UL), Catalog).Item1;

    /// <summary>サモンカードを手札に足して使う。返すのは、使う直前と直後（サーバーが CPU の計画を始める前）。</summary>
    private static (BattleState Before, BattleState After) Summon(string cardId, string instanceId = "summon-card", BattleState? from = null)
    {
        var state = from ?? Start();
        BattleParticipantAccess.TryGet(state, Hero, out var hero);
        hero = hero with { Hand = hero.Hand.Add(new BattleCardInstance(instanceId, cardId, false, null)), Energy = 9 };
        state = BattleParticipantAccess.ProjectToRoot(BattleParticipantAccess.Replace(state, hero), Hero);
        return (state, BattleEngine.PlayCard(
            state, Hero, hero.Hand.Length - 1, null, null, new SequentialRng(3UL), Catalog).Item1);
    }

    private static BattleCpuPlanningResult Answer(BattleState before, BattleState after) =>
        BattleCpuPlanningCoordinator.PlanAfterCommittedAction(before, after, Hero, new SequentialRng(5UL), Catalog);

    private static CombatActor UnitOf(BattleState state) =>
        Assert.Single(state.Allies, ally => ally.DefinitionId != "hero");

    private static BattleParticipantState PartOf(BattleState state, CombatActor actor) =>
        state.Participants.Single(participant => participant.ActorInstanceId == actor.InstanceId);

    [Fact]
    public void Bandit_inserts_avarice_into_enemy_draw_piles_on_arrival()
    {
        var (before, after) = Summon("summon.bandit.r1.c1.hf");
        Assert.NotEmpty(after.EnemyParticipants);
        Assert.All(after.EnemyParticipants, p => Assert.Equal("curse_avarice", p.DrawPile[0].CardDefinitionId));
        Assert.Equal(before.DrawPile, after.DrawPile);
    }

    [Fact]
    public void Dynamo_inscribes_its_own_pile_on_arrival()
    {
        var (before, after) = Summon("summon.kyoshoku_c22.r1.c1.hf");
        var state = Answer(before, after).State;
        var id = UnitOf(state).InstanceId;
        Assert.Contains(state.ChargeEvents, e => e.Kind == "inscribe" && e.ActorId == id && e.Amount == 1);
        Assert.DoesNotContain(state.DrawPile, c => c.KeywordCount("storeCharge") > 0);
    }

    [Theory]
    [MemberData(nameof(EnemyIds))]
    public void Summoned_enemy_keeps_stats_deck_opening_skills_and_first_turn_energy(string enemyId)
    {
        var enemy = Catalog.Enemies[enemyId];

        Assert.True(Catalog.TryGetUnit(enemyId, out var unit));

        Assert.Equal((enemy.Hp, enemy.Attack, enemy.Defense, enemy.HandLimit, enemy.DrawPerTurn, enemy.EnergyPerTurn, enemy.AiProfileId),
            (unit.Hp, unit.Attack, unit.Defense, unit.HandLimit, unit.DrawPerTurn, unit.EnergyPerTurn, unit.AiProfileId));
        Assert.Equal(enemy.EffectiveDeck, unit.EffectiveDeck);
        Assert.Equal(enemy.EffectiveOpeningActions, unit.EffectiveOpeningActions);
        var skills = new[] { ("tactical", enemy.TacticalSkill), ("ultimate", enemy.UltimateSkill) };
        Assert.Equal(skills.Count(s => s.Item2 != null), unit.EffectiveSkills.Count);
        foreach (var (id, skill) in skills)
        {
            if (skill == null) continue;
            var actual = Assert.Single(unit.EffectiveSkills, s => s.Id == id);
            Assert.Equal(skill.Name, actual.Name);
            Assert.Equal(skill.Effects, actual.Effects);
            Assert.Equal(skill.Limit, actual.UseLimit);
            Assert.Equal(skill.UseCondition, actual.UseCondition);
            Assert.Equal(skill.GaugeCost ?? 0, actual.Cost.ComboGauge);
        }
        Assert.Equal(Math.Max(enemy.InitialEnergy, enemy.EnergyPerTurn), unit.InitialEnergy);
        Assert.True(unit.InitialEnergy > 0);
    }

    [Theory]
    [MemberData(nameof(EnemyIds))]
    public void It_decides_its_actions_within_the_command_that_summoned_it(string enemyId)
    {
        var (before, after) = Summon($"summon.{enemyId}.r1.c1.hf");

        var answer = Answer(before, after);

        var unit = UnitOf(answer.State);
        var part = PartOf(answer.State, unit);
        var acted = answer.Actions.Where(action => action.ActorInstanceId == unit.InstanceId);
        // 眠れる竜は、登場時行動の「まどろみ」で眠ってから現れる。起きるまでは、敵の時と同じく何もしない。
        if (unit.Statuses.GetValueOrDefault("sleep") > 0) Assert.Empty(acted);
        else Assert.NotEmpty(acted);
        Assert.True(part.IsReady);
        Assert.Equal(before.Turn, answer.State.Turn);
    }

    [Fact]
    public void EnemySkill_summoned_final_boss_counts_from_arrival_and_auto_spends_gauge()
    {
        var (_, summoned) = Summon("summon.act3_boss.r1.c1.hf", from: Start() with { Turn = 10 });
        var rng = new SequentialRng(5UL);
        var after = BattleCpuPlanningCoordinator.EnsureParticipants(summoned, rng, Catalog);
        var actor = UnitOf(after);
        var part = PartOf(after, actor) with { ComboGauge = BattleEngine.MaxComboGauge };
        var answer = BattleCpuPlanningCoordinator.PlanUntilReady(BattleParticipantAccess.Replace(after, part), rng, Catalog);
        var actions = answer.Actions.Where(a => a.ActorInstanceId == actor.InstanceId).ToArray();
        Assert.NotEmpty(actions);
        Assert.Equal("tactical", actions[0].SkillId);
        Assert.Single(actions, action => action.SkillId == "tactical");
        Assert.DoesNotContain(actions, action => action.SkillId == "ultimate");
        Assert.Equal(8, PartOf(answer.State, actor).ComboGauge);
        var later = PartOf(answer.State, actor) with
        {
            IsReady = false, UsedCharacterSkillIdsThisTurn = [], CharacterSkillUsesThisTurn = ImmutableDictionary<string, int>.Empty
        };
        var final = BattleCpuPlanningCoordinator.PlanUntilReady(
            BattleParticipantAccess.Replace(answer.State with { Turn = 19 }, later), rng, Catalog);
        Assert.Contains(final.Actions, action => action.SkillId == "ultimate");
        Assert.Empty(UnitOf(answer.State).PlannedEffects);
        Assert.DoesNotContain(answer.State.EnemyParticipants, p => p.ActorInstanceId == actor.InstanceId);
    }

    [Fact]
    public void Only_the_dragon_arrives_asleep()
    {
        Assert.Equal(["sleeping_dragon"], Catalog.Enemies.Keys
            .Where(enemyId => UnitOf(Summon($"summon.{enemyId}.r1.c1.hf").After).Statuses.GetValueOrDefault("sleep") > 0));
    }

    [Fact]
    public void Its_reserved_attack_lands_when_everyone_is_ready_in_the_same_turn()
    {
        int landed = 0;
        foreach (string enemyId in Catalog.Enemies.Keys)
        {
            var (before, after) = Summon($"summon.{enemyId}.r1.c1.hf");
            var answer = Answer(before, after);
            var unit = UnitOf(answer.State);
            // 予約した攻撃が無い（守りや強化を選んだ）時は、数えない。
            if (unit.AttackSingle.Sum + unit.AttackRandom.Sum + unit.AttackAll.Sum == 0) continue;
            landed++;

            // 全員が READY になるまでは、敵の HP は減らない。
            Assert.Equal(after.Enemies.Select(enemy => enemy.CurrentHp), answer.State.Enemies.Select(enemy => enemy.CurrentHp));

            var turn = BattleEngine.SetParticipantReadyDetailed(answer.State, Hero, true, new SequentialRng(11UL), Catalog);

            Assert.True(turn.DidResolve);
            Assert.Contains(turn.ResolutionEvents, battleEvent =>
                battleEvent.Kind == BattleEventKind.AttackFire && battleEvent.CasterInstanceId == unit.InstanceId);
            Assert.DoesNotContain(turn.CpuActionsBeforeResolution, action => action.ActorInstanceId == unit.InstanceId);
        }
        Assert.True(landed > Catalog.Enemies.Count / 3, $"攻撃を選んだのは {landed} 体だけ");
    }

    [Fact]
    public void Nobody_elses_turn_starts_again()
    {
        var (before, after) = Summon("summon.jaw_worm.r1.c1.hf");
        // 鈍痛や毒のような「ターン開始時」の物が、もう一度起きないことも見る。
        var hurt = after with
        {
            Allies = after.Allies.Select(ally => ally.DefinitionId == "hero"
                ? ally with { Statuses = ally.Statuses.SetItem("poison", 3) } : ally).ToImmutableArray(),
        };

        var answer = Answer(before, hurt);

        BattleParticipantAccess.TryGet(hurt, Hero, out var heroBefore);
        BattleParticipantAccess.TryGet(answer.State, Hero, out var heroAfter);
        Assert.Equal(heroBefore.Energy, heroAfter.Energy);
        Assert.Equal(heroBefore.Hand.Select(card => card.InstanceId), heroAfter.Hand.Select(card => card.InstanceId));
        Assert.Equal(heroBefore.DrawPile.Select(card => card.InstanceId), heroAfter.DrawPile.Select(card => card.InstanceId));
        Assert.Equal((heroBefore.ComboCount, heroBefore.MaxComboThisTurn, heroBefore.ComboGauge), (heroAfter.ComboCount, heroAfter.MaxComboThisTurn, heroAfter.ComboGauge));
        Assert.Equal(heroBefore.TargetEnemyIndex, heroAfter.TargetEnemyIndex);
        var hero = answer.State.Allies.Single(ally => ally.DefinitionId == "hero");
        Assert.Equal(hurt.Allies.Single(ally => ally.DefinitionId == "hero").CurrentHp, hero.CurrentHp);
        Assert.Equal(3, hero.Statuses["poison"]);
        // 敵の予定は引き直さない。
        Assert.Equal(
            hurt.Enemies.SelectMany(enemy => enemy.PlannedEffects).Select(planned => planned.ToString()),
            answer.State.Enemies.SelectMany(enemy => enemy.PlannedEffects).Select(planned => planned.ToString()));
    }

    [Fact]
    public void Planning_again_does_not_repeat_what_it_already_did()
    {
        var (before, after) = Summon("summon.jaw_worm.r1.c1.hf");
        var answer = Answer(before, after);
        var unit = UnitOf(answer.State);

        var again = BattleCpuPlanningCoordinator.PlanAfterExternalStateChange(answer.State, new SequentialRng(5UL), Catalog);

        Assert.DoesNotContain(again.Actions, action => action.ActorInstanceId == unit.InstanceId);
        Assert.Equal(unit.AttackSingle.Sum, UnitOf(again.State).AttackSingle.Sum);
    }

    [Fact]
    public void The_second_turn_has_the_energy_of_one_turn_too()
    {
        var (before, after) = Summon("summon.jaw_worm.r1.c1.hf");
        var answer = Answer(before, after);
        var unit = UnitOf(answer.State);

        var turn = BattleEngine.SetParticipantReadyDetailed(answer.State, Hero, true, new SequentialRng(11UL), Catalog);

        var next = PartOf(turn.StateAfterResolutionBeforeNextTurnPlanning, unit);
        Assert.Equal(before.Turn + 1, turn.State.Turn);
        Assert.Equal(Catalog.Enemies["jaw_worm"].EnergyPerTurn, next.Energy);
    }

    /// <summary>手札をこのカードだけにして、AUTO で任せる。</summary>
    private static BattleReadyTransitionResult AutoWith(params string[] cardIds)
    {
        var state = Start();
        BattleParticipantAccess.TryGet(state, Hero, out var hero);
        hero = hero with
        {
            Hand = cardIds.Select((id, index) => new BattleCardInstance($"auto-{index}", id, false, null)).ToImmutableArray(),
            Energy = 3,
        };
        state = BattleParticipantAccess.ProjectToRoot(BattleParticipantAccess.Replace(state, hero), Hero);
        return BattleEngine.AutoPlayTurn(state, Hero, new SequentialRng(3UL), Catalog);
    }

    [Theory]
    [InlineData("summon.jaw_worm.r1.c1.hf")]
    // ドローやエナジーの追加効果があると、ユニットの手札はカードの効果の途中で先に作られる。その時も、呼んだ後にすぐ行動して READY になる。
    [InlineData("summon.jaw_worm.r2.c1.hf.own_draw_1")]
    [InlineData("summon.jaw_worm.r2.c1.hf.own_energy_1")]
    public void Auto_that_summons_does_not_leave_the_unit_waiting(string cardId)
    {
        var turn = AutoWith(cardId);

        var actions = turn.CpuActionsBeforeResolution;
        Assert.Contains(actions, action => action.CardDefinitionId == cardId);
        var unit = UnitOf(turn.StateAfterReady);
        Assert.Contains(actions, action => action.ActorInstanceId == unit.InstanceId);
        Assert.True(turn.DidResolve);
        Assert.Equal(2, turn.State.Turn);
    }

    [Fact]
    public void A_unit_of_its_own_keeps_the_energy_written_in_its_data()
    {
        Assert.True(Catalog.TryGetUnit("wisp", out var wisp));
        Assert.Equal(Catalog.Units!["wisp"].InitialEnergy, wisp.InitialEnergy);
    }
}
