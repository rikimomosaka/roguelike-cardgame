using System;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using Xunit;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class CpuGaugePlanningTests
{
    private static readonly DataCatalog Game = GameCatalog(
        Card("nine", 1, CardType.Attack, Hit(9)),
        Card("charge", 1, CardType.Attack, Hit(5), new CardEffect("gainComboGauge", EffectScope.Self, null, 2)),
        Card("boost", 1, CardType.Skill, Buff("strength", 5)));
    private const string Attack = "universal_basic_attack";

    [Fact]
    public void All_character_skill_effects_have_estimates_and_ultimates_have_positive_surplus()
    {
        foreach (var character in Game.Characters.Values)
        {
            var hero = NewCharacterBattle(Game, character.Id, []).Allies[0];
            foreach (var skill in character.EffectiveSkills)
            {
                var phases = skill.PhaseEffects?.Values ?? [];
                foreach (var effect in skill.Effects.Concat(phases.SelectMany(list => list)))
                {
                    double value = CpuCardWorth.EffectsWorth([effect], hero, Game);
                    Assert.True(effect.Action is "resetCombo" or "clearBlock" ? value < 0 : value > 0, $"{character.Id}/{skill.Id}/{effect.Action}");
                }
                if (skill.Id != "ultimate") continue;
                double worth = CpuCardWorth.EffectsWorth(skill.Effects, hero, Game)
                    + phases.Select(list => CpuCardWorth.EffectsWorth(list, hero, Game)).DefaultIfEmpty().Max()
                    - skill.Cost.Energy * CpuCardWorth.PerEnergy;
                Assert.True(0.8 * worth - skill.Cost.ComboGauge > 1, $"{character.Id}: {worth}");
            }
        }
    }

    [Fact]
    public void Enemy_skill_effects_are_in_the_same_estimate_table()
    {
        foreach (var enemy in Game.Enemies.Values)
        foreach (var skill in new[] { enemy.TacticalSkill, enemy.UltimateSkill })
        {
            if (skill == null) continue;
            foreach (var effect in skill.Effects)
                Assert.True(CpuCardWorth.EffectsWorth([effect], null, Game) != 0,
                    $"{enemy.Id}/{skill.Name}/{effect.Action}");
        }
    }

    [Fact]
    public void Gauge_is_allocated_only_once_and_expected_income_stops_at_the_cap()
    {
        var skill = new CharacterSkillDefinition("tactical", "A", new ResourceCost(ComboGauge: 5), true, [Hit(20)]);
        var hero = Game.Characters["default"] with { Skills = [skill, skill with { Id = "ultimate" }] };
        var catalog = Game with { Characters = Game.Characters.ToDictionary(p => p.Key, p => p.Key == hero.Id ? hero : p.Value) };
        var state = NewCharacterBattle(catalog, hero.Id, []);
        var context = CpuEvaluationContext.Create(state, ActorSide.Ally, state.Allies[0].InstanceId, Hero, catalog);
        // 上乗せは各11点。5.5なら1つに5、もう1つに0.5だけ回せる。10なら2つぶん。
        Assert.Equal(3 + 11 + 11 * 0.01, context.GaugeValue(3), 6);
        Assert.Equal(7.5 + 0.05 + 22, context.GaugeValue(8), 6);
        Assert.Equal(7.5 + 0.25 + 22, context.GaugeValue(10), 6);
        Assert.Equal(context.GaugeValue(10), context.GaugeValue(11));
    }

    private static DataCatalog WithSkill(string id, int cost, CardEffect effect)
    {
        var skill = new CharacterSkillDefinition(id, id, new ResourceCost(ComboGauge: cost), true, [effect]);
        var hero = Game.Characters["default"] with { Skills = [skill] };
        return Game with { Characters = Game.Characters.ToDictionary(p => p.Key, p => p.Key == hero.Id ? hero : p.Value) };
    }

    [Theory]
    [InlineData("tactical", 10, "nine", 1, 10)]
    [InlineData("ultimate", 10, "charge", 6, 7)]
    [InlineData("tactical", 9, "charge", 3, 9)]
    public void Uses_skill_before_combo_or_effect_would_overflow(string id, int start, string card, int cost, int remaining)
    {
        var catalog = WithSkill(id, cost, Hit(14));
        var state = NewCharacterBattle(catalog, "default", [card], gauge: start, enemies: new EnemySpec(200));
        var result = Plan(state, catalog);
        Assert.Equal(["skill:" + id, card], Played(result));
        Assert.Equal(remaining, result.State.Participants[0].ComboGauge);
        var human = BattleParticipantAccess.Replace(state, state.Participants[0] with
            { ControllerKind = BattleParticipantControllerKind.Human });
        var auto = BattleEngine.AutoPlayTurn(human, Hero, QuietRng(), catalog);
        Assert.Equal(id, auto.CpuActionsBeforeResolution.First().SkillId);
        Assert.Equal(remaining, auto.CpuActionsBeforeResolution.Last().StateAfter!.Participants[0].ComboGauge);
    }

    [Fact]
    public void Does_not_spend_for_an_unused_block_or_move_a_hit_ahead_of_strength()
    {
        var guard = WithSkill("tactical", 1, Block(2));
        var safe = NewCharacterBattle(guard, "default", [], gauge: 10);
        Assert.Empty(StepIds(PlanOnce(safe, guard)));
        var costly = WithSkill("ultimate", 6, Block(12));
        var full = NewCharacterBattle(costly, "default", ["charge"], gauge: 10);
        Assert.Equal(["charge"], StepIds(PlanOnce(full, costly)));
        // 攻勢の有無を技の発動時に見る。単なるアタック補正はターン末の解決時に掛かる。
        var attack = WithSkill("ultimate", 3, Hit(14) with
            { Condition = new EffectCondition(EffectConditions.SelfHasStatus, Name: "strength") });
        var state = NewCharacterBattle(attack, "default", ["boost"], gauge: 10, enemies: new EnemySpec(200));
        Assert.Equal(["boost", "skill:ultimate"], StepIds(PlanOnce(state, attack)));
    }

    [Fact]
    public void Stagnation_blocks_both_gains_and_removes_the_reason_to_spend()
    {
        var catalog = WithSkill("tactical", 2, Block(2));
        var s = NewCharacterBattle(catalog, "default", ["charge"], gauge: 10);
        var stalled = s with { Allies = [s.Allies[0] with { Statuses = s.Allies[0].Statuses.Add("stagnation", 1) }] };
        var result = Plan(stalled, catalog);
        Assert.Equal(["charge"], Played(result));
        Assert.Equal(10, result.State.Participants[0].ComboGauge);
        var attack = WithSkill("tactical", 2, Hit(14));
        Assert.Equal(["charge", "skill:tactical"], StepIds(PlanOnce(stalled, attack)));
    }

    [Fact]
    public void Holds_the_last_five_gauge_instead_of_drawing_a_modest_attack()
    {
        var state = NewCharacterBattle(Game, "default", [], drawPile: [Attack, Attack], gauge: 5, energy: 1);
        Assert.Empty(PlanOnce(state, Game).Steps);
    }

    [Fact]
    public void Saves_afterimage_on_a_small_attack_but_spends_it_on_a_finisher()
    {
        var small = NewCharacterBattle(Game, "default", ["nine"], gauge: 6, energy: 1, enemies: new EnemySpec(200));
        Assert.Equal(new[] { "nine" }, StepIds(PlanOnce(small, Game)));
        var combo = NewCharacterBattle(Game, "default",
            ["striker_basic_quickdraw", Attack, "striker_basic_kesa_slash", "striker_basic_finishing_slash"],
            gauge: 3, enemies: new EnemySpec(200));
        var actions = StepIds(PlanOnce(combo, Game));
        Assert.Contains("striker_basic_finishing_slash", actions);
        Assert.DoesNotContain("skill:tactical", actions);
        Assert.True(Array.IndexOf(actions, "skill:ultimate") >= 3);
    }
}
