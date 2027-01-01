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
    public void セラは_まとめた方針でも1人用と同じ答えを出す()
    {
        var alone = StandardRunPolicy.Create(Values(), Catalog);
        var view = View("default", 0.5);
        var point = new DecisionPoint("card-reward", 1, 1, "2");
        LegalMove[] moves =
        [
            new("a", "take-card", "", "striker_common_chain_fang"), new("b", "take-card", "", "striker_common_rising_break"),
            new("skip", "skip", "見送り"),
        ];
        var expected = alone.Choose(view, point, moves, new FixedRandom(5));
        var actual = Roster.Choose(view, point, moves, new FixedRandom(5));
        Assert.Equal((expected.MoveId, expected.ReasonCode), (actual.MoveId, actual.ReasonCode));
        Assert.Equal(expected.Forecasts.AsEnumerable(), actual.Forecasts.AsEnumerable());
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
    [InlineData("guardian_sylvie", "guardian_sylvie_skipping_stone", "guardian_rare_elasticity")]
    // 守勢より攻勢
    [InlineData("guardian_baldo", "guardian_baldo_ext_temper", "guardian_rare_groundwork")]
    // ブロックは 0 に戻るので、持ち越しの札は要らない
    [InlineData("guardian_baldo", "universal_basic_defense", "guardian_mireille_ext_polish_shield")]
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
        // 同点なら先の候補になるので、合う方を後に置く。
        var decision = Choose(View(character), "card-reward",
            new LegalMove("other", "take-card", "", other), new LegalMove("wanted", "take-card", "", wanted));
        Assert.Equal("wanted", decision.MoveId);
        Assert.True(decision.Forecasts[1].DeckWork > decision.Forecasts[0].DeckWork);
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
