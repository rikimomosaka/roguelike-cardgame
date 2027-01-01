using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Definitions.Loaders;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Summons;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Definitions.Loaders;

public class EnemySkillTests
{
    [Fact]
    public void Enemy_and_summon_actions_use_all_target_attacks_and_actor_stats()
    {
        var data = EmbeddedDataLoader.LoadCatalog();
        void Check(string id, IEnumerable<CardEffect> effects, bool finalCountdown = false)
        {
            foreach (var effect in effects)
            {
                if (effect.Action == "attack")
                    Assert.True(effect.Scope == EffectScope.All && effect.Side == EffectSide.Enemy, id);
                if (effect.Action is "attack" or "block")
                {
                    if (finalCountdown)
                    {
                        Assert.Null(effect.AmountSource);
                        Assert.Equal(999, effect.Amount);
                    }
                    else
                    {
                        var stat = effect.Action == "attack" ? "selfAttack" : "selfDefense";
                        Assert.True(effect.AmountSource == stat && effect.Amount == 0, id);
                    }
                }
                if (effect.AugmentEffect is { } extra) Check(id, [extra]);
            }
        }
        void CheckCard(string id)
        {
            var card = data.Cards[id];
            Check(id, card.Effects.Concat(card.UpgradedEffects ?? []));
        }
        foreach (var card in data.Cards.Values.Where(c => c.IsEnemyCard)) CheckCard(card.Id);
        foreach (var enemy in data.Enemies.Values)
        {
            Assert.True(enemy.IsCardControlled);
            foreach (var entry in enemy.EffectiveDeck) CheckCard(entry.CardId);
            foreach (var id in enemy.EffectiveOpeningActions) CheckCard(id);
            Check(enemy.Id, enemy.TacticalSkill?.Effects ?? []);
            Check(enemy.Id, enemy.UltimateSkill?.Effects ?? [], enemy.Id == "act3_boss");
        }
        foreach (var unit in data.Units!.Values.Concat(data.Enemies.Values.Select(SummonCards.UnitFromEnemy)))
        {
            Assert.True(unit.IsCardControlled);
            foreach (var entry in unit.EffectiveDeck) CheckCard(entry.CardId);
            foreach (var id in unit.EffectiveOpeningActions) CheckCard(id);
            foreach (var skill in unit.EffectiveSkills)
                Check(unit.Id, skill.Effects, unit.Id == "act3_boss" && skill.Id == "ultimate");
        }
    }

    [Fact]
    public void Every_elite_and_boss_has_a_slower_finisher_and_only_the_final_boss_has_999()
    {
        var data = EmbeddedDataLoader.LoadCatalog();
        DataCatalogIntegrityValidator.Validate(data);
        var enemies = data.Enemies.Values.ToArray();
        Assert.Contains(enemies, e => e.Pool.Tier == EnemyTier.Elite
            && e.TacticalSkill != null && e.UltimateSkill != null);
        foreach (var enemy in enemies)
        {
            var skills = new[] { enemy.TacticalSkill, enemy.UltimateSkill }.OfType<EnemySkillDefinition>().ToArray();
            if (enemy.Pool.Tier is EnemyTier.Boss or EnemyTier.Elite)
            {
                Assert.Single(skills, s => s.GaugeCost.HasValue);
                Assert.Single(skills, s => s.PeriodTurns.HasValue);
                var tactical = enemy.TacticalSkill!;
                var ultimate = enemy.UltimateSkill!;
                Assert.InRange((tactical.PeriodTurns ?? tactical.GaugeCost)!.Value, 2, 4);
                Assert.InRange((ultimate.PeriodTurns ?? ultimate.GaugeCost)!.Value, 4, enemy.Id == "act3_boss" ? 10 : 7);
                Assert.Contains(ultimate.Effects, e => e.Action == "attack" || e.Name == "strength");
                if (enemy.Id == "act3_boss")
                {
                    Assert.Equal(10, ultimate.PeriodTurns);
                    Assert.Equal(9, ultimate.Effects.Count);
                    Assert.All(ultimate.Effects, e => Assert.Equal(999, e.Amount));
                }
            }
            if (enemy.Pool.Tier == EnemyTier.Normal) Assert.True(skills.Length <= 1);
            Assert.DoesNotContain(skills, s => s.PeriodTurns == 1);
            if (enemy.Id != "act3_boss")
                Assert.DoesNotContain(skills.SelectMany(s => s.Effects), e => e.Amount >= 999);
        }
    }

    private static EnemyDefinition Parse(string fields, string effects = """[{"action":"block","scope":"self","amount":3}]""",
        string name = "構え") => EnemyJsonLoader.Parse($$$"""
        {"id":"foe","name":"敵","hp":40,"act":1,"tier":"Weak","imageId":"foe",
         "deck":[{"cardId":"enemy_common_defend"}],"aiProfileId":"low_cost_combo",
         "tacticalSkill":{"name":"{{{name}}}","effects":{{{effects}}}{{{fields}}}}}
        """);

    [Theory]
    [InlineData("")]
    [InlineData(",\"gaugeCost\":0")]
    [InlineData(",\"gaugeCost\":11")]
    [InlineData(",\"periodTurns\":0")]
    [InlineData(",\"periodTurns\":3,\"firstTurn\":0")]
    [InlineData(",\"gaugeCost\":1,\"periodTurns\":3")]
    [InlineData(",\"gaugeCost\":1,\"firstTurn\":1")]
    public void RejectsInvalidTrigger(string fields) =>
        Assert.Throws<EnemyJsonException>(() => Parse(fields));

    [Theory]
    [InlineData("[]")]
    [InlineData("[{\"action\":\"summon\",\"scope\":\"self\",\"amount\":1}]")]
    [InlineData("[{\"action\":\"block\",\"scope\":\"self\",\"amount\":1,\"select\":\"choose\"}]")]
    [InlineData("[{\"action\":\"bad\",\"scope\":\"self\",\"amount\":1}]")]
    public void RejectsUnsupportedEffects(string effects) =>
        Assert.Throws<EnemyJsonException>(() => Parse(",\"periodTurns\":2", effects));

    [Fact]
    public void NameRequiredAndDescriptionDerivedFromEffects()
    {
        Assert.Throws<EnemyJsonException>(() => Parse(",\"gaugeCost\":1", name: " "));
        var enemy = Parse(",\"periodTurns\":3,\"firstTurn\":2,\"extra\":true");
        Assert.Null(enemy.UltimateSkill);
        var skill = enemy.TacticalSkill!;
        Assert.Equal(2, skill.FirstTurn);
        Assert.Contains("ブロック", CharacterAbilityTextFormatter.FormatEnemySkill(skill));
        Assert.Equal("3ターンに1度だけ使用可能。", skill.TriggerText);
        Assert.Equal("ゲージ10で使用", Parse(",\"gaugeCost\":10").TacticalSkill!.TriggerText);
    }
}
