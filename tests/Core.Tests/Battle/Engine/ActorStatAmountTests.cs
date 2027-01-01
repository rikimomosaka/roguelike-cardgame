using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// 攻撃力・守備力（攻勢・守勢とは別の能力値）と amountScalePercent（倍率）。
/// docs/current-enemy-card-ai-spec.md §8。
/// </summary>
public class ActorStatAmountTests
{
    private static IRng Rng() => new FakeRng(new int[50], new double[0]);

    [Theory]
    [InlineData(6, null, 6)]
    [InlineData(6, 150, 9)]
    [InlineData(5, 160, 8)]
    [InlineData(7, 150, 11)] // 10.5 → 切り上げ（2026-11-30〜）
    [InlineData(0, 150, 0)]
    public void Scale_rounds_the_percentage_up(int value, int? percent, int expected)
        => Assert.Equal(expected, AmountSourceEvaluator.Scale(value, percent));

    [Fact]
    public void Parser_reads_scale_and_requires_amount_source()
    {
        var effect = CardEffectParser.ParseEffect(System.Text.Json.JsonDocument.Parse(
            """{"action":"attack","scope":"all","side":"enemy","amount":0,"amountSource":"selfAttack","amountScalePercent":150}""")
            .RootElement, message => new System.InvalidOperationException(message));
        Assert.Equal(150, effect.AmountScalePercent);

        Assert.ThrowsAny<System.Exception>(() => CardEffectParser.ParseEffect(System.Text.Json.JsonDocument.Parse(
            """{"action":"attack","scope":"all","side":"enemy","amount":3,"amountScalePercent":150}""")
            .RootElement, message => new System.InvalidOperationException(message)));
    }

    [Fact]
    public void Heavy_attack_card_queues_attack_power_times_one_and_half()
    {
        var heavy = new CardDefinition("heavy", "強攻撃", null, CardRarity.Token, CardType.Attack,
            Cost: 2, UpgradedCost: null,
            Effects: new[]
            {
                new CardEffect("attack", EffectScope.All, EffectSide.Enemy, 0,
                    AmountSource: "selfAttack", AmountScalePercent: 150),
            },
            UpgradedEffects: null, Keywords: null);
        var catalog = BattleFixtures.MinimalCatalog(cards: new[] { heavy });
        var hero = BattleFixtures.Hero() with { AttackPower = 6 };
        var state = BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(hero),
            hand: ImmutableArray.Create(BattleFixtures.MakeBattleCard("heavy", "h1")));

