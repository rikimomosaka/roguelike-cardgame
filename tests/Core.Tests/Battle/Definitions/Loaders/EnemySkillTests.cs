using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Definitions.Loaders;
using RoguelikeCardGame.Core.Data;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Definitions.Loaders;

public class EnemySkillTests
{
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
        Assert.Contains("2ターン目", skill.TriggerText);
        Assert.Equal("ゲージ10で使用", Parse(",\"gaugeCost\":10").TacticalSkill!.TriggerText);
    }
}
