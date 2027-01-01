using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// EnemyAttacking フェーズ実行。各生存敵の MoveDefinition.Effects を per-effect 即時発射し、
/// NextMoveId へ遷移する。親 spec §5-2-1 参照（敵 attack は per-effect 即時発射）。
/// </summary>
internal static class EnemyAttackingResolver
{
    internal static string? FirstLivingAllyId(BattleState state)
    {
        CombatActor? first = null;
        foreach (var ally in state.Allies)
            if (ally.IsAlive && (first == null || ally.SlotIndex < first.SlotIndex)) first = ally;
        return first?.InstanceId;
    }

    public static (BattleState, IReadOnlyList<BattleEvent>) Resolve(
        BattleState state, IRng rng, DataCatalog catalog)
    {
        var enemyIds = BattleEngine.ActorIdsBySlot(state.Enemies);
        return ResolveRemaining(state, enemyIds, rng, catalog);
    }

    // 効果と発生源は一組のまま扱う。非攻撃→攻撃の順に予約済みなら複製しない。
    private static ImmutableArray<PlannedCardEffect> OrderedEffects(CombatActor enemy, out bool hasAttack)
    {
        var planned = enemy.PlannedEffects;
        bool asleep = SleepRules.IsAsleep(enemy);
        bool reorder = false;
        hasAttack = false;
        foreach (var item in planned)
        {
            if (item.Effect.Action == "attack") hasAttack = true;
            else if (hasAttack) reorder = true;
        }
        if (!hasAttack || (!asleep && !reorder)) return planned;

        var result = ImmutableArray.CreateBuilder<PlannedCardEffect>(planned.Length);
        foreach (var item in planned)
            if (item.Effect.Action != "attack") result.Add(item);
        hasAttack = !asleep;
        if (hasAttack)
            foreach (var item in planned)
                if (item.Effect.Action == "attack") result.Add(item);
        return result.DrainToImmutable();
    }