        var (after, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), catalog);

        Assert.Equal(9, after.Allies[0].AttackAll.Sum);
        Assert.Equal(1, after.Energy);
    }

    [Fact]
    public void Card_text_shows_concrete_stat_value_when_actor_is_known()
    {
        var effect = new CardEffect("attack", EffectScope.Single, EffectSide.Enemy, 0,
            AmountSource: "selfAttack", AmountScalePercent: 150);
        var card = new CardDefinition("c", "c", null, CardRarity.Common, CardType.Attack,
            Cost: 1, UpgradedCost: null, Effects: new[] { effect },
            UpgradedEffects: null, Keywords: null);

        var unknown = CardTextFormatter.Format(card, upgraded: false);
        var known = CardTextFormatter.Format(card, upgraded: false,
            new CardActorContext(Strength: 2, Weak: 0, Dexterity: 0) { AttackPower = 6 });

        Assert.Contains("[V:A150|自身のA×1.5]", unknown);
        // 値（floor(6 * 1.5) + 攻勢2）と、ポップアップで示す参照元ラベルを両方持つ。
        Assert.Contains("[R:11|up:自身のA×1.5]", known);

        var noModifier = CardTextFormatter.Format(card, upgraded: false,
            new CardActorContext(Strength: 0, Weak: 0, Dexterity: 0) { AttackPower = 6 });
        Assert.Contains("[R:9|:自身のA×1.5]", noModifier);
    }

    [Fact]
    public void Unresolved_stat_references_are_written_with_A_and_D()
    {
        // 使用者が分からない場面: 「(自身のA)」「(自身のD×1.3)」。印の値は「文字 + 倍率(%)」で、画面が能力値から数を出せる。
        string Text(string source, int? percent) => CardTextFormatter.FormatEffects(new[]
        {
            new CardEffect("block", EffectScope.Self, null, 0, AmountSource: source, AmountScalePercent: percent),
        });

        Assert.Contains("[V:A100|自身のA]", Text("selfAttack", null));
        Assert.Contains("[V:D100|自身のD]", Text("selfDefense", null));
        Assert.Contains("[V:D130|自身のD×1.3]", Text("selfDefense", 130));
        // 除外の数は戦闘の外では分からないので、倍率を付けない（画面は括弧だけ出す）。
        Assert.Contains("[V:A|自身のA×除外の数]", Text("selfAttackTimesExhaustCount", null));
    }

    [Fact]
    public void Card_text_includes_phase_and_vigor_like_the_overhead_attack()
    {
        // カードに書く数は、頭上の予定アタックと同じ（攻勢・位相・萎縮・元気）。2026-12-03〜。
        var card = new CardDefinition("c", "c", null, CardRarity.Common, CardType.Attack,
            Cost: 1, UpgradedCost: null,
            Effects: new[] { new CardEffect("attack", EffectScope.Single, EffectSide.Enemy, 10) },
            UpgradedEffects: null, Keywords: null);
        string Text(CardActorContext context) => CardTextFormatter.Format(card, upgraded: false, context);

        // 動: (10 + 攻勢2) × 1.5 = 18。
        Assert.Contains("[N:18|up]", Text(new CardActorContext(2, 0, 0) { Phase = ActorPhase.Motion }));
        // 静: 10 × 0.5 = 5。
        Assert.Contains("[N:5|down]", Text(new CardActorContext(0, 0, 0) { Phase = ActorPhase.Calm }));
        // 元気: 10 × 1.5 = 15。
        Assert.Contains("[N:15|up]", Text(new CardActorContext(0, 0, 0) { Vigor = 1 }));
    }

    [Fact]
    public void Embedded_characters_and_starter_cards_use_attack_and_defense()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        var heroes = catalog.Characters.Values.Where(c => !c.Hidden).ToArray();
        void Strict(System.Func<CharacterDefinition, int> stat, params CharacterClass[] classes)
        {
            for (int i = 1; i < classes.Length; i++)
                Assert.True(heroes.Where(c => c.CharacterClass == classes[i - 1]).Min(stat) >
                    heroes.Where(c => c.CharacterClass == classes[i]).Max(stat));
        }
        const CharacterClass g = CharacterClass.Guardian, s = CharacterClass.Striker,
            t = CharacterClass.Tactician, e = CharacterClass.Enhancer;
        Strict(c => c.MaxHp, g, s, t, e);
        Strict(c => c.Attack, s, t, g, e);
        Strict(c => c.Defense, g, e, t);
        // タクティシャンの守備力はセラ・シオンと同値、カインより上。
        Assert.Equal(12, heroes.Length);
        foreach (var hero in heroes.Where(c => c.CharacterClass == t || c.CharacterClass == e))
        {
            Assert.Equal(hero.CharacterClass == t ? 7 : 6, hero.Attack + hero.Defense);
            Assert.Equal(hero.CharacterClass == t ? (4, 3) : (2, 4), (hero.Attack, hero.Defense));
        }
        Assert.Equal(3, catalog.Characters["striker_shion"].Defense);
        Assert.Equal(2, catalog.Characters["striker_cain"].Defense);
        foreach (var (id, hp, defense) in new[] { ("guardian_mireille", 100, 8),
                     ("guardian_sylvie", 100, 6), ("guardian_baldo", 110, 5) })
        {
            var hero = catalog.Characters[id];
            Assert.Equal((hp, 3, defense), (hero.MaxHp, hero.Attack, hero.Defense));
        }
        Assert.Equal(3, catalog.Characters["default"].Defense);
        Assert.Equal("guardian_baldo", heroes.MaxBy(c => c.MaxHp)!.Id);
        Assert.Equal("striker_cain", heroes.MaxBy(c => c.Attack)!.Id);
        Assert.Equal("guardian_mireille", heroes.MaxBy(c => c.Defense)!.Id);
        Assert.Equal("guardian_baldo", heroes.Where(c => c.CharacterClass == g).MinBy(c => c.Defense)!.Id);
        Assert.Equal("selfAttack", catalog.Cards["universal_basic_attack"].Effects[0].AmountSource);
        Assert.Equal("selfDefense", catalog.Cards["universal_basic_defense"].Effects[0].AmountSource);
        Assert.Equal(150, catalog.Cards["enemy_common_heavy_attack"].Effects[0].AmountScalePercent);
        // 敵の行動カードは原則 1 コスト（2026-11-28）。
        Assert.Equal(1, catalog.Cards["enemy_common_heavy_attack"].Cost);
    }
}
