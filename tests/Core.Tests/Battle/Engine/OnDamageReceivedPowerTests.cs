using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// 敵のアタック、反射、自傷、毒による OnDamageReceived の統合テスト。
/// </summary>
public class OnDamageReceivedPowerTests
{
    private static FakeRng MakeRng() => new FakeRng(new int[20], System.Array.Empty<double>());

    private static CardDefinition DamageReceivedPower(string id, int blockAmount = 2) =>
        new(id, id, null, CardRarity.Common, CardType.Power,
            Cost: 1, UpgradedCost: null,
            Effects: new CardEffect[] {
                new("block", EffectScope.Self, null, blockAmount, Trigger: "OnDamageReceived"),
            },
            UpgradedEffects: null, Keywords: null);

    [Theory]
    [InlineData(0, 2)]
    [InlineData(1, 0)]
    public void Lightning_only_triggers_when_hp_is_lost(int block, int remaining)
    {
        var hero = BattleFixtures.Hero() with { Charge = 1, Block = BlockPool.Settled(block) };
        var state = BattleFixtures.MinimalState(allies: [hero]) with
            { FieldId = FieldRules.Rain, PowerCards = [BattleFixtures.MakeBattleCard("p_dmg", "p_inst")] };
        int order = 0;
        var next = FieldRules.End(state, [], ref order, MakeRng(),
            BattleFixtures.MinimalCatalog(cards: [DamageReceivedPower("p_dmg")]));
        Assert.Equal(remaining, next.Allies[0].EffectiveBlock());
    }

    [Fact]
    public void Only_reflection_that_reaches_hp_triggers_power_and_the_next_hit_uses_its_block()
    {
        var hero = BattleFixtures.Hero() with
        {
            AttackSingle = AttackPool.Empty.Add(1).Add(1).Add(1),
            Block = BlockPool.Settled(2),
        };
        var enemy = BattleFixtures.WithStatus(BattleFixtures.Goblin(), "reflect", 2);
        var state = BattleFixtures.MinimalState(allies: [hero], enemies: [enemy], phase: BattlePhase.PlayerAttacking)
            with { PowerCards = [BattleFixtures.MakeBattleCard("p_dmg", "p_inst")] };
        var catalog = BattleFixtures.MinimalCatalog(cards: [DamageReceivedPower("p_dmg")]);

        var (after, events) = PlayerAttackingResolver.Resolve(state, MakeRng(), catalog);

        Assert.Equal(new int?[] { 0, 2, 0 },
            events.Where(e => e.DamageType == DamageType.Reflected).Select(e => e.ActualHpLoss));
        Assert.Single(events, e => e.Kind == BattleEventKind.GainBlock);
        Assert.Equal(0, after.Allies[0].EffectiveBlock());
    }

    [Fact]
    public void EnemyAttack_triggers_OnDamageReceived_power()
    {
        var powerDef = DamageReceivedPower("p_dmg");
        var instance = new BattleCardInstance("p_inst", "p_dmg", false, null);

        // Hero hp=20, enemy goblin attacks for 5
        var hero = BattleFixtures.Hero(hp: 20);
        var goblin = BattleFixtures.Goblin();
        var state = BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(hero),
            enemies: ImmutableArray.Create(goblin),
            phase: BattlePhase.EnemyAttacking) with
            {
                PowerCards = ImmutableArray.Create(instance),
            };
        var catalog = BattleFixtures.MinimalCatalog(cards: new[] { powerDef });

        var (after, events) = EnemyAttackingResolver.Resolve(state, MakeRng(), catalog);

