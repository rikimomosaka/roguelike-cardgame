using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Events;

/// <summary>2026-11-29 のイベント拡張（能力値・レリック入手・デッキ操作・ポーション・保留選択・多段・確率・戦闘）。</summary>
public class EventExpansionTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    private static RunState Base(int hp = 50, int maxHp = 80, int gold = 100) =>
        RunState.NewSoloRun(
            Catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 11, 29, 0, 0, 0, TimeSpan.Zero)
        ) with { CurrentHp = hp, MaxHp = maxHp, Gold = gold };

    private static RunState WithChoice(RunState s, params EventEffect[] effects) =>
        s with
        {
            ActiveEvent = new EventInstance("test", ImmutableArray.Create(
                new EventChoice("go", null, ImmutableArray.Create(effects), "done"))),
        };

    private static RunState Choose(RunState s, params EventEffect[] effects) =>
        EventResolver.ApplyChoice(WithChoice(s, effects), 0, Catalog, new SequentialRng(7UL));

    [Theory]
    [InlineData("shrine_bell", 1, 1)]
    [InlineData("votive_plaques", 1, 1)]
    [InlineData("dew_orchard", 1, 2)]
    [InlineData("windmill_hill", 1, 2)]
    [InlineData("glass_kiln", 1, 3)]
    [InlineData("tide_stairs", 1, 3)]
    [InlineData("star_loom", 2, 3)]
    [InlineData("ember_ferry", 2, 3)]
    public void Journey_events_appear_in_their_acts_and_validate_every_choice(string id, int first, int last)
    {
        var def = Catalog.Events[id];
        Assert.Null(def.BackgroundId);
        Assert.Equal(Enumerable.Range(first, last - first + 1), def.Tiers);
        var rng = new SequentialRng(818);
        var state = Base(gold: 2000) with { ActiveEvent = EventInstance.Create(def, rng) };
        foreach (var act in def.Tiers)
        {
            var pattern = def.FirstActPool == "common" ? FirstActPattern.Default.Id : def.FirstActPool;
            Assert.Same(def, EventPool.Pick([def], act, state with { FirstActPatternId = pattern }, rng, Catalog));
        }
        Assert.Equal(3, def.Choices.Length);
        Assert.Empty(def.Choices[^1].Effects);
        for (int i = 0; i < def.Choices.Length; i++)
        {
            var choice = state.ActiveEvent.Choices[i];
            var result = EventResolver.ApplyChoice(state, i, Catalog, rng);
            Assert.Equal(i, result.ActiveEvent!.ChosenIndex);
            foreach (var effect in choice.Effects)
            {
                if (effect is EventEffect.TakeDamage hit)
                {
                    Assert.Equal(hit.Amount + 1, Assert.IsType<EventCondition.MinHp>(choice.Condition).Amount);
                    Assert.Throws<InvalidOperationException>(() =>
                        EventResolver.ApplyChoice(state with { CurrentHp = hit.Amount }, i, Catalog, rng));
                }
                if (effect is EventEffect.PayGold pay)
                {
                    Assert.Equal(pay.Amount, Assert.IsType<EventCondition.MinGold>(choice.Condition).Amount);
                    Assert.Equal(state.Gold - pay.Amount, result.Gold);
                    Assert.Throws<InvalidOperationException>(() =>
                        EventResolver.ApplyChoice(state with { Gold = pay.Amount - 1 }, i, Catalog, rng));
                }
                if (effect is EventEffect.GainPotion potion)
                    Assert.Contains(result.Backpack.Items, item => item.DefinitionId == potion.PotionId);
                if (effect is EventEffect.GainRelic relic)
                    Assert.Equal(relic.Rarity, Catalog.Relics[Assert.Single(result.Relics)].Rarity);
                if (effect is EventEffect.NextBattle pending)
                    Assert.Equal(pending.Effect, Assert.Single(result.PendingBattleEffects));
            }
        }
    }

    [Theory]
    [InlineData("glass_kiln", 0, 400)]
    [InlineData("star_loom", 0, 1400)]
    [InlineData("alchemist_workshop", 0, 350)]
    [InlineData("alchemist_workshop", 1, 700)]
    [InlineData("alchemist_workshop", 2, 400)]
    [InlineData("fortune_teller", 0, 500)]
    [InlineData("fortune_teller", 2, 900)]
    [InlineData("shady_merchant", 0, 500)]
    [InlineData("shady_merchant", 1, 2000)]
    [InlineData("lost_caravan", 2, 750)]
    [InlineData("sealed_vault", 1, 1200)]
    public void Purchase_PreservesQuotedPriceAndCondition(string id, int index, int basis)
    {
        var def = Catalog.Events[id];
        var instance = EventInstance.Create(def, new SequentialRng(42));
        var state = Base() with { ActiveEvent = instance };
        var saved = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(state));
        var choice = saved.ActiveEvent!.Choices[index];
        int price = choice.Effects.OfType<EventEffect.PayGold>().Single().Amount;
        Assert.InRange(price, basis * 8 / 10, basis * 12 / 10);
        Assert.Equal(0, price % 10);
        Assert.Contains($"{price}ゴールド", choice.Label.Replace(" ", ""));
        Assert.Equal(instance.Choices[index].Label, choice.Label);
        var minimum = choice.Condition is EventCondition.All all
            ? all.Conditions.OfType<EventCondition.MinGold>().Single()
            : Assert.IsType<EventCondition.MinGold>(choice.Condition);
        Assert.Equal(price, minimum.Amount);
        Assert.Equal(basis, def.Choices[index].Effects.OfType<EventEffect.PayGold>().Single().Amount);
        Assert.Contains(Enumerable.Range(1, 10), seed =>
            EventInstance.Create(def, new SequentialRng((ulong)seed)).Choices[index].Label != choice.Label);
    }

    [Fact]
    public void Workshop_ChargesExactlyTheDisplayedPriceOnce()
    {
        var shop = EventInstance.Create(Catalog.Events["alchemist_workshop"], new SequentialRng(12));
        var choice = shop.Choices[1];
        int price = choice.Effects.OfType<EventEffect.PayGold>().Single().Amount;
        var run = Base(gold: price) with { ActiveEvent = shop };
        Assert.False(choice.Condition!.IsSatisfied(run with { Gold = price - 10 }, Catalog));
        var result = EventResolver.ApplyChoice(run, 1, Catalog, new SequentialRng(13));
        Assert.Equal(0, result.Gold);
        Assert.Equal(run.Backpack.Height + 1, result.Backpack.Height);
    }

    [Fact]
    public void EventDuringSortingPreservesTheExistingItemsSavedPosition()
    {
        var bag = BackpackState.FromItems(["health_potion"]).Move(1, null);
        var result = Choose(Base() with { Backpack = bag }, new EventEffect.GainPotion(EventPickMode.Random));
        Assert.True(result.Backpack.IsValid());
        Assert.Null(result.Backpack.Get(2).Position);
        var restored = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(result));
        var settled = BackpackActions.SettleCpu(restored);
        Assert.Equal(new PackPosition(0, 0), settled.Backpack.Get(1).Position);
        Assert.Equal(new PackPosition(1, 0), settled.Backpack.Get(2).Position);
        Assert.True(settled.Backpack.IsValid());
    }

    [Fact]
    public void Workshop_AutoStoresOrAllowsPassingWithoutPayingTwice()
    {
        var shop = EventInstance.Create(Catalog.Events["alchemist_workshop"], new SequentialRng(12));
        var price = shop.Choices[0].Effects.OfType<EventEffect.PayGold>().Single().Amount;
        var run = Base(gold: price) with { ActiveEvent = shop };
        var stored = EventResolver.ApplyChoice(run, 0, Catalog, new SequentialRng(13));
        var bottle = Assert.Single(stored.Backpack.Items);
        Assert.Equal(new PackPosition(0, 0), bottle.Position);
        Assert.Contains(bottle.DefinitionId, stored.AcquiredPotionIds);
        Assert.False(stored.Backpack.NeedsSorting);
        Assert.Equal(0, stored.Gold);

        var full = run with { Backpack = BackpackState.FromItems(["a", "b", "c"]) };
        var pending = EventResolver.ApplyChoice(full, 0, Catalog, new SequentialRng(13));
        var skipped = BackpackActions.Close(pending, [4], null);
        BackpackActions.RequireSettled(skipped);
        Assert.Empty(skipped.AcquiredPotionIds);
        Assert.Equal(0, skipped.Gold);
        Assert.Throws<InvalidOperationException>(() => EventResolver.ApplyChoice(skipped, 0, Catalog, new SequentialRng(13)));
    }

    [Fact]
    public void PercentEffects_RoundUp()
    {
        var s = Choose(Base(hp: 50, maxHp: 81, gold: 1010),
            new EventEffect.PayGoldPercent(50),
            new EventEffect.TakeDamagePercent(10));
        Assert.Equal(500, s.Gold);         // 半額の505を10単位で切り上げ、510を失う
        Assert.Equal(41, s.CurrentHp);     // ceil(81 * 0.1) = 9
        var healed = Choose(Base(hp: 10, maxHp: 80), new EventEffect.HealPercent(25));
        Assert.Equal(30, healed.CurrentHp);
        Assert.Equal(80, Choose(Base(hp: 1, maxHp: 80), new EventEffect.FullHeal()).CurrentHp);
    }

    [Fact]
    public void ModifyStat_AccumulatesAndAppliesAtBattleStart()
    {
        var s = Choose(Base(),
            new EventEffect.ModifyStat(RunStat.Attack, 2),
            new EventEffect.ModifyStat(RunStat.Energy, 1),
            new EventEffect.ModifyStat(RunStat.Draw, -1),
            new EventEffect.ModifyStat(RunStat.Attack, 1));
        Assert.Equal(new RunStatBonuses(Attack: 3, Energy: 1, Draw: -1), s.StatBonuses);

        var bonuses = BattleStartBonuses.From(s);
        Assert.Equal(3, bonuses.Attack);
        Assert.Equal(1, bonuses.Energy);
        Assert.Equal(-1, bonuses.Draw);
    }

    [Fact]
    public void BattleStart_AppliesStatBonusesAndPendingEffects()
    {
        Catalog.TryGetCharacter("default", out var character);
        var encounterId = Catalog.Encounters.Keys.OrderBy(id => id, StringComparer.Ordinal).First();
        var s = Base() with
        {
            ActiveEvent = null,
            StatBonuses = new RunStatBonuses(Attack: 2, Defense: 1, Energy: 1, Draw: 1),
            PendingBattleEffects = ImmutableArray.Create(new PendingBattleEffect(
                Battles: 2,
                SelfStatuses: ImmutableDictionary<string, int>.Empty.Add("strength", 2),
                EnemyStatuses: ImmutableDictionary<string, int>.Empty.Add("weak", 1),
                EnemyHpPercent: 50)),
        };
        var (state, _) = BattleEngine.Start(s, encounterId, new SequentialRng(3UL), Catalog);
        var hero = state.Allies[0];
        Assert.Equal(character!.Attack + 2, hero.AttackPower);
        Assert.Equal(character.Defense + 1, hero.DefensePower);
        Assert.Equal(2, hero.Statuses.GetValueOrDefault("strength"));
        Assert.Equal(character.EnergyPerTurn + 1, state.EnergyMax);
        Assert.Equal(character.DrawPerTurn + 1, state.DrawPerTurn);
        var enemyDef = Catalog.Enemies[state.Enemies[0].DefinitionId];
        Assert.Equal(Math.Max(1, enemyDef.Hp / 2), state.Enemies[0].MaxHp);
        Assert.True(state.Enemies[0].Statuses.GetValueOrDefault("weak") >= 0);

        var after = PendingBattleEffectRules.AfterBattle(s.PendingBattleEffects);
        Assert.Equal(1, Assert.Single(after).Battles);
        Assert.Empty(PendingBattleEffectRules.AfterBattle(after));
    }

    [Fact]
    public void GainRelic_Choose_PendsThenGrantsChosen_AndContinuesRemainingEffects()
    {
        var s = Choose(Base(gold: 0),
            new EventEffect.GainRelic(EventPickMode.Choose, Count: 3),
            new EventEffect.GainGold(10));
        var pending = s.ActiveEvent!.PendingRelicSelection;
        Assert.NotNull(pending);
        Assert.False(pending!.Lose);
        Assert.Equal(3, pending.RelicIds.Length);
        Assert.Equal(0, s.Gold); // 残りの効果は選ぶまで止まる

        var chosen = pending.RelicIds[1];
        var done = EventResolver.ChooseRelic(s, chosen, Catalog, new SequentialRng(2UL));
        Assert.Contains(chosen, done.Relics);
        Assert.Null(done.ActiveEvent!.PendingRelicSelection);
        Assert.Equal(10, done.Gold);
        Assert.Throws<InvalidOperationException>(() =>
            EventResolver.ChooseRelic(done, chosen, Catalog, new SequentialRng(2UL)));
    }

    [Fact]
    public void GainRelic_FromList_SkipsOwned_AndSpecificGrantsOnce()
    {
        var ids = RelicPoolHelper.GetNormalAcquisitionRelics(Catalog).Select(r => r.Id).Take(2).ToArray();
        var s = Base() with { Relics = new[] { ids[0] } };
        var random = Choose(s, new EventEffect.GainRelic(EventPickMode.Random, RelicIds: ImmutableArray.Create(ids)));
        Assert.Contains(ids[1], random.Relics);

        var specific = Choose(s, new EventEffect.GainRelic(EventPickMode.Specific, RelicId: ids[0]));
        Assert.Single(specific.Relics, id => id == ids[0]);
    }

    [Fact]
    public void LoseRelic_ChooseAndRandom()
    {
        var ids = RelicPoolHelper.GetNormalAcquisitionRelics(Catalog).Select(r => r.Id).Take(2).ToArray();
        var s = Base() with { Relics = ids.ToList() };
        var pending = Choose(s, new EventEffect.LoseRelic(EventPickMode.Choose));
        Assert.True(pending.ActiveEvent!.PendingRelicSelection!.Lose);
        var lost = EventResolver.ChooseRelic(pending, ids[0], Catalog, new SequentialRng(1UL));
        Assert.Equal(new[] { ids[1] }, lost.Relics);

        var random = Choose(s, new EventEffect.LoseRelic(EventPickMode.Random));
        Assert.Single(random.Relics);
    }

    [Fact]
    public void RemoveCard_Choose_RequiresExactCountOfEligibleCards()
    {
        var s0 = Base();
        var s = Choose(s0, new EventEffect.ModifyDeck(EventDeckOperation.Remove, EventPickMode.Choose, Count: 2));
        Assert.NotNull(s.ActiveEvent!.PendingCardSelection);
        Assert.Throws<InvalidOperationException>(() =>
            EventResolver.SelectCards(s, new[] { 0 }, Catalog, new SequentialRng(1UL)));
        Assert.Throws<InvalidOperationException>(() =>
            EventResolver.SelectCards(s, new[] { 0, 0 }, Catalog, new SequentialRng(1UL)));

        var done = EventResolver.SelectCards(s, new[] { 0, 1 }, Catalog, new SequentialRng(1UL));
        Assert.Equal(s0.Deck.Length - 2, done.Deck.Length);
        Assert.Equal(s0.Deck.Skip(2).ToArray(), done.Deck.ToArray());
        Assert.False(done.ActiveEvent!.HasPendingSelection);
    }

    [Fact]
    public void UpgradeAll_WithFilter_UpgradesOnlyMatchingCards()
    {
        var s = Choose(Base(), new EventEffect.ModifyDeck(
            EventDeckOperation.Upgrade, EventPickMode.All, Filter: new EventCardFilter(CardType: CardType.Attack)));
        foreach (var card in s.Deck)
        {
            var def = Catalog.Cards[card.Id];
            if (def.CardType == CardType.Attack && def.IsUpgradable) Assert.True(card.Upgraded);
            if (def.CardType != CardType.Attack) Assert.False(card.Upgraded);
        }
        Assert.Contains(s.Deck, c => c.Upgraded);
    }

    [Fact]
    public void DuplicateAndTransform_Random()
    {
        var s0 = Base();
        var dup = Choose(s0, new EventEffect.ModifyDeck(EventDeckOperation.Duplicate, EventPickMode.Random, Count: 1));
        Assert.Equal(s0.Deck.Length + 1, dup.Deck.Length);
        Assert.Contains(dup.Deck[^1], s0.Deck);

        var transformed = Choose(s0, new EventEffect.ModifyDeck(EventDeckOperation.Transform, EventPickMode.All,
            Filter: new EventCardFilter(Basic: true)));
        Assert.Equal(s0.Deck.Length, transformed.Deck.Length);
        Assert.All(transformed.Deck, card => Assert.False(CardPoolRules.IsBasic(Catalog.Cards[card.Id])));
    }

    [Fact]
    public void Potions_GainLoseAndSlots()
    {
        var s0 = Base();
        var gained = Choose(s0, new EventEffect.GainPotion(EventPickMode.Random, Count: 10));
        Assert.Equal(10, gained.Backpack.Items.Length);
        Assert.Equal(3, gained.Backpack.Items.Count(i => i.Origin == Receipt.Stored));
        var skipped = BackpackActions.Close(gained, [4, 5, 6, 7, 8, 9, 10], null);
        Assert.Equal(3, skipped.Backpack.Items.Length);
        Assert.False(skipped.Backpack.NeedsSorting);
        Assert.True(skipped.Backpack.IsValid());
        var widened = Choose(gained, new EventEffect.ExpandBackpack(1));
        Assert.Equal(4, widened.Backpack.Height);
        Assert.Throws<InvalidOperationException>(() => Choose(widened, new EventEffect.ExpandBackpack(-1)));
        var lost = Choose(gained, new EventEffect.LosePotion(EventPickMode.All));
        Assert.Empty(lost.Backpack.Items);
    }

    [Fact]
    public void Chance_PicksWeightedOutcome_AndOverridesResultMessage()
    {
        var chance = new EventEffect.Chance(ImmutableArray.Create(
            new EventOutcome(0, ImmutableArray.Create<EventEffect>(new EventEffect.GainGold(999)), "never"),
            new EventOutcome(1, ImmutableArray.Create<EventEffect>(new EventEffect.GainGold(5)), "lucky")));
        var s = Choose(Base(gold: 0), chance);
        Assert.Equal(5, s.Gold);
        Assert.Equal("lucky", s.ActiveEvent!.ResultMessage);
    }

    [Fact]
    public void Continue_SwapsChoicesAfterEffects()
    {
        var next = new EventEffect.Continue("second", ImmutableArray.Create(
            new EventChoice("take", null, ImmutableArray.Create<EventEffect>(new EventEffect.GainGold(7)), "ok")));
        var s = Choose(Base(gold: 0), new EventEffect.GainGold(1), next);
        Assert.Null(s.ActiveEvent!.ChosenIndex);
        Assert.Equal("second", s.ActiveEvent.Message);
        Assert.Equal("take", Assert.Single(s.ActiveEvent.Choices).Label);
        var done = EventResolver.ApplyChoice(s, 0, Catalog, new SequentialRng(1UL));
        Assert.Equal(8, done.Gold);
        Assert.Equal(0, done.ActiveEvent!.ChosenIndex);
    }

    [Fact]
    public void Continue_WaitsForPendingSelection()
    {
        var next = new EventEffect.Continue("second", ImmutableArray.Create(
            new EventChoice("leave", null, ImmutableArray<EventEffect>.Empty)));
        var s = Choose(Base(),
            new EventEffect.ModifyDeck(EventDeckOperation.Remove, EventPickMode.Choose),
            next);
        Assert.NotNull(s.ActiveEvent!.PendingCardSelection);
        Assert.Equal(0, s.ActiveEvent.ChosenIndex);
        var after = EventResolver.SelectCards(s, new[] { 0 }, Catalog, new SequentialRng(1UL));
        Assert.Equal("second", after.ActiveEvent!.Message);
        Assert.Null(after.ActiveEvent.ChosenIndex);
    }

    [Fact]
    public void StartBattle_EndsEventAndOpensBattle()
    {
        var encounterId = Catalog.Encounters.Keys.OrderBy(id => id, StringComparer.Ordinal).First();
        var s = Choose(Base(gold: 0), new EventEffect.StartBattle(encounterId), new EventEffect.GainGold(3));
        Assert.Null(s.ActiveEvent);
        Assert.Equal(encounterId, s.ActiveBattle!.EncounterId);
        Assert.Equal(3, s.Gold); // 戦闘は他の効果の後
        Assert.Null(s.Validate());
    }

    [Fact]
    public void SetUnknownRooms_OverridesUnvisitedResolutions()
    {
        var s0 = Base() with
        {
            UnknownResolutions = ImmutableDictionary<int, TileKind>.Empty.Add(3, TileKind.Enemy).Add(4, TileKind.Event),
            VisitedNodeIds = ImmutableArray.Create(0, 3),
        };
        var s = Choose(s0, new EventEffect.SetUnknownRooms(TileKind.Treasure));
        Assert.Equal(TileKind.Enemy, s.UnknownResolutions[3]);
        Assert.Equal(TileKind.Treasure, s.UnknownResolutions[4]);
        Assert.Equal(TileKind.Treasure, s.UnknownRoomOverride);
        Assert.Equal(TileKind.Treasure, UnknownTileRolls.Resolve(s, 99, Catalog));
    }

    [Fact]
    public void Conditions_EvaluateRunState()
    {
        var s = Base(hp: 40, maxHp: 80, gold: 50);
        var relic = RelicPoolHelper.GetNormalAcquisitionRelics(Catalog).First().Id;
        Assert.True(new EventCondition.HpPercentAtMost(50).IsSatisfied(s));
        Assert.False(new EventCondition.HpPercentAtLeast(51).IsSatisfied(s));
        Assert.True(new EventCondition.LacksRelic(relic).IsSatisfied(s));
        Assert.True(new EventCondition.DeckCount(1, new EventCardFilter(Basic: true)).IsSatisfied(s, Catalog));
        Assert.False(new EventCondition.DeckCount(1, new EventCardFilter(Basic: true)).IsSatisfied(s));
        Assert.True(new EventCondition.Character(ImmutableArray.Create("default")).IsSatisfied(s));
        Assert.True(new EventCondition.CharacterClassIs(CharacterClass.Striker).IsSatisfied(s, Catalog));
        Assert.True(new EventCondition.ActRange(1, 1).IsSatisfied(s));
        Assert.True(new EventCondition.CanExpandBackpack().IsSatisfied(s));
        Assert.False(new EventCondition.HasPotion().IsSatisfied(s));
        Assert.True(new EventCondition.All(ImmutableArray.Create<EventCondition>(
            new EventCondition.MinGold(50), new EventCondition.Not(new EventCondition.MinHp(41)))).IsSatisfied(s));
        Assert.True(new EventCondition.Any(ImmutableArray.Create<EventCondition>(
            new EventCondition.MinGold(999), new EventCondition.MinDeckSize(1))).IsSatisfied(s));
    }

    [Fact]
    public void Text_DescribesConditionsInJapanese()
    {
        Assert.Equal("100ゴールド以上", EventText.DescribeCondition(new EventCondition.MinGold(100), Catalog));
        Assert.Equal("第2〜3層", EventText.DescribeCondition(new EventCondition.ActRange(2, 3), Catalog));
        Assert.Equal("デッキに基本のカードが3枚以上",
            EventText.DescribeCondition(new EventCondition.DeckCount(3, new EventCardFilter(Basic: true)), Catalog));
        Assert.Equal("攻撃力+2", EventText.DescribeEffect(new EventEffect.ModifyStat(RunStat.Attack, 2), Catalog));
    }

    [Fact]
    public void PendingState_RoundTripsThroughSave()
    {
        var s = Choose(Base(),
            new EventEffect.ModifyDeck(EventDeckOperation.Upgrade, EventPickMode.Choose,
                Filter: new EventCardFilter(CardType: CardType.Attack)),
            new EventEffect.NextBattle(new PendingBattleEffect(Energy: 1,
                EnemyStatuses: ImmutableDictionary<string, int>.Empty.Add("weak", 2))),
            new EventEffect.Chance(ImmutableArray.Create(
                new EventOutcome(1, ImmutableArray.Create<EventEffect>(new EventEffect.ModifyStat(RunStat.Defense, 1))))));
        s = s with { StatBonuses = new RunStatBonuses(Attack: 1), UnknownRoomsRevealed = true };
        var json = RunStateSerializer.Serialize(s);
        var back = RunStateSerializer.Deserialize(json);
        Assert.Equal(s.ActiveEvent!.PendingCardSelection, back.ActiveEvent!.PendingCardSelection);
        Assert.Equal(s.ActiveEvent.PendingEffects.Length, back.ActiveEvent.PendingEffects.Length);
        Assert.Equal(s.StatBonuses, back.StatBonuses);
        Assert.True(back.UnknownRoomsRevealed);

        var done = EventResolver.SelectCards(back, new[] { back.ActiveEvent.PendingCardSelection is null ? 0 :
            EventResolver.EligibleDeckIndices(back, EventDeckOperation.Upgrade, new EventCardFilter(CardType: CardType.Attack), Catalog)[0] },
            Catalog, new SequentialRng(1UL));
        Assert.Single(done.PendingBattleEffects);
        Assert.Equal(1, done.StatBonuses.Defense);
    }

    [Fact]
    public void Loader_ParsesNewEffectsAndConditions()
    {
        const string json = """
        {
          "id": "x", "name": "X", "tiers": [1], "rarity": "common", "startMessage": "s",
          "choices": [
            {
              "label": "a",
              "hideWhenUnmet": true,
              "condition": { "type": "all", "conditions": [
                { "type": "deckCount", "min": 2, "filter": { "cardType": "Attack", "basic": true } },
                { "type": "not", "condition": { "type": "hasRelic", "relicId": "r" } },
                { "type": "characterClass", "characterClass": "Striker" },
                { "type": "act", "min": 1, "max": 2 }
              ] },
              "effects": [
                { "type": "modifyStat", "stat": "energy", "amount": 1 },
                { "type": "gainRelic", "mode": "choose", "rarity": 2, "count": 2 },
                { "type": "removeCard", "count": 2, "filter": { "basic": true } },
                { "type": "upgradeCard", "mode": "all" },
                { "type": "gainCard", "cardId": "c", "count": 2, "upgraded": true },
                { "type": "grantCardReward", "pool": "class", "cardType": "Skill" },
                { "type": "nextBattle", "battles": 2, "draw": 1, "enemyStatuses": { "weak": 1 } },
                { "type": "chance", "outcomes": [ { "weight": 3, "effects": [ { "type": "fullHeal" } ], "resultMessage": "ok" } ] },
                { "type": "continue", "message": "m", "choices": [ { "label": "b", "effects": [ { "type": "startBattle", "encounterId": "e" } ] } ] },
                { "type": "setUnknownRooms", "kind": "Rest" }
              ]
            }
          ]
        }
        """;
        var def = EventJsonLoader.Parse(json);
        var choice = Assert.Single(def.Choices);
        Assert.True(choice.HideWhenUnmet);
        Assert.Equal("", choice.ResultMessage);
        var all = Assert.IsType<EventCondition.All>(choice.Condition);
        Assert.Equal(4, all.Conditions.Length);
        Assert.Equal(new EventEffect.ModifyStat(RunStat.Energy, 1), choice.Effects[0]);
        var relic = Assert.IsType<EventEffect.GainRelic>(choice.Effects[1]);
        Assert.Equal(EventPickMode.Choose, relic.Mode);
        Assert.Equal(CardRarity.Rare, relic.Rarity);
        var remove = Assert.IsType<EventEffect.ModifyDeck>(choice.Effects[2]);
        Assert.Equal(EventPickMode.Choose, remove.Mode);
        Assert.True(remove.Filter!.Basic);
        Assert.Equal(EventPickMode.All, Assert.IsType<EventEffect.ModifyDeck>(choice.Effects[3]).Mode);
        Assert.Equal(new EventEffect.GainCard("c", 2, true), choice.Effects[4]);
        Assert.Equal(EventCardPool.Class, Assert.IsType<EventEffect.GrantCardReward>(choice.Effects[5]).Pool);
        var next = Assert.IsType<EventEffect.NextBattle>(choice.Effects[6]);
        Assert.Equal(2, next.Effect.Battles);
        Assert.Equal(1, next.Effect.EnemyStatuses!["weak"]);
        Assert.Equal(3, Assert.IsType<EventEffect.Chance>(choice.Effects[7]).Outcomes[0].Weight);
        Assert.Equal("m", Assert.IsType<EventEffect.Continue>(choice.Effects[8]).Message);
        Assert.Equal(TileKind.Rest, Assert.IsType<EventEffect.SetUnknownRooms>(choice.Effects[9]).Kind);
        Assert.Equal(12, EventEffectWalker.Effects(def).Count()); // 確率分岐・continue の中も数える
    }
}
