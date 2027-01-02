using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using System.Text;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// Discovers card-controlled allied actors and runs their deterministic
/// planning commands. This class does not resolve queued combat; it only uses
/// the same card commands as a human participant and marks a CPU ready when it
/// has no further legal action (or a safety guard stops it).
///
/// 何を使うかは、ターン内探索（<see cref="CpuTurnSearch"/>。2026-12-13〜）で決める: ターンの残りの使い方を先読みして計画を作り、
/// 1 手使うごとに結果を確かめ、引いた・読みと違った・位相が変わった等の時は計画し直す（逐次再計画）。
/// 探索の上限（<see cref="CpuSearchLimits"/>）を超えた時だけ、今までの貪欲法（<see cref="CpuCardPlayPolicy"/>）で残りを決める。
/// </summary>
public static class BattleCpuPlanningCoordinator
{
    public const int MaxPlaysPerActor = 30;
    public const int MaxTotalPlays = 100;

    /// <summary>
    /// Creates missing participant state for every living card-controlled ally.
    /// Existing participants are never reset. Deck expansion, shuffle and
    /// initial draw are deterministic for the supplied RNG stream.
    /// </summary>
    public static BattleState EnsureParticipants(
        BattleState state,
        IRng rng,
        DataCatalog catalog)
        => EnsureParticipantsCore(state, rng, catalog, out _);

    /// <summary>
    /// Plans every unready CPU participant in stable actor-slot order. A CPU
    /// summoned by a played card is discovered after that card completes and is
    /// planned immediately before its summoner continues.
    /// </summary>
    public static BattleCpuPlanningResult PlanUntilReady(
        BattleState state,
        IRng rng,
        DataCatalog catalog)
        => PlanUntilReady(state, rng, catalog, new CpuPlanningSession(CpuSearchLimits.Current));

    /// <param name="limits">探索の上限（テストが小さい上限で貪欲法への切り替えを確かめる時に渡す）。</param>
    internal static BattleCpuPlanningResult PlanUntilReady(
        BattleState state,
        IRng rng,
        DataCatalog catalog,
        CpuSearchLimits limits)
        => PlanUntilReady(state, rng, catalog, new CpuPlanningSession(limits));

    internal static BattleCpuPlanningResult PlanUntilReady(
        BattleState state,
        IRng rng,
        DataCatalog catalog,
        CpuPlanningSession session)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentNullException.ThrowIfNull(rng);
        ArgumentNullException.ThrowIfNull(catalog);
        ArgumentNullException.ThrowIfNull(session);

        var initialized = ImmutableArray.CreateBuilder<string>();
        var actions = ImmutableArray.CreateBuilder<CpuCommittedAction>();
        var stops = ImmutableArray.CreateBuilder<CpuPlanningStop>();
        var playsByParticipant = BattleParticipantAccess.EffectiveParticipants(state)
            .Where(participant =>
                participant.ControllerKind == BattleParticipantControllerKind.Cpu)
            .ToDictionary(
                participant => participant.ParticipantId,
                participant => Math.Max(0, participant.CpuCardPlaysThisTurn),
                StringComparer.Ordinal);
        var fingerprintsByParticipant = new Dictionary<string, HashSet<string>>(
            StringComparer.Ordinal);
        long nextPlanningOrdinal = 0;
        int legacyParticipantTotal = playsByParticipant.Values.Aggregate(
            0,
            (total, count) =>
                total >= MaxTotalPlays - Math.Min(count, MaxTotalPlays)
                    ? MaxTotalPlays
                    : total + Math.Min(count, MaxTotalPlays));
        int totalPlays = Math.Max(
            Math.Clamp(state.CpuTotalCardPlaysThisTurn, 0, MaxTotalPlays),
            legacyParticipantTotal);

        var current = EnsureParticipantsCore(state, rng, catalog, out var initialIds);
        var stateBeforePlanning = current;
        initialized.AddRange(initialIds);

        // Snapshot the initial participant order. Newly created participants
        // are handled recursively immediately after their creating card.
        var initialCpuIds = BattleParticipantAccess.EffectiveParticipants(current)
            .Where(IsUnreadyCpu)
            // 召喚（スロット順）→ CPU が動かす主人公（スロット順）。
            .OrderBy(participant => IsHeroParticipant(current, participant) ? 1 : 0)
            .ThenBy(participant => GetActorSlot(current, participant))
            .Select(participant => participant.ParticipantId)
            .ToArray();

        foreach (var participantId in initialCpuIds)
        {
            current = PlanParticipant(
                current,
                participantId,
                rng,
                catalog,
                session,
                initialized,
                actions,
                stops,
                playsByParticipant,
                fingerprintsByParticipant,
                ref totalPlays,
                ref nextPlanningOrdinal);

            if (totalPlays >= MaxTotalPlays)
                break;
        }

        // 召喚は人数に含めない。途中で合流した召喚も含め、最後に温存を選んだ時点と
        // 全員が決め終えた時点を比べる。見直し中の行動では候補を増やさない。
        if (stops.Count > 1 && totalPlays < MaxTotalPlays && session.Limits.SearchEnabled
            && current.Allies.Count(IsHeroActor) >= 2)
        {
            var candidates = stops.GroupBy(s => s.ParticipantId)
                .Select(group => group.Last())
                .Where(s => s.Reason == CpuPlanningStopReason.PlanComplete
                    && CpuStateFingerprint.Compute(s.StateAfter!, s.ParticipantId)
                        != CpuStateFingerprint.Compute(current, s.ParticipantId))
                .OrderBy(s => s.PlanningOrdinal)
                .ToArray();
            foreach (var stop in candidates)
            {
                if (totalPlays >= MaxTotalPlays || session.TimeUp) break;
                var id = stop.ParticipantId;
                // 先の見直しで新しい合法手が増え、既に即時再開した人は二重に扱わない。
                if (stops.Last(s => s.ParticipantId == id).PlanningOrdinal != stop.PlanningOrdinal
                    || !CanContinuePlanning(current, id)
                    || !BattleParticipantAccess.TryGet(current, id, out var owner)
                    || owner.CpuReviewedThisTurn || !owner.IsReady
                    || !SearchAvailable(session, owner.CpuSearchNodesThisTurn, current)
                    || GetLegalActionKeys(current, id, catalog).Count == 0)
                    continue;

                current = PlanParticipant(current, id, rng, catalog, session, initialized, actions,
                    stops, playsByParticipant, fingerprintsByParticipant, ref totalPlays,
                    ref nextPlanningOrdinal, review: true);
            }
        }

        // If the global cap interrupted the stable-order loop, every remaining
        // CPU must still become ready so Ready synchronization cannot deadlock.
        if (totalPlays >= MaxTotalPlays)
        {
            foreach (var participant in BattleParticipantAccess.InActorSlotOrder(current)
                         .Where(IsUnreadyCpu))
            {
                current = CommitStop(
                    current,
                    participant.ParticipantId,
                    CpuPlanningStopReason.TotalPlayCap,
                    playsByParticipant.GetValueOrDefault(participant.ParticipantId),
                    stops,
                    catalog,
                    ref nextPlanningOrdinal);
            }
        }

