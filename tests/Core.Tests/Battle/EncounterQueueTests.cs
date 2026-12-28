using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle;

public class EncounterQueueTests
{
    private static DataCatalog Cat() => EmbeddedDataLoader.LoadCatalog();

    [Fact]
    public void Initialize_ContainsAllEncountersOfThatPool()
    {
        var cat = Cat();
        var pool = new EnemyPool(1, EnemyTier.Weak);
        var q = EncounterQueue.Initialize(pool, cat, new SystemRng(42));
        var expected = cat.Encounters.Values.Where(e => e.Pool == pool && e.InRotation(FirstActPattern.Default)).Select(e => e.Id).OrderBy(s => s).ToArray();
        var actual = q.OrderBy(s => s).ToArray();
        Assert.Equal(expected, actual);
    }

    [Theory]
    [InlineData(EnemyTier.Weak, 5, 8)]
    [InlineData(EnemyTier.Strong, 9, 10)]
    [InlineData(EnemyTier.Elite, 3, 4)]
    [InlineData(EnemyTier.Boss, 3, 3)]
    public void First_act_draws_only_new_formations(EnemyTier tier, int formations, int enemies)
    {
        var cat = Cat();
        var pool = new EnemyPool(1, tier);
        var ids = EncounterQueue.Initialize(pool, cat, new SystemRng(42));
        Assert.Equal(formations, ids.Length);
        var active = ids.SelectMany(id => cat.Encounters[id].EnemyIds).Distinct().ToArray();
        var legacy = cat.Encounters.Values.Where(e => e.Pool.Act == 1 && e.InRotation(FirstActPattern.Legacy))
            .SelectMany(e => e.EnemyIds).Distinct().ToArray();
        Assert.Equal(26, legacy.Length);
        Assert.Empty(active.Intersect(legacy));
        Assert.Equal(enemies, active.Length);
        foreach (var id in active)
        {
            var enemy = cat.Enemies[id];
            Assert.Equal(pool, enemy.Pool);
            Assert.Equal(10, enemy.EffectiveDeck.Sum(e => e.Count));
            Assert.Equal(enemy.DrawPerTurn, enemy.EnergyPerTurn);
            Assert.Equal(tier switch { EnemyTier.Boss => 3, EnemyTier.Elite => 2, _ => 1 },
                enemy.EffectiveDeck.Count(e => e.CardId.StartsWith($"enemy_{id}_", System.StringComparison.Ordinal)));
        }
    }

    [Fact]
    public void Initialize_SameSeed_SameOrder()
    {
        var cat = Cat();
        var pool = new EnemyPool(1, EnemyTier.Strong);
        var a = EncounterQueue.Initialize(pool, cat, new SystemRng(7));
        var b = EncounterQueue.Initialize(pool, cat, new SystemRng(7));
        Assert.Equal(a.AsEnumerable(), b.AsEnumerable());
    }

    [Fact]
    public void Draw_RotatesHeadToTail()
    {
        var q = ImmutableArray.Create("a", "b", "c");
        var (id, next) = EncounterQueue.Draw(q);
        Assert.Equal("a", id);
        Assert.Equal(ImmutableArray.Create("b", "c", "a").AsEnumerable(), next.AsEnumerable());
    }
}
