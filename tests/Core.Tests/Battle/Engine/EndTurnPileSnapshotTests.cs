using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// ターン終了後の再生で途中の手札の動きを見せるための記録（2026-12-01〜）。
/// 残光で再実行した効果のドローと、ターン終了の手札整理に、その時点の手札などが付く。
/// </summary>
public sealed class EndTurnPileSnapshotTests
{
    [Fact]
    public void Afterimage_draw_carries_the_hand_after_drawing()
    {
        var hero = BattleFixtures.WithStatus(BattleFixtures.Hero(), BattleStatusIds.Afterimage, 1);
        var state = BattleFixtures.MinimalState(
            allies: [hero],
            enemies: [BattleFixtures.Goblin(hp: 40)],
            draw: [new BattleCardInstance("d1", "defend", false, null)],
            phase: BattlePhase.PlayerAttacking) with
        {
            MaxComboThisTurn = 4,
            LastFinisherRecord =
            [
                new PlayedCardEffectSnapshot(
                    "guren", "guren-1", hero.InstanceId, CardType.Attack,
                    OriginalCost: 0, PaidCost: 0, IsUpgraded: false, Keywords: [],
                    Effects:
                    [
                        new CardEffect("attack", EffectScope.Single, EffectSide.Enemy, 3),
                        // 乗勢2：1枚引く（判定は再実行する時点の最大コンボ）。
                        new CardEffect("draw", EffectScope.Self, null, 1, MaxComboMin: 2),
                    ],
                    PlaySequence: 1),
            ],
        };

        var (next, events, _) = BattleEngine.ResolveAfterimageAtActorEnd(
            state, hero.InstanceId, new FakeRng(new int[8], new double[4]),
            BattleFixtures.MinimalCatalog(), orderStart: 0);

        var draw = Assert.Single(events, e => e.Kind == BattleEventKind.Draw);
        Assert.NotNull(draw.Piles);
        Assert.Equal(hero.InstanceId, draw.Piles!.OwnerInstanceId);
        Assert.Equal("d1", Assert.Single(draw.Piles.Hand).InstanceId);
        Assert.Empty(draw.Piles.DrawPile);
        Assert.Single(next.Hand);
    }

    [Fact]
    public void Turn_end_hand_discard_is_recorded_with_the_remaining_piles()
    {
        var state = BattleFixtures.MinimalState(
            hand: [new BattleCardInstance("s1", "strike", false, null), new BattleCardInstance("d1", "defend", false, null)]);

        var (after, events) = TurnEndProcessor.Process(
            state, new FakeRng(new int[8], new double[4]), BattleFixtures.MinimalCatalog());

        var discarded = Assert.Single(events, e => e.Kind == BattleEventKind.HandDiscarded);
        Assert.Empty(discarded.Piles!.Hand);
        Assert.Equal(2, discarded.Piles.DiscardPile.Length);
        Assert.Empty(after.Hand);
    }

    [Fact]
    public void No_hand_discard_record_when_the_hand_is_already_empty()
    {
        var (_, events) = TurnEndProcessor.Process(
            BattleFixtures.MinimalState(), new FakeRng(new int[8], new double[4]), BattleFixtures.MinimalCatalog());

        Assert.DoesNotContain(events, e => e.Kind == BattleEventKind.HandDiscarded);
    }
}