        // hero に damage が入った (hp 減少)
        Assert.True(after.Allies[0].CurrentHp < 20);
        // OnDamageReceived power が block 2 を積んだ
        Assert.Equal(2, after.Allies[0].Block.RawTotal);
        // event Note に power:p_dmg
        Assert.Contains(events, e =>
            e.Kind == BattleEventKind.GainBlock
            && e.Note != null && e.Note.Contains("power:p_dmg"));
    }

    [Fact]
    public void EnemyAttack_with_block_absorbing_all_damage_does_not_fire_OnDamageReceived()
    {
        var powerDef = DamageReceivedPower("p_dmg");
        var instance = new BattleCardInstance("p_inst", "p_dmg", false, null);

        // Hero に大量の Block を持たせて、enemy の全 damage を吸収させる
        var hero = BattleFixtures.Hero(hp: 20) with { Block = BlockPool.Empty.Add(99) };
        var goblin = BattleFixtures.Goblin();
        var state = BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(hero),
            enemies: ImmutableArray.Create(goblin),
            phase: BattlePhase.EnemyAttacking) with
            {
                PowerCards = ImmutableArray.Create(instance),
            };
        var catalog = BattleFixtures.MinimalCatalog(cards: new[] { powerDef });

        var (after, events) = EnemyAttackingResolver.Resolve(state, MakeRng(), catalog);

        // hp 減らず (block で全吸収)
        Assert.Equal(20, after.Allies[0].CurrentHp);
        // OnDamageReceived は damage が 0 だったため発火せず — power の block (2) は積まれない
        // (元 99 から block 消費分のみ)
        Assert.DoesNotContain(events, e =>
            e.Note != null && e.Note.Contains("power:p_dmg"));
    }

    [Fact]
    public void Enemy_all_hit_finishes_every_target_before_OnDamageReceived_fires()
    {
        var powerDef = DamageReceivedPower("p_order");
        var instance = new BattleCardInstance("p_inst", "p_order", false, null);
        var hero = BattleFixtures.Hero(hp: 20, slotIndex: 0);
        var summon = BattleFixtures.SummonActor(
            "summon_inst", "test_summon", slotIndex: 1, hp: 10);
        var goblin = BattleFixtures.Goblin();
        var state = BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(hero, summon),
            enemies: ImmutableArray.Create(goblin),
            phase: BattlePhase.EnemyAttacking) with
            {
                PowerCards = ImmutableArray.Create(instance),
            };
        var catalog = BattleFixtures.MinimalCatalog(cards: new[] { powerDef });

        var (_, events) = EnemyAttackingResolver.Resolve(state, MakeRng(), catalog);

        var damageEvents = events
            .Where(e => e.Kind == BattleEventKind.DealDamage)
            .ToList();
        Assert.Equal(2, damageEvents.Count);
        Assert.All(damageEvents, e => Assert.Equal(0, e.HitIndex));

        int lastDamageOrder = damageEvents.Max(e => e.Order);
        var powerEvent = Assert.Single(events, e =>
            e.Note != null && e.Note.Contains("power:p_order"));
        Assert.True(powerEvent.Order > lastDamageOrder);
    }

    [Fact]
    public void OnDamageReceived_debuff_affects_the_enemys_next_hit()
    {
        var powerDef = new CardDefinition(
            "p_weak", "p_weak", null, CardRarity.Common, CardType.Power,
            Cost: 1, UpgradedCost: null,
            Effects: new CardEffect[]
            {
                new("debuff", EffectScope.Single, EffectSide.Enemy, 1,
                    Name: "weak", Trigger: "OnDamageReceived"),
            },
            UpgradedEffects: null, Keywords: null);
        var instance = new BattleCardInstance("p_inst", "p_weak", false, null);
        var enemyDef = BattleFixtures.GoblinDef() with
        {
            Moves = new[]
            {
                new MoveDefinition(
                    "swing", MoveKind.Attack,
                    new CardEffect[]
                    {
                        new("attack", EffectScope.Single, EffectSide.Enemy, 5),
                        new("attack", EffectScope.Single, EffectSide.Enemy, 5),
                    },
                    "swing"),
            },
        };
        var hero = BattleFixtures.Hero(hp: 20);
        var goblin = BattleFixtures.Goblin();
        var state = BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(hero),
            enemies: ImmutableArray.Create(goblin),
            phase: BattlePhase.EnemyAttacking) with
            {
                PowerCards = ImmutableArray.Create(instance),
            };
        var catalog = BattleFixtures.MinimalCatalog(
            cards: new[] { powerDef }, enemies: new[] { enemyDef });

        var (after, events) = EnemyAttackingResolver.Resolve(state, MakeRng(), catalog);

        // 1発目5。被弾powerで敵へWeak、その後の2発目は floor(5*.75)=3。
        Assert.Equal(12, after.Allies[0].CurrentHp);
        Assert.Equal(
            new int?[] { 5, 3 },
            events.Where(e => e.Kind == BattleEventKind.DealDamage)
                .Select(e => e.Amount));
    }

    [Fact]
    public void PoisonTick_triggers_OnDamageReceived_power()
    {
        var powerDef = DamageReceivedPower("p_poison");
        var instance = new BattleCardInstance("p_inst", "p_poison", false, null);

        var hero = BattleFixtures.WithPoison(BattleFixtures.Hero(hp: 20), 3);
        var state = BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(hero)) with
            {
                PowerCards = ImmutableArray.Create(instance),
            };
        var catalog = BattleFixtures.MinimalCatalog(cards: new[] { powerDef });

        var (after, events) = TurnStartProcessor.Process(state, MakeRng(), catalog);

        // poison で 3 damage 受けた
        Assert.True(after.Allies[0].CurrentHp < 20);
        // OnDamageReceived power が block 2 を積んだ
        Assert.True(after.Allies[0].Block.RawTotal >= 2);
        Assert.Contains(events, e =>
            e.Kind == BattleEventKind.GainBlock
            && e.Note != null && e.Note.Contains("power:p_poison"));
    }

    [Fact]
    public void SelfDamage_triggers_OnDamageReceived_power()
    {
        var powerDef = DamageReceivedPower("p_self");
        var instance = new BattleCardInstance("p_inst", "p_self", false, null);

        // selfDamage 5 を持つカードを定義
        var selfDmgCard = new CardDefinition(
            Id: "self_pain", Name: "self_pain", DisplayName: null,
            Rarity: CardRarity.Common, CardType: CardType.Skill,
            Cost: 1, UpgradedCost: null,
            Effects: new[] {
                new CardEffect("selfDamage", EffectScope.Self, null, 5),
            },
            UpgradedEffects: null, Keywords: null);

        var hero = BattleFixtures.Hero(hp: 30);
        var card = BattleFixtures.MakeBattleCard("self_pain", "c1");
        var state = BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(hero),
            hand: ImmutableArray.Create(card)) with
            {
                Energy = 1,
                PowerCards = ImmutableArray.Create(instance),
            };
        var catalog = BattleFixtures.MinimalCatalog(
            cards: new[] { selfDmgCard, powerDef });

        var (after, events) = BattleEngine.PlayCard(state, 0, 0, 0, MakeRng(), catalog);

        // hp 減 (5 damage)
        Assert.Equal(25, after.Allies[0].CurrentHp);
        // OnDamageReceived power が block 2 を積んだ
        Assert.Equal(2, after.Allies[0].Block.RawTotal);
        Assert.Contains(events, e =>
            e.Kind == BattleEventKind.GainBlock
            && e.Note != null && e.Note.Contains("power:p_self"));
    }

    [Fact]
    public void Hero_killed_by_damage_does_not_fire_OnDamageReceived()
    {
        var powerDef = DamageReceivedPower("p_lethal");
        var instance = new BattleCardInstance("p_inst", "p_lethal", false, null);

        // hero hp=1, selfDamage 5 で死亡 → OnDamageReceived は発火しない (caster 死亡)
        var selfDmgCard = new CardDefinition(
            Id: "lethal_pain", Name: "lethal_pain", DisplayName: null,
            Rarity: CardRarity.Common, CardType: CardType.Skill,
            Cost: 1, UpgradedCost: null,
            Effects: new[] {
                new CardEffect("selfDamage", EffectScope.Self, null, 5),
            },
            UpgradedEffects: null, Keywords: null);

        var hero = BattleFixtures.Hero(hp: 1);
        var card = BattleFixtures.MakeBattleCard("lethal_pain", "c1");
        var state = BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(hero),
            hand: ImmutableArray.Create(card)) with
            {
                Energy = 1,
                PowerCards = ImmutableArray.Create(instance),
            };
        var catalog = BattleFixtures.MinimalCatalog(
            cards: new[] { selfDmgCard, powerDef });

        var (after, events) = BattleEngine.PlayCard(state, 0, 0, 0, MakeRng(), catalog);

        // hero 死亡
        Assert.False(after.Allies[0].IsAlive);
        // power 由来の event なし (hero 死亡 caster 不在)
        Assert.DoesNotContain(events, e =>
            e.Note != null && e.Note.Contains("power:p_lethal"));
    }
}
