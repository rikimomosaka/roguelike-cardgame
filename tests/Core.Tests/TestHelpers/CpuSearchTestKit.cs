using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;

namespace RoguelikeCardGame.Core.Tests.TestHelpers;

/// <summary>
/// CPU の探索のテスト用の小さな戦闘を作る道具。ゲームのデータ（カードの数値）に頼らず、
/// 試したい判断だけが分かれるカードと敵を、その場で決めて使う。
/// </summary>
internal static class CpuSearchTestKit
{
    /// <summary>主人公（CPU が動かす）の参加者 ID。</summary>
    public const string Hero = BattleParticipantAccess.DefaultPrimaryParticipantId;

    public const string EnemyId = "search_enemy";

    public static CardDefinition Card(string id, int cost, CardType type, params CardEffect[] effects) =>
        new(id, id, null, CardRarity.Common, type,
            Cost: cost, UpgradedCost: null,
            Effects: effects, UpgradedEffects: null, Keywords: null);

    public static CardDefinition Card(
        string id, int cost, CardType type, string[] keywords, params CardEffect[] effects) =>
        new(id, id, null, CardRarity.Common, type,
            Cost: cost, UpgradedCost: null,
            Effects: effects, UpgradedEffects: null, Keywords: keywords);

    /// <summary>敵 1 体へのアタック（敵のカードで使うと、味方へのアタック）。</summary>
    public static CardEffect Hit(int amount, EffectScope scope = EffectScope.Single) =>
        new("attack", scope, EffectSide.Enemy, amount);

    public static CardEffect Block(int amount) => new("block", EffectScope.Self, null, amount);

    public static CardEffect Draw(int amount) => new("draw", EffectScope.Self, null, amount);

    public static CardEffect Buff(string status, int amount) =>
        new("buff", EffectScope.Self, null, amount, Name: status);

    /// <summary>カードと、カード制御の敵 1 種類（デッキ = enemyCards）を入れたカタログ。</summary>
    public static DataCatalog Catalog(
        IEnumerable<CardDefinition> cards,
        IEnumerable<CardDefinition>? enemyCards = null,
        int enemyAttack = 0,
        int enemyDefense = 0)
    {
        var enemyCardList = (enemyCards ?? System.Array.Empty<CardDefinition>()).ToArray();
        var enemy = new EnemyDefinition(
            EnemyId, "Search Enemy", "img", 30, new EnemyPool(1, EnemyTier.Weak),
            InitialMoveId: string.Empty,
            Moves: System.Array.Empty<MoveDefinition>(),
            Deck: enemyCardList.Length == 0
                ? new[] { new UnitDeckEntry("search_enemy_idle") }
                : enemyCardList.Select(card => new UnitDeckEntry(card.Id)).ToArray(),
            InitialEnergy: 0,
            EnergyPerTurn: 2,
            DrawPerTurn: 2,
            HandLimit: 5,
            AiProfileId: UnitAiProfileIds.LowCostCombo,
            Attack: enemyAttack,
            Defense: enemyDefense);
        var idle = Card("search_enemy_idle", 1, CardType.Skill, Block(0));
        return BattleFixtures.MinimalCatalog(
            cards: cards.Concat(enemyCardList).Append(idle),
            enemies: new[] { BattleFixtures.GoblinDef(), enemy });
    }

    /// <summary>1 体ぶんの敵の指定。Cards はこのターンに使う行動（予告になる）。</summary>
    public sealed record EnemySpec(int Hp, params string[] Cards)
    {
        /// <summary>1 ターンに使えるエナジー（指定しなければ、行動の枚数ぶん = 全部使う）。</summary>
        public int? Energy { get; init; }
    }

    /// <summary>
    /// 主人公 1 人（CPU が動かす）と敵の戦闘を作る。敵は本物の計画（行動の予約）を済ませた状態で返す。
    /// 山札は渡した順（先頭が一番上）。
    /// </summary>
    public static BattleState NewBattle(
        DataCatalog catalog,
        string[] hand,
        string[]? drawPile = null,
        string[]? discardPile = null,
        int energy = 3,
        int heroHp = 70,
        int heroMaxHp = 70,
        params EnemySpec[] enemies)
    {
        if (enemies.Length == 0)
            enemies = new[] { new EnemySpec(100) };

        // 引数 2 つの Hero(hp, slotIndex) と取り違えないように、枠の番号まで書く。
        var hero = BattleFixtures.Hero(heroHp, heroMaxHp, slotIndex: 0);
        var enemyActors = enemies
            .Select((spec, index) => BattleFixtures.Goblin(slotIndex: index, hp: spec.Hp) with
            {
                DefinitionId = EnemyId,
                CurrentMoveId = null,
            })
            .ToImmutableArray();

        var state = BattleFixtures.MinimalState(
            allies: ImmutableArray.Create(hero),
            enemies: enemyActors,
            energy: energy,
            hand: Cards("hand", hand),
            draw: Cards("draw", drawPile ?? System.Array.Empty<string>()),
            discard: Cards("discard", discardPile ?? System.Array.Empty<string>()));
        state = BattleParticipantAccess.InitializePrimary(
            state, controllerKind: BattleParticipantControllerKind.Cpu);

        var enemyParticipants = enemies
            .Select((spec, index) => EnemyParticipant(enemyActors[index], spec))
            .ToImmutableArray();
        state = state with { EnemyParticipants = enemyParticipants };

        return EnemyCardPlanner.StartTurnAndPlan(state, QuietRng(), catalog).Item1;
    }

