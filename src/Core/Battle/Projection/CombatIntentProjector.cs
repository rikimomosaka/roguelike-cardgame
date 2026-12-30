using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Battle.Projection;

/// <summary>
/// Pure projection of combat intent from an immutable battle snapshot.
/// This is game logic and deliberately lives in Core rather than a transport layer.
/// </summary>
public sealed record StatusForecast(string TargetId, string Status, int Count, int AttackPercent, int Block);

public static class CombatIntentProjector
{
    public static IReadOnlyList<StatusForecast> StatusForecasts(BattleState state, CombatActor actor)
    {
        var result = new List<StatusForecast>();
        if (actor.Side != ActorSide.Enemy || actor.PlannedEffects.IsDefaultOrEmpty) return result;
        foreach (var viewer in state.Allies.Where(a => a.IsAlive))
        {
            var target = IntentTarget.AtEnemyTurn(state, actor, viewer)!;
            foreach (var plan in actor.PlannedEffects)
            {
                var after = IntentTarget.AfterEffect(state, actor, target, plan.Effect);
                if (after.GetStatus("marked") > target.GetStatus("marked"))
                    result.Add(new(viewer.InstanceId, "marked", after.GetStatus("marked"),
                        100 + 50 * after.GetStatus("marked"), after.EffectiveBlock()));
                if (after.GetStatus("crack") > target.GetStatus("crack"))
                    result.Add(new(viewer.InstanceId, "crack", after.GetStatus("crack"),
                        100 + 50 * after.GetStatus("marked"), after.EffectiveBlock()));
                target = after;
            }
        }
        return result;
    }

    public static CombatIntentProjection? Project(
        BattleState state,
        CombatActor actor,
        DataCatalog catalog,
        CombatActor? viewer = null) => Project(state, actor, catalog, viewer, out _);

    internal static CombatIntentProjection? Project(
        BattleState state, CombatActor actor, DataCatalog catalog, CombatActor? viewer,
        out int? attackBaseTotal)
    {
        attackBaseTotal = null;
        var target = actor.Side == ActorSide.Ally
            ? IntentTarget.SelectedEnemy(state, actor)
            : IntentTarget.AtEnemyTurn(state, actor, viewer);
        var afterimage = AfterimageIntentProjector.Project(state, actor);
        if (UsesQueuedCardAttacks(actor, catalog))
            return Merge(
                ProjectQueuedCardAttacks(actor, target),
                afterimage);

        var move = AnnouncedMove(state, actor, catalog);
        return move is null
            ? afterimage
            : Merge(ProjectMove(state, actor, move, target, out attackBaseTotal), afterimage);
    }

    // 戦闘判断の補正前合計も、予告と同じ順序・能力値参照を使う。
    private static MoveDefinition? AnnouncedMove(BattleState state, CombatActor actor, DataCatalog catalog)
    {
        // カード制御の敵: 予約済み戦場効果を実行順（非攻撃 → 攻撃）で予告する。
        // ブロック・バフ・デバフは予定として表示するだけで、まだ適用されていない。
        if (actor.Side == ActorSide.Enemy && !actor.PlannedEffects.IsDefaultOrEmpty)
        {
            var ordered = actor.PlannedEffects
                .Where(planned => planned.Effect.Action != "attack")
                .Concat(actor.PlannedEffects
                    .Where(planned => planned.Effect.Action == "attack"))
                .Select(planned => EffectApplier.ResolveActorStatAtExecution(
                    planned.Effect, state, actor))
                .ToArray();
            return new MoveDefinition(
                "planned", MoveKind.Unknown, ordered, NextMoveId: "planned");
        }

        return actor.CurrentMoveId is null ? null : FindCurrentMove(actor, catalog);
    }

    private static CombatIntentProjection? Merge(
        CombatIntentProjection? first,
        CombatIntentProjection? second)
    {
        if (first is null) return second;
        if (second is null) return first;

        return new CombatIntentProjection(
            AttackSingle: AddNullable(first.AttackSingle, second.AttackSingle),
            AttackRandom: AddNullable(first.AttackRandom, second.AttackRandom),
            AttackAll: AddNullable(first.AttackAll, second.AttackAll),
            AttackHits: AddNullable(first.AttackHits, second.AttackHits),
            AttackSingleHits: AddNullable(
                first.AttackSingleHits, second.AttackSingleHits),
            AttackRandomHits: AddNullable(
                first.AttackRandomHits, second.AttackRandomHits),
            AttackAllHits: AddNullable(
                first.AttackAllHits, second.AttackAllHits),
            Block: AddNullable(first.Block, second.Block),
            HasBuff: first.HasBuff || second.HasBuff,
            HasDebuff: first.HasDebuff || second.HasDebuff,
            HasHeal: first.HasHeal || second.HasHeal);
    }

