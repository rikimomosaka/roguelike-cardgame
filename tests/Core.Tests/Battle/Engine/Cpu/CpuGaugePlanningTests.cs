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
    private static readonly DataCatalog Game = GameCatalog(Card("nine", 1, CardType.Attack, Hit(9)));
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
        Assert.Equal(7.5 + 22, context.GaugeValue(8), 6);
        Assert.Equal(context.GaugeValue(8), context.GaugeValue(10));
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