    /// <summary>
    /// Resolves an explicit snapshot of enemy actors.  It is used after a
    /// Contingency choice so actors that already completed their action are
    /// never executed twice and actors created later do not join this phase.
    /// </summary>
    public static (BattleState, IReadOnlyList<BattleEvent>) ResolveRemaining(
        BattleState state,
        IReadOnlyList<string> enemyActorInstanceIds,
        IRng rng,
        DataCatalog catalog,
        bool firstEnemyBlockAlreadyReset = false,
        string? firstEnemySingleTargetActorInstanceId = null)
    {
        var events = new List<BattleEvent>();
        int order = 0;

        for (int enemyCursor = 0;
             enemyCursor < enemyActorInstanceIds.Count;
             enemyCursor++)
        {
            if (ResolutionShouldStop(state)) break;
            string enemyId = enemyActorInstanceIds[enemyCursor];
            var enemy = state.Enemies.FirstOrDefault(candidate =>
                string.Equals(
                    candidate.InstanceId,
                    enemyId,
                    System.StringComparison.Ordinal));
            if (enemy is null) continue;
            if (!enemy.IsAlive) continue;
            if (!catalog.TryGetEnemy(enemy.DefinitionId, out var def)) continue;
            // カード制御の敵は計画時に予約した戦場効果を実行する。後から使ったバフも
            // 攻撃より先に反映されるよう「非攻撃効果（使用順）→ 攻撃（使用順）」に並べる。
            // 旧 Move 敵は従来どおり Move の記載順。
            MoveDefinition? move = null;
            ImmutableArray<PlannedCardEffect> planned = default;
            bool hasAttack;
            if (def.IsCardControlled)
            {
                // 休眠中はアタックを行わない（予約した攻撃を捨てる、2026-12-05〜）。
                planned = OrderedEffects(enemy, out hasAttack);
            }
            else
            {
                move = def.Moves.FirstOrDefault(m => m.Id == enemy.CurrentMoveId);
                if (move is null) continue;
                hasAttack = move.Effects.Any(effect => effect.Action == "attack");
            }

            var currentEnemyState = enemy;

            // Enemy definitions do not have a target-selection policy yet. Choose the
            // lowest living ally slot once at action start and keep it for every Single
            // hit in this move. If that actor dies, later Single hits intentionally miss.
            var singleTargetId = enemyCursor == 0 && firstEnemyBlockAlreadyReset
                ? firstEnemySingleTargetActorInstanceId
                : FirstLivingAllyId(state);

            // Why: 敵 block は前ターンの move で積んだものを次の player turn の
            // PlayerAttacking で消費する。自分の次の move を実行する直前に
            // ここでリセットすることで、move を 2 回連続実行しても block が
            // 蓄積し続けない仕様。
            if (!(enemyCursor == 0 && firstEnemyBlockAlreadyReset))
            {
                int carryLimit = System.Math.Max(
                    0, currentEnemyState.GetStatus(BattleStatusIds.Fortify));
                // 持ち越す分は確定したブロックにする（位相の倍率をもう一度掛けない）。
                int carried = System.Math.Min(
                    currentEnemyState.EffectiveBlock(),
                    carryLimit);
                var resetBlock = currentEnemyState with
                {
                    Block = BlockPool.Settled(carried),
                };
                int idxR = -1;
                for (int i = 0; i < state.Enemies.Length; i++)
                    if (state.Enemies[i].InstanceId == currentEnemyState.InstanceId) { idxR = i; break; }
                if (idxR >= 0)
                {
                    state = state with { Enemies = state.Enemies.SetItem(idxR, resetBlock) };
                    currentEnemyState = resetBlock;
                }
            }

            // Every armed BeforeEnemyAttack Contingency fires once after the
            // enemy's expiring block is reset and before the first hit of this
            // Attack action (including Pursuit). A human choose effect yields
            // before any hit; the reset cursor is persisted for exact resume.
            if (hasAttack)
            {
                var contingency =
                    ContingencyResolutionEngine.ResolveBeforeEnemyAttack(
                        state, rng, catalog, order);
                state = contingency.State;
                foreach (var battleEvent in contingency.Events)
                    events.Add(battleEvent with { Order = order++ });
                if (contingency.PausedForChoice)
                {
                    state = state with
                    {
                        PendingTurnResolution = new PendingTurnResolution(
                            TurnResolutionContinuationStage.EnemyAttacking)
                        {
                            RemainingEnemyActorInstanceIds =
                                enemyActorInstanceIds
                                    .Skip(enemyCursor)
                                    .ToImmutableArray(),
                            FirstEnemyBlockAlreadyReset = true,
                            FirstEnemySingleTargetActorInstanceId =
                                singleTargetId,
                        },
                    };
                    return (state, events);
                }

                currentEnemyState = state.Enemies.FirstOrDefault(candidate =>
                    string.Equals(
                        candidate.InstanceId,
                        enemy.InstanceId,
                        System.StringComparison.Ordinal));
                if (currentEnemyState is null || !currentEnemyState.IsAlive)
                    continue;
            }

            int hitIndex = 0;
            if (currentEnemyState.GetStatus(BattleStatusIds.Pursuit) > 0
                && hasAttack)
            {
                state = ResolveEnemyPursuit(
                    state, currentEnemyState, rng, catalog, events,
                    ref order, ref hitIndex);
                if (ResolutionShouldStop(state)) break;
                currentEnemyState = state.Enemies.FirstOrDefault(
                    candidate => candidate.InstanceId == enemy.InstanceId)
                    ?? currentEnemyState;
                if (!currentEnemyState.IsAlive)
                    continue;
            }
            string? announcedCardInstanceId = null;
            HashSet<string>? announcedSkills = null;
            // 位相の使用時判定は、予約したカードごとに最初の効果を実行する前に 1 回だけ行う。
            var phaseJudgedCardKeys = new HashSet<string>(System.StringComparer.Ordinal);
            // 攪乱の失敗判定も予約したカードごとに 1 回（非攻撃と攻撃に分かれて並んでも同じ結果を使う）。
            var failedCardKeys = new HashSet<string>(System.StringComparer.Ordinal);
            bool moveFailed = false;
            if (move is not null && DisruptionRules.RollActionFailure(currentEnemyState, rng))
            {
                moveFailed = true;
                events.Add(new BattleEvent(
                    BattleEventKind.ActionFailed, Order: order++,
                    CasterInstanceId: currentEnemyState.InstanceId,
                    Amount: DisruptionRules.FailurePercent(
                        currentEnemyState.GetStatus(BattleStatusIds.Disruption))));
            }
            int effectCount = move?.Effects.Count ?? planned.Length;
            for (int effectIndex = 0; effectIndex < effectCount; effectIndex++)
            {
                if (ResolutionShouldStop(state)) break;
                if (moveFailed) break;
                var reservation = move == null ? planned[effectIndex] : null;
                var eff = reservation?.Effect ?? move!.Effects[effectIndex];
                var refreshedAtEffectStart = state.Enemies.FirstOrDefault(
                    e => e.InstanceId == currentEnemyState.InstanceId);
                if (refreshedAtEffectStart is null || !refreshedAtEffectStart.IsAlive) break;
                currentEnemyState = refreshedAtEffectStart;

                // 技は1回、カードは切り替わるたびに名前を告知する。
                if (reservation?.Source is { Kind: CombatSourceKind.CharacterSkill, DefinitionId: { } skillId } skillSource)
                {
                    // 技の支払いは計画済み。カードの位相判定や攪乱を行わず、最初の効果で一度だけ告知する。
                    if ((announcedSkills ??= new()).Add(skillId))
                    {
                        var skill = skillId == BattleEngine.TacticalSkillId ? def.TacticalSkill : def.UltimateSkill;
                        events.Add(new BattleEvent(BattleEventKind.UseCharacterSkill, order++, enemyId,
                            Amount: skill?.GaugeCost ?? 0, Note: skillId, Source: skillSource) { SkillName = skill?.Name });
                    }
                }
                else if (reservation is not null)
                {
                    var cardSource = reservation.Source;
                    string cardKey = cardSource.InstanceId ?? cardSource.DefinitionId ?? "";
                    bool isFirstJudgement = phaseJudgedCardKeys.Add(cardKey);
                    if (isFirstJudgement
                        && cardSource.DefinitionId is { } usedCardId
                        && catalog.TryGetCard(usedCardId, out var usedCard))
                    {
                        // 消える予定にするだけ。実際に消すのはこの敵の行動が終わってから。
                        state = PhaseRules.MarkExitOnUse(state, currentEnemyState.InstanceId, usedCard.CardType);
                        currentEnemyState = state.Enemies.First(e => e.InstanceId == currentEnemyState.InstanceId);
                    }
                    bool firstEffectOfCard = !string.Equals(
                        cardKey, announcedCardInstanceId, System.StringComparison.Ordinal);
                    bool alreadyFailed = failedCardKeys.Contains(cardKey);
                    if (alreadyFailed) continue;
                    if (firstEffectOfCard)
                    {
                        announcedCardInstanceId = cardKey;
                        events.Add(new BattleEvent(
                            BattleEventKind.EnemyCardAction, Order: order++,
                            CasterInstanceId: currentEnemyState.InstanceId,
                            CardId: cardSource.DefinitionId,
                            Source: cardSource));
                    }
                    if (isFirstJudgement && DisruptionRules.RollActionFailure(currentEnemyState, rng))
                    {
                        failedCardKeys.Add(cardKey);
                        events.Add(new BattleEvent(
                            BattleEventKind.ActionFailed, Order: order++,
                            CasterInstanceId: currentEnemyState.InstanceId,
                            CardId: cardSource.DefinitionId,
                            Amount: DisruptionRules.FailurePercent(
                                currentEnemyState.GetStatus(BattleStatusIds.Disruption)),
                            Source: cardSource));
                        continue;
                    }
                }
                // 能力値参照（攻撃力・守備力）は実行時点の有効値で確定する。
                eff = EffectApplier.ResolveActorStatAtExecution(eff, state, currentEnemyState);

                var effectiveScope = eff.Action == "attack"
                    ? AttackScopeRules.Resolve(currentEnemyState, eff.Scope)
                    : eff.Scope;
                var source = reservation is not null
                    ? reservation.Source with
                    {
                        Scope = effectiveScope.ToString().ToLowerInvariant(),
                    }
                    : new CombatSource(
                        CombatSourceKind.EnemyMove,
                        OwnerSlot: currentEnemyState.SlotIndex,
                        OwnerInstanceId: currentEnemyState.InstanceId,
                        ActorInstanceId: currentEnemyState.InstanceId,
                        DefinitionId: currentEnemyState.DefinitionId,
                        MoveId: move!.Id,
                        EffectIndex: effectIndex,
                        Scope: effectiveScope.ToString().ToLowerInvariant());

                if (eff.Action == "attack")
                {
                    // Enemy attacks resolve immediately instead of entering an
                    // AttackPool, but presentation still needs the acquisition
                    // beat. Emit exactly once before any AttackFire event.
                    events.Add(new BattleEvent(
                        BattleEventKind.GainAttack, Order: order++,
                        CasterInstanceId: currentEnemyState.InstanceId,
                        TargetInstanceId: currentEnemyState.InstanceId,
                        Amount: eff.Amount,
                        Note: ScopeNote(effectiveScope),
                        Source: source));

                    // Scopeごとに対象を決定し、InstanceIdベースで最新stateから再取得する。
                    // Randomはattack effectごとに再抽選し、Allだけが生存味方全員に着弾する。
                    // (スナップショット参照の IndexOf はフェーズ 10.2.B 以降のステータス tick で破綻する)
                    var targetIds = ResolveAttackTargetIds(
                        state, effectiveScope, singleTargetId, rng, currentEnemyState, eff.Amount);
                    bool hitResolved = false;
                    var damagedParticipantActorIds = new List<string>();
                    var fullBlockers =
                        new HashSet<string>(System.StringComparer.Ordinal);

                    foreach (var allyId in targetIds)
                    {
                        // 最新の state からこの ally を再フェッチ
                        int idx = -1;
                        for (int i = 0; i < state.Allies.Length; i++)
                        {
                            if (state.Allies[i].InstanceId == allyId) { idx = i; break; }
                        }
                        if (idx < 0) continue; // ally が削除された（10.2.A では起きないが防御的）
                        var currentAlly = state.Allies[idx];
                        if (!currentAlly.IsAlive) continue; // 前の effect で既に死亡

                        var context = HitContext.Attack(source, hitIndex);
                        var resolution = GuardianCombatRules.ApplyEnemyAttack(
                            state, currentEnemyState, allyId,
                            baseAmount: eff.Amount,
                            scopeNote: ScopeNote(effectiveScope), orderBase: order, catalog: catalog, rng: rng,
                            hitIndex: hitIndex,
                            context: context);
                        state = resolution.State;
                        var updated = resolution.UpdatedTarget;
                        var evs = resolution.Events;
                        events.AddRange(evs);
                        order += evs.Count;
                        state = GuardianCombatRules.AwardDefensiveStance(
                            state,
                            resolution.FullyBlockingActorInstanceId,
                            fullBlockers,
                            hitIndex,
                            events,
                            ref order);
                        state = ApplyEnemyAttackReactions(
                            state, currentEnemyState.InstanceId, currentAlly, context, evs,
                            events, ref order, rng, catalog);
                        hitResolved = true;
                        // 同じ All ヒットの全対象イベントを連続させるため、
                        // OnDamageReceived は対象ループ後に発火する。
                        bool dealt = evs.Any(e =>
                            e.Kind == BattleEventKind.DealDamage && e.ActualHpLoss > 0);
                        if (dealt && updated.IsAlive)
                            damagedParticipantActorIds.Add(updated.InstanceId);
                        if (ResolutionShouldStop(state)) break;
                    }

                    if (hitResolved)
                    {
                        state = FireHitTraits(state, fullBlockers, damagedParticipantActorIds,
                            catalog, rng, events, ref order);
                        hitIndex++;

                        // Fire after every target in this logical hit has landed.
                        // Each damaged participant owns an independent power zone.
                        foreach (string damagedActorId in damagedParticipantActorIds)
                        {
                            var (afterPower, evsPower) = PowerTriggerProcessor.FireOnDamageReceived(
                                state, damagedActorId, catalog, rng,
                                orderStart: order);
                            state = afterPower;
                            foreach (var ev in evsPower)
                                events.Add(ev with { Order = order++ });
                        }

                        if (ResolutionShouldStop(state)) break;

                        var refreshedEnemy = state.Enemies.FirstOrDefault(
                            e => e.InstanceId == currentEnemyState.InstanceId);
                        if (refreshedEnemy is null || !refreshedEnemy.IsAlive)
                        {
                            var (afterDeath, deathEvents) = RelicTriggerProcessor.FireOnEnemyDeath(
                                state, currentEnemyState.InstanceId, catalog, rng, orderStart: order);
                            state = afterDeath;
                            foreach (var deathEvent in deathEvents)
                                events.Add(deathEvent with { Order = order++ });

                            var (afterPowerDeath, powerDeathEvents) =
                                PowerTriggerProcessor.FireOnEnemyDeath(
                                    state, currentEnemyState.InstanceId,
                                    catalog, rng, orderStart: order);
                            state = afterPowerDeath;
                            foreach (var deathEvent in powerDeathEvents)
                                events.Add(deathEvent with { Order = order++ });
                            break;
                        }
                        currentEnemyState = refreshedEnemy;
                    }
                }
                else if (eff.Action == "block" && eff.Scope == EffectScope.Self)
                {
                    // 敵 move の block effect は scope=self を前提（10.2.A の制約）
                    var newEnemy = currentEnemyState with { Block = currentEnemyState.GainBlock(eff.Amount) };
                    int idx = -1;
                    for (int i = 0; i < state.Enemies.Length; i++)
                        if (state.Enemies[i].InstanceId == currentEnemyState.InstanceId) { idx = i; break; }
                    if (idx < 0) continue;
                    state = state with { Enemies = state.Enemies.SetItem(idx, newEnemy) };
                    events.Add(new BattleEvent(
                        BattleEventKind.GainBlock, Order: order,
                        CasterInstanceId: currentEnemyState.InstanceId,
                        TargetInstanceId: currentEnemyState.InstanceId,
                        Amount: eff.Amount,
                        Source: source));
                    order += 1;
                    currentEnemyState = newEnemy;
                }
                else
                {
                    // buff / debuff / heal / draw / discard / etc. は EffectApplier に委譲。
                    // EffectApplier.ResolveTargets は caster 視点で side を解釈するので、
                    // 敵 move の "side: enemy" は state.Allies に正しく着弾する。
                    // 単体の弱体などは、この行動のアタックと同じ味方に付ける（プレイヤーが選んでいる味方ではない）。
                    int? playerAllySelection = state.TargetAllyIndex;
                    var (afterApply, applyEvents) = EffectApplier.Apply(
                        CardTargetRules.AimEnemyAction(state, singleTargetId),
                        currentEnemyState, eff, rng, catalog, source);
                    state = afterApply with { TargetAllyIndex = playerAllySelection };
                    foreach (var ev in applyEvents)
                        events.Add(ev with
                        {
                            Order = order++,
                            Source = ev.Source ?? source,
                        });
                    var refreshed = state.Enemies.FirstOrDefault(
                        e => e.InstanceId == currentEnemyState.InstanceId);
                    if (refreshed is null) break;
                    currentEnemyState = refreshed;
                }
            }

            if (ResolutionShouldStop(state)) break;

            // 位相: この敵が使ったカードの判定で消える予定の位相を、行動が終わったここで消す。
            {
                var phaseEvents = new List<BattleEvent>();
                state = PhaseRules.ResolvePendingExit(state, currentEnemyState.InstanceId, ref order, phaseEvents);
                events.AddRange(phaseEvents);
            }

            // NextMoveId へ遷移（InstanceId ベースで検索して IndexOf を回避）
            int enemyIdx = -1;
            for (int i = 0; i < state.Enemies.Length; i++)
                if (state.Enemies[i].InstanceId == currentEnemyState.InstanceId) { enemyIdx = i; break; }
            if (enemyIdx >= 0)
            {
                // カード制御の敵は予約を消化済みとして空にする（次ターン開始時に再計画）。
                var transitioned = move is not null
                    ? state.Enemies[enemyIdx] with { CurrentMoveId = move.NextMoveId }
                    : state.Enemies[enemyIdx] with
                    {
                        PlannedEffects = ImmutableArray<PlannedCardEffect>.Empty,
                    };
                state = state with { Enemies = state.Enemies.SetItem(enemyIdx, transitioned) };
            }
        }

        // 10.2.D: 死亡 summon のクリーンアップ
        state = SummonCleanup.Apply(state, events, ref order);

        return (state, events);
    }

