using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class BackpackBattleTests
{
    private static BackpackState Packed(string id) =>
        BackpackState.Empty.ReceiveCard(new(id)).Move(1, new(0, 0)).Close([]);

    private static BattleState WithBag(BattleState s, BackpackState bag) =>
        BattleParticipantAccess.Replace(s, BattleParticipantAccess.GetPrimary(s) with { Backpack = bag });

    private static BattleState Manual(BattleState s) =>
        BattleParticipantAccess.Replace(s, BattleParticipantAccess.GetPrimary(s) with
        {
            ControllerKind = BattleParticipantControllerKind.Human,
        });

    [Fact]
    public void PotionCountOnlyIncludesStoredBottlesRegardlessOfOrigin()
    {
        var bag = Packed("strike").Expand(true)
            .Receive("potion", PackShape.Bottle, true, Receipt.Stored).Move(2, new(2, 0))
            .Receive("arle_spark", PackShape.Bottle, true, Receipt.Stored).Move(3, new(3, 0))
            .Receive("stone", "#", false, Receipt.Stored).Move(4, new(2, 2))
            .Receive("outside", PackShape.Bottle, true, Receipt.Event);
        bag = bag with { Items = bag.Items.SetItem(2, bag.Items[2] with { Brewed = true }) };
        var catalog = Catalog([BattleFixtures.Strike()]);
        var s = WithBag(NewBattle(catalog, ["strike"]), bag);
        int Amount(string source) => AmountSourceEvaluator.Evaluate(source, s, s.Allies[0]);
        Assert.Equal(2, Amount("backpackPotionCount"));
        Assert.Equal(11, Amount("backpackOccupiedCells"));
        Assert.Equal(1, Amount("backpackFreeCells"));
    }

    [Fact]
    public void StoredCardPaysOnceAndExhaustsAfterChoosing()
    {
        var def = Card("choice", 2, CardType.Skill, ["exhaust"],
            new CardEffect("exhaustCard", EffectScope.Self, null, 1, Pile: "hand", Select: "choose"),
            Block(0) with { AmountSource = "backpackFreeCells" });
        var catalog = Catalog([def, BattleFixtures.Strike()]);
        var s = WithBag(NewBattle(catalog, ["strike", "strike"]), Packed(def.Id));
        var rng = new SequentialRng(1);
        var taken = BattleEngine.AddBackpackCardToHand(s, Hero, 1, rng, catalog);
        Assert.Equal(3, taken.Energy);
        Assert.Equal(0, taken.ComboCount);
        Assert.Null(taken.PendingCardPlay);
        Assert.Empty(taken.Backpack.Items);
        Assert.True(taken.Hand[2].Consumable);
        var (paused, _) = BattleEngine.PlayCard(taken, Hero, 2, null, null, rng, catalog);
        Assert.Equal(1, paused.Energy);
        Assert.Equal(9, paused.Backpack.FreeCells);
        Assert.Equal(2, paused.PendingCardPlay!.Choice.CandidateInstanceIds.Length);
        var (done, _) = BattleEngine.ResolveCardChoice(paused, Hero,
            [paused.PendingCardPlay.Choice.CandidateInstanceIds[0]], rng, catalog);
        Assert.Equal(1, done.Energy);
        Assert.Equal(1, done.ComboCount);
        Assert.Equal(9, done.Allies[0].EffectiveBlock());
        Assert.Single(done.Hand);
        Assert.Empty(done.DiscardPile);
        Assert.Equal(2, done.ExhaustPile.Length);
        Assert.Contains(taken.Hand[2], done.ExhaustPile);
        Assert.Contains(done.ExhaustPile, c => c.InstanceId == paused.PendingCardPlay.Choice.CandidateInstanceIds[0]);
    }

    [Fact]
    public void StoredCardCanBeRedrawnAndPlayedAgainWithoutSpendingAnotherItem()
    {
        var guard = Card("guard", 1, CardType.Skill, Block(4)) with { UsesPerTurn = 2 };
        var catalog = Catalog([guard, Card("redraw", 0, CardType.Skill, Draw(1))]);
        var start = WithBag(NewBattle(catalog, ["redraw"]), Packed(guard.Id));
        var rng = new SequentialRng(1);
        var taken = BattleEngine.AddBackpackCardToHand(start, Hero, 1, rng, catalog);
        var card = taken.Hand[1];
        var (once, _) = BattleEngine.PlayCard(taken, Hero, 1, null, null, rng, catalog);
        Assert.Equal(card, Assert.Single(once.DiscardPile));
        var (redrawn, _) = BattleEngine.PlayCard(once, Hero, 0, null, null, rng, catalog);
        Assert.Equal(card, Assert.Single(redrawn.Hand));
        var (twice, _) = BattleEngine.PlayCard(redrawn, Hero, 0, null, null, rng, catalog);
        Assert.Equal(8, twice.Allies[0].EffectiveBlock());
        Assert.Equal(2, twice.CardUsesThisTurn[guard.Id]);
        Assert.Contains(card, twice.DiscardPile);
        Assert.Empty(twice.Backpack.Items);

        // AUTO の温存価値は取り出しの1個分だけ。使用回数では増えない。
        CpuEvaluationContext Context(BattleState root) =>
            CpuEvaluationContext.Create(root, ActorSide.Ally, start.Allies[0].InstanceId, Hero, catalog);
        var packed = Context(start);
        var empty = Context(WithBag(start, BackpackState.Empty));
        foreach (var state in new[] { taken, once, twice })
            Assert.Equal(10 * packed.Weights.OwnHp,
                CpuStateEvaluator.Evaluate(state, empty) - CpuStateEvaluator.Evaluate(state, packed), 6);
    }

    [Fact]
    public void StoredPowerJoinsTheUsualPowerCardsAndTriggersOncePerPlay()
    {
        var power = Card("power", 1, CardType.Power, Block(2) with { Trigger = "OnPlayCard" });
        var catalog = Catalog([power, Card("next", 0, CardType.Skill, Block(1))]);
        var start = WithBag(NewBattle(catalog, ["next"]), Packed(power.Id));
        var rng = new SequentialRng(1);
        var taken = BattleEngine.AddBackpackCardToHand(start, Hero, 1, rng, catalog);
        var (active, _) = BattleEngine.PlayCard(taken, Hero, 1, null, null, rng, catalog);
        Assert.Equal(taken.Hand[1], Assert.Single(active.PowerCards));
        Assert.Equal(2, active.Allies[0].EffectiveBlock());
        var (next, _) = BattleEngine.PlayCard(active, Hero, 0, null, null, rng, catalog);
        Assert.Equal(5, next.Allies[0].EffectiveBlock());
    }

    [Fact]
    public void StoredCardReturnsToHandButStillRespectsTheTurnLimit()
    {
        var def = Card("return", 1, CardType.Skill, new CardEffect("retainSelf", EffectScope.Self, null, 0))
            with { UsesPerTurn = 1 };
        var catalog = Catalog([def]);
        var start = WithBag(NewBattle(catalog, []), Packed(def.Id));
        var rng = new SequentialRng(1);
        var taken = BattleEngine.AddBackpackCardToHand(start, Hero, 1, rng, catalog);
        var (after, _) = BattleEngine.PlayCard(taken, Hero, 0, null, null, rng, catalog);
        Assert.Equal(Assert.Single(taken.Hand), Assert.Single(after.Hand));
        Assert.Throws<InvalidOperationException>(() => BattleEngine.PlayCard(after, Hero, 0, null, null, rng, catalog));
    }

    [Fact]
    public void TransferNeedsNoEnergyAndAppliesHandEntryStatusOnce()
    {
        var catalog = Catalog([BattleFixtures.Strike()]);
        var stored = new CardInstance("strike", true).AddAugment(new("keyword", "bipolar"));
        var bag = BackpackState.Empty.ReceiveCard(stored).Move(1, new(0, 0)).Close([]);
        var s = WithBag(NewBattle(catalog, [], energy: 0), bag);
        s = s with { Allies = [BattleFixtures.WithStatus(s.Allies[0], "confusion", 1)] };
        var rng = new SequentialRng(2);
        var after = BattleEngine.AddBackpackCardToHand(s, Hero, 1, rng, catalog);
        var card = Assert.Single(after.Hand);
        Assert.True(card.IsUpgraded);
        Assert.True(card.Consumable);
        Assert.Equal("bipolar", Assert.Single(card.EffectiveAugments).KeywordId);
        Assert.InRange(card.CostOverride!.Value, 0, 3);
        Assert.Equal(s.ActionRevision + 1, after.ActionRevision);
        Assert.Equal(0, after.Energy);
        Assert.Empty(after.CardUsesThisTurn);
        Assert.Empty(after.Backpack.UsedPotions);
        Assert.Throws<InvalidOperationException>(() => BattleEngine.AddBackpackCardToHand(after, Hero, 1, rng, catalog));
    }

    [Fact]
    public void OnlyTheActingMemberMovesACardEvenWithMatchingItemIds()
    {
        var catalog = Catalog([BattleFixtures.Strike(), BattleFixtures.Defend()]);
        var s = WithBag(NewBattle(catalog, ["strike"]), Packed("strike"));
        var other = BattleFixtures.Hero(slotIndex: 1) with { InstanceId = "hero2" };
        var guest = BattleParticipantAccess.GetPrimary(s) with
        {
            ParticipantId = "player:1", ActorInstanceId = other.InstanceId, OwnerPlayerSlot = 1,
            ControllerKind = BattleParticipantControllerKind.Human,
            Backpack = Packed("defend"), Hand = [], Energy = 0,
        };
        s = BattleParticipantAccess.Add(s with { Allies = s.Allies.Add(other) }, guest);
        var result = BattleEngine.AddBackpackCardToHand(s, guest.ParticipantId, 1, new SequentialRng(1), catalog);
        Assert.Equal(s.Backpack, result.Backpack);
        Assert.Equal(s.Hand, result.Hand);
        Assert.True(BattleParticipantAccess.TryGet(result, guest.ParticipantId, out var after));
        Assert.Empty(after.Backpack.Items);
        Assert.Equal("defend", Assert.Single(after.Hand).CardDefinitionId);
    }

    [Fact]
    public void TransferRequiresSpaceAndAnAvailableStoredCard()
    {
        var catalog = Catalog([BattleFixtures.Strike()]);
        var s = WithBag(NewBattle(catalog, []), Packed("strike"));
        var owner = BattleParticipantAccess.GetPrimary(s);
        var rng = new SequentialRng(1);
        void Reject(BattleState state) => Assert.Throws<InvalidOperationException>(
            () => BattleEngine.AddBackpackCardToHand(state, Hero, 1, rng, catalog));
        Reject(BattleParticipantAccess.Replace(s, owner with { IsReady = true }));
        Reject(s with { Phase = BattlePhase.Resolved });
        Reject(WithBag(s, s.Backpack.Move(1, null)));
        Reject(WithBag(s, BackpackState.FromItems(["p"])));
        var full = WithBag(NewBattle(catalog, Enumerable.Repeat("strike", DrawHelper.HandCap).ToArray()), s.Backpack);
        Reject(full);
        Assert.Equal("strike", full.Backpack.Get(1).DefinitionId);
        Assert.Throws<InvalidOperationException>(() => BattleEngine.UsePotion(s, Hero, 1, 0, null, rng, catalog));
    }

    [Fact]
    public void OutsideLocksActionsUntilCpuRestoresItem()
    {
        var catalog = Catalog([BattleFixtures.Strike()]);
        var s = BattleParticipantAccess.InitializePrimary(BattleFixtures.MinimalState(
            hand: [BattleFixtures.MakeBattleCard("strike", "s1")], potions: ["p"]));
        var outside = BattleEngine.EditBackpack(s, Hero, 1, null, null);
        var rng = new SequentialRng(2);
        Assert.Throws<InvalidOperationException>(() => BattleEngine.PlayCard(outside, Hero, 0, 0, null, rng, catalog));
        Assert.Throws<InvalidOperationException>(() => BattleEngine.PrepareAutoPlay(outside, Hero));
        Assert.Throws<InvalidOperationException>(() => BattleEngine.SetParticipantReady(outside, Hero, true, rng, catalog));
        var (restored, _) = BattleEngine.PrepareHandOverToCpu(outside, Hero, rng, catalog);
        Assert.NotNull(restored.Backpack.Get(1).Position);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(12)]
    public void AutoSavesAWinningStoredAttackWhenTheHandCanPreventAllDamage(int damage)
    {
        var catalog = Catalog([Card("win", 1, CardType.Attack, Hit(40)), Card("guard", 1, CardType.Skill, Block(12))],
            [Card("incoming", 1, CardType.Attack, Hit(damage))]);
        var state = Manual(WithBag(NewBattle(catalog, ["guard"], enemies: [new(40, "incoming")]), Packed("win")));

        // 同じ盤面で収納カードを使えば、今ターン中に勝てる。
        var taken = BattleEngine.AddBackpackCardToHand(state, Hero, 1, QuietRng(), catalog);
        var (played, _) = BattleEngine.PlayCard(taken, Hero, 1, 0, null, QuietRng(), catalog);
        var (won, _) = BattleEngine.SetParticipantReady(played, Hero, true, QuietRng(), catalog);
        Assert.Equal(RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory, won.Outcome);

        var result = BattleEngine.AutoPlayTurn(state, Hero, QuietRng(), catalog);

        Assert.Equal(state.Backpack, result.State.Backpack);
        Assert.DoesNotContain(result.CpuActionsBeforeResolution, action => action.BackpackItemId != null);
        Assert.Equal(70, result.State.Allies[0].CurrentHp);
        Assert.Equal(40, result.State.Enemies[0].CurrentHp);
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(70, true)]
    public void AutoUsesEnergyForALethalAttackOnlyWhenItPreventsDamage(int damage, bool spend)
    {
        var catalog = GameCatalog(Card("incoming", 1, CardType.Attack, Hit(damage)),
            Card("finishing_hit", 1, CardType.Attack, Hit(10)));
        var state = Manual(WithBag(NewBattle(catalog, ["finishing_hit"], energy: 0, enemies: [new(10, "incoming")]),
            BackpackState.FromItems(["spark_candy"], catalog)));

        var result = BattleEngine.AutoPlayTurn(state, Hero, QuietRng(), catalog);

        Assert.Equal(spend, result.State.Backpack.Items.IsEmpty);
        Assert.Equal(spend, result.State.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory);
        Assert.Equal(70, result.State.Allies[0].CurrentHp);
    }

    [Theory]
    [InlineData(0, 50)]
    [InlineData(14, 51)]
    public void AutoHealsOnlyToOffsetIncomingDamage(int damage, int expectedHp)
    {
        var catalog = GameCatalog(Card("incoming", 1, CardType.Attack, Hit(damage)));
        var state = Manual(WithBag(NewBattle(catalog, [], heroHp: 50, enemies: [new(100, "incoming")]),
            BackpackState.FromItems(["health_potion"], catalog)));

        var result = BattleEngine.AutoPlayTurn(state, Hero, QuietRng(), catalog);

        Assert.Equal(expectedHp, result.State.Allies[0].CurrentHp);
        Assert.Equal(damage > 0, result.State.Backpack.Items.IsEmpty);
    }

    [Fact]
    public void CpuSavesAnAttackThatCannotReduceTheDamage()
    {
        var catalog = Catalog([Card("hit", 1, CardType.Attack, Hit(80))],
            [Card("incoming", 1, CardType.Attack, Hit(14))]);
        var state = WithBag(NewBattle(catalog, [], enemies: [new(100, "incoming")]), Packed("hit"));

        var result = Plan(state, catalog);

        Assert.Empty(result.Actions);
        Assert.Equal(state.Backpack, result.State.Backpack);
    }

    [Fact]
    public void CpuMemberProtectsTheFrontHeroWithoutAlsoHealingOldDamage()
    {
        var catalog = GameCatalog(Card("incoming", 1, CardType.Attack, Hit(12)));
        var state = Manual(NewBattle(catalog, [], enemies: [new(100, "incoming")]));
        var other = BattleFixtures.Hero(30, 70, slotIndex: 1) with { InstanceId = "hero2" };
        var guest = BattleParticipantAccess.GetPrimary(state) with
        {
            ParticipantId = "player:1", ActorInstanceId = other.InstanceId, OwnerPlayerSlot = 1,
            ControllerKind = BattleParticipantControllerKind.Cpu,
            Backpack = BackpackState.FromItems(["block_potion", "health_potion"], catalog),
        };
        state = BattleParticipantAccess.Add(state with { Allies = state.Allies.Add(other) }, guest);

        var result = Plan(state, catalog);

        var action = Assert.Single(result.Actions);
        Assert.Equal(guest.ParticipantId, action.ParticipantId);
        Assert.Equal(1, action.BackpackItemId);
        Assert.Equal(0, action.TargetAllyIndex);
        Assert.Equal(12, result.State.Allies[0].EffectiveBlock());
        Assert.Equal(30, result.State.Allies[1].CurrentHp);
        Assert.Equal("health_potion", Assert.Single(result.State.Participants[1].Backpack.Items).DefinitionId);
    }

    [Theory]
    [InlineData(2, false)]
    [InlineData(14, true)]
    public void SearchSpendsBlockPotionOnlyForSignificantDamage(int damage, bool spend)
    {
        var catalog = GameCatalog(Card("test_hit", 1, CardType.Attack, Hit(damage)));
        var s = WithBag(NewBattle(catalog, [], enemies: [new(100, "test_hit")]),
            BackpackState.FromItems(["block_potion"], catalog));
        var result = Plan(s, catalog);
        Assert.Equal(spend, result.State.Backpack.Items.IsEmpty);
        if (spend) Assert.Equal(1, Assert.Single(result.Actions).BackpackItemId);
    }

    [Fact]
    public void SearchUsesStoredAttackToPreventDefeat()
    {
        var catalog = Catalog([Card("finisher", 1, CardType.Attack, Hit(80))],
            [Card("lethal", 1, CardType.Attack, Hit(90))]);
        var s = WithBag(NewBattle(catalog, [], enemies: [new(40, "lethal")]), Packed("finisher"));
        var result = Plan(s, catalog);
        Assert.Empty(result.State.Backpack.Items);
        Assert.Equal(2, result.Actions.Length);
        var transfer = result.Actions[0];
        Assert.Equal(1, transfer.BackpackItemId);
        Assert.Equal(0, transfer.PaidEnergy);
        Assert.Null(transfer.TargetEnemyIndex);
        var card = Assert.Single(transfer.StateAfter!.Hand);
        Assert.True(card.Consumable);
        Assert.Equal(card.InstanceId, result.Actions[1].CardInstanceId);
        Assert.Equal(1, result.Actions[1].PaidEnergy);
        Assert.Empty(result.State.Hand);
        Assert.Contains(card, result.State.DiscardPile);
    }
}
