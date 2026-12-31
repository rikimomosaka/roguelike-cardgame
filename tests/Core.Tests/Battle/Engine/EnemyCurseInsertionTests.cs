using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Projection;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// 敵のカードが相手（プレイヤー）の山札・捨札へカードを混ぜる（addCard の scope: all / side: enemy）。
/// 戦場効果と同じく予約し、敵の行動時に実行する。戦闘の中だけの混入で、ランのデッキには残らない。
/// </summary>
public class EnemyCurseInsertionTests
{
    private const string EnemyId = "hex_goblin";

    private static CardDefinition Card(string id, CardType type, params CardEffect[] effects) =>
        new(id, id, null, CardRarity.Token, type,
            Cost: 1, UpgradedCost: null,
            Effects: effects, UpgradedEffects: null, Keywords: null);

    private static readonly CardDefinition Curse = Card("test_curse", CardType.Curse);
    private static readonly CardDefinition HexToDiscard = Card("e_hex", CardType.Skill,
        new CardEffect("addCard", EffectScope.All, EffectSide.Enemy, 1, Pile: "discard", CardRefId: "test_curse"));
    private static readonly CardDefinition HexToDraw = Card("e_hex_draw", CardType.Skill,
        new CardEffect("addCard", EffectScope.All, EffectSide.Enemy, 2, Pile: "draw", CardRefId: "test_curse"));

    private static EnemyDefinition HexGoblin(params string[] openingActions) =>
        new(EnemyId, "Hex Goblin", "img", 30, new EnemyPool(1, EnemyTier.Normal),
            InitialMoveId: string.Empty,
            Moves: System.Array.Empty<MoveDefinition>(),
            Deck: new[] { new UnitDeckEntry("e_hex") },
            InitialEnergy: 0,
            EnergyPerTurn: 1,
            DrawPerTurn: 1,
            HandLimit: 5,
            AiProfileId: UnitAiProfileIds.LowCostCombo)
        {
            OpeningActions = openingActions,
        };

    private static DataCatalog Catalog(EnemyDefinition? enemy = null) =>
        BattleFixtures.MinimalCatalog(
            cards: new[] { BattleFixtures.Strike(), BattleFixtures.Defend(), Curse, HexToDiscard, HexToDraw },
            enemies: new[] { enemy ?? HexGoblin() },
            encounters: new[]
            {
                new EncounterDefinition("enc_hex", new EncounterPool(1, EncounterGroup.Early), new[] { EnemyId }),
            });

    private static IRng Rng() => new FakeRng(new int[200], new double[0]);

    private static int CurseCount(ImmutableArray<BattleCardInstance> pile) =>
        pile.Count(c => c.CardDefinitionId == "test_curse");

    private static int PlayerCurseCount(BattleState state) =>
        CurseCount(state.Hand) + CurseCount(state.DrawPile) + CurseCount(state.DiscardPile);

    [Fact]
    public void Planning_only_reserves_the_curse_and_shows_a_debuff_intent()
    {
        var catalog = Catalog();
        var (started, _) = BattleEngine.Start(
            EnemyCardPlannerTests.MakeRun("strike", "strike", "strike", "defend", "defend"),
            "enc_hex", Rng(), catalog);

        var enemy = started.Enemies[0];
        Assert.Contains(enemy.PlannedEffects, p => p.Effect.Action == "addCard");
        Assert.Equal(0, PlayerCurseCount(started));
        var intent = CombatIntentProjector.Project(started, enemy, catalog);
        Assert.NotNull(intent);
        Assert.True(intent!.HasDebuff);
    }

    [Fact]
    public void Enemy_action_puts_the_curse_into_the_players_discard_pile()
    {
        var catalog = Catalog();
        var (started, _) = BattleEngine.Start(
            EnemyCardPlannerTests.MakeRun("strike", "strike", "strike", "defend", "defend"),
            "enc_hex", Rng(), catalog);

        var (after, _) = EnemyAttackingResolver.Resolve(
            started with { Phase = BattlePhase.EnemyAttacking }, Rng(), catalog);

        Assert.Equal(1, CurseCount(after.DiscardPile));
        Assert.Equal(0, CurseCount(after.DrawPile));
        // 敵自身の山には入らない。
        Assert.True(EnemyCardPlanner.TryGetParticipant(after, after.Enemies[0].InstanceId, out var participant));
        Assert.DoesNotContain(
            participant.DrawPile.Concat(participant.Hand).Concat(participant.DiscardPile),
            c => c.CardDefinitionId == "test_curse");
    }

    [Fact]
    public void Opening_action_puts_curses_into_the_players_deck_before_the_first_turn()
    {
        var catalog = Catalog(HexGoblin("e_hex_draw"));

        var (started, _) = BattleEngine.Start(
            EnemyCardPlannerTests.MakeRun("strike", "strike", "strike", "defend", "defend"),
            "enc_hex", Rng(), catalog);

        // 登場時行動は即時。最初の手札はもう配られているので、混ざるのは山札。
        Assert.Equal(2, CurseCount(started.DrawPile));
        Assert.Equal(0, CurseCount(started.Hand));
    }

    [Fact]
    public void A_summoned_enemy_inserts_curses_in_each_living_opponents_piles_only()
    {
        var catalog = Catalog();
        var caster = BattleFixtures.SummonActor("friend", EnemyId, 1);
        var enemies = Enumerable.Range(0, 3).Select(i => BattleFixtures.Goblin(i) with
            { DefinitionId = EnemyId, CurrentMoveId = "" }).ToImmutableArray();
        var state = BattleFixtures.MinimalState(allies: [BattleFixtures.Hero(), caster], enemies: enemies);
        state = EnemyCardPlanner.EnsureEnemyParticipants(state, Rng(), catalog);
        state = state with { Enemies = enemies.SetItem(2, enemies[2] with { CurrentHp = 0 }) };
        foreach (var card in new[] { HexToDraw, HexToDiscard })
            state = EffectApplier.Apply(state, caster, card.Effects[0], Rng(), catalog).Item1;

        Assert.Equal(0, PlayerCurseCount(state));
        Assert.Equal(3, state.EnemyParticipants.Length);
        foreach (var enemy in state.Enemies)
        {
            Assert.True(EnemyCardPlanner.TryGetParticipant(state, enemy.InstanceId, out var part));
            Assert.Equal(enemy.IsAlive ? 2 : 0, CurseCount(part.DrawPile));
            Assert.Equal(enemy.IsAlive ? 1 : 0, CurseCount(part.DiscardPile));
        }
        Assert.Equal(6, state.EnemyParticipants.SelectMany(p => p.DrawPile.Concat(p.DiscardPile))
            .Where(c => c.CardDefinitionId == Curse.Id).Select(c => c.InstanceId).Distinct().Count());
    }

    [Fact]
    public void A_player_playing_the_same_effect_does_nothing()
    {
        var catalog = Catalog();
        var state = BattleFixtures.MinimalState() with
        {
            Hand = ImmutableArray.Create(BattleFixtures.MakeBattleCard("e_hex", "p_hex")),
            Energy = 3,
        };

        var (after, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), catalog);

        Assert.Equal(0, CurseCount(after.Hand) + CurseCount(after.DrawPile) + CurseCount(after.DiscardPile));
    }

    [Fact]
    public void Card_text_names_the_opponents_pile()
    {
        var text = CardTextFormatter.Format(HexToDraw, upgraded: false);

        Assert.Contains("[C:test_curse]を敵の山札に", text);
    }
}