    // ------------------------------------------------------------------
    // 本物のキャラクターとカードで確かめる時用
    // ------------------------------------------------------------------

    private static readonly System.Lazy<DataCatalog> Embedded = new(EmbeddedDataLoader.LoadCatalog);

    /// <summary>
    /// ゲームのデータ（本物のカード・キャラクター）に、テスト用の敵 1 種類と、その敵が使うカードを足したカタログ。
    /// 敵の予告だけはテストで決めたいので、敵は <see cref="Catalog"/> と同じ作り物を使う。
    /// </summary>
    public static DataCatalog GameCatalog(params CardDefinition[] enemyCards)
    {
        var real = Embedded.Value;
        var small = Catalog(System.Array.Empty<CardDefinition>(), enemyCards);
        var cards = real.Cards.Values.Concat(small.Cards.Values)
            .GroupBy(card => card.Id).ToDictionary(group => group.Key, group => group.First());
        var enemies = real.Enemies.Values.Append(small.Enemies[EnemyId])
            .GroupBy(enemy => enemy.Id).ToDictionary(group => group.Key, group => group.First());
        return new DataCatalog(
            cards, real.Relics, real.Potions, enemies, real.Encounters, real.RewardTables,
            real.Characters, real.Events, real.MerchantPrices, real.ActStartRelicPools, real.Units,
            real.UnknownConfig);
    }

    /// <summary>
    /// 本物のキャラクター 1 人（CPU が動かす。特性・戦技・奥義・攻撃力・守備力はデータどおり）と、テスト用の敵の戦闘を作る。
    /// 手札・山札・捨札・除外はカードの ID で決める（強化済みは ID の後ろに "+"）。
    /// </summary>
    public static BattleState NewCharacterBattle(
        DataCatalog catalog,
        string characterId,
        string[] hand,
        string[]? drawPile = null,
        string[]? discardPile = null,
        string[]? exhaustPile = null,
        int? energy = null,
        int gauge = 0,
        ActorPhase phase = ActorPhase.None,
        int? heroHp = null,
        params EnemySpec[] enemies)
    {
        var character = catalog.Characters[characterId];
        var state = NewBattle(
            catalog,
            hand: System.Array.Empty<string>(),
            energy: energy ?? character.EnergyPerTurn,
            heroHp: heroHp ?? character.MaxHp,
            heroMaxHp: character.MaxHp,
            enemies: enemies);

        var hero = state.Allies[0] with
        {
            OwnerPlayerSlot = 0,
            OwnerActorInstanceId = state.Allies[0].InstanceId,
            CharacterId = characterId,
            AttackPower = character.Attack,
            DefensePower = character.Defense,
            Phase = phase,
            TraitPassives = (character.Trait?.EffectivePassives ?? System.Array.Empty<CardEffect>())
                .ToImmutableArray(),
        };
        state = state with { Allies = state.Allies.SetItem(0, hero) };
        BattleParticipantAccess.TryGet(state, Hero, out var participant);
        return BattleParticipantAccess.Replace(state, participant with
        {
            CharacterId = characterId,
            EnergyPerTurn = character.EnergyPerTurn,
            DrawPerTurn = character.DrawPerTurn,
            ComboGauge = gauge,
            Hand = GameCards("hand", hand),
            DrawPile = GameCards("draw", drawPile ?? System.Array.Empty<string>()),
            DiscardPile = GameCards("discard", discardPile ?? System.Array.Empty<string>()),
            ExhaustPile = GameCards("exhaust", exhaustPile ?? System.Array.Empty<string>()),
        });
    }

