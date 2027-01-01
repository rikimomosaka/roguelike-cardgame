using System.Collections.Immutable;
using System.Text.Json;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Run.Cpu;

namespace RoguelikeCardGame.Core.Tests.Run.Cpu;

/// <summary>
/// ランCPU（標準方針）の小さな確認。本計測はしない。
/// 査定は、アタックとブロックだけを能力値の 1 倍（強化後は 1.5 倍）とした作り物の JSON を使う。
/// 本物の JSON は環境変数 RCG_CARD_VALUES に場所を渡した時だけ読む。
/// </summary>
public class StandardRunPolicyTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();
    private static readonly StandardRunPolicy Policy = StandardRunPolicy.Create(Values(), Catalog);
    private static readonly StandardRunPolicy PolicyV1 = StandardRunPolicy.CreateV1(Values(), Catalog);

    internal sealed class FixedRandom(int value) : IChoiceRandom
    {
        public int NextInt(int exclusiveMax) => value % exclusiveMax;
        public double NextDouble() => 0.5;
    }

    /// <param name="changedCharacter">定義が変わった（指紋が合わない）ことにするキャラ。</param>
    /// <param name="calibration">キャラの ID → 較正。省略すると、誰にも較正が無い。</param>
    internal static string Values(
        string? fingerprint = null, int costShift = 0, int afterimage = 0,
        bool characters = true, string? changedCharacter = null, Func<string, RunCalibration?>? calibration = null)
    {
        object Side(CardDefinition card, bool upgraded)
        {
            double units = upgraded ? 1.5 : 1;
            return new
            {
                @fixed = 0.0, fixedAttack = 0.0,
                attackUnits = card.Effects.Any(e => e.Action == "attack") ? units : 0,
                blockUnits = card.Effects.Any(e => e.Action == "block") ? units : 0,
                afterimage, afterimagePoints = 0.0, triggered = 0.0, momentum = Array.Empty<object>(),
            };
        }
        return JsonSerializer.Serialize(new
        {
            schema = 1,
            dataFingerprint = fingerprint ?? RunValueTable.DataFingerprint,
            rulesFingerprint = "test",
            blockPoint = 1.0,
            cards = Catalog.Cards.Values.Where(c => !c.IsEnemyCard).ToDictionary(c => c.Id, c => new
            {
                cost = c.Cost + costShift, upgradedCost = c.UpgradedCost,
                normal = Side(c, false), upgraded = Side(c, true),
            }),
            potions = Catalog.Potions.Keys.ToDictionary(id => id, _ => 10.0),
            relics = new Dictionary<string, object>(),
            statusPoints = new Dictionary<string, double> { ["buff:steadfast"] = 3, ["buff:cover"] = 2 },
            characters = characters
                ? Catalog.Characters.Keys.ToDictionary(id => id, id => new
                {
                    fingerprint = id == changedCharacter ? "old" : RunValueTable.CharacterFingerprint(id),
                    calibration = calibration?.Invoke(id),
                })
                : null,
        });
    }

    internal static readonly string Map =JsonSerializer.Serialize(new object[]
    {
        new { id = 0, row = 0, kind = "Start", next = new[] { 1, 2 } },
        new { id = 1, row = 1, kind = "Elite", next = new[] { 3 } },
        new { id = 2, row = 1, kind = "Rest", next = new[] { 3 } },
        new { id = 3, row = 2, kind = "Boss", next = Array.Empty<int>() },
    });

    private static VisibleRun View(int hp, int gold = 1000, int act = 1, string? map = null)
    {
        var character = Catalog.Characters["default"];
        return new VisibleRun(
            "default", act, 1, hp, character.MaxHp, gold,
            [.. character.Deck.Select((id, i) => new VisibleCard($"c{i + 1}", id, false))],
            [], [], map ?? Map);
    }

    private static RunDecision Choose(VisibleRun view, string kind, params LegalMove[] moves) =>
        ChooseWith(Policy, view, kind, moves);

    private static RunDecision ChooseWith(StandardRunPolicy policy, VisibleRun view, string kind, LegalMove[] moves) =>
        policy.Choose(view, new DecisionPoint(kind, 1, view.Act, "2"), moves, new FixedRandom(12345));

    private static LegalMove[] Upgrades(VisibleRun view) =>
        [.. view.Deck.Where(c => CardUpgrade.CanUpgrade(new CardInstance(c.CardId), Catalog))
            .Select((c, i) => new LegalMove(i.ToString(), "upgrade", c.CardId, c.CardId, c.InstanceKey))];

    [Fact]
    public void 指紋やコストが今のデータと違う査定は使えない()
    {
        Assert.Throws<StaleRunValuesException>(() => StandardRunPolicy.Create(Values(fingerprint: "old"), Catalog));
        Assert.Throws<StaleRunValuesException>(() => StandardRunPolicy.Create(Values(costShift: 1), Catalog));
        Assert.Throws<StaleRunValuesException>(() => StandardRunPolicy.Create("{}", Catalog));
        Assert.Throws<StaleRunValuesException>(() => StandardRunPolicy.Create("こわれた JSON", Catalog));
    }

    [Fact]
    public void 較正の前と後の方針を両方作れて_記録の名前で見分けられる()
    {
        Assert.Equal("sera-standard/2", Policy.Id);
        Assert.Equal("sera-standard/1", PolicyV1.Id);
    }

    [Fact]
    public void 較正前の係数は変えない()
    {
        var v1 = RunCoefficients.V1;
        (int Act, TileKind Kind, int Row, double Loss)[] losses =
        [
            (1, TileKind.Enemy, 3, 0.06), (1, TileKind.Enemy, 4, 0.08), (1, TileKind.Elite, 7, 0.15), (1, TileKind.Boss, 16, 0.50),
            (2, TileKind.Enemy, 3, 0.09), (2, TileKind.Enemy, 4, 0.11), (2, TileKind.Elite, 7, 0.20), (2, TileKind.Boss, 16, 0.55),
            (3, TileKind.Enemy, 3, 0.13), (3, TileKind.Enemy, 4, 0.16), (3, TileKind.Elite, 7, 0.28), (3, TileKind.Boss, 16, 0.70),
            (1, TileKind.Rest, 6, 0),
        ];
        Assert.All(losses, x => Assert.Equal(x.Loss, v1.TypicalLoss(x.Act, x.Kind, x.Row)));
        (int Act, double From, double To)[] demands = [(1, 1.00, 1.30), (2, 1.40, 1.75), (3, 1.85, 2.25)];
        Assert.All(demands, x =>
        {
            Assert.Equal(x.From, v1.Demand(x.Act, 0));
            Assert.Equal(x.To, v1.Demand(x.Act, 16), 12);
            var a = v1.Act(x.Act);
            Assert.Equal((0.05, 0.15, 0.08, 0.05, 0.03),
                (a.FightGain, a.EliteGain, a.TreasureGain, a.UpgradeGain, a.EventGain));
        });
        Assert.Equal((1.5, 0.25, 0.02, 0.05, false),
            (v1.StrengthPower, v1.SpreadRate, v1.SpreadFloor, v1.GoldValue, v1.LooksToFinalAct));
    }

    /// <summary>
    /// 較正に使った 400 ラン（/1、種の基準 7919）のボス戦を、入った時の HP（10 刻み）ごとに数えた物との照合。
    /// 強さはデッキの働きの中央値、持ち物は平均（点 × 0.6）で代える。範囲は実測の敗北率の 95% 区間（Wilson）。
    /// </summary>
    [Theory]
    [InlineData(1, 1.559, 17.9, 25, new[] { 7, 25, 94, 120, 106, 39, 9 }, 0.051, 0.102)]
    [InlineData(3, 2.715, 21.9, 35, new[] { 4, 10, 13, 13, 26, 54, 92, 80, 32, 2 }, 0.047, 0.104)]
    public void 較正後のボス戦の見込みは_較正用の記録の敗北率と合う(
        int act, double strength, double itemHp, int firstHp, int[] battles, double low, double high)
    {
        double DefeatRate(RunCoefficients c)
        {
            double loss = c.TypicalLoss(act, TileKind.Boss, 16)
                * Math.Pow(c.Demand(act, 15) / strength, c.StrengthPower);
            return battles.Select((n, i) => n * (1 - c.Survive((firstHp + 10 * i + itemHp) / 70, loss))).Sum() / battles.Sum();
        }
        Assert.InRange(DefeatRate(RunCoefficients.V2), low, high);
        Assert.True(DefeatRate(RunCoefficients.V1) < low);
    }

    [Theory]
    [InlineData("card-reward", "take-card")]
    [InlineData("merchant", "buy-card")]
    [InlineData("merchant", "buy-relic")]
    [InlineData("merchant", "buy-potion")]
    [InlineData("merchant", "remove-card")]
    [InlineData("rest", "heal")]
    [InlineData("rest", "upgrade")]
    [InlineData("route", "route")]
    [InlineData("event", "event-choice")]
    [InlineData("event-cards", "event-remove")]
    [InlineData("event-cards", "event-upgrade")]
    [InlineData("event-cards", "event-transform")]
    [InlineData("event-cards", "event-duplicate")]
    [InlineData("event-cards", "event-engrave")]
    [InlineData("event-relic", "lose-relic")]
    [InlineData("act-start-relic", "take-relic")]
    [InlineData("reward-item", "take-potion")]
    [InlineData("storage", "auto-store")]
    [InlineData("card-reward", "reroll")]
    [InlineData("未知の場面", "未知の手")]
    public void どの場面でも_合法な手を1つ選び_全候補の見込みを返す(string point, string kind)
    {
        var view = View(40);
        string card = view.Deck[0].CardId, relic = Catalog.Relics.Keys.First(), potion = Catalog.Potions.Keys.First();
        bool route = kind == "route";
        LegalMove Move(string id) => new(id, kind, "ラベル", card, view.Deck[0].InstanceKey,
            kind.Contains("relic") ? relic : kind.Contains("potion") ? potion : null, kind.StartsWith("buy") ? 100 : null);
        LegalMove[] moves = [Move(route ? "1" : "a"), route ? Move("2") : new LegalMove("leave", "leave", "見送り")];

        Assert.All(new[] { Policy, PolicyV1 }, policy =>
        {
            var decision = ChooseWith(policy, view, point, moves);

            Assert.Contains(decision.MoveId, moves.Select(m => m.Id));
            Assert.Equal(moves.Select(m => m.Id), decision.Forecasts.Select(f => f.MoveId));
            Assert.StartsWith(point + ":", decision.ReasonCode);
            Assert.All(decision.Forecasts, f =>
            {
                Assert.InRange(f.ClearThisAct, 0, 1);
                Assert.InRange(f.ClearNextAct, 0, 1);
                Assert.InRange(f.Uncertainty, 0, 1);
                Assert.True(double.IsFinite(f.DeckWork) && double.IsFinite(f.HpChange));
            });
        });
    }

    [Fact]
    public void HPが危ない時は回復し_満タンなら強化する()
    {
        var heal = new LegalMove("heal", "heal", "回復");
        var low = View(12);
        Assert.Equal("heal", Choose(low, "rest", [heal, .. Upgrades(low)]).MoveId);
        var full = View(Catalog.Characters["default"].MaxHp);
        Assert.NotEqual("heal", Choose(full, "rest", [heal, .. Upgrades(full)]).MoveId);
    }

    [Fact]
    public void 働きのないカードは取らない()
    {
        var curse = Catalog.Cards.Values.First(c => !c.IsEnemyCard && c.Cost is null
            && c.Effects.All(e => e.Action is not ("attack" or "block")));
        var decision = Choose(View(70), "card-reward",
            new LegalMove("take:0", "take-card", curse.Id, curse.Id), new LegalMove("skip", "skip", "見送り"));
        Assert.Equal("skip", decision.MoveId);
        Assert.True(decision.Forecasts[0].DeckWork < decision.Forecasts[1].DeckWork);
    }

    [Theory]
    [InlineData("event-remove")]
    [InlineData("Remove")]
    public void イベントの削除では_守りの札よりカースを消す(string kind)
    {
        var view = View(70);
        view = view with { Deck = view.Deck.Add(new VisibleCard("c99", "curse_regret", false)) };
        var defense = view.Deck.First(c => c.CardId == "universal_basic_defense");
        var decision = Choose(view, "event-cards",
            new LegalMove("0", kind, "", defense.CardId, defense.InstanceKey),
            new LegalMove("1", kind, "", "curse_regret", "c99"));
        Assert.Equal("1", decision.MoveId);
        Assert.All(decision.Forecasts, f => Assert.True(f.Uncertainty < 1));
    }

    [Fact]
    public void 対象外のリロールと収納は_見送りより先に選ばない()
    {
        var view = View(70);
        string card = view.Deck[0].CardId;
        var decision = Choose(view, "card-reward", new LegalMove("store:0", "store-card", card, card),
            new LegalMove("reroll", "reroll", "リロール"), new LegalMove("skip", "skip", "見送り"));
        Assert.Equal("skip", decision.MoveId);
    }

    [Fact]
    public void 数える持ち物は3つまで()
    {
        string potion = Catalog.Potions.Keys.First();
        var buy = new LegalMove("p", "buy-potion", "", ItemId: potion, Price: 300);
        var leave = new LegalMove("leave", "leave", "退店");
        var full = Choose(View(70) with { ItemIds = [potion, potion, potion] }, "merchant", buy, leave);
        Assert.Equal("leave", full.MoveId);
    }

    [Fact]
    public void 未公開のマスが変わると_見込みも変わる()
    {
        var map = RunMapView.TryParse(
            """[{"id":0,"row":0,"kind":"Start","next":[1]},{"id":1,"row":1,"kind":"Unknown","next":[2]},{"id":2,"row":2,"kind":"Boss","next":[]}]""")!;
        Assert.All(new[] { RunCoefficients.V1, RunCoefficients.V2 }, c =>
        {
            double Clear(RunMapView view) =>
                new RunPathModel(view, new PathConditions(1, 1, 0.3, 0, 0), c).Leave(0, 0.4).Clear;
            Assert.True(Clear(map.WithUnknownAs(TileKind.Rest)) > Clear(map));
            Assert.True(Clear(map) > Clear(map.WithUnknownAs(TileKind.Elite)));
        });
    }

    [Fact]
    public void HPが少ない時は強敵の道を避ける()
    {
        var view = View(12);
        var decision = Policy.Choose(view, new DecisionPoint("route", 1, 1, "0"),
            [new LegalMove("1", "route", "Elite"), new LegalMove("2", "route", "Rest")], new FixedRandom(1));
        Assert.Equal("2", decision.MoveId);
        Assert.True(decision.Forecasts[1].ClearThisAct > decision.Forecasts[0].ClearThisAct);
    }

    [Fact]
    public void 倒れるイベントの選択肢は選ばない()
    {
        // 定義にある「ダメージと引き換え」の選択肢を、そのダメージ以下の HP で提示する。
        var (choice, damage) = Catalog.Events.Values.OrderBy(e => e.Id, StringComparer.Ordinal)
            .SelectMany(e => e.Choices)
            .Where(c => c.Effects.Length > 0 && c.Effects[0] is EventEffect.TakeDamage)
            .Select(c => (c, ((EventEffect.TakeDamage)c.Effects[0]).Amount))
            .First();
        var decision = Choose(View(damage), "event", new LegalMove("0", "event-choice", choice.Label),
            new LegalMove("leave", "leave", "立ち去る"));
        Assert.Equal("leave", decision.MoveId);
        Assert.Equal(0, decision.Forecasts[0].ClearThisAct);
    }

    [Fact]
    public void 代金は見込みのゴールドに入る()
    {
        var view = View(70);
        var decision = Choose(view, "merchant",
            new LegalMove("x", "buy-card", "", view.Deck[0].CardId, Price: 300), new LegalMove("leave", "leave", "退店"));
        Assert.Equal(-300, decision.Forecasts[0].GoldChange);
        Assert.Equal(0, decision.Forecasts[1].GoldChange);
    }

    [Fact]
    public void 同じ入力なら同じ答え_状態は変えない()
    {
        var view = View(40);
        var moves = Upgrades(view);
        var first = Choose(view, "rest", moves);
        var second = Choose(view, "rest", moves);
        Assert.Equal(first.MoveId, second.MoveId);
        Assert.Equal(first.Forecasts.AsEnumerable(), second.Forecasts.AsEnumerable());
    }

    [Theory]
    [InlineData("")]
    [InlineData("読めない地図")]
    [InlineData("""[{"id":0,"row":0,"kind":"Start","next":[0]}]""")]
    public void 地図が読めなくても止まらず_不確かさを上げる(string map)
    {
        var moves = new[] { new LegalMove("heal", "heal", "回復"), new LegalMove("leave", "leave", "") };
        var known = Choose(View(20), "rest", moves);
        var unknown = Choose(View(20, map: map), "rest", moves);
        Assert.Equal("heal", unknown.MoveId);
        Assert.True(unknown.Forecasts[0].Uncertainty > known.Forecasts[0].Uncertainty);
    }

    [Fact]
    public void 第3層には次が無いので次の層の見込みは1()
    {
        var decision = Choose(View(40, act: 3), "rest", new LegalMove("heal", "heal", "回復"));
        Assert.Equal(1, decision.Forecasts[0].ClearNextAct);
        Assert.EndsWith(":only-option", decision.ReasonCode);
    }

    [Fact]
    public void セラ以外と空の候補は断る()
    {
        var heal = new LegalMove("heal", "heal", "回復");
        Assert.Throws<NotSupportedException>(() => Choose(View(40) with { CharacterId = "striker_cain" }, "rest", heal));
        Assert.Throws<ArgumentException>(() => Choose(View(40), "rest"));
    }

    [Fact]
    public void デッキの働きは_能力値とエナジーで増え_同じ種なら同じ()
    {
        var estimator = new DeckWorkEstimator(RunValueTable.Load(Values(), Catalog), Catalog);
        var deck = Catalog.Characters["default"].Deck
            .Select((id, i) => new RunDeckCard($"c{i}", id, false)).ToList();
        var fighter = new RunFighter(5, 4, 3, 5, true);
        double now = estimator.Work(deck, fighter, 7, 64);
        Assert.Equal(now, estimator.Work(deck, fighter, 7, 64));
        Assert.True(estimator.Work(deck, fighter with { Attack = 8 }, 7, 64) > now);
        Assert.True(estimator.Work(deck, fighter with { Energy = 4 }, 7, 64) >= now);
    }

    [Fact]
    public void 特性があれば_終撃の後の残光は_コンボ中のアタックを全部数える()
    {
        // 2 コストのアタック → 3 コストの終撃（コンボで 2 に）。どちらも残光 1 を得る作り物の点。
        var estimator = new DeckWorkEstimator(RunValueTable.Load(Values(afterimage: 1), Catalog), Catalog);
        RunDeckCard[] deck =
            [new("a", "striker_basic_kesa_slash", false), new("b", "striker_basic_finishing_slash", false)];
        var fighter = new RunFighter(5, 0, 4, 2, true);
        double saved = estimator.Work(deck, fighter, 1, 1);
        double last = estimator.Work(deck, fighter with { SavesCombo = false }, 1, 1);
        // 残光 2 回 × 保存されたもう 1 枚のアタック 5 点。
        Assert.Equal(10, saved - last, 6);
    }

    [Fact]
    public void 本物の査定JSONで_初期デッキの報酬を選べる()
    {
        if (Environment.GetEnvironmentVariable("RCG_CARD_VALUES") is not { Length: > 0 } path) return;
        var policy = StandardRunPolicy.Create(File.ReadAllText(path), Catalog);
        var offers = Catalog.Cards.Values
            .Where(c => c.Id.StartsWith("striker_", StringComparison.Ordinal) && !c.IsEnemyCard && c.Cost is not null)
            .OrderBy(c => c.Id, StringComparer.Ordinal)
            .Select((c, i) => new LegalMove($"take:{i}", "take-card", c.Id, c.Id))
            .Append(new LegalMove("skip", "skip", "見送り")).ToArray();
        var decision = policy.Choose(View(60), new DecisionPoint("card-reward", 1, 1, "2"), offers, new FixedRandom(1));
        Assert.Equal(offers.Length, decision.Forecasts.Length);
        // 全部取らない・全部取る、のどちらでもない（素点が働いている）。
        double skip = decision.Forecasts[^1].DeckWork;
        Assert.Contains(decision.Forecasts, f => f.DeckWork > skip);
        Assert.Contains(decision.Forecasts, f => f.DeckWork < skip);
    }

    [Fact]
    public void 地図の要約は_マスの種類を文字で書いた形を読む()
    {
        var map = RunMapView.TryParse(Map)!;
        Assert.Equal(TileKind.Elite, map.Find(1)!.Kind);
        Assert.Null(RunMapView.TryParse("[]"));
    }
}
