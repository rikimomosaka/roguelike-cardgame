using System.Collections.Generic;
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
/// 特性の常時の効果（trait.passives）と、カード・レリックと同じ発動タイミング（2026-12-09〜）。
/// </summary>
public sealed class TraitPassivesAndTriggersTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    private const string CharacterId = "striker_cain";

    private static IRng Rng() => new FakeRng(new int[64], new double[16]);

    private static DataCatalog WithTrait(CharacterTraitDefinition trait) => Catalog with
    {
        Characters = new Dictionary<string, CharacterDefinition>(Catalog.Characters)
        {
            [CharacterId] = Catalog.Characters[CharacterId] with { Trait = trait },
        },
    };

    private static BattleState State(CombatActor hero, params string[] hand) =>
        BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(hero),
            hand: hand.Select((id, index) => new BattleCardInstance($"c{index}", id, false, null)).ToImmutableArray(),
            energy: 3) with
        {
            CharacterId = CharacterId,
        };

    private static int PayableCost(BattleState state, int handIndex)
    {
        var card = state.Hand[handIndex];
        return BattleCardCostCalculator.EvaluateForHand(
            state, card, Catalog.Cards[card.CardDefinitionId], state.Allies[0]).PayableCost!.Value;
    }

    private static CharacterTraitDefinition TriggerTrait(CharacterTraitTrigger trigger) => new(
        "t", "T", trigger, new[] { new CardEffect("gainComboGauge", EffectScope.Self, null, 1) });

    // ---- 常時の効果 ----

    [Fact]
    public void Passive_cost_change_applies_only_to_the_filtered_card_type()
    {
        var hero = BattleFixtures.Hero() with
        {
            TraitPassives = ImmutableArray.Create(
                new CardEffect("modifyCardCost", EffectScope.Self, null, 1, CardTypeFilter: "Attack")),
        };
        // 攻撃の基本（アタック 1）・防御の基本（スキル 1）。
        var state = State(hero, "universal_basic_attack", "universal_basic_defense");

        Assert.Equal(2, PayableCost(state, 0));
        Assert.Equal(1, PayableCost(state, 1));
    }

    [Fact]
    public void Passive_cost_change_follows_its_condition()
    {
        var hero = BattleFixtures.Hero() with
        {
            TraitPassives = ImmutableArray.Create(
                new CardEffect("modifyCardCost", EffectScope.Self, null, -1)
                {
                    Condition = new EffectCondition(EffectConditions.ExileAtLeast, 1),
                }),
        };
        var state = State(hero, "universal_basic_attack");

        Assert.Equal(1, PayableCost(state, 0));
        var withExile = state with
        {
            ExhaustPile = ImmutableArray.Create(new BattleCardInstance("x", "universal_basic_defense", false, null)),
        };
        Assert.Equal(0, PayableCost(withExile, 0));
    }

    [Fact]
    public void Old_save_reduction_number_still_works_mid_battle()
    {
        var hero = BattleFixtures.Hero() with { ZeroComboCostReduction = 1 };
        var state = State(hero, "universal_basic_attack");

        Assert.Equal(0, PayableCost(state, 0));
        Assert.Equal(1, PayableCost(state with { ComboCount = 1 }, 0));
    }

    // ---- データの読み込み ----

    private const string CharacterHead = """
        "id": "x", "name": "X", "maxHp": 70, "startingGold": 1000, "potionSlotCount": 3,
        "deck": ["universal_basic_attack"],
        """;

    [Fact]
    public void Old_zero_combo_number_is_read_as_a_passive()
    {
        var character = CharacterJsonLoader.Parse("{" + CharacterHead + """
            "trait": { "id": "t", "name": "T", "trigger": "OnCardExiled", "zeroComboCostReduction": 2,
              "effects": [ { "action": "gainComboGauge", "scope": "self", "amount": 1 } ] }
            }
            """);

        var passive = Assert.Single(character.Trait!.EffectivePassives);
        Assert.Equal(-2, passive.Amount);
        Assert.Equal(new EffectCondition(EffectConditions.ComboAtMost, 0), passive.Condition);
    }

    [Fact]
    public void Trait_with_only_passives_needs_no_trigger_or_effects()
    {
        var character = CharacterJsonLoader.Parse("{" + CharacterHead + """
            "trait": { "id": "t", "name": "T",
              "passives": [ { "action": "modifyCardCost", "scope": "self", "amount": -1, "cardTypeFilter": "Skill" } ] }
            }
            """);

        Assert.Empty(character.Trait!.AllClauses());
        Assert.Equal("手札のスキルカードのコスト-[N:1]。", CharacterAbilityTextFormatter.FormatTrait(character.Trait));
    }

    [Theory]
    [InlineData(""" { "action": "draw", "scope": "self", "amount": 1 } """)]
    [InlineData(""" { "action": "modifyCardCost", "scope": "self", "amount": 0 } """)]
    [InlineData(""" { "action": "modifyCardCost", "scope": "self", "amount": -1, "cardTypeFilter": "Nope" } """)]
    public void Passive_the_engine_cannot_keep_always_on_is_rejected(string passive)
    {
        Assert.Throws<CharacterJsonException>(() => CharacterJsonLoader.Parse("{" + CharacterHead + """
            "trait": { "id": "t", "name": "T", "passives": [
            """ + passive + "] } }"));
    }

    // ---- 条件: 現在コンボ ----

    [Fact]
    public void Combo_conditions_read_the_current_combo()
    {
        var hero = BattleFixtures.Hero();
        var state = State(hero) with { ComboCount = 2 };
        CardEffect With(string type, int value) =>
            new CardEffect("draw", EffectScope.Self, null, 1) { Condition = new EffectCondition(type, value) };

        Assert.False(EffectConditionEvaluator.IsMet(state, hero, With(EffectConditions.ComboAtMost, 0)));
        Assert.True(EffectConditionEvaluator.IsMet(state, hero, With(EffectConditions.ComboAtMost, 2)));
        Assert.True(EffectConditionEvaluator.IsMet(state, hero, With(EffectConditions.ComboAtLeast, 2)));
        Assert.False(EffectConditionEvaluator.IsMet(state, hero, With(EffectConditions.ComboAtLeast, 3)));
        Assert.Null(EffectConditions.Validate(new EffectCondition(EffectConditions.ComboAtMost, 0)));
    }

    // ---- カード・レリックと同じ発動タイミング ----

    [Fact]
    public void Trait_fires_when_its_owner_plays_a_card()
    {
        var catalog = WithTrait(TriggerTrait(CharacterTraitTrigger.OnPlayCard));
        var state = State(BattleFixtures.Hero(), "universal_basic_defense", "universal_basic_defense");

        // 特性が無い時との差で見る（カードを使うとコンボでゲージが貯まるため）。
        var plain = WithTrait(TriggerTrait(CharacterTraitTrigger.OnBattleStart));
        var (plainFirst, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), plain);
        var (plainSecond, _) = BattleEngine.PlayCard(plainFirst, 0, 0, null, Rng(), plain);

        var (afterFirst, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), catalog);
        Assert.Equal(plainFirst.ComboGauge + 1, afterFirst.ComboGauge);
        var (afterSecond, _) = BattleEngine.PlayCard(afterFirst, 0, 0, null, Rng(), catalog);
        Assert.Equal(plainSecond.ComboGauge + 2, afterSecond.ComboGauge);
    }

    [Theory]
    [InlineData("OnTurnEnd", CharacterTraitTrigger.OnTurnEnd)]
    [InlineData("OnDamageReceived", CharacterTraitTrigger.OnDamageReceived)]
    [InlineData("OnEnemyDeath", CharacterTraitTrigger.OnEnemyDeath)]
    [InlineData("OnCardDiscarded", CharacterTraitTrigger.OnCardDiscarded)]
    public void Trait_fires_at_the_same_moment_as_arts_with_that_trigger(
        string moment, CharacterTraitTrigger trigger)
    {
        var catalog = WithTrait(TriggerTrait(trigger));
        var state = State(BattleFixtures.Hero());

        var (after, _) = PowerTriggerProcessor.Fire(state, moment, catalog, Rng(), 0);
        Assert.Equal(1, after.ComboGauge);

        // ほかの瞬間では発動しない。
        var (other, _) = PowerTriggerProcessor.Fire(state, "OnCombo", catalog, Rng(), 0);
        Assert.Equal(0, other.ComboGauge);
    }

    [Fact]
    public void Trait_fires_at_battle_start()
    {
        var catalog = WithTrait(TriggerTrait(CharacterTraitTrigger.OnBattleStart));
        var run = RoguelikeCardGame.Core.Run.RunState.NewSoloRun(
            catalog, rngSeed: 1UL, startNodeId: 0,
            unknownResolutions: ImmutableDictionary<int, RoguelikeCardGame.Core.Map.TileKind>.Empty,
            encounterQueueWeak: ImmutableArray<string>.Empty,
            encounterQueueStrong: ImmutableArray<string>.Empty,
            encounterQueueElite: ImmutableArray<string>.Empty,
            encounterQueueBoss: ImmutableArray<string>.Empty,
            nowUtc: System.DateTimeOffset.UnixEpoch,
            characterId: CharacterId);
        var encounterId = catalog.Encounters.Keys.OrderBy(id => id, System.StringComparer.Ordinal).First();

        var (state, _) = BattleEngine.Start(run, encounterId, new FakeRng(new int[400], new double[64]), catalog);

        Assert.Equal(1, state.ComboGauge);
    }
}
