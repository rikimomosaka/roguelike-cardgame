using System.Text.Json.Nodes;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Run.Cpu;
using static RoguelikeCardGame.Core.Tests.Run.Cpu.StandardRunPolicyTests;

namespace RoguelikeCardGame.Core.Tests.Run.Cpu;

/// <summary>
/// 12 人のラン方針の、代表的な判断。素点は作り物（アタックもブロックも能力値の 1 倍、ほかは 0 点）なので、
/// 同じコスト・同じ種類の 2 枚の差は、キャラの戦術（<see cref="RunTactics"/>）だけから出る。
/// </summary>
public class RosterRunPolicyTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();
    private static readonly RosterRunPolicy Roster = RosterRunPolicy.Create(Values(), Catalog);

    /// <summary>較正後の版。実測値は作り物で、失う HP と負ける割合だけを入れる（求める強さは仮の値のまま）。</summary>
    private static readonly RosterRunPolicy RosterV2 = RosterRunPolicy.CreateV2(Values(calibration: id => Calibration(id,
        new RunActCalibration(EarlyLoss: 0.05, LateLoss: 0.05, EliteLoss: 0.2, BossLoss: 0.4, EliteRisk: 0.1))), Catalog);

    /// <summary>今のデータで採ったことにした、正しい較正。セラは較正を持たない（元から実測なので）。</summary>
    private static RunCalibration? Calibration(string id, RunActCalibration? firstAct = null) =>
        RunTactics.All.TryGetValue(id, out var tactics)
            ? new RunCalibration(
                RunCalibration.CalibrationSeed, tactics.PolicyId, RunValueTable.CharacterFingerprint(id),
                RunValueTable.Basis("test"), [firstAct ?? new RunActCalibration(), new RunActCalibration(), new RunActCalibration()])
            : null;

    public static IEnumerable<object[]> Everyone =>
        RunTactics.All.Keys.Append("default").Order(StringComparer.Ordinal).Select(id => new object[] { id });

    private static VisibleRun View(string character, double hp = 1, params string[] added)
    {
        var c = Catalog.Characters[character];
        return new VisibleRun(
            character, 1, 1, Math.Max(1, (int)(c.MaxHp * hp)), c.MaxHp, 1000,
            [.. c.Deck.Concat(added).Select((id, i) => new VisibleCard($"c{i + 1}", id, false))], [], [], StandardRunPolicyTests.Map);
    }

    private static RunDecision Choose(VisibleRun view, string kind, params LegalMove[] moves) =>
        ChooseWith(12345, view, kind, moves);

    private static RunDecision ChooseWith(int seed, VisibleRun view, string kind, params LegalMove[] moves) =>
        Roster.Choose(view, new DecisionPoint(kind, 1, view.Act, "2"), moves, new FixedRandom(seed));

    private static LegalMove OnCard(VisibleRun view, string kind, string cardId) =>
        new(cardId, kind, cardId, cardId, view.Deck.First(c => c.CardId == cardId).InstanceKey);

    [Fact]
    public void チュートリアル専用を除く全員に_自分の版の方針がある()
    {
        var ids = Roster.PolicyIds;
        Assert.Equal(
            Catalog.Characters.Keys.Where(id => !id.StartsWith("tutorial_", StringComparison.Ordinal)).Order(StringComparer.Ordinal),
            ids.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(12, ids.Values.Distinct().Count());
        Assert.Equal("sera-standard/2", ids["default"]);
        Assert.Throws<NotSupportedException>(() => StandardRunPolicy.CreateFor(Values(), Catalog, "tutorial_tsukasa"));
        Assert.Throws<NotSupportedException>(() => Choose(View("tutorial_tsukasa"), "rest", new LegalMove("heal", "heal", "回復")));
    }

    [Fact]
    public void キャラの定義が変わった査定や_項目の無い査定では始めない()
    {
        Assert.Throws<StaleRunValuesException>(() => RosterRunPolicy.Create(Values(characters: false), Catalog));
        string changed = Values(changedCharacter: "striker_cain");
        Assert.Throws<StaleRunValuesException>(() => RosterRunPolicy.Create(changed, Catalog));
        Assert.Throws<StaleRunValuesException>(() => StandardRunPolicy.CreateFor(changed, Catalog, "striker_cain"));
        // ほかのキャラは、1 人ずつなら使える。
        Assert.Equal("shion-standard/1", StandardRunPolicy.CreateFor(changed, Catalog, "striker_shion").Id);
    }

    [Fact]
    public void セラは_較正の前後どちらのまとめた方針でも_1人用と同じ答えを出す()
    {
        var alone = StandardRunPolicy.Create(Values(), Catalog);
        (string Kind, LegalMove[] Moves)[] scenes =
        [
            ("card-reward",
            [
                new("a", "take-card", "", "striker_common_chain_fang"), new("b", "take-card", "", "striker_common_rising_break"),
                new("skip", "skip", "見送り"),
            ]),
            ("route", [new("1", "route", "Elite"), new("2", "route", "Rest")]),
            ("rest", [new("heal", "heal", "回復"), new("up", "upgrade", "", "striker_basic_kesa_slash",
                View("default").Deck.First(c => c.CardId == "striker_basic_kesa_slash").InstanceKey)]),
        ];
        foreach (double hp in new[] { 0.17, 0.5, 1 })
            foreach (var (kind, moves) in scenes)
                foreach (var roster in new[] { Roster, RosterV2 })
                {
                    var view = View("default", hp);
                    var point = new DecisionPoint(kind, 1, 1, "0");
                    var expected = alone.Choose(view, point, moves, new FixedRandom(5));
                    var actual = roster.Choose(view, point, moves, new FixedRandom(5));
                    Assert.Equal((expected.MoveId, expected.ReasonCode), (actual.MoveId, actual.ReasonCode));
                    Assert.Equal(expected.Forecasts.AsEnumerable(), actual.Forecasts.AsEnumerable());
                }
    }

    [Fact]
    public void 較正後の版は_名前で見分けられ_セラの版は変わらない()
    {
        Assert.Equal(("roster-standard/1", "roster-standard/2"), (Roster.Id, RosterV2.Id));
        Assert.Equal("sera-standard/2", RosterV2.PolicyIds["default"]);
        foreach (var tactics in RunTactics.All.Values)
        {
            bool revised = !tactics.CharacterId.StartsWith("striker_", StringComparison.Ordinal);
            Assert.EndsWith(revised ? "/1.1" : "/1", tactics.PolicyId);
            Assert.Equal(tactics.PolicyId, Roster.PolicyIds[tactics.CharacterId]);
            Assert.Equal(tactics.PolicyId.Split('/')[0] + "/2", RosterV2.PolicyIds[tactics.CharacterId]);
        }
    }

    [Fact]
    public void 較正の無い_古い_評価用の種の査定では_較正後の版を始めない()
    {
        const string changed = "enhancer_ceres";
        var valid = Calibration(changed)!;
        (string Reason, RunCalibration? Value)[] bad =
        [
            ("較正がありません", null),
            ("較正用ではない種", valid with { Seed = 20270102 }),
            ("較正用ではない種", valid with { Seed = 777001 }),
            ("キャラの定義が変わりました", valid with { CharacterFingerprint = "old" }),
            ("どれかが変わりました", valid with { Basis = "old" }),
            ("別の方針", valid with { PolicyId = "yuno-standard/1" }),
            ("範囲の外", valid with { Acts = [new RunActCalibration(EliteRisk: 1), new RunActCalibration(), new RunActCalibration()] }),
            ("範囲の外", valid with { Acts = [new RunActCalibration()] }),
        ];
        foreach (var (reason, value) in bad)
        {
            string json = Values(calibration: id => id == changed ? value : Calibration(id));
            Assert.Contains(reason, Assert.Throws<StaleRunValuesException>(() => RosterRunPolicy.CreateV2(json, Catalog)).Message);
            // 較正前の版は使えるまま。ほかのキャラは、1 人ずつなら較正後も使える。
            Assert.Equal("roster-standard/1", RosterRunPolicy.Create(json, Catalog).Id);
            Assert.Equal("yuno-standard/2", StandardRunPolicy.CreateFor(json, Catalog, "tactician_yuno", version: 2).Id);
        }
    }

    /// <summary>版 /3 の正しい較正。セラも持ち、記録は sera-standard/2 で歩いている。</summary>
    private static RunCalibration? CalibrationV3(string id) => id == "default"
        ? new RunCalibration(RunCalibration.CalibrationSeed, "sera-standard/2", RunValueTable.CharacterFingerprint(id),
            RunValueTable.Basis("test"), [new RunActCalibration(), new RunActCalibration(), new RunActCalibration()], 3)
        : Calibration(id) is { } calibration ? calibration with { Version = 3 } : null;

    [Fact]
    public void 版3は_セラも含む全員が実測で動く()
    {
        var v3 = RosterRunPolicy.CreateV3(Values(calibration: CalibrationV3), Catalog);
        Assert.Equal("roster-standard/3", v3.Id);
        Assert.Equal("sera-standard/3", v3.PolicyIds["default"]);
        Assert.Equal(12, v3.PolicyIds.Values.Distinct().Count());
        Assert.All(v3.PolicyIds.Values, id => Assert.EndsWith("-standard/3", id));
        // セラの較正が無ければ始めない（/2 までの値を、気付かずに使い続けないため）。
        string withoutSera = Values(calibration: id => id == "default" ? null : CalibrationV3(id));
        Assert.Contains("「default」の較正がありません",
            Assert.Throws<StaleRunValuesException>(() => RosterRunPolicy.CreateV3(withoutSera, Catalog)).Message);
    }

    [Fact]
    public void 別の版の較正では始めない()
    {
        string v2 = Values(calibration: id => Calibration(id)), v3 = Values(calibration: CalibrationV3);
        Assert.Contains("版 /2 用", Assert.Throws<StaleRunValuesException>(
            () => StandardRunPolicy.CreateFor(v2, Catalog, "tactician_yuno", version: 3)).Message);
        Assert.Contains("版 /3 用", Assert.Throws<StaleRunValuesException>(
            () => RosterRunPolicy.CreateV2(v3, Catalog)).Message);
    }

    [Fact]
    public void セラの実測は_版2の値の上に置き換える()
    {
        var after = RunCoefficients.Calibrated(null, CalibrationV3("default")! with
        {
            Acts = [new RunActCalibration(WorkStart: 60, WorkEnd: 80, BossLoss: 0.6, BossRisk: 0.1),
                new RunActCalibration(), new RunActCalibration()],
        }, 40);
        Assert.Equal("sera-standard/3", after.PolicyId);
        Assert.Equal(RunCoefficients.V2.Act(1) with { DemandStart = 1.5, DemandEnd = 2, BossLoss = 0.6, BossRisk = 0.1 }, after.Act(1));
        Assert.Equal(RunCoefficients.V2.Act(2), after.Act(2));
        Assert.Equal(RunCoefficients.V2.Act(3), after.Act(3));
        Assert.Equal((RunCoefficients.V2.StrengthPower, RunCoefficients.V2.GoldValue, true),
            (after.StrengthPower, after.GoldValue, after.LooksToFinalAct));
    }

    /// <summary>対照実験（BalanceRunner の --overrides）は、較正を採り直さずに、数値だけを変えたデータで同じ方針を動かす。</summary>
    [Fact]
    public void キャラと敵の数値を差し替えても_組込データの較正で始められる()
    {
        static (string Id, string Json) Edit(string resource, string field, int value)
        {
            using var stream = typeof(DataCatalog).Assembly.GetManifestResourceStream($"RoguelikeCardGame.Core.Data.{resource}.json")!;
            var node = JsonNode.Parse(stream)!;
            node[field] = value;
            return ((string)node["id"]!, node.ToJsonString());
        }
        var yuno = Edit("Characters.tactician_yuno", "maxHp", 99);
        var boss = Edit("Enemies.act3_boss", "hp", 500);
        var changed = EmbeddedDataLoader.LoadCatalogWithOverrides(new Dictionary<string, string>(),
            enemyOverrides: new Dictionary<string, string> { [boss.Id] = boss.Json },
            characterOverrides: new Dictionary<string, string> { [yuno.Id] = yuno.Json });
        Assert.Equal(99, changed.Characters["tactician_yuno"].MaxHp);
        Assert.Equal("roster-standard/3", RosterRunPolicy.CreateV3(Values(calibration: CalibrationV3), changed).Id);
    }

    [Fact]
    public void 実測のある所だけが置き換わり_無い所は仮の値のまま()
    {
        var tactics = RunTactics.All["enhancer_ceres"];
        var before = RunCoefficients.For(tactics, 25);
        var after = RunCoefficients.Calibrated(tactics, Calibration("enhancer_ceres")! with
        {
            Acts =
            [
                new RunActCalibration(WorkStart: 30, WorkEnd: 50, EliteLoss: 0.2, EliteRisk: 0.4),
                new RunActCalibration(WorkStart: 60),   // 片方だけの求める強さは使わない
                new RunActCalibration(),
            ],
        }, 25);
        Assert.Equal("ceres-standard/2", after.PolicyId);
        Assert.Equal(before.Act(1) with { DemandStart = 1.2, DemandEnd = 2, EliteLoss = 0.2, EliteRisk = 0.4 }, after.Act(1));
        Assert.Equal(before.Act(2), after.Act(2));
        Assert.Equal(before.Act(3), after.Act(3));
        Assert.Equal(after.Survive(1, 0.2) * 0.6, after.Win(1, TileKind.Elite, 1, 0.2), 12);
        Assert.Equal(after.Survive(1, 0.2), after.Win(1, TileKind.Boss, 1, 0.2));
    }

    /// <summary>
    /// 第 1 層で落ちる元になっていた判断。失う HP の平均は小さいのに、ある強敵にだけ負けるキャラは、
    /// HP が満タンでも、ほかの道があれば強敵を避ける。
    /// </summary>
    [Theory]
    [InlineData("tactician_yuno")]
    [InlineData("enhancer_ceres")]
    public void 強敵に負ける割合が高いキャラは_満タンでも強敵の道を避ける(string character)
    {
        string Route(double eliteRisk)
        {
            var policy = StandardRunPolicy.CreateFor(Values(calibration: id => Calibration(id,
                new RunActCalibration(EliteLoss: 0.03, BossLoss: 0.2, EliteRisk: eliteRisk))), Catalog, character, version: 2);
            return policy.Choose(View(character), new DecisionPoint("route", 1, 1, "0"),
                [new LegalMove("1", "route", "Elite"), new LegalMove("2", "route", "Rest")], new FixedRandom(1)).MoveId;
        }
        Assert.Equal("1", Route(0));
        Assert.Equal("2", Route(0.4));
    }

    [Theory]
    [MemberData(nameof(Everyone))]
    public void 全員が_使えない札を見送り_カースから消し_HPで休憩の使い方を変える(string character)
    {
        var view = View(character, 1, "curse_regret");
        var take = Choose(view, "card-reward",
            new LegalMove("take", "take-card", "", "curse_regret"), new LegalMove("skip", "skip", "見送り"));
        Assert.Equal("skip", take.MoveId);
        Assert.Equal(2, take.Forecasts.Length);

        Assert.Equal("curse_regret", Choose(view, "merchant",
            new LegalMove("leave", "leave", "退店"), OnCard(view, "remove-card", "curse_regret")).MoveId);
        // 消す札どうしは引き方の運が混ざるので、種を変えた平均で比べる。
        var removals = Enumerable.Range(1, 20).Select(seed => ChooseWith(seed, view, "merchant",
            OnCard(view, "remove-card", "universal_basic_attack"), OnCard(view, "remove-card", "curse_regret")).Forecasts).ToList();
        Assert.True(removals.Average(f => f[1].DeckWork) > removals.Average(f => f[0].DeckWork));

        foreach (bool low in new[] { true, false })
        {
            var tired = View(character, low ? 0.17 : 1);
            LegalMove[] rest =
            [
                new("heal", "heal", "回復"),
                .. tired.Deck.Where(c => CardUpgrade.CanUpgrade(new CardInstance(c.CardId), Catalog))
                    .Select(c => new LegalMove(c.InstanceKey, "upgrade", c.CardId, c.CardId, c.InstanceKey)),
            ];
            Assert.Equal(low, Choose(tired, "rest", rest).MoveId == "heal");
        }
    }

    [Theory]
    // 動に入る札（ゲージと 1.5 倍）
    [InlineData("striker_shion", "striker_phase_blazing_step", "striker_common_chain_fang")]
    // 除外の枚数で伸びる札
    [InlineData("striker_cain", "striker_cain_headhunt", "striker_common_chain_fang")]
    // 自分のブロックで殴る札
    [InlineData("guardian_mireille", "guardian_mireille_ext_lightning_sword", "guardian_mireille_ext_sword_oath")]
    // ブロックつきの多段
    [InlineData("guardian_sylvie", "guardian_sylvie_skipping_stone", "guardian_mireille_ext_sword_oath")]
    // 守勢より攻勢
    [InlineData("guardian_baldo", "guardian_baldo_ext_temper", "guardian_rare_groundwork")]
    // ブロックは 0 に戻るので、持ち越しの札は要らない
    [InlineData("guardian_baldo", "universal_basic_defense", "guardian_basic_brace_bridge")]
    // 伏策・ワイルド・調合
    [InlineData("tactician_yuno", "tactician_common_prepared_shield", "universal_basic_defense")]
    [InlineData("tactician_theo", "tactician_theo_ext_puzzle_ring", "universal_basic_attack")]
    [InlineData("tactician_arle", "tactician_arle_ext_test_break", "universal_basic_attack")]
    // 共鳴・回復・手薄つきの全体アタック
    [InlineData("enhancer_lyra", "enhancer_lyra_whispering_strings", "universal_basic_defense")]
    [InlineData("enhancer_ceres", "enhancer_common_warmth", "universal_basic_defense")]
    [InlineData("enhancer_lilith", "enhancer_lilith_blood_moon", "enhancer_lilith_ext_dusk_jewel")]
    public void 同じコストの2枚なら_戦術に合う方を取る(string character, string wanted, string other)
    {
        Assert.Equal(Catalog.Cards[wanted].Cost, Catalog.Cards[other].Cost);
        // 較正で変わるのは係数だけなので、較正後も同じ方を取る。同点なら先の候補になるので、合う方を後に置く。
        foreach (var roster in new[] { Roster, RosterV2 })
        {
            var decision = roster.Choose(View(character), new DecisionPoint("card-reward", 1, 1, "2"),
                [new LegalMove("other", "take-card", "", other), new LegalMove("wanted", "take-card", "", wanted)], new FixedRandom(12345));
            Assert.Equal("wanted", decision.MoveId);
            Assert.True(decision.Forecasts[1].DeckWork > decision.Forecasts[0].DeckWork);
        }
    }

    [Theory]
    [InlineData("guardian_baldo", "guardian_baldo_ext_temper", "guardian_rare_groundwork")]      // 攻勢 1 → 2
    [InlineData("tactician_theo", "tactician_theo_spinning_finger", "tactician_common_marker")]  // ゲージ 1 → 2
    public void 戦術に効く量が増える札から強化する(string character, string wanted, string other)
    {
        var view = View(character, 1, wanted, other);
        Assert.Equal(wanted, Choose(view, "rest", OnCard(view, "upgrade", other), OnCard(view, "upgrade", wanted)).MoveId);
    }

    [Fact]
    public void 動に入ると_ゲージとアタックの半分が増える()
    {
        var tactics = RunTactics.All["striker_shion"];
        var estimator = new DeckWorkEstimator(RunValueTable.Load(Values(), Catalog), Catalog, tactics);
        var fighter = new RunFighter(5, 3, 1, 1, false);
        double motion = estimator.Work([new("a", "striker_phase_blazing_step", false)], fighter, 1, 1);
        double plain = estimator.Work([new("a", "striker_common_chain_fang", false)], fighter, 1, 1);
        Assert.Equal(tactics.GaugePoint + 2.5, motion - plain, 6);
    }

    [Fact]
    public void 静からアタックで反転すると_動でターンを終える()
    {
        var tactics = RunTactics.All["striker_shion"];
        var estimator = new DeckWorkEstimator(RunValueTable.Load(Values(), Catalog), Catalog, tactics);
        var fighter = new RunFighter(20, 0, 2, 2, false);
        double Work(string attack) => estimator.Work(
            [new("a", "striker_phase_calm_form", false), new("b", attack, false)], fighter, 1, 1);
        // 静水の構え → 返し刃（反転）。アタック 20 の半分から、静水の構えのブロック 5 の半分を引き、動になったゲージと反転の補いを足す。
        Assert.Equal(20 * 0.5 - 5 * 0.5 + tactics.GaugePoint + tactics.Weight("action:invertPhase"),
            Work("striker_phase_return_edge") - Work("striker_common_chain_fang"), 6);
    }

    [Fact]
    public void コンボ0の軽減があると_エナジーが1足りない札から始められる()
    {
        var estimator = new DeckWorkEstimator(
            RunValueTable.Load(Values(), Catalog), Catalog, RunTactics.All["striker_cain"]);
        RunDeckCard[] deck = [new("a", "striker_rare_rising_flurry", false)];   // 2 コスト
        var fighter = new RunFighter(6, 2, 1, 1, false);
        Assert.True(estimator.Work(deck, fighter with { OpenerDiscount = 1 }, 1, 1) > estimator.Work(deck, fighter, 1, 1));
    }

    [Fact]
    public void 戦術が見るタグは_どれも今のカードにある()
    {
        var known = Catalog.Cards.Values.Where(c => !c.IsEnemyCard)
            .SelectMany(c => new[] { false, true }.SelectMany(up => RunCardTags.Read(c, up, Catalog, 1).Keys)).ToHashSet();
        var used = RunTactics.Common.Keys.Concat(RunTactics.All.Values.SelectMany(t =>
            t.Tags.Keys.Concat(t.Worthless).Concat(t.Axes.SelectMany(a => a.Supply.Keys.Concat(a.Demand.Keys)))
                .Concat(new[] { t.First?.Tag }.OfType<string>())));
        Assert.Empty(used.Where(tag => !known.Contains(tag)).Distinct());
    }

    [Fact]
    public void 係数は_どのキャラでも使える範囲に収まる()
    {
        Assert.All(RunTactics.All.Values, tactics => Assert.All(new[] { 15.0, 39.2, 90.0 }, work =>
        {
            var c = RunCoefficients.For(tactics, work);
            Assert.Equal(tactics.PolicyId, c.PolicyId);
            Assert.All(c.Acts, a => Assert.True(a.DemandStart >= 1 && a.DemandEnd > a.DemandStart));
            Assert.True(c.Demand(1, 16) < c.Demand(2, 0) && c.Demand(2, 16) < c.Demand(3, 16));
            Assert.All(new[] { 1, 2, 3 }, act => Assert.InRange(c.TypicalLoss(act, TileKind.Boss, 16), 0.05, 1.2));
        }));
        // 初期デッキの働きがセラと同じなら、求める強さもセラと同じ。
        Assert.Equal(RunCoefficients.V2.Demand(2, 8), RunCoefficients.For(RunTactics.All["striker_cain"], 39.2).Demand(2, 8), 9);
    }

    [Fact]
    public void 本物の査定JSONで_全員が取る札と見送る札を分ける()
    {
        if (Environment.GetEnvironmentVariable("RCG_CARD_VALUES") is not { Length: > 0 } path) return;
        var roster = RosterRunPolicy.Create(File.ReadAllText(path), Catalog);
        foreach (string id in RunTactics.All.Keys)
        {
            var character = Catalog.Characters[id];
            var offers = Catalog.Cards.Values
                .Where(c => c.EffectivePoolKinds.Contains(CardPoolKind.Reward)
                    && (c.PoolClass == CardPoolClass.Universal || c.PoolClass.ToString() == character.CharacterClass.ToString())
                    && (c.EffectiveEligibleCharacterIds.Count == 0 || c.EffectiveEligibleCharacterIds.Contains(id)))
                .OrderBy(c => c.Id, StringComparer.Ordinal)
                .Select(c => new LegalMove(c.Id, "take-card", c.Id, c.Id))
                .Append(new LegalMove("skip", "skip", "見送り")).ToArray();
            var forecasts = roster.Choose(View(id), new DecisionPoint("card-reward", 1, 1, "2"), offers, new FixedRandom(1)).Forecasts;
            double skip = forecasts[^1].DeckWork;
            Assert.Contains(forecasts, f => f.DeckWork > skip);
            Assert.Contains(forecasts, f => f.DeckWork < skip);
        }
    }
}