        return new BattleCpuPlanningResult(
            current,
            actions.ToImmutable(),
            stops.ToImmutable(),
            initialized.ToImmutable())
        {
            StateBeforePlanning = stateBeforePlanning,
            ReopenedParticipantIds = actions
                .SelectMany(action => action.ReopenedParticipantIds)
                .Distinct(StringComparer.Ordinal)
                .ToImmutableArray(),
        };
    }

    /// <summary>
    /// Rechecks CPUs that had already declared Ready after another participant
    /// changed battle state.  Only a CPU with a newly legal card is reopened;
    /// previously committed actions remain untouched and the CPU immediately
    /// appends any newly possible actions before becoming Ready again.
    /// </summary>
    public static BattleCpuPlanningResult PlanAfterExternalStateChange(
        BattleState state,
        IRng rng,
        DataCatalog catalog)
        => PlanAfterExternalStateChange(state, rng, catalog, CpuSearchLimits.Current);

    /// <param name="limits">探索の上限（テストが貪欲法だけの動きを確かめる時に渡す）。</param>
    internal static BattleCpuPlanningResult PlanAfterExternalStateChange(
        BattleState state,
        IRng rng,
        DataCatalog catalog,
        CpuSearchLimits limits)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentNullException.ThrowIfNull(rng);
        ArgumentNullException.ThrowIfNull(catalog);
        ArgumentNullException.ThrowIfNull(limits);

        var initialized = EnsureParticipantsCore(
            state, rng, catalog, out var initializedIds);
        var reopened = ReopenReadyCpusWithLegalActions(initialized, catalog);
        var planned = PlanUntilReady(reopened.State, rng, catalog, limits);
        return planned with
        {
            StateBeforePlanning = planned.StateBeforePlanning ?? reopened.State,
            InitializedParticipantIds = initializedIds
                .AddRange(planned.InitializedParticipantIds)
                .Distinct(StringComparer.Ordinal)
                .ToImmutableArray(),
            ReopenedParticipantIds = reopened.ParticipantIds
                .Concat(planned.ReopenedParticipantIds)
                .Distinct(StringComparer.Ordinal)
                .ToImmutableArray(),
        };
    }

    /// <summary>
    /// Applies the post-command readiness rule. A different human participant
    /// is automatically un-readied only when the command added a genuinely
    /// new playable card action. Ready CPUs are then rechecked and immediately
    /// append their new deterministic actions. Previously committed actions
    /// are never recomputed.
    /// </summary>
    public static BattleCpuPlanningResult PlanAfterCommittedAction(
        BattleState before,
        BattleState after,
        string actingParticipantId,
        IRng rng,
        DataCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(before);
        ArgumentNullException.ThrowIfNull(after);
        ArgumentException.ThrowIfNullOrWhiteSpace(actingParticipantId);
        ArgumentNullException.ThrowIfNull(rng);
        ArgumentNullException.ThrowIfNull(catalog);

        var reopenedByCommand = ReopenReadyHumansWithNewLegalActions(
            before, after, actingParticipantId, catalog);
        var beforeCpuPlanning = reopenedByCommand.State;
        var planned = PlanAfterExternalStateChange(
            beforeCpuPlanning, rng, catalog);
        return planned with
        {
            ReopenedParticipantIds = reopenedByCommand.ParticipantIds
                .Concat(planned.ReopenedParticipantIds)
                .Distinct(StringComparer.Ordinal)
                .ToImmutableArray(),
        };
    }

    private static ReopenedCpuParticipants ReopenReadyHumansWithNewLegalActions(
        BattleState before,
        BattleState after,
        string? excludedParticipantId,
        DataCatalog catalog)
    {
        var current = after;
        var reopened = ImmutableArray.CreateBuilder<string>();
        foreach (var participant in BattleParticipantAccess.EffectiveParticipants(after))
        {
            if (participant.ControllerKind != BattleParticipantControllerKind.Human
                || !participant.IsReady
                || string.Equals(
                    participant.ParticipantId,
                    excludedParticipantId,
                    StringComparison.Ordinal)
                || !BattleParticipantAccess.TryGet(
                    before, participant.ParticipantId, out var previous))
                continue;

            var beforeLegal = GetLegalActionKeys(
                before, previous.ParticipantId, catalog);
            var afterLegal = GetLegalActionKeys(
                current, participant.ParticipantId, catalog);
            if (!afterLegal.Any(action => !beforeLegal.Contains(action)))
                continue;

            current = BattleParticipantAccess.Replace(
                current, participant with { IsReady = false });
            reopened.Add(participant.ParticipantId);
        }

        return new ReopenedCpuParticipants(current, reopened.ToImmutable());
    }

    private static BattleState PlanParticipant(
        BattleState state,
        string participantId,
        IRng rng,
        DataCatalog catalog,
        CpuPlanningSession session,
        ImmutableArray<string>.Builder initialized,
        ImmutableArray<CpuCommittedAction>.Builder actions,
        ImmutableArray<CpuPlanningStop>.Builder stops,
        Dictionary<string, int> playsByParticipant,
        Dictionary<string, HashSet<string>> fingerprintsByParticipant,
        ref int totalPlays,
        ref long nextPlanningOrdinal,
        bool review = false)
    {
        var current = state;
        if (!BattleParticipantAccess.TryGet(current, participantId, out var participant)
            || participant.ControllerKind != BattleParticipantControllerKind.Cpu
            || participant.IsReady != review)
            return current;

        var seen = fingerprintsByParticipant.GetValueOrDefault(participantId);
        if (seen is null)
        {
            seen = new HashSet<string>(StringComparer.Ordinal);
            fingerprintsByParticipant.Add(participantId, seen);
        }

        // このターンの残りの計画（探索の結果）と、その何手目まで使ったか。
        // 読みと違う結果になった時・引いた時などは捨てて、今の状態から作り直す（逐次再計画）。
        CpuTurnPlan? plan = null;
        int planStep = 0;
        // このターンに探索が使ったノードの数。状態へは、行動・READY を確定する時に一緒に書く
        // （行動と行動の間に別の状態を挟まない: 行動の記録は「前の行動の後の状態 = 次の行動の前の状態」で連なっている）。
        int searchNodes = Math.Max(0, participant.CpuSearchNodesThisTurn);
        // 探索から貪欲法へ切り替えた理由（計測用。切り替えていなければ null）。
        CpuSearchFallbackReason? fallbackReason = null;
        BattleState? beforeReview = null;
        bool fallbackRecorded = false;
        var observe = CpuSearchStatistics.Current?.OnTurn;
        observe?.Invoke(new(participantId, current.Turn, "start",
            Slots: CpuAlchemy.Slots(participant.Backpack)));

        while (true)
        {
            if (!CanContinuePlanning(current, participantId))
            {
                current = CommitStop(
                    current,
                    participantId,
                    CpuPlanningStopReason.ActorUnavailable,
                    playsByParticipant.GetValueOrDefault(participantId),
                    stops,
                    catalog,
                    ref nextPlanningOrdinal,
                    searchNodes);
                return current;
            }

            int actorPlays = playsByParticipant.GetValueOrDefault(participantId);
            if (actorPlays >= MaxPlaysPerActor)
            {
                current = CommitStop(
                    current,
                    participantId,
                    CpuPlanningStopReason.PerActorPlayCap,
                    actorPlays,
                    stops,
                    catalog,
                    ref nextPlanningOrdinal,
                    searchNodes);
                return current;
            }
            if (totalPlays >= MaxTotalPlays)
                return current;

            string fingerprint = BuildPlanningFingerprint(current, participantId);
            if (!seen.Add(fingerprint))
            {
                // 見直し前から同じ状態なら、既に READY のままにして記録を増やさない。
                if (review && ReferenceEquals(current, state)) return state;
                current = CommitStop(
                    current,
                    participantId,
                    CpuPlanningStopReason.RepeatedState,
                    actorPlays,
                    stops,
                    catalog,
                    ref nextPlanningOrdinal,
                    searchNodes);
                return current;
            }

            // ---- 次の行動を決める ----
            // 探索の計画があれば、その次の手。無ければ（上限を超えた・探索を使えない）今までの貪欲法:
            // 戦技・奥義を使える条件を満たしていればカードより先に使い、カードは「コンボが続く → 安い → 手札の左」で選ぶ。
            CpuPlannedStep? step = null;
            string? skillId = null;
            CpuCardPlayDecision? decision = null;
            int handIndex = -1;
            bool stopByPlan = false;
            string debugReason = string.Empty;
            BattleParticipantAccess.TryGet(current, participantId, out var decidingNow);
            // 見直しの入口でだけ READY を外し、残り予算で一案作る。実際の解除は
            // 最初の追加行動に含める。読み切れない時に貪欲法で温存札を使わない。
            bool startingReview = review && decidingNow!.IsReady;
            if (startingReview)
            {
                beforeReview = current;
                decidingNow = decidingNow! with
                {
                    IsReady = false,
                    CpuReviewedThisTurn = true,
                    CpuLegalActionKeysWhenReadied = ImmutableHashSet<string>.Empty,
                };
                current = BattleParticipantAccess.Replace(current, decidingNow);
            }
            bool useSearch = decidingNow!.PendingCardPlay is null
                && (review ? startingReview || plan != null : SearchAvailable(session, searchNodes, current));
            if (!review && !useSearch && decidingNow.PendingCardPlay is null && session.Limits.SearchEnabled)
            {
                fallbackReason ??= session.TimeUp
                    ? CpuSearchFallbackReason.TimeUp
                    : CpuSearchFallbackReason.TurnNodeBudget;
            }
            for (int attempt = 0; attempt < 2 && useSearch && step is null && !stopByPlan; attempt++)
            {
                if (plan is null || (planStep >= plan.Steps.Length && plan.MayContinue))
                {
                    if (review && (!startingReview || attempt > 0)) break;
                    if (searchNodes > 0) CpuSearchStatistics.Current?.RecordReplan();
                    plan = RunSearch(
                        current, participantId, catalog, session, ref searchNodes, ref fallbackReason, review);
                    planStep = 0;
                    if (plan is null)
                    {
                        useSearch = false;
                        break;
                    }
                }
                if (planStep >= plan.Steps.Length)
                {
                    stopByPlan = true;
                    break;
                }

                var candidate = plan.Steps[planStep];
                if (candidate.Kind == CpuPlannedStepKind.Skill)
                {
                    step = candidate;
                    skillId = candidate.SkillId;
                }
                else if (candidate.Input is { } input
                    && BattleEngine.CanCommitBackpack(current, participantId, input, catalog))
                    step = candidate;
                else if (candidate.Kind == CpuPlannedStepKind.Card
                    && BattleParticipantAccess.TryGet(current, participantId, out var holder))
                {
                    handIndex = IndexOfCard(holder.Hand, candidate.CardInstanceId);
                    if (handIndex >= 0)
                        step = candidate;
                }
                if (step is null)
                {
                    // 計画したカードがもう手札に無い: 今の状態から計画し直す。
                    plan = null;
                }
                else
                {
                    debugReason = $"search; value={plan.Value:0.#}; step={planStep + 1}/{plan.Steps.Length}"
                        + (skillId is null ? string.Empty : $"; skill:{skillId}");
                }
            }

            if (review && step is null)
            {
                if (beforeReview != null)
                {
                    // 引き続き温存。公開状態はそのまま、直前の READY に内部の計数だけ反映する。
                    current = BattleParticipantAccess.Replace(beforeReview, participant with
                    {
                        CpuReviewedThisTurn = true,
                        CpuSearchNodesThisTurn = searchNodes,
                    });
                    stops[^1] = stops[^1] with { StateAfter = current };
                    return current;
                }
                stopByPlan = true;
            }

            // 味方化した敵は通常札の探索後に必ず技を使う。独立ユニットの技は従来の探索。
            string? AutoSkill()
            {
                if (!catalog.TryGetEnemy(decidingNow.CharacterId, out _)
                    || !catalog.TryGetUnit(decidingNow.CharacterId, out var unit)) return null;
                var actor = current.Allies.First(a => a.InstanceId == decidingNow.ActorInstanceId);
                if (SleepRules.CharacterSkillsRestricted(actor)) return null;
                var view = BattleParticipantAccess.ProjectToRoot(current, participantId);
                var usable = unit.EffectiveSkills.Where(s =>
                    !view.UsedCharacterSkillIdsThisTurn.Contains(s.Id)
                    && view.ComboGauge >= s.Cost.ComboGauge
                    && BattleEngine.SkillEffectRestriction(view, actor, s, catalog) == null).ToArray();
                var ultimate = usable.FirstOrDefault(s => s.Id == BattleEngine.UltimateSkillId);
                return usable.FirstOrDefault(s => s.Id == BattleEngine.TacticalSkillId
                    && view.ComboGauge >= s.Cost.ComboGauge + (ultimate?.Cost.ComboGauge ?? 0))?.Id ?? ultimate?.Id;
            }
            if (stopByPlan) skillId = AutoSkill();
            if (stopByPlan && skillId == null)
            {
                // 探索が「これ以上は使わない方が良い」と決めた（温存・位相の維持・カースを抱える等）。
                // 使えるカード・戦技が 1 つも無い時は、今までどおり NoLegalAction。
                bool canStillAct = GetLegalActionKeys(current, participantId, catalog)
                    .Any(key => key.StartsWith("card:", StringComparison.Ordinal)
                        || key.StartsWith("skill:", StringComparison.Ordinal)
                        || key.StartsWith("backpack:", StringComparison.Ordinal));
                current = CommitStop(
                    current,
                    participantId,
                    canStillAct
                        ? CpuPlanningStopReason.PlanComplete
                        : CpuPlanningStopReason.NoLegalAction,
                    actorPlays,
                    stops,
                    catalog,
                    ref nextPlanningOrdinal,
                    searchNodes);
                return current;
            }

            if (step is null)
            {
                if (plan != null && planStep < plan.Steps.Length)
                    observe?.Invoke(new(participantId, current.Turn, "discard"));
                plan = null;
                skillId ??= CpuCardPlayPolicy.ChooseSkill(current, participantId, catalog);
                decision = skillId is null
                    ? CpuCardPlayPolicy.ChooseNext(current, participantId, catalog)
                    : null;
                if (decision == null) skillId ??= AutoSkill();
                if (skillId is null && decision is null)
                {
                    current = CommitStop(
                        current,
                        participantId,
                        CpuPlanningStopReason.NoLegalAction,
                        actorPlays,
                        stops,
                        catalog,
                        ref nextPlanningOrdinal,
                        searchNodes);
                    return current;
                }
                handIndex = decision?.HandIndex ?? -1;
                debugReason = decision?.DebugReason ?? $"skill:{skillId}";
                if (fallbackReason is { } reason && !fallbackRecorded)
                {
                    fallbackRecorded = true;
                    CpuSearchStatistics.Current?.RecordFallback(reason);
                    // 時間切れは不具合ではないが、機械が遅い・混んでいる合図なので外へ知らせる（不具合は、起きた所で知らせている）。
                    if (reason == CpuSearchFallbackReason.TimeUp)
                        CpuSearchDiagnostics.Report(reason, participantId, isEnemy: false, exception: null);
                }
            }

            var decisionState = current;
            var projectedBefore = BattleParticipantAccess.ProjectToRoot(
                decisionState, participantId);
            BattleParticipantAccess.TryGet(decisionState, participantId, out var decidingParticipant);
            string actingActorId = decidingParticipant!.ActorInstanceId;
            var actorBefore = decisionState.Allies.First(actor =>
                string.Equals(
                    actor.InstanceId,
                    actingActorId,
                    StringComparison.Ordinal));
            int? targetEnemyIndex = step is not null ? step.TargetEnemyIndex : decision?.TargetEnemyIndex;
            if (catalog.TryGetEnemy(actorBefore.DefinitionId, out _))
            {
                // 敵の単体行動の既定値は生存最前列。個別の狙いは各効果の aim に従う。
                targetEnemyIndex = CardTargetRules.LivingEnemyIndex(current, null);
                current = BattleParticipantAccess.Replace(current, decidingParticipant with { TargetEnemyIndex = targetEnemyIndex });
            }
            int? targetAllyIndex = step is not null ? step.TargetAllyIndex : decision?.TargetAllyIndex;
            BattleCardInstance? cardSnapshot = null;
            CardDefinition? cardDefinition = null;
            CardCostBreakdown? costBreakdown = null;
            int usesBefore = 0;
            long revisionBefore = decisionState.ActionRevision;
            var selectedInstanceIds = ImmutableArray.CreateBuilder<string>();

            var actionEvents = new List<BattleEvent>();
            try
            {
                if (step?.Input is { } pack)
                {
                    var used = BattleEngine.CommitCpuBackpackAction(current, participantId, pack,
                        targetEnemyIndex, targetAllyIndex, rng, catalog);
                    current = used.Item1;
                    AppendEvents(actionEvents, used.Item2);
                }
                else if (handIndex >= 0)
                {
                    cardSnapshot = projectedBefore.Hand[handIndex];
                    if (!catalog.TryGetCard(cardSnapshot.CardDefinitionId, out cardDefinition))
                        throw new InvalidOperationException(
                            $"CPU selected unknown card '{cardSnapshot.CardDefinitionId}'.");
                    costBreakdown = BattleCardCostCalculator.EvaluateForHand(
                        projectedBefore, cardSnapshot, cardDefinition, actorBefore);
                    usesBefore = projectedBefore.CardUsesThisTurn
                        .GetValueOrDefault(cardDefinition.Id);
                    var (afterPlay, playEvents) = BattleEngine.PlayCard(
                        current,
                        participantId,
                        handIndex,
                        targetEnemyIndex,
                        targetAllyIndex,
                        rng,
                        catalog);
                    current = afterPlay;
                    AppendEvents(actionEvents, playEvents);
                }
                else
                {
                    var (afterSkill, skillEvents) = BattleEngine.UseCharacterSkill(
                        current, participantId, skillId!, catalog, rng);
                    current = afterSkill;
                    AppendEvents(actionEvents, skillEvents);
                }
            }
            catch (InvalidOperationException exception)
                when (step is not null && !session.Limits.ThrowOnSearchError)
            {
                // 探索が選んだ手を本番のエンジンが受け付けなかった（探索の不具合）。戦闘は止めず、
                // このキャラのこのターンの残りは貪欲法で決める。状態は何も変わっていないので、同じ所からやり直す。
                CpuSearchDiagnostics.Report(
                    CpuSearchFallbackReason.StepRejected, participantId, isEnemy: false, exception);
                current = decisionState;
                if (!review) searchNodes = Math.Max(searchNodes, session.Limits.MaxNodesPerTurn);
                fallbackReason = CpuSearchFallbackReason.StepRejected;
                plan = null;
                seen.Remove(fingerprint);
                continue;
            }

            // カードの選択待ち: 計画どおりに進んでいれば計画の答え、引いた後などは今の手札を見て決め直す。
            int choiceIndex = 0;
            bool selectionsTrusted = step is not null && !step.RevealsHiddenInfo;
            while (BattleParticipantAccess.TryGet(current, participantId, out var afterParticipant)
                   && afterParticipant.PendingCardPlay is { } pending)
            {
                if (pending.Choice.Count < 0
                    || pending.Choice.CandidateInstanceIds.Length < pending.Choice.Count)
                    throw new InvalidOperationException(
                        $"CPU pending choice '{pending.Choice.Action}' has " +
                        $"{pending.Choice.CandidateInstanceIds.Length} candidates for " +
                        $"required count {pending.Choice.Count}.");

                ImmutableArray<string> selected = default;
                if (step is not null
                    && selectionsTrusted
                    && choiceIndex < step.ChoiceSelections.Length
                    && CpuTurnSearch.IsValidSelection(pending, step.ChoiceSelections[choiceIndex]))
                {
                    selected = step.ChoiceSelections[choiceIndex];
                }
                else if (!review && SearchAvailable(session, searchNodes, current))
                {
                    // 選択待ちの状態から計画し直す（選ぶ候補ごとに先を読む）。続きの手も、この計画に置き換える。
                    var choicePlan = RunSearch(
                        current, participantId, catalog, session, ref searchNodes, ref fallbackReason);
                    if (choicePlan is { Steps.Length: > 0 }
                        && choicePlan.Steps[0].Kind == CpuPlannedStepKind.Choice
                        && choicePlan.Steps[0].ChoiceSelections.Length > 0
                        && CpuTurnSearch.IsValidSelection(pending, choicePlan.Steps[0].ChoiceSelections[0]))
                    {
                        plan = choicePlan;
                        planStep = 0;
                        step = choicePlan.Steps[0];
                        choiceIndex = 0;
                        selected = step.ChoiceSelections[0];
                        selectionsTrusted = !step.RevealsHiddenInfo;
                    }
                }
                if (selected.IsDefault)
                {
                    // 探索を使えない時: 先頭から機械的には選ばず、カードの価値の見積もりで決める。
                    selected = CpuTurnSearch.HeuristicChoice(current, participantId, catalog);
                    selectionsTrusted = false;
                }
                choiceIndex++;

                selectedInstanceIds.AddRange(selected);
                var (afterChoice, choiceEvents) = BattleEngine.ResolveCardChoice(
                    current, participantId, selected, rng, catalog);
                current = afterChoice;
                AppendEvents(actionEvents, choiceEvents);
            }
            if (step is not null)
                planStep++;
            CpuSearchStatistics.Current?.RecordAction(decidedBySearch: step is not null);

            if (observe != null && BattleParticipantAccess.TryGet(current, participantId, out var afterAction))
            {
                var bag = decidingParticipant.Backpack;
                var input = step?.Input;
                observe(new(participantId, current.Turn, input?.Second != null ? "mix" :
                    input?.First.Card != null ? "take" : input != null ? "use" : skillId ?? "card",
                    LimitsFor(session, current).MaxNodesPerTurn - searchNodes, CpuAlchemy.Slots(bag),
                    afterAction.Backpack.NextId - bag.NextId, new CpuItemHistory().After(input, afterAction).Carry,
                    input?.First.DefinitionId, targetAllyIndex, targetEnemyIndex, input?.First.Brewed == true, step == null));
            }
            actorPlays++;
            totalPlays++;
            current = current with
            {
                CpuTotalCardPlaysThisTurn = totalPlays,
            };
            playsByParticipant[participantId] = actorPlays;
            if (BattleParticipantAccess.TryGet(
                    current, participantId, out var committedParticipant))
            {
                current = BattleParticipantAccess.Replace(
                    current,
                    committedParticipant with
                    {
                        CpuCardPlaysThisTurn = actorPlays,
                        CpuSearchNodesThisTurn = searchNodes,
                    });
            }
            // A CPU card is an independently committed action. If it creates a
            // new legal action for an already-Ready human, reopen that human at
            // this exact causal boundary so replay ordering and snapshots do
            // not attribute the change to the command that triggered planning.
            var reopenedHumans = ReopenReadyHumansWithNewLegalActions(
                decisionState,
                current,
                excludedParticipantId: null,
                catalog);
            current = reopenedHumans.State;
            var actorAfter = current.Allies.FirstOrDefault(actor =>
                string.Equals(
                    actor.InstanceId,
                    actingActorId,
                    StringComparison.Ordinal));
            current = EnsureParticipantsCore(current, rng, catalog, out _);
            // 新しく来た参加者は、行動の前と見比べて数える。サモンカードの「自身の召喚ユニットがドロー・エナジー」では、
            // カードの効果の途中で先に作られているので、すぐ上の 1 行で作った分だけを見ると数え落とす
            // （その人だけ READY にならず、AUTO のターンが終わらなかった）。
            var newIds = AddedCpuParticipantIds(decisionState, current);
            var reopened = ReopenReadyCpusWithLegalActions(current, catalog);
            current = reopened.State;

            // 逐次再計画: 引いた・ランダムな効果が出た・読みと違う結果になった・誰かが倒れた／増えた・
            // 位相が変わった時は、残りの計画を捨てる（次の周で、今の状態から計画し直す）。
            if (plan is not null
                && (step is null
                    || CpuPlanningSession.NeedsReplan(
                        decisionState, current, step, actingActorId, isEnemy: false)))
                plan = null;

            actions.Add(new CpuCommittedAction(
                participantId,
                actingActorId,
                cardSnapshot?.InstanceId ?? step?.CardInstanceId ?? string.Empty,
                cardSnapshot?.CardDefinitionId ?? step?.CardDefinitionId ?? string.Empty,
                costBreakdown?.PayableCost ?? 0,
                targetEnemyIndex,
                targetAllyIndex,
                debugReason,
                actionEvents.ToImmutableArray())
            {
                SkillId = handIndex >= 0 ? null : skillId,
                BackpackItemId = step?.Input?.First.Id,
                BackpackInput = step?.Input,
                CardSnapshot = cardSnapshot,
                CostBreakdown = costBreakdown,
                UsesBefore = usesBefore,
                RevisionBefore = revisionBefore,
                RevisionAfter = current.ActionRevision,
                TargetActorInstanceIds = cardDefinition is null || cardSnapshot is null
                    ? ImmutableArray<string>.Empty
                    : ResolveTargetActorInstanceIds(
                        decisionState,
                        cardDefinition,
                        cardSnapshot.IsUpgraded,
                        targetEnemyIndex,
                        targetAllyIndex),
                SelectedInstanceIds = selectedInstanceIds.ToImmutable(),
                IntentDelta = BuildIntentDelta(actorBefore, actorAfter),
                ActorContext = new CpuCommittedActorContext(
                    Strength: actorBefore.GetStatus(BattleStatusIds.Strength),
                    Weak: actorBefore.GetStatus(BattleStatusIds.Weak),
                    Dexterity: actorBefore.GetStatus(BattleStatusIds.Dexterity))
                {
                    AttackPower = actorBefore.AttackPower,
                    DefensePower = actorBefore.DefensePower,
                    Vigor = actorBefore.GetStatus(BattleStatusIds.Vigor),
                    Phase = actorBefore.Phase,
                },
                Turn = decisionState.Turn,
                StateBefore = beforeReview ?? decisionState,
                StateAfter = current,
                ReopenedParticipantIds = (beforeReview == null
                        ? reopenedHumans.ParticipantIds : reopenedHumans.ParticipantIds.Add(participantId))
                    .AddRange(reopened.ParticipantIds)
                    .Distinct(StringComparer.Ordinal)
                    .ToImmutableArray(),
                PlanningOrdinal = nextPlanningOrdinal++,
            });
            beforeReview = null;

            if (!newIds.IsDefaultOrEmpty)
            {
                // 召喚された CPU がすぐ動く: 場が変わるので、残りの計画は作り直す。
                plan = null;
                initialized.AddRange(newIds);
                foreach (var newParticipantId in OrderParticipantIdsByActorSlot(
                             current, newIds))
                {
                    current = PlanParticipant(
                        current,
                        newParticipantId,
                        rng,
                        catalog,
                        session,
                        initialized,
                        actions,
                        stops,
                        playsByParticipant,
                        fingerprintsByParticipant,
                        ref totalPlays,
                        ref nextPlanningOrdinal);

                    if (totalPlays >= MaxTotalPlays)
                        return current;
                }
            }

            foreach (var reopenedParticipantId in OrderParticipantIdsByActorSlot(
                         current, reopened.ParticipantIds))
            {
                plan = null;
                current = PlanParticipant(
                    current,
                    reopenedParticipantId,
                    rng,
                    catalog,
                    session,
                    initialized,
                    actions,
                    stops,
                    playsByParticipant,
                    fingerprintsByParticipant,
                    ref totalPlays,
                    ref nextPlanningOrdinal);

                if (totalPlays >= MaxTotalPlays)
                    return current;
            }
        }
    }

    /// <summary>今、探索を使えるか（探索が有効・時間が残っている・このターンのノードの上限に達していない）。</summary>
    private static bool SearchAvailable(CpuPlanningSession session, int searchNodes, BattleState state) =>
        session.Limits.SearchEnabled
        && !session.TimeUp
        && searchNodes < LimitsFor(session, state).MaxNodesPerTurn;

    /// <summary>今の場の味方の数に合わせた上限（味方が多いほど先読み 1 回が重いので、ノードの上限を減らす）。</summary>
    private static CpuSearchLimits LimitsFor(CpuPlanningSession session, BattleState state)
    {
        int alive = 0;
        foreach (var ally in state.Allies)
        {
            if (ally.IsAlive) alive++;
        }
        return session.Limits.ScaledForAllies(alive);
    }

    /// <summary>
    /// このキャラの、このターンの残りの計画を探索で作る。使ったノードの数は searchNodes に足す（計画し直すたびに積む）。
    /// 探索を使えない時（上限を超えた・時間切れ・1 手目を読み切れなかった・想定外の例外）は null（＝貪欲法で決める）。
    /// 通常はその時 searchNodes を上限まで進めて、このターンの残りを貪欲法にする。
    /// 見直しでは使った分だけ数え、追加行動を見送る。状態は変えない。
    /// </summary>
    private static CpuTurnPlan? RunSearch(
        BattleState state,
        string participantId,
        DataCatalog catalog,
        CpuPlanningSession session,
        ref int searchNodes,
        ref CpuSearchFallbackReason? fallbackReason,
        bool review = false)
    {
        var limits = LimitsFor(session, state);
        if (!SearchAvailable(session, searchNodes, state))
        {
            if (limits.SearchEnabled)
            {
                fallbackReason ??= session.TimeUp
                    ? CpuSearchFallbackReason.TimeUp
                    : CpuSearchFallbackReason.TurnNodeBudget;
            }
            return null;
        }

        int budget = limits.MaxNodesPerTurn - searchNodes;
        CpuTurnPlan plan;
        try
        {
            plan = CpuTurnSearch.PlanAlly(
                state, participantId, catalog, limits, budget, session.TimeUpCheck);
        }
        catch (Exception exception) when (!limits.ThrowOnSearchError)
        {
            CpuSearchDiagnostics.Report(
                CpuSearchFallbackReason.SearchError, participantId, isEnemy: false, exception);
            fallbackReason ??= CpuSearchFallbackReason.SearchError;
            // 例外時は使用量が不明。見直しも人数補正後の残り枠を消費済みとする。
            searchNodes = Math.Max(searchNodes, review ? limits.MaxNodesPerTurn : session.Limits.MaxNodesPerTurn);
            return null;
        }

        CpuSearchStatistics.Current?.RecordPlan(isEnemy: false, plan);
        searchNodes += plan.NodesUsed;
        if (searchNodes >= limits.MaxNodesPerTurn)
            CpuSearchStatistics.Current?.OnTurn?.Invoke(new(participantId, state.Turn, "budget"));
        if (session.TimeUp) CpuSearchStatistics.Current?.RecordTimeout();
        if (plan.Incomplete || session.TimeUp)
        {
            fallbackReason ??= session.TimeUp
                ? CpuSearchFallbackReason.TimeUp
                : budget < limits.MaxNodesPerPlan
                    ? CpuSearchFallbackReason.TurnNodeBudget
                    : CpuSearchFallbackReason.PlanIncomplete;
            if (!review) searchNodes = Math.Max(searchNodes, session.Limits.MaxNodesPerTurn);
            return null;
        }
        return plan;
    }

    private static int IndexOfCard(ImmutableArray<BattleCardInstance> hand, string instanceId)
    {
        for (int i = 0; i < hand.Length; i++)
        {
            if (string.Equals(hand[i].InstanceId, instanceId, StringComparison.Ordinal))
                return i;
        }
        return -1;
    }

    private static ReopenedCpuParticipants ReopenReadyCpusWithLegalActions(
        BattleState state,
        DataCatalog catalog)
    {
        var current = state;
        var reopened = ImmutableArray.CreateBuilder<string>();
        foreach (var participant in BattleParticipantAccess.InActorSlotOrder(state))
        {
            if (participant.ControllerKind != BattleParticipantControllerKind.Cpu
                || !participant.IsReady
                || participant.CpuCardPlaysThisTurn >= MaxPlaysPerActor
                || !GetLegalActionKeys(current, participant.ParticipantId, catalog)
                    .Any(action =>
                        !participant.CpuLegalActionKeysWhenReadied.Contains(action)))
                continue;

            current = BattleParticipantAccess.Replace(
                current, participant with
                {
                    IsReady = false,
                    CpuLegalActionKeysWhenReadied = ImmutableHashSet<string>.Empty,
                });
            reopened.Add(participant.ParticipantId);
        }

        return new ReopenedCpuParticipants(current, reopened.ToImmutable());
    }

    /// <summary>行動の前にはいなかった、CPU の参加者。</summary>
    private static ImmutableArray<string> AddedCpuParticipantIds(BattleState before, BattleState after) =>
        BattleParticipantAccess.EffectiveParticipants(after)
            .Where(participant =>
                participant.ControllerKind == BattleParticipantControllerKind.Cpu
                && !BattleParticipantAccess.TryGet(before, participant.ParticipantId, out _))
            .Select(participant => participant.ParticipantId)
            .ToImmutableArray();

    private static IEnumerable<string> OrderParticipantIdsByActorSlot(
        BattleState state,
        IEnumerable<string> participantIds) => participantIds
        .Select((participantId, index) => new
        {
            ParticipantId = participantId,
            Index = index,
            Slot = BattleParticipantAccess.TryGet(
                    state, participantId, out var participant)
                ? GetActorSlot(state, participant)
                : int.MaxValue,
        })
        .OrderBy(item => item.Slot)
        .ThenBy(item => item.Index)
        .Select(item => item.ParticipantId);

    internal static bool IsHeroActor(CombatActor actor) =>
        string.Equals(actor.DefinitionId, "hero", StringComparison.Ordinal);

    private static bool IsHeroParticipant(BattleState state, BattleParticipantState participant) =>
        state.Allies.Any(actor =>
            IsHeroActor(actor)
            && string.Equals(actor.InstanceId, participant.ActorInstanceId, StringComparison.Ordinal));

    private static int GetActorSlot(
        BattleState state,
        BattleParticipantState participant) => state.Allies
        .FirstOrDefault(actor => string.Equals(
            actor.InstanceId,
            participant.ActorInstanceId,
            StringComparison.Ordinal))
        ?.SlotIndex ?? int.MaxValue;

    private static HashSet<string> GetLegalActionKeys(
        BattleState state,
        string participantId,
        DataCatalog catalog)
    {
        var result = new HashSet<string>(StringComparer.Ordinal);
        if (state.Phase != BattlePhase.PlayerInput
            || state.Outcome !=
                RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
            || !BattleParticipantAccess.TryGet(state, participantId, out var participant)
            || participant.PendingCardPlay is not null)
            return result;

        var actor = state.Allies.FirstOrDefault(candidate =>
            candidate.IsAlive
            && string.Equals(
                candidate.InstanceId,
                participant.ActorInstanceId,
                StringComparison.Ordinal));
        if (actor is null)
            return result;

        var projected = BattleParticipantAccess.ProjectToRoot(state, participantId);
        foreach (var card in projected.Hand)
        {
            if (!catalog.TryGetCard(card.CardDefinitionId, out var definition))
                continue;
            int usesPerTurn = definition.EffectiveUsesPerTurn(card.IsUpgraded);
            if (CardUsageTracker.HasReachedLimit(
                    projected, definition.Id, usesPerTurn)
                || BattleCardCostCalculator.GetPlayRestrictionReason(
                    projected, actor, definition, card.InstanceId) is not null
                || definition.ComboGaugeCost < 0
                || projected.ComboGauge < definition.ComboGaugeCost)
                continue;

            var cost = BattleCardCostCalculator.EvaluateForHand(
                projected, card, definition, actor);
            if (cost.PayableCost is { } payableCost
                && projected.Energy >= payableCost)
                result.Add($"card:{card.InstanceId}");
        }

        foreach (var skill in CpuCardPlayPolicy.UsableSkills(projected, participant.CharacterId, actor, catalog))
            result.Add($"skill:{skill.Id}");

        foreach (var item in projected.Backpack.Items)
        {
            if (BattleEngine.BackpackRestriction(projected, actor, item, catalog) == null)
                result.Add($"backpack:{item.Id}:{item.DefinitionId}:{item.Brewed}");
        }
        // READY 解除後を仮定して、使用上限とは独立に調合の合法手を比較する。
        if (BattleEngine.CanMix(state, participant with { IsReady = false }, catalog))
        {
            foreach (var pair in CpuAlchemy.Pairs(participant, catalog))
                result.Add($"backpack:mix:{pair.First.Id}:{pair.First.DefinitionId}:{pair.First.Brewed}:" +
                    $"{pair.Second.Id}:{pair.Second.DefinitionId}:{pair.Second.Brewed}");
        }

        return result;
    }

    private static BattleState EnsureParticipantsCore(
        BattleState state,
        IRng rng,
        DataCatalog catalog,
        out ImmutableArray<string> initializedParticipantIds)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentNullException.ThrowIfNull(rng);
        ArgumentNullException.ThrowIfNull(catalog);

        // Planning is a PlayerInput-only mutation. In particular, a lethal
        // command may also have summoned a card-controlled ally; do not consume
        // RNG or initialize that ally after BattleEnd has already committed.
        if (state.Phase != BattlePhase.PlayerInput
            || state.Outcome !=
                RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending)
        {
            initializedParticipantIds = ImmutableArray<string>.Empty;
            return state;
        }

        var current = state;
        var initialized = ImmutableArray.CreateBuilder<string>();

        // Adding a CPU to a legacy snapshot must not accidentally make that CPU
        // the compatibility primary participant.
        if (current.Participants.IsDefaultOrEmpty && current.Allies.Any())
            current = BattleParticipantAccess.InitializePrimary(current);

        foreach (var actor in current.Allies
                     .Where(candidate => candidate.IsAlive)
                     .OrderBy(candidate => candidate.SlotIndex))
        {
            if (BattleParticipantAccess.TryGetByActor(current, actor.InstanceId, out _)
                || !catalog.TryGetUnit(actor.DefinitionId, out var unit)
                || !unit.IsCardControlled)
                continue;

            var deck = ExpandDeck(actor.InstanceId, unit, catalog);
            ShuffleInPlace(deck, rng);
            int drawCount = Math.Min(deck.Length, Math.Min(unit.DrawPerTurn, unit.HandLimit));
            int? targetEnemy = FirstLivingActorIndex(current.Enemies);
            int allyIndex = IndexOfActor(current.Allies, actor.InstanceId);
            string participantId = ParticipantIdFor(actor.InstanceId);

            var participant = new BattleParticipantState(
                ParticipantId: participantId,
                ActorInstanceId: actor.InstanceId,
                ControllerKind: BattleParticipantControllerKind.Cpu,
                OwnerPlayerSlot: actor.OwnerPlayerSlot,
                CharacterId: unit.Id,
                TargetAllyIndex: allyIndex,
                TargetEnemyIndex: targetEnemy,
                Energy: unit.InitialEnergy,
                EnergyPerTurn: unit.EnergyPerTurn,
                DrawPerTurn: unit.DrawPerTurn,
                DrawPile: deck.ToImmutableArray(),
                Hand: ImmutableArray<BattleCardInstance>.Empty,
                DiscardPile: ImmutableArray<BattleCardInstance>.Empty,
                ExhaustPile: ImmutableArray<BattleCardInstance>.Empty,
                SummonHeld: ImmutableArray<BattleCardInstance>.Empty,
                PowerCards: ImmutableArray<BattleCardInstance>.Empty,
                ComboCount: 0,
                MaxComboThisTurn: 0,
                ComboGauge: 0,
                LastPlayedOrigCost: null,
                NextCardComboFreePass: false,
                WildUsedInCurrentCombo: false,
                UsedCharacterSkillIdsThisTurn: ImmutableHashSet<string>.Empty,
                CharacterSkillUsesThisTurn: ImmutableDictionary<string, int>.Empty,
                CardUsesThisTurn: ImmutableDictionary<string, int>.Empty,
                CardUseLockedThisTurn: false,
                OwnedRelicIds: unit.EffectiveOwnedRelicIds.ToImmutableArray(),
                Backpack: BackpackState.FromItems(unit.EffectivePotions, catalog),
                PotionUsesThisTurn: ImmutableDictionary<string, int>.Empty,
                PendingCardPlay: null,
                IsReady: false);

            current = BattleParticipantAccess.Add(current, participant);
            // Initial cards enter this participant's hand through the same
            // boundary as every later draw.  In particular, Confusion belongs
            // to the summoned actor (not the compatibility primary), and the
            // unit-specific hand limit must apply from the first frame.
            var projected = BattleParticipantAccess.ProjectToRoot(
                current, participantId);
            foreach (var id in unit.EffectiveOpeningActions)
                if (catalog.TryGetCard(id, out var opening))
                    foreach (var effect in opening.Effects.Where(e => e.Action == "inscribeCharge"))
                        projected = ChargeRules.Inscribe(projected, actor, effect, rng);
            projected = DrawHelper.Draw(projected, drawCount, rng, unit.HandLimit, actor,
                out _, out _, catalog: catalog);
            current = BattleParticipantAccess.CommitRootToParticipant(
                projected, participantId);
            initialized.Add(participantId);
        }

        initializedParticipantIds = initialized.ToImmutable();
        return current;
    }

    private static BattleCardInstance[] ExpandDeck(
        string actorInstanceId,
        Battle.Definitions.UnitDefinition unit,
        DataCatalog catalog)
    {
        var cards = new List<BattleCardInstance>();
        int ordinal = 0;
        foreach (var entry in unit.EffectiveDeck)
        {
            if (!catalog.TryGetCard(entry.CardId, out _))
                throw new InvalidOperationException(
                    $"Card-controlled unit '{unit.Id}' references unknown card '{entry.CardId}'.");
            if (entry.Count < 1)
                throw new InvalidOperationException(
                    $"Card-controlled unit '{unit.Id}' has invalid count {entry.Count} for '{entry.CardId}'.");

            for (int copy = 0; copy < entry.Count; copy++)
            {
                cards.Add(new BattleCardInstance(
                    CardInstanceIdFor(actorInstanceId, ordinal++),
                    entry.CardId,
                    entry.Upgraded,
                    CostOverride: null));
            }
        }
        return cards.ToArray();
    }

    private static bool CanContinuePlanning(BattleState state, string participantId)
    {
        if (state.Phase != BattlePhase.PlayerInput
            || state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
            || !BattleParticipantAccess.TryGet(state, participantId, out var participant))
            return false;

        return state.Allies.Any(actor =>
            actor.IsAlive
            && string.Equals(
                actor.InstanceId, participant.ActorInstanceId, StringComparison.Ordinal));
    }

    private static bool IsUnreadyCpu(BattleParticipantState participant) =>
        participant.ControllerKind == BattleParticipantControllerKind.Cpu
        && !participant.IsReady;

    private static BattleState MarkReady(BattleState state, string participantId)
    {
        if (!BattleParticipantAccess.TryGet(state, participantId, out var participant)
            || participant.IsReady)
            return state;
        return BattleParticipantAccess.Replace(state, participant with { IsReady = true });
    }

    private static BattleState CommitStop(
        BattleState state,
        string participantId,
        CpuPlanningStopReason reason,
        int playsCommitted,
        ImmutableArray<CpuPlanningStop>.Builder stops,
        DataCatalog catalog,
        ref long nextPlanningOrdinal,
        int? searchNodes = null)
    {
        var legalActions = GetLegalActionKeys(state, participantId, catalog)
            .ToImmutableHashSet(StringComparer.Ordinal);
        if (CpuSearchStatistics.Current?.OnTurn is { } observe
            && BattleParticipantAccess.TryGet(state, participantId, out var owner)
            && owner.Backpack.Items.Any(i => i.Shape == PackShape.Bottle &&
                legalActions.Contains($"backpack:{i.Id}:{i.DefinitionId}:{i.Brewed}")))
            observe(new(participantId, state.Turn, "bottleStop"));
        var after = BattleParticipantAccess.TryGet(
                state, participantId, out var participant)
            ? BattleParticipantAccess.Replace(
                state,
                participant with
                {
                    IsReady = true,
                    CpuLegalActionKeysWhenReadied = legalActions,
                    CpuSearchNodesThisTurn = searchNodes ?? participant.CpuSearchNodesThisTurn,
                })
            : state;
        // READY と同じ記録に残す。手動で選んでいた相手は引き継ぐ。
        if (participant is not null)
            after = GuardianCombatRules.SelectForCpu(after, participant.ActorInstanceId);
        stops.Add(new CpuPlanningStop(participantId, reason, playsCommitted)
        {
            PlanningOrdinal = nextPlanningOrdinal++,
            StateBefore = state,
            StateAfter = after,
        });
        return after;
    }

    private static string ParticipantIdFor(string actorInstanceId) =>
        $"cpu:{actorInstanceId}";

    private static string CardInstanceIdFor(string actorInstanceId, int ordinal) =>
        $"cpu-card:{actorInstanceId}:{ordinal}";

    private static void ShuffleInPlace(BattleCardInstance[] cards, IRng rng)
    {
        for (int i = cards.Length - 1; i > 0; i--)
        {
            int j = rng.NextInt(0, i + 1);
            (cards[i], cards[j]) = (cards[j], cards[i]);
        }
    }

    private static int? FirstLivingActorIndex(ImmutableArray<CombatActor> actors)
    {
        for (int i = 0; i < actors.Length; i++)
            if (actors[i].IsAlive)
                return i;
        return null;
    }

    private static ImmutableArray<string> ResolveTargetActorInstanceIds(
        BattleState state,
        CardDefinition definition,
        bool upgraded,
        int? enemyIndex,
        int? allyIndex)
    {
        var effects = upgraded && definition.UpgradedEffects is not null
            ? definition.UpgradedEffects
            : definition.Effects;
        bool selectsEnemy = effects.Any(effect =>
            effect.Scope == EffectScope.Single
            && (effect.Action == "attack" || effect.Side == EffectSide.Enemy));
        bool selectsAlly = effects.Any(effect =>
            effect.Scope == EffectScope.Single
            && effect.Action != "attack"
            && effect.Side == EffectSide.Ally);

        var targets = ImmutableArray.CreateBuilder<string>();
        if (selectsEnemy
            && enemyIndex is { } ei
            && ei >= 0
            && ei < state.Enemies.Length)
            targets.Add(state.Enemies[ei].InstanceId);
        if (selectsAlly
            && allyIndex is { } ai
            && ai >= 0
            && ai < state.Allies.Length)
            targets.Add(state.Allies[ai].InstanceId);
        return targets.Distinct(StringComparer.Ordinal).ToImmutableArray();
    }

    private static CpuCommittedIntentDelta BuildIntentDelta(
        CombatActor before,
        CombatActor? after)
    {
        if (after is null)
            return CpuCommittedIntentDelta.Empty;
        return new CpuCommittedIntentDelta(
            AddedSingleHits: AddedHits(before.AttackSingle, after.AttackSingle),
            AddedRandomHits: AddedHits(before.AttackRandom, after.AttackRandom),
            AddedAllHits: AddedHits(before.AttackAll, after.AttackAll),
            BlockSumDelta: after.Block.Sum - before.Block.Sum,
            BlockAddCountDelta: after.Block.AddCount - before.Block.AddCount);
    }

    private static ImmutableArray<AttackHit> AddedHits(
        AttackPool before,
        AttackPool after)
    {
        if (after.Hits.Length <= before.Hits.Length)
            return ImmutableArray<AttackHit>.Empty;
        return after.Hits.Skip(before.Hits.Length).ToImmutableArray();
    }

    private static int IndexOfActor(
        ImmutableArray<CombatActor> actors,
        string actorInstanceId)
    {
        for (int i = 0; i < actors.Length; i++)
            if (string.Equals(actors[i].InstanceId, actorInstanceId, StringComparison.Ordinal))
                return i;
        return -1;
    }

    private static void AppendEvents(
        List<BattleEvent> destination,
        IReadOnlyList<BattleEvent> source)
    {
        foreach (var battleEvent in source)
            destination.Add(battleEvent with { Order = destination.Count });
    }

    private static string BuildPlanningFingerprint(
        BattleState state,
        string participantId)
    {
        var builder = new StringBuilder(512);
        builder.Append(state.Turn).Append('|')
            .Append((int)state.Phase).Append('|')
            .Append((int)state.Outcome).Append('|');

        foreach (var actor in state.Allies.Concat(state.Enemies))
        {
            builder.Append(actor.InstanceId).Append(':')
                .Append(actor.CurrentHp).Append(':')
                .Append(actor.JustGuardCount).Append(':')
                .Append(actor.Block.Sum).Append(':')
                .AppendJoin(',', actor.AttackSingle.HitAmounts).Append(':')
                .AppendJoin(',', actor.AttackRandom.HitAmounts).Append(':')
                .AppendJoin(',', actor.AttackAll.HitAmounts).Append(':');
            foreach (var status in actor.Statuses.OrderBy(pair => pair.Key, StringComparer.Ordinal))
                builder.Append(status.Key).Append('=').Append(status.Value).Append(',');
            builder.Append('|');
        }

        foreach (var participant in BattleParticipantAccess.EffectiveParticipants(state))
        {
            builder.Append(participant.ParticipantId).Append(':')
                .Append(participant.Energy).Append(':')
                .Append(participant.EnergyPerTurn).Append(':')
                .Append(participant.DrawPerTurn).Append(':')
                .Append(participant.TargetAllyIndex).Append(':')
                .Append(participant.TargetEnemyIndex).Append(':')
                .Append(participant.ComboCount).Append(':')
                .Append(participant.MaxComboThisTurn).Append(':')
                .Append(participant.ComboGauge).Append(':')
                .Append(participant.LastPlayedOrigCost).Append(':')
                .Append(participant.NextCardComboFreePass).Append(':')
                .Append(participant.WildUsedInCurrentCombo).Append(':')
                .Append(participant.CardUseLockedThisTurn).Append(':');
            AppendCards(builder, participant.Hand);
            AppendCards(builder, participant.DrawPile);
            AppendCards(builder, participant.DiscardPile);
            AppendCards(builder, participant.ExhaustPile);
            AppendCards(builder, participant.SummonHeld);
            AppendCards(builder, participant.PowerCards);
            foreach (var potion in participant.Backpack.Items)
                builder.Append("potion=").Append(potion).Append(',');
            foreach (string relic in participant.OwnedRelicIds)
                builder.Append("relic=").Append(relic).Append(',');
            foreach (var usage in participant.CardUsesThisTurn
                         .OrderBy(pair => pair.Key, StringComparer.Ordinal))
                builder.Append(usage.Key).Append('=').Append(usage.Value).Append(',');
            foreach (var usage in participant.CharacterSkillUsesThisTurn
                         .OrderBy(pair => pair.Key, StringComparer.Ordinal))
                builder.Append("skill:").Append(usage.Key).Append('=')
                    .Append(usage.Value).Append(',');
            foreach (var usage in participant.PotionUsesThisTurn
                         .OrderBy(pair => pair.Key, StringComparer.Ordinal))
                builder.Append("potion:").Append(usage.Key).Append('=')
                    .Append(usage.Value).Append(',');
            builder.Append('|');
        }

        builder.Append("focus=").Append(participantId);
        return builder.ToString();
    }

    private static void AppendCards(
        StringBuilder builder,
        ImmutableArray<BattleCardInstance> cards)
    {
        builder.Append('[');
        foreach (var card in cards)
        {
            builder.Append(card.InstanceId).Append('/')
                .Append(card.CardDefinitionId).Append('/')
                .Append(card.IsUpgraded).Append('/')
                .Append(card.KeigyoUses).Append('/')
                .Append(card.CostOverride).Append('/')
                .Append(card.PoolClassOverride).Append('/');
            foreach (var modifier in card.EffectiveCostModifiers)
                builder.Append(modifier.Amount).Append('@')
                    .Append((int)modifier.Duration).Append('@')
                    .Append(modifier.SourceId).Append(',');
            builder.Append(';');
        }
        builder.Append(']');
    }
}