    // 完全防御と実HP減少の特性は、全体攻撃の全対象への支払い後に発動する。
    private static BattleState FireHitTraits(
        BattleState state, HashSet<string> fullBlockers, List<string> damaged,
        DataCatalog catalog, IRng rng, List<BattleEvent> events, ref int order)
    {
        foreach (var id in fullBlockers)
            state = CharacterTraitRuntime.FireForActor(state, id, CharacterTraitTrigger.OnFullBlock,
                catalog, rng, events, ref order);
        foreach (var id in damaged)
            state = CharacterTraitRuntime.FireForActor(state, id, CharacterTraitTrigger.OnEnemyAttackHpLoss,
                catalog, rng, events, ref order);
        return state;
    }

    private static BattleState ResolveEnemyPursuit(
        BattleState state,
        CombatActor attacker,
        IRng rng,
        DataCatalog catalog,
        List<BattleEvent> events,
        ref int order,
        ref int hitIndex)
    {
        int amount = attacker.GetStatus(BattleStatusIds.Pursuit);
        if (amount <= 0) return state;

        var consumed = BattleStatusRules.Decrement(attacker, BattleStatusIds.Pursuit);
        state = ReplaceActor(state, attacker.InstanceId, consumed);
        var effectiveScope = AttackScopeRules.Resolve(consumed, EffectScope.All);
        var source = new CombatSource(
            CombatSourceKind.Status,
            OwnerSlot: consumed.SlotIndex,
            OwnerInstanceId: consumed.InstanceId,
            ActorInstanceId: consumed.InstanceId,
            DefinitionId: BattleStatusIds.Pursuit,
            Scope: effectiveScope.ToString().ToLowerInvariant());

        events.Add(new BattleEvent(
            BattleEventKind.GainAttack, Order: order++,
            CasterInstanceId: consumed.InstanceId,
            TargetInstanceId: consumed.InstanceId,
            Amount: amount,
            Note: ScopeNote(effectiveScope),
            Source: source));

        var targetIds = ResolveAttackTargetIds(
            state, effectiveScope, singleTargetId: null, rng, consumed, amount);
        var fullBlockers =
            new HashSet<string>(System.StringComparer.Ordinal);
        var damaged = new List<string>();
        foreach (string targetId in targetIds)
        {
            if (ResolutionShouldStop(state)) break;
            var currentAttacker = FindActor(state, attacker.InstanceId);
            var target = FindActor(state, targetId);
            if (currentAttacker is null || !currentAttacker.IsAlive
                || target is null || !target.IsAlive)
                continue;

            var context = HitContext.Attack(source, hitIndex);
            var resolution = GuardianCombatRules.ApplyEnemyAttack(
                state, currentAttacker, targetId, amount,
                ScopeNote(effectiveScope), order, catalog, rng, hitIndex, context);
            state = resolution.State;
            var hitEvents = resolution.Events;
            events.AddRange(hitEvents);
            order += hitEvents.Count;
            if (resolution.UpdatedTarget.IsAlive && hitEvents.Any(e =>
                e.Kind == BattleEventKind.DealDamage && e.ActualHpLoss > 0))
                damaged.Add(resolution.UpdatedTarget.InstanceId);
            state = GuardianCombatRules.AwardDefensiveStance(
                state,
                resolution.FullyBlockingActorInstanceId,
                fullBlockers,
                hitIndex,
                events,
                ref order);
            state = ApplyEnemyAttackReactions(
                state, attacker.InstanceId, target, context, hitEvents,
                events, ref order, rng, catalog);
            if (ResolutionShouldStop(state)) break;
        }
        state = FireHitTraits(state, fullBlockers, damaged, catalog, rng, events, ref order);
        hitIndex++;

        if (amount == 1)
        {
            events.Add(new BattleEvent(
                BattleEventKind.RemoveStatus, Order: order++,
                TargetInstanceId: attacker.InstanceId,
                Note: BattleStatusIds.Pursuit,
                Source: attacker.GetStatusSource(BattleStatusIds.Pursuit)));
        }
        return state;
    }

