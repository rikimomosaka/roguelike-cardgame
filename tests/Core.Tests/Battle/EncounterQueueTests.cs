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
        var pool = new EncounterPool(1, EncounterGroup.Early);
        var q = EncounterQueue.Initialize(pool, cat, new SystemRng(42));
        var expected = cat.Encounters.Values.Where(e => e.Pool == pool && e.InRotation(FirstActPattern.Default)).Select(e => e.Id).OrderBy(s => s).ToArray();
        var actual = q.OrderBy(s => s).ToArray();
        Assert.Equal(expected, actual);
    }

    [Theory]
    [InlineData(EncounterGroup.Early, 9, 12)]
    [InlineData(EncounterGroup.Late, 5, 6)]
    [InlineData(EncounterGroup.Elite, 3, 4)]
    [InlineData(EncounterGroup.Boss, 3, 3)]
    public void First_act_draws_only_new_formations(EncounterGroup tier, int formations, int enemies)
    {
        var cat = Cat();
        var pool = new EncounterPool(1, tier);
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
            Assert.Equal(pool.Act, enemy.Pool.Act);
            Assert.Equal(tier switch
            {
                EncounterGroup.Boss => EnemyTier.Boss,
                EncounterGroup.Elite => EnemyTier.Elite,
                _ => EnemyTier.Normal
            }, enemy.Pool.Tier);
            Assert.Equal(10, enemy.EffectiveDeck.Sum(e => e.Count));
            Assert.Equal(enemy.DrawPerTurn, enemy.EnergyPerTurn);
            Assert.Equal(tier switch { EncounterGroup.Boss => 3, EncounterGroup.Elite => 2, _ => 1 },
                enemy.EffectiveDeck.Count(e => e.CardId.StartsWith($"enemy_{id}_", System.StringComparison.Ordinal)));
        }
    }

    [Fact]
    public void Initialize_SameSeed_SameOrder()
    {
        var cat = Cat();
        var pool = new EncounterPool(1, EncounterGroup.Late);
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