public sealed record BattleCpuPlanningResult(
    BattleState State,
    ImmutableArray<CpuCommittedAction> Actions,
    ImmutableArray<CpuPlanningStop> Stops,
    ImmutableArray<string> InitializedParticipantIds)
{
    /// <summary>
    /// Exact state from which the first planning timeline item was committed.
    /// It includes participant initialization and Ready participants reopened
    /// by the external state change that triggered this planning pass.
    /// </summary>
    public BattleState? StateBeforePlanning { get; init; }

    public ImmutableArray<string> ReopenedParticipantIds { get; init; } =
        ImmutableArray<string>.Empty;
}

internal sealed record ReopenedCpuParticipants(
    BattleState State,
    ImmutableArray<string> ParticipantIds);

/// <summary>A journal-ready description of one fully completed CPU card play.</summary>
public sealed record CpuCommittedAction(
    string ParticipantId,
    string ActorInstanceId,
    string CardInstanceId,
    string CardDefinitionId,
    int PaidEnergy,
    int? TargetEnemyIndex,
    int? TargetAllyIndex,
    string DebugReason,
    ImmutableArray<BattleEvent> Events)
{
    /// <summary>
    /// 戦技・奥義を使った行動の時の技の ID（"tactical"・"ultimate" など）。カードを使った行動では null。
    /// この時 CardInstanceId・CardDefinitionId は空で、CardSnapshot は null。
    /// </summary>
    public string? SkillId { get; init; }

    /// <summary>The battle turn on which this decision was committed.</summary>
    public int Turn { get; init; }
    public int? BackpackItemId { get; init; }
    public CpuBackpackInput? BackpackInput { get; init; }
    public BattleCardInstance? CardSnapshot { get; init; }
    public CardCostBreakdown? CostBreakdown { get; init; }
    public int UsesBefore { get; init; }
    public long RevisionBefore { get; init; }
    public long RevisionAfter { get; init; }
    public ImmutableArray<string> TargetActorInstanceIds { get; init; } = [];
    public ImmutableArray<string> SelectedInstanceIds { get; init; } = [];
    public CpuCommittedIntentDelta IntentDelta { get; init; } =
        CpuCommittedIntentDelta.Empty;
    public CpuCommittedActorContext ActorContext { get; init; } = new(0, 0, 0);

    /// <summary>
    /// Exact decision-time states used only by the Server replay projection.
    /// They are observational metadata and are never fed back into game rules.
    /// </summary>
    public BattleState? StateBefore { get; init; }
    public BattleState? StateAfter { get; init; }
    public ImmutableArray<string> ReopenedParticipantIds { get; init; } = [];

    /// <summary>
    /// Monotonic position in the combined action/Ready-stop planning timeline.
    /// A negative value identifies legacy/manual results without ordering metadata.
    /// </summary>
    public long PlanningOrdinal { get; init; } = -1;
}