    private static IReadOnlyList<string> ResolveAttackTargetIds(
        BattleState state, EffectScope scope, string? singleTargetId, IRng rng,
        CombatActor attacker, int amount)
    {
        if (scope == EffectScope.Single)
        {
            return singleTargetId is null
                ? System.Array.Empty<string>()
                : new[] { singleTargetId };
        }

        var livingIds = state.Allies
            .Where(a => a.IsAlive)
            .OrderBy(a => a.SlotIndex)
            .Select(a => a.InstanceId)
            .ToList();

        if (scope == EffectScope.Random)
        {
            if (livingIds.Count == 0) return System.Array.Empty<string>();
            if (rng is AttackPreview preview)
            {
                preview.RandomAttack(state, attacker, amount);
                return [];
            }
            return new[] { livingIds[rng.NextInt(0, livingIds.Count)] };
        }

        return scope == EffectScope.All
            ? livingIds
            : System.Array.Empty<string>();
    }

    private static string ScopeNote(EffectScope scope) => scope switch
    {
        EffectScope.Single => "single",
        EffectScope.Random => "random",
        EffectScope.All => "all",
        _ => "attack",
    };

    private static BattleState ApplyEnemyAttackReactions(
        BattleState state,
        string attackerId,
        CombatActor targetAtImpact,
        HitContext context,
        IReadOnlyList<BattleEvent> damageEvents,
        List<BattleEvent> events,
        ref int order, IRng rng, DataCatalog catalog)
    {
        state = EffectApplier.AfterRevive(state, damageEvents, events, ref order, rng, catalog);
        foreach (var death in damageEvents.Where(e => e.Kind == BattleEventKind.ActorDeath))
            if (death.TargetInstanceId != null) state = DeathRules.Notify(state, death.TargetInstanceId, events, ref order, rng, catalog);
        var damageEvent = damageEvents.LastOrDefault(e => e.Kind == BattleEventKind.DealDamage);
        if (damageEvent is null) return state;
        int actualHpLoss = damageEvent.ActualHpLoss ?? 0;
        var attacker = FindActor(state, attackerId);
        bool hitLanded = damageEvents.Any(
            e => e.Kind == BattleEventKind.AttackFire && e.HitLanded == true);

        int lifesteal = attacker?.GetStatus("lifesteal") ?? 0;
        if (actualHpLoss > 0 && lifesteal > 0 && attacker is not null && attacker.IsAlive)
        {
            int requested = actualHpLoss * lifesteal / 100;
            int healed = System.Math.Min(System.Math.Max(0, requested), attacker.MaxHp - attacker.CurrentHp);
            if (healed > 0)
            {
                state = ReplaceActor(state, attackerId, attacker with { CurrentHp = attacker.CurrentHp + healed });
                events.Add(new BattleEvent(
                    BattleEventKind.Heal, Order: order++,
                    CasterInstanceId: attackerId, TargetInstanceId: attackerId,
                    Amount: healed, Note: "lifesteal", HitIndex: damageEvent.HitIndex,
                    DamageType: DamageType.Attack, Source: damageEvent.Source,
                    CauseChain: damageEvent.CauseChain));
                state = EffectApplier.OnHealed(state, attackerId, events, ref order, rng, catalog);
            }
        }

        int reflect = targetAtImpact.GetStatus(BattleStatusIds.Reflect);
        attacker = FindActor(state, attackerId);
        if (hitLanded && reflect > 0 && attacker is { IsAlive: true })
        {
            var (updated, reflectedEvents, _) = DealDamageHelper.ApplyReflection(
                targetAtImpact, attacker, reflect, context, order);
            state = ReplaceActor(state, attackerId, updated);
            events.AddRange(reflectedEvents);
            order += reflectedEvents.Count;
            state = EffectApplier.AfterRevive(state, reflectedEvents, events, ref order, rng, catalog);
            if (!updated.IsAlive) state = DeathRules.Notify(state, attackerId, events, ref order, rng, catalog);
        }
        return state;
    }

    private static CombatActor? FindActor(BattleState state, string instanceId)
    {
        foreach (var actor in state.Allies)
            if (actor.InstanceId == instanceId) return actor;
        foreach (var actor in state.Enemies)
            if (actor.InstanceId == instanceId) return actor;
        return null;
    }

    private static bool ResolutionShouldStop(BattleState state) =>
        BattleOutcomeResolver.Evaluate(state)
            == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Defeat;

    private static BattleState ReplaceActor(BattleState state, string instanceId, CombatActor actor)
    {
        for (int i = 0; i < state.Allies.Length; i++)
            if (state.Allies[i].InstanceId == instanceId)
                return state with { Allies = state.Allies.SetItem(i, actor) };
        for (int i = 0; i < state.Enemies.Length; i++)
            if (state.Enemies[i].InstanceId == instanceId)
                return state with { Enemies = state.Enemies.SetItem(i, actor) };
        return state;
    }
}
