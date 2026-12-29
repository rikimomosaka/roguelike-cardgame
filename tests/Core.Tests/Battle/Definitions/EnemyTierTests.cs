using RoguelikeCardGame.Core.Battle.Definitions;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Definitions;

public class EnemyTierTests
{
    [Fact]
    public void Only_three_character_tiers() =>
        Assert.Equal(new[] { "Normal", "Elite", "Boss" }, System.Enum.GetNames<EnemyTier>());

    [Fact]
    public void Elite_value_is_two() => Assert.Equal(2, (int)EnemyTier.Elite);

    [Fact]
    public void Boss_value_is_three() => Assert.Equal(3, (int)EnemyTier.Boss);
}