    private static ImmutableArray<BattleCardInstance> GameCards(string prefix, string[] ids) =>
        ids.Select((id, index) => id.EndsWith('+')
                ? new BattleCardInstance($"{prefix}_{index}_{id[..^1]}", id[..^1], true, null)
                : new BattleCardInstance($"{prefix}_{index}_{id}", id, false, null))
            .ToImmutableArray();

    public static ImmutableArray<BattleCardInstance> Cards(string prefix, string[] ids) =>
        ids.Select((id, index) => new BattleCardInstance($"{prefix}_{index}_{id}", id, false, null))
            .ToImmutableArray();

    private static BattleParticipantState EnemyParticipant(CombatActor actor, EnemySpec spec)
    {
        int cardCount = System.Math.Max(1, spec.Cards.Length);
        return new BattleParticipantState(
            ParticipantId: EnemyCardPlanner.ParticipantIdPrefix + actor.InstanceId,
            ActorInstanceId: actor.InstanceId,
            ControllerKind: BattleParticipantControllerKind.Cpu,
            OwnerPlayerSlot: null,
            CharacterId: EnemyId,
            TargetAllyIndex: null,
            TargetEnemyIndex: null,
            Energy: 0,
            EnergyPerTurn: spec.Energy ?? cardCount,
            DrawPerTurn: cardCount,
            DrawPile: spec.Cards
                .Select((id, index) => new BattleCardInstance($"{actor.InstanceId}_card_{index}", id, false, null))
                .ToImmutableArray(),
            Hand: ImmutableArray<BattleCardInstance>.Empty,
            DiscardPile: ImmutableArray<BattleCardInstance>.Empty,
            ExhaustPile: ImmutableArray<BattleCardInstance>.Empty,
            SummonHeld: ImmutableArray<BattleCardInstance>.Empty,
            PowerCards: ImmutableArray<BattleCardInstance>.Empty,
            ComboCount: 0, MaxComboThisTurn: 0, ComboGauge: 0,
            LastPlayedOrigCost: null, NextCardComboFreePass: false,
            WildUsedInCurrentCombo: false,
            UsedCharacterSkillIdsThisTurn: ImmutableHashSet<string>.Empty,
            CharacterSkillUsesThisTurn: ImmutableDictionary<string, int>.Empty,
            CardUsesThisTurn: ImmutableDictionary<string, int>.Empty,
            CardUseLockedThisTurn: false,
            OwnedRelicIds: ImmutableArray<string>.Empty,
            Potions: ImmutableArray<string>.Empty,
            PotionUsesThisTurn: ImmutableDictionary<string, int>.Empty,
            PendingCardPlay: null,
            IsReady: true);
    }

    /// <summary>本番の乱数の代わり（いつも 0 を返す）。</summary>
    public static IRng QuietRng() => new FakeRng(new int[2000], new double[2000]);

    /// <summary>CPU に、READY になるまで計画させる（今の既定の上限 = 探索）。</summary>
    public static BattleCpuPlanningResult Plan(BattleState state, DataCatalog catalog, IRng? realRng = null) =>
        BattleCpuPlanningCoordinator.PlanUntilReady(state, realRng ?? QuietRng(), catalog);

    /// <summary>探索を使わない貪欲法だけで計画させる（比べる用）。</summary>
    public static BattleCpuPlanningResult PlanGreedy(BattleState state, DataCatalog catalog, IRng? realRng = null) =>
        BattleCpuPlanningCoordinator.PlanUntilReady(
            state, realRng ?? QuietRng(), catalog, CpuSearchLimits.GreedyOnly);

    /// <summary>使った物を順に並べる（カードは定義 ID、戦技・奥義は "skill:ID"）。</summary>
    public static string[] Played(BattleCpuPlanningResult result, string participantId = Hero) =>
        result.Actions
            .Where(action => action.ParticipantId == participantId)
            .Select(action => action.SkillId is null ? action.CardDefinitionId : "skill:" + action.SkillId)
            .ToArray();

    /// <summary>探索の計画を 1 回だけ作る（本番の乱数を渡す口は無い）。</summary>
    public static CpuTurnPlan PlanOnce(BattleState state, DataCatalog catalog, CpuSearchLimits? limits = null) =>
        CpuTurnSearch.PlanAlly(
            state, Hero, catalog,
            limits ?? CpuSearchLimits.Default with { MaxMillisecondsPerCall = 0, ThrowOnSearchError = true },
            nodeBudget: int.MaxValue);

    public static string[] StepIds(CpuTurnPlan plan) =>
        plan.Steps
            .Select(step => step.Kind == CpuPlannedStepKind.Skill ? "skill:" + step.SkillId : step.CardDefinitionId)
            .ToArray();
}