public sealed record CpuCommittedIntentDelta(
    ImmutableArray<AttackHit> AddedSingleHits,
    ImmutableArray<AttackHit> AddedRandomHits,
    ImmutableArray<AttackHit> AddedAllHits,
    int BlockSumDelta,
    int BlockAddCountDelta)
{
    public static CpuCommittedIntentDelta Empty { get; } = new([], [], [], 0, 0);
}

public sealed record CpuCommittedActorContext(
    int Strength,
    int Weak,
    int Dexterity)
{
    public int AttackPower { get; init; }
    public int DefensePower { get; init; }
    public int Vigor { get; init; }
    public ActorPhase Phase { get; init; }
}

public sealed record CpuPlanningStop(
    string ParticipantId,
    CpuPlanningStopReason Reason,
    int PlaysCommitted)
{
    /// <summary>Monotonic position shared with <see cref="CpuCommittedAction"/>.</summary>
    public long PlanningOrdinal { get; init; } = -1;

    /// <summary>Exact states immediately before and after this CPU became Ready.</summary>
    public BattleState? StateBefore { get; init; }
    public BattleState? StateAfter { get; init; }
}

public enum CpuPlanningStopReason
{
    NoLegalAction = 0,
    ActorUnavailable = 1,
    PerActorPlayCap = 2,
    TotalPlayCap = 3,
    RepeatedState = 4,

    /// <summary>
    /// 使えるカード・戦技が残っているが、探索が「これ以上は使わない方が良い」と決めて終えた（2026-12-13〜）。
    /// 温存・位相の維持・カースを抱える、などの判断。
    /// </summary>
    PlanComplete = 5,
}
