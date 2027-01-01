using System.Text.Json;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Run.Cpu;

namespace RoguelikeCardGame.Core.Tests.Run.Cpu;

/// <summary>12 人へ広げた後も、セラの判断（sera-standard/1・/2）の元になる数が 1 つも変わらないこと。</summary>
public class SeraWorkInvarianceTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    /// <summary>カードごとにばらばらの点を入れた査定。乗勢・残光・アーツの後の効果も通す。</summary>
    private static string RandomValues()
    {
        var random = new System.Random(1);
        object Side() => new
        {
            @fixed = random.Next(-3, 20) * 0.5, fixedAttack = random.Next(0, 20) * 0.5,
            attackUnits = random.Next(0, 3) * 0.75, blockUnits = random.Next(0, 3) * 0.5,
            afterimage = random.Next(0, 5) == 0 ? 1 : 0, afterimagePoints = random.Next(0, 2) * 4.0,
            triggered = random.Next(0, 4) * 1.5,
            momentum = random.Next(0, 3) > 0
                ? Array.Empty<object>()
                : [new { min = random.Next(2, 5), points = 6.0, attack = 3.0, afterimage = 1, afterimagePoints = 2.0 }],
            // セラの経路が読んではいけない項目。
            partyExtra = 100.0,
        };
        return JsonSerializer.Serialize(new
        {
            schema = 1, dataFingerprint = RunValueTable.DataFingerprint, blockPoint = 7 / 6.0,
            cards = Catalog.Cards.Values.Where(c => !c.IsEnemyCard).OrderBy(c => c.Id, StringComparer.Ordinal)
                .ToDictionary(c => c.Id, c => new
                {
                    cost = c.Cost, upgradedCost = c.UpgradedCost, normal = Side(), upgraded = Side(),
                }),
            potions = new Dictionary<string, double>(), relics = new Dictionary<string, object>(),
        });
    }

    [Fact]
    public void デッキの働きは_較正した時の計算と完全に同じ()
    {
        // 本物の査定 JSON があれば、それでも比べる。
        var jsons = new List<string> { RandomValues() };
        if (Environment.GetEnvironmentVariable("RCG_CARD_VALUES") is { Length: > 0 } path) jsons.Add(File.ReadAllText(path));
        string[] ids = [.. Catalog.Cards.Values.Where(c => !c.IsEnemyCard).Select(c => c.Id).Order(StringComparer.Ordinal)];

        foreach (string json in jsons)
        {
            var table = RunValueTable.Load(json, Catalog);
            var now = new DeckWorkEstimator(table, Catalog);
            var then = new SeraWorkBaseline(table, Catalog);
            var random = new System.Random(2);
            for (int i = 0; i < 300; i++)
            {
                var deck = Enumerable.Range(0, random.Next(1, 20))
                    .Select(n => new RunDeckCard($"c{n}", ids[random.Next(ids.Length)], random.Next(3) == 0)).ToList();
                var fighter = new RunFighter(random.Next(3, 9), random.Next(2, 7), random.Next(2, 5), random.Next(4, 7), i % 2 == 0);
                Assert.Equal(then.Work(deck, fighter, i, 16), now.Work(deck, fighter, i, 16));
                Assert.Equal(then.StatWork(deck, fighter), now.StatWork(deck, fighter));
            }
        }
    }

    [Fact]
    public void 較正後の係数は変えない()
    {
        var v2 = RunCoefficients.V2;
        Assert.Equal("sera-standard/2", v2.PolicyId);
        Assert.Equal(
            new[]
            {
                new RunActCoefficients(1.02, 1.60, 0.06, 0.025, 0.165, 0.52, 0.01, 0.03, 0.01, 0.01, 0.006),
                new RunActCoefficients(1.84, 2.36, 0.01, 0.005, 0.15, 0.27, 0.005, 0.02, 0.01, 0.015, 0.003),
                new RunActCoefficients(2.38, 2.74, 0.03, 0.03, 0.39, 0.70, 0, 0.005, 0.005, 0.005, 0),
            }, v2.Acts.ToArray());
        Assert.Equal((0.7, 0.40, 0.035, 0.01, true),
            (v2.StrengthPower, v2.SpreadRate, v2.SpreadFloor, v2.GoldValue, v2.LooksToFinalAct));
        Assert.Equal(0.52, v2.TypicalLoss(1, TileKind.Boss, 16));
    }

    /// <summary>HP と関係なく負ける割合（EliteRisk など）は、後から足した項。セラの版では、勝つ見込みを 1 ビットも変えない。</summary>
    [Fact]
    public void セラの勝つ見込みは_後から足した項で変わらない()
    {
        Assert.All(new[] { RunCoefficients.V1, RunCoefficients.V2 }, c =>
        {
            Assert.All(c.Acts, a => Assert.Equal((0.0, 0.0, 0.0), (a.FightRisk, a.EliteRisk, a.BossRisk)));
            for (int act = 1; act <= 3; act++)
                foreach (var kind in new[] { TileKind.Enemy, TileKind.Elite, TileKind.Boss })
                    for (int i = 0; i <= 200; i++)
                        Assert.Equal(c.Survive(i / 150.0, i % 17 / 10.0), c.Win(act, kind, i / 150.0, i % 17 / 10.0));
        });
    }

    [Fact]
    public void キャラの項目が無い古い査定JSONでも_セラの方針は作れる()
    {
        string old = StandardRunPolicyTests.Values(characters: false);
        Assert.Equal("sera-standard/2", StandardRunPolicy.Create(old, Catalog).Id);
        Assert.Equal("sera-standard/2", StandardRunPolicy.CreateFor(old, Catalog, "default").Id);
        Assert.Equal("sera-standard/1", StandardRunPolicy.CreateV1(old, Catalog).Id);
    }
}