    private static int? AddNullable(int? left, int? right) =>
        left is null
            ? right
            : right is null
                ? left
                : unchecked(left.Value + right.Value);

    private static bool UsesQueuedCardAttacks(
        CombatActor actor,
        DataCatalog catalog)
    {
        if (actor.DefinitionId == "hero")
            return true;

        return actor.Side == ActorSide.Ally
            && catalog.TryGetUnit(actor.DefinitionId, out var unit)
            && unit.IsCardControlled;
    }

    private static CombatIntentProjection? ProjectQueuedCardAttacks(
        CombatActor actor, CombatActor? target)
    {
        int Display(AttackPool pool)
        {
            int sum = 0;
            foreach (var hit in pool.Hits)
                sum = unchecked(sum + DealDamageHelper.UnblockedPower(actor, target, hit.Amount));
            return sum;
        }

        int single = Display(actor.AttackSingle);
        int random = Display(actor.AttackRandom);
        int all = Display(actor.AttackAll);
        int singleHits = actor.AttackSingle.AddCount;
        int randomHits = actor.AttackRandom.AddCount;
        int allHits = actor.AttackAll.AddCount;
        int hits = singleHits + randomHits + allHits;

        if (hits == 0)
            return null;

        int pursuit = actor.GetStatus("pursuit");
        if (pursuit > 0)
        {
            all = unchecked(all + DealDamageHelper.UnblockedPower(actor, target, pursuit));
            allHits++;
            hits++;
        }

        if (actor.GetStatus("omnistrike") > 0)
        {
            return new CombatIntentProjection(
                AttackSingle: null,
                AttackRandom: null,
                AttackAll: unchecked(single + random + all),
                AttackHits: hits,
                AttackSingleHits: null,
                AttackRandomHits: null,
                AttackAllHits: hits,
                Block: null,
                HasBuff: false,
                HasDebuff: false,
                HasHeal: false);
        }

        if (actor.GetStatus(BattleStatusIds.Disruption) > 0)
        {
            return new CombatIntentProjection(
                AttackSingle: null,
                AttackRandom: unchecked(single + random + all),
                AttackAll: null,
                AttackHits: hits,
                AttackSingleHits: null,
                AttackRandomHits: hits,
                AttackAllHits: null,
                Block: null,
                HasBuff: false,
                HasDebuff: false,
                HasHeal: false);
        }

        return new CombatIntentProjection(
            AttackSingle: singleHits > 0 ? single : null,
            AttackRandom: randomHits > 0 ? random : null,
            AttackAll: allHits > 0 ? all : null,
            AttackHits: hits,
            AttackSingleHits: singleHits > 0 ? singleHits : null,
            AttackRandomHits: randomHits > 0 ? randomHits : null,
            AttackAllHits: allHits > 0 ? allHits : null,
            Block: null,
            HasBuff: false,
            HasDebuff: false,
            HasHeal: false);
    }

    private static MoveDefinition? FindCurrentMove(
        CombatActor actor,
        DataCatalog catalog)
    {
        IReadOnlyList<MoveDefinition>? moves = null;
        if (actor.Side == ActorSide.Enemy
            && catalog.TryGetEnemy(actor.DefinitionId, out var enemy))
        {
            moves = enemy.Moves;
        }
        else if (actor.Side == ActorSide.Ally
            && catalog.TryGetUnit(actor.DefinitionId, out var unit))
        {
            moves = unit.Moves;
        }

        return moves?.FirstOrDefault(move => move.Id == actor.CurrentMoveId);
    }

    private static CombatIntentProjection? ProjectMove(
        BattleState state,
        CombatActor actor,
        MoveDefinition move,
        CombatActor? target,
        out int? attackBaseTotal)
    {
        attackBaseTotal = null;
        int attackSingle = 0;
        int attackRandom = 0;
        int attackAll = 0;
        int singleHits = 0;
        int randomHits = 0;
        int allHits = 0;
        int block = 0;
        bool hasBuff = false;
        bool hasDebuff = false;
        bool hasHeal = false;

        int pursuit = actor.GetStatus("pursuit");
        if (pursuit > 0 && move.Effects.Any(effect => effect.Action == "attack"))
        {
            attackBaseTotal = pursuit;
            int adjustedPursuit = DealDamageHelper.UnblockedPower(actor, target, pursuit);
            switch (AttackScopeRules.Resolve(actor, EffectScope.All))
            {
                case EffectScope.Random:
                    attackRandom = adjustedPursuit;
                    randomHits = 1;
                    break;
                default:
                    attackAll = adjustedPursuit;
                    allHits = 1;
                    break;
            }
        }

        // Effects resolve in declaration order. A deterministic self status change
        // therefore changes the preview of only the attacks that follow it.
        foreach (var effect in move.Effects)
        {
            switch (effect.Action)
            {
                case "attack":
                    attackBaseTotal = (attackBaseTotal ?? 0) + effect.Amount;
                    int adjusted = DealDamageHelper.UnblockedPower(actor, target, effect.Amount);
                    switch (AttackScopeRules.Resolve(actor, effect.Scope))
                    {
                        case EffectScope.Single:
                            attackSingle = unchecked(attackSingle + adjusted);
                            singleHits++;
                            break;
                        case EffectScope.Random:
                            attackRandom = unchecked(attackRandom + adjusted);
                            randomHits++;
                            break;
                        case EffectScope.All:
                            attackAll = unchecked(attackAll + adjusted);
                            allHits++;
                            break;
                    }
                    break;

                case "block":
                    block = unchecked(block + effect.Amount);
                    break;

                case "dispelBuff":
                    hasDebuff = true;
                    target = IntentTarget.AfterEffect(state, actor, target, effect);
                    break;

                case "buff":
                case "debuff":
                    hasBuff |= effect.Action == "buff";
                    hasDebuff |= effect.Action == "debuff";
                    if (DefinitelyTargetsActor(state, actor, effect))
                        actor = IntentTarget.WithStatuses(actor, effect);
                    target = IntentTarget.AfterEffect(state, actor, target, effect);
                    break;

                case "heal":
                    hasHeal = true;
                    break;

                case "addCard":
                    // 相手のデッキへカードを混ぜる行動は、妨害（デバフ）として予告する。
                    if (EnemyCardPlanner.IsAddCardToOpponent(effect)) hasDebuff = true;
                    break;
            }
        }

        int totalHits = singleHits + randomHits + allHits;
        if (totalHits == 0 && block == 0 && !hasBuff && !hasDebuff && !hasHeal)
            return null;

        return new CombatIntentProjection(
            AttackSingle: singleHits > 0 ? attackSingle : null,
            AttackRandom: randomHits > 0 ? attackRandom : null,
            AttackAll: allHits > 0 ? attackAll : null,
            AttackHits: totalHits > 0 ? totalHits : null,
            AttackSingleHits: singleHits > 0 ? singleHits : null,
            AttackRandomHits: randomHits > 0 ? randomHits : null,
            AttackAllHits: allHits > 0 ? allHits : null,
            Block: block > 0 ? block : null,
            HasBuff: hasBuff,
            HasDebuff: hasDebuff,
            HasHeal: hasHeal);
    }

    /// <summary>
    /// Random status effects are included only when the actor is the sole possible
    /// target. This keeps the projection deterministic and does not consume RNG.
    /// </summary>
    private static bool DefinitelyTargetsActor(
        BattleState state,
        CombatActor actor,
        CardEffect effect)
    {
        if (effect.Scope == EffectScope.Self)
            return true;
        if (effect.Side != EffectSide.Ally)
            return false;

        var ownSide = actor.Side == ActorSide.Ally ? state.Allies : state.Enemies;
        return effect.Scope switch
        {
            EffectScope.All => actor.IsAlive,
            EffectScope.Random => ownSide.Count(candidate => candidate.IsAlive) == 1
                && actor.IsAlive,
            EffectScope.Single => SelectedOwnSideActor(state, actor.Side)?.InstanceId
                == actor.InstanceId,
            _ => false,
        };
    }

    private static CombatActor? SelectedOwnSideActor(
        BattleState state,
        ActorSide side)
    {
        if (side == ActorSide.Ally)
        {
            return state.TargetAllyIndex is { } index
                && index >= 0
                && index < state.Allies.Length
                    ? state.Allies[index]
                    : null;
        }

        return state.TargetEnemyIndex is { } enemyIndex
            && enemyIndex >= 0
            && enemyIndex < state.Enemies.Length
                ? state.Enemies[enemyIndex]
                : null;
    }
}
