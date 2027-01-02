using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// カード制御の敵のターン開始処理と行動計画。
/// docs/proposed-enemy-card-ai-and-character-stats.md §2-2a:
/// - 敵はターン開始時（プレイヤー行動前）に手札からカードを選んで使用する。
/// - 選択は味方CPUと同じターン内探索（<see cref="CpuTurnSearch"/>。2026-12-13〜）を共通利用する。
///   探索の上限を超えた時だけ、今までの <see cref="CpuCardPlayPolicy"/> の比較規則（貪欲法）で決める。
/// - カード使用は <see cref="BattleEngine"/> の通常カード処理（コスト・コンボ・使用回数・カード移動・
///   手札系即時効果）を共通利用し、戦場効果は予測として <see cref="CombatActor.PlannedEffects"/> へ予約する。
/// - 予約した戦場効果は敵の行動時（<see cref="EnemyAttackingResolver"/>）に実行する。
/// </summary>
internal static class EnemyCardPlanner
{
    /// <summary>1 体 1 ターンの安全上限（味方CPUと同値）。</summary>
    public const int MaxPlaysPerEnemy = BattleCpuPlanningCoordinator.MaxPlaysPerActor;

    public const string ParticipantIdPrefix = "enemy:";

    /// <summary>
    /// 敵カード使用時に適用せず予約する戦場効果。これ以外（ドロー・捨て・コスト変更・
    /// エナジー等の手札／資源系）は予約時に即時処理する。
    /// </summary>
    public static bool IsDeferredBattlefieldAction(string action) => action is
        "attack" or "block" or "buff" or "debuff" or "dispelBuff" or "dispelDebuff" or "heal" or "selfDamage" or "summon";

    /// <summary>
    /// 相手のデッキへカードを混ぜる addCard（scope: all / side: enemy。カースを押し付ける行動、2026-12-05〜）。
    /// 敵が使うと、行動時にプレイヤーの山札・捨札へ入る（そのバトルの間だけ）。
    /// </summary>
    public static bool IsAddCardToOpponent(Cards.CardEffect effect) =>
        effect.Action == "addCard" && effect.Side == Cards.EffectSide.Enemy;

    /// <summary>効果単位の判定。相手に混ぜる addCard は戦場効果として予約する（自分の山に足す addCard は即時）。</summary>
    public static bool IsDeferredBattlefieldEffect(Cards.CardEffect effect) =>
        IsDeferredBattlefieldAction(effect.Action) || IsAddCardToOpponent(effect);

    public static bool IsCardControlled(CombatActor actor, DataCatalog catalog) =>
        actor.Side == ActorSide.Enemy
        && catalog.TryGetEnemy(actor.DefinitionId, out var def)
        && def.IsCardControlled;

    /// <summary>
    /// 生存中のカード制御敵に参加者状態が無ければ作る（デッキ展開とシャッフルのみ。ドローは
    /// ターン開始処理で行う）。既存参加者はリセットしない。
    /// </summary>
    public static BattleState EnsureEnemyParticipants(
        BattleState state, IRng rng, DataCatalog catalog,
        IReadOnlyDictionary<string, IReadOnlyList<string>>? drawOrder = null)
    {
        var result = state;
        foreach (var enemy in state.Enemies.OrderBy(actor => actor.SlotIndex))
        {
            if (!enemy.IsAlive) continue;
            if (!catalog.TryGetEnemy(enemy.DefinitionId, out var def) || !def.IsCardControlled)
                continue;
            if (TryGetParticipant(result, enemy.InstanceId, out _))
                continue;

            var cards = new List<BattleCardInstance>();
            int ordinal = 0;
            foreach (var entry in def.EffectiveDeck)
            {
                for (int copy = 0; copy < entry.Count; copy++)
                {
                    cards.Add(new BattleCardInstance(
                        $"{enemy.InstanceId}_card_{ordinal++}",
                        entry.CardId,
                        entry.Upgraded,
                        null));
                }
            }
            var deck = cards.ToArray();
            for (int i = deck.Length - 1; i > 0; i--)
            {
                int j = rng.NextInt(0, i + 1);
                (deck[i], deck[j]) = (deck[j], deck[i]);
            }
            if (drawOrder is not null && drawOrder.TryGetValue(def.Id, out var order))
                deck = ArrangeDrawOrder(deck, order, def.Id);

            var participant = new BattleParticipantState(
                ParticipantId: ParticipantIdPrefix + enemy.InstanceId,
                ActorInstanceId: enemy.InstanceId,
                ControllerKind: BattleParticipantControllerKind.Cpu,
                OwnerPlayerSlot: null,
                CharacterId: def.Id,
                TargetAllyIndex: null,
                TargetEnemyIndex: null,
                Energy: Math.Max(0, def.InitialEnergy),
                EnergyPerTurn: Math.Max(0, def.EnergyPerTurn),
                DrawPerTurn: Math.Max(0, def.DrawPerTurn),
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
                OwnedRelicIds: ImmutableArray<string>.Empty,
                Backpack: BackpackState.Empty,
                PotionUsesThisTurn: ImmutableDictionary<string, int>.Empty,
                PendingCardPlay: null,
                IsReady: true);
            result = result with
            {
                EnemyParticipants = result.EnemyParticipants.IsDefault
                    ? ImmutableArray.Create(participant)
                    : result.EnemyParticipants.Add(participant),
            };
        }
        return result;
    }

    /// <summary>
    /// 山札の上（先に引く側）を order のカード ID の順に並べる（チュートリアル用。デッキの中身は変えない）。
    /// order に無いカードはその後ろに、元の並びのまま続ける。
    /// </summary>
    private static BattleCardInstance[] ArrangeDrawOrder(
        BattleCardInstance[] deck, IReadOnlyList<string> order, string enemyId)
    {
        var rest = deck.ToList();
        var arranged = new List<BattleCardInstance>(deck.Length);
        foreach (var cardId in order)
        {
            int index = rest.FindIndex(card => card.CardDefinitionId == cardId);
            if (index < 0)
                throw new InvalidOperationException(
                    $"enemy '{enemyId}' のデッキに、並べる指定のカード '{cardId}' が足りません");
            arranged.Add(rest[index]);
            rest.RemoveAt(index);
        }
        arranged.AddRange(rest);
        return arranged.ToArray();
    }

    /// <summary>
    /// 全カード制御敵のターン開始処理（前ターン手札の整理・エナジー加算・ドロー）と計画を
    /// Slot 順に行う。戦闘決着済み・PlayerInput 以外では何もしない。
    /// </summary>
    public static (BattleState State, IReadOnlyList<BattleEvent> Events) StartTurnAndPlan(
        BattleState state, IRng rng, DataCatalog catalog)
        => StartTurnAndPlan(state, rng, catalog, CpuSearchLimits.Current);

    /// <param name="limits">探索の上限（テストが小さい上限で貪欲法への切り替えを確かめる時に渡す）。</param>
    internal static (BattleState State, IReadOnlyList<BattleEvent> Events) StartTurnAndPlan(
        BattleState state, IRng rng, DataCatalog catalog, CpuSearchLimits limits)
        => StartTurnAndPlan(state, rng, catalog, new CpuPlanningSession(limits));

    /// <param name="session">探索の上限と時間の歯止め（テストが時計を差し替える時に渡す）。</param>
    internal static (BattleState State, IReadOnlyList<BattleEvent> Events) StartTurnAndPlan(
        BattleState state, IRng rng, DataCatalog catalog, CpuPlanningSession session)
    {
        var events = new List<BattleEvent>();
        if (state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
            || state.Phase != BattlePhase.PlayerInput)
            return (state, events);

        // 再生用記録は毎ターン作り直す（前後スナップショットへ前ターン分を入れ子にしない）。
        var result = EnsureEnemyParticipants(state, rng, catalog) with
        {
            EnemyPlanningActions = ImmutableArray<CpuCommittedAction>.Empty,
        };
        if (result.EnemyParticipants.IsDefaultOrEmpty)
            return (result, events);
        var actions = ImmutableArray.CreateBuilder<CpuCommittedAction>();

        var enemyIds = result.Enemies
            .OrderBy(actor => actor.SlotIndex)
            .Select(actor => actor.InstanceId)
            .ToArray();
        foreach (var enemyId in enemyIds)
        {
            var actor = FindEnemy(result, enemyId);
            if (actor is null || !actor.IsAlive) continue;
            if (!catalog.TryGetEnemy(actor.DefinitionId, out var def) || !def.IsCardControlled)
                continue;
            if (!TryGetParticipant(result, enemyId, out var participant))
                continue;

            result = StartTurn(result, participant, actor, def, rng, catalog, events);
            result = Plan(result, enemyId, def, rng, catalog, session, events, actions);
            if (result.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending)
                break;
            result = PlanSkills(result, enemyId, def, events, actions);
        }
        return (result with { EnemyPlanningActions = actions.ToImmutable() }, events);
    }

    // 公開ゲージと周期から技だけを予約。仮の次ターンでは敵のカード探索を行わない。
    internal static BattleState PreviewSkills(BattleState state, string enemyId, EnemyDefinition def) =>
        PlanSkills(state, enemyId, def, [], ImmutableArray.CreateBuilder<CpuCommittedAction>());

    internal static BattleState PlanSkills(
        BattleState state, string enemyId, EnemyDefinition def,
        List<BattleEvent> events, ImmutableArray<CpuCommittedAction>.Builder actions)
    {
        if (def.TacticalSkill is null && def.UltimateSkill is null) return state;
        if (FindEnemy(state, enemyId) is not { IsAlive: true, Side: ActorSide.Enemy } actor
            || SleepRules.CharacterSkillsRestricted(actor)
            || !TryGetParticipant(state, enemyId, out var participant))
            return state;

        // 前倒しで予約済みなら、カードで再びゲージが溜まっても二重に判定しない。
        if (!participant.UsedCharacterSkillIdsThisTurn.IsEmpty) return state;
        // カードの計画で得たゲージまで使える。奥義の分を先に確保し、予約順は戦技→奥義。
        bool Available(string id, EnemySkillDefinition skill, int reserved = 0) =>
            participant.ComboGauge - reserved >= (skill.GaugeCost ?? 0)
            && Cards.UseLimit.Reason(BattleParticipantAccess.ProjectDetachedToRoot(state, participant),
                actor, "skill:" + id, skill.Limit, skill.UseCondition) == null;

        var ultimate = def.UltimateSkill;
        if (ultimate != null && !Available(BattleEngine.UltimateSkillId, ultimate)) ultimate = null;
        if (def.TacticalSkill is { } tactical
            && Available(BattleEngine.TacticalSkillId, tactical, ultimate?.GaugeCost ?? 0))
            Reserve(BattleEngine.TacticalSkillId, tactical);
        if (ultimate != null) Reserve(BattleEngine.UltimateSkillId, ultimate);
        return state;

        void Reserve(string id, EnemySkillDefinition skill)
        {
            var before = state;
            var actorBefore = actor;
            if (skill.Limit is { } limit) state = limit.Spend(state, actor, "skill:" + id);
            int cost = skill.GaugeCost ?? 0;
            participant = participant with
            {
                ComboGauge = participant.ComboGauge - cost,
                UsedCharacterSkillIdsThisTurn = participant.UsedCharacterSkillIdsThisTurn.Add(id),
                CharacterSkillUsesThisTurn = participant.CharacterSkillUsesThisTurn.SetItem(id, 1),
            };
            state = ReplaceParticipant(state, participant);
            var projected = BattleParticipantAccess.ProjectDetachedToRoot(state, participant);
            var source = BattleEngine.CharacterSkillSource(actor, id);
            var planned = actor.PlannedEffects.ToBuilder();
            for (int i = 0; i < skill.Effects.Count; i++)
            {
                var effect = skill.Effects[i];
                if (projected.ComboCount < effect.ComboMin || projected.MaxComboThisTurn < effect.MaxComboMin
                    || !EffectConditionEvaluator.IsMet(projected, actor, effect)) continue;
                if (!ChargeRules.Pay(ref state, ref actor, ref effect)) continue;
            for (int n = 0; n < effect.Repeat; n++)
                planned.Add(new PlannedCardEffect(EffectApplier.ResolveAmountAtUse(effect with { Repeat = 1 }, projected, actor),
                    source with { EffectIndex = i, Scope = effect.Scope.ToString().ToLowerInvariant() }));
            }
            actor = actor with { PlannedEffects = planned.ToImmutable() };
            state = ReplaceEnemy(state, enemyId, _ => actor);

            var use = BattleEngine.SkillActivation(actor, id, skill.Name, cost, source);
            ImmutableArray<BattleEvent> skillEvents = cost == 0 ? [use] :
                [use, new BattleEvent(BattleEventKind.ComboGaugeChanged, 1, enemyId,
                    Amount: -cost, Note: $"remaining={participant.ComboGauge}", Source: source)];
            foreach (var e in skillEvents) events.Add(e with { Order = events.Count });
            actions.Add(new CpuCommittedAction(participant.ParticipantId, enemyId, "", "", 0,
                null, null, skill.TriggerText, skillEvents)
            {
                SkillId = id,
                Turn = state.Turn,
                RevisionBefore = before.ActionRevision,
                RevisionAfter = state.ActionRevision,
                StateBefore = before,
                StateAfter = state,
                IntentDelta = BuildPlannedIntentDelta(before, actorBefore, actor),
                PlanningOrdinal = actions.Count,
            });
        }
    }

    private static BattleState StartTurn(
        BattleState state,
        BattleParticipantState participant,
        CombatActor actor,
        EnemyDefinition def,
        IRng rng,
        DataCatalog catalog,
        List<BattleEvent> events)
    {
        var savedRoot = BattleParticipantAccess.CaptureRootResources(
            state, BattleParticipantAccess.GetPrimary(state));
        var projected = BattleParticipantAccess.ProjectDetachedToRoot(state, participant);

        // 前ターンの手札整理（待機以外は捨札へ）とターン限定状態のリセットは、
        // 味方参加者と同じターン終了規則を使う。敵の手札は敵ターン後に見えないため、
        // 次の計画直前にまとめて処理する。
        projected = BattleParticipantTurnLifecycle.ApplyTurnEndToProjectedRoot(
            projected, actor, catalog);
        projected = ComboTurnBoundaryRules.ResetAtTurnStart(projected);
        projected = projected with
        {
            Energy = EnergyMath.RefillTo(projected.Energy, projected.EnergyMax),
        };
        projected = DrawHelper.Draw(
            projected,
            projected.DrawPerTurn,
            rng,
            Math.Max(1, def.HandLimit),
            actor,
            out _,
            out int shuffled, catalog: catalog);
        if (shuffled > 0)
        {
            events.Add(new BattleEvent(
                BattleEventKind.Shuffle,
                Order: events.Count,
                CasterInstanceId: actor.InstanceId,
                TargetInstanceId: actor.InstanceId,
                Amount: shuffled));
        }

        var updated = BattleParticipantAccess.CaptureRootResources(projected, participant)
            with { CpuCardPlaysThisTurn = 0 };
        var restored = BattleParticipantAccess.RestoreRoot(projected, savedRoot);
        restored = ReplaceParticipant(restored, updated);
        // 予約は毎ターン作り直す（通常は実行時に空になっている）。
        return ReplaceEnemy(restored, actor.InstanceId, a => a with
        {
            PlannedEffects = ImmutableArray<PlannedCardEffect>.Empty,
        });
    }

    /// <summary>
    /// 敵 1 体が手札の 1 枚を使う（＝計画する。戦場効果は予約だけ）。本番の計画も、探索の中の試し打ちも、ここを通る。
    /// 敵参加者を root へ投影してエンジンの通常のカード処理に掛け、終わったら root を元へ戻す。
    /// </summary>
    internal static (BattleState State, IReadOnlyList<BattleEvent> Events) ApplyCard(
        BattleState state, string enemyId, int handIndex, IRng rng, DataCatalog catalog)
    {
        if (!TryGetParticipant(state, enemyId, out var participant))
            throw new InvalidOperationException(
                $"Enemy '{enemyId}' has no card participant.");
        var savedRoot = BattleParticipantAccess.CaptureRootResources(
            state, BattleParticipantAccess.GetPrimary(state));
        var projected = BattleParticipantAccess.ProjectDetachedToRoot(state, participant);
        var (afterPlay, playEvents) = BattleEngine.PlanEnemyCard(
            projected, enemyId, handIndex, rng, catalog);
        var updated = BattleParticipantAccess.CaptureRootResources(afterPlay, participant)
            with { CpuCardPlaysThisTurn = participant.CpuCardPlaysThisTurn + 1 };
        var result = BattleParticipantAccess.RestoreRoot(afterPlay, savedRoot);
        return (ReplaceParticipant(result, updated), playEvents);
    }

    private static BattleState Plan(
        BattleState state,
        string enemyId,
        EnemyDefinition def,
        IRng rng,
        DataCatalog catalog,
        CpuPlanningSession session,
        List<BattleEvent> events,
        ImmutableArray<CpuCommittedAction>.Builder actions)
    {
        var result = state;
        CpuTurnPlan? plan = null;
        int planStep = 0;
        // この敵がこのターンに使ったノードの数（敵の計画はターンに 1 回なので、状態には残さない）。
        int searchNodes = 0;
        // 探索の上限を超えたら、この敵のこのターンの残りは貪欲法で決める。
        bool greedy = !session.Limits.SearchEnabled;
        for (int plays = 0; plays < MaxPlaysPerEnemy; plays++)
        {
            var actor = FindEnemy(result, enemyId);
            if (actor is null || !actor.IsAlive) break;
            if (!TryGetParticipant(result, enemyId, out var participant)) break;

            var projected = BattleParticipantAccess.ProjectDetachedToRoot(result, participant);

            // ---- 次の 1 枚を決める ----
            int handIndex = -1;
            string debugReason = string.Empty;
            CpuPlannedStep? step = null;
            for (int attempt = 0; attempt < 2 && !greedy && handIndex < 0; attempt++)
            {
                if (plan is null || (planStep >= plan.Steps.Length && plan.MayContinue))
                {
                    plan = RunSearch(
                        result, enemyId, def, catalog, session, ref searchNodes, out var fallbackReason);
                    planStep = 0;
                    if (plan is null)
                    {
                        greedy = true;
                        if (fallbackReason is { } reason)
                        {
                            CpuSearchStatistics.Current?.RecordFallback(reason);
                            // 時間切れは不具合ではないが、機械が遅い・混んでいる合図なので外へ知らせる（不具合は、起きた所で知らせている）。
                            if (reason == CpuSearchFallbackReason.TimeUp)
                                CpuSearchDiagnostics.Report(reason, enemyId, isEnemy: true, exception: null);
                        }
                        break;
                    }
                }
                if (planStep >= plan.Steps.Length)
                    break;
                var candidate = plan.Steps[planStep];
                if (candidate.Kind == CpuPlannedStepKind.Skill)
                {
                    step = candidate;
                    break;
                }
                handIndex = IndexOfCard(participant.Hand, candidate.CardInstanceId);
                if (handIndex < 0)
                {
                    // 計画したカードが手札に無い（ランダムな効果で動いた）: 今の状態から計画し直す。
                    plan = null;
                    continue;
                }
                step = candidate;
                debugReason = $"search; value={plan.Value:0.#}; step={planStep + 1}/{plan.Steps.Length}";
            }
            if (step?.Kind == CpuPlannedStepKind.Skill)
            {
                // 探索で確認した戦技→奥義の組を通常と同じ処理でまとめて予約する。
                int count = actions.Count;
                result = PlanSkills(result, enemyId, def, events, actions);
                int reserved = actions.Count - count;
                planStep += reserved;
                if (reserved == 0 || planStep > plan!.Steps.Length
                    || CpuStateFingerprint.Compute(result) != plan.Steps[planStep - 1].PredictedFingerprint)
                    plan = null;
                plays--; // 通常札の上限には数えない。
                continue;
            }
            if (greedy)
            {
                var decision = CpuCardPlayPolicy.ChooseNextForEnemy(
                    projected, participant, actor, def, catalog);
                if (decision is null) break;
                handIndex = decision.HandIndex;
                debugReason = decision.DebugReason;
            }
            if (handIndex < 0) break;

            var stateBefore = result;
            var cardSnapshot = projected.Hand[handIndex];
            catalog.TryGetCard(cardSnapshot.CardDefinitionId, out var cardDefinition);
            var costBreakdown = cardDefinition is null
                ? null
                : BattleCardCostCalculator.EvaluateForHand(
                    projected, cardSnapshot, cardDefinition, actor);
            int usesBefore = projected.CardUsesThisTurn.GetValueOrDefault(cardSnapshot.CardDefinitionId);

            BattleState afterCard;
            IReadOnlyList<BattleEvent> playEvents;
            try
            {
                (afterCard, playEvents) = ApplyCard(result, enemyId, handIndex, rng, catalog);
            }
            catch (InvalidOperationException exception)
                when (step is not null && !session.Limits.ThrowOnSearchError)
            {
                CpuSearchDiagnostics.Report(
                    CpuSearchFallbackReason.StepRejected, enemyId, isEnemy: true, exception);
                // 探索が選んだ手を本番のエンジンが受け付けなかった（探索の不具合）。戦闘は止めず、
                // この敵のこのターンの残りは貪欲法で決める。状態は何も変わっていないので、同じ所からやり直す
                // （貪欲法が選んだ手は step が無いので、ここへは 1 回しか来ない）。
                greedy = true;
                plan = null;
                CpuSearchStatistics.Current?.RecordFallback(CpuSearchFallbackReason.StepRejected);
                plays--;
                continue;
            }
            result = afterCard;
            foreach (var ev in playEvents)
                events.Add(ev with { Order = events.Count });
            CpuSearchStatistics.Current?.RecordAction(decidedBySearch: step is not null);

            if (step is not null)
            {
                planStep++;
                // 引いた・ランダムな効果が出た・読みと違う結果になった時は、今の手札から計画し直す。
                if (CpuPlanningSession.NeedsReplan(stateBefore, result, step, enemyId, isEnemy: true))
                    plan = null;
            }

            var actorAfter = FindEnemy(result, enemyId) ?? actor;
            actions.Add(new CpuCommittedAction(
                participant.ParticipantId,
                enemyId,
                cardSnapshot.InstanceId,
                cardSnapshot.CardDefinitionId,
                costBreakdown?.PayableCost ?? 0,
                TargetEnemyIndex: null,
                TargetAllyIndex: null,
                debugReason,
                playEvents.ToImmutableArray())
            {
                Turn = stateBefore.Turn,
                CardSnapshot = cardSnapshot,
                CostBreakdown = costBreakdown,
                UsesBefore = usesBefore,
                RevisionBefore = stateBefore.ActionRevision,
                RevisionAfter = result.ActionRevision,
                IntentDelta = BuildPlannedIntentDelta(stateBefore, actor, actorAfter),
                ActorContext = new CpuCommittedActorContext(
                    actor.GetStatus("strength"),
                    actor.GetStatus("weak"),
                    actor.GetStatus("dexterity"))
                {
                    AttackPower = actor.AttackPower,
                    DefensePower = actor.DefensePower,
                    Vigor = actor.GetStatus("vigor"),
                    Phase = actor.Phase,
                },
                StateBefore = stateBefore,
                StateAfter = result,
                PlanningOrdinal = actions.Count,
            });
        }
        return result;
    }

    /// <summary>
    /// この敵の、このターンの残りの計画を探索で作る。使ったノードの数は searchNodes に足す。
    /// 探索を使えない時（上限を超えた・時間切れ・1 手目を読み切れなかった・想定外の例外）は null（＝貪欲法で決める）。
    /// </summary>
    private static CpuTurnPlan? RunSearch(
        BattleState state,
        string enemyId,
        EnemyDefinition def,
        DataCatalog catalog,
        CpuPlanningSession session,
        ref int searchNodes,
        out CpuSearchFallbackReason? fallbackReason)
    {
        fallbackReason = null;
        var limits = session.Limits;
        if (!limits.SearchEnabled)
            return null;
        if (session.TimeUp || searchNodes >= limits.MaxNodesPerTurn)
        {
            fallbackReason = session.TimeUp
                ? CpuSearchFallbackReason.TimeUp
                : CpuSearchFallbackReason.TurnNodeBudget;
            return null;
        }

        int budget = limits.MaxNodesPerTurn - searchNodes;
        CpuTurnPlan plan;
        try
        {
            plan = CpuTurnSearch.PlanEnemy(
                state, enemyId, def, catalog, limits, budget, session.TimeUpCheck);
        }
        catch (Exception exception) when (!limits.ThrowOnSearchError)
        {
            CpuSearchDiagnostics.Report(
                CpuSearchFallbackReason.SearchError, enemyId, isEnemy: true, exception);
            fallbackReason = CpuSearchFallbackReason.SearchError;
            return null;
        }

        CpuSearchStatistics.Current?.RecordPlan(isEnemy: true, plan);
        searchNodes += plan.NodesUsed;
        if (plan.Incomplete || session.TimeUp)
        {
            fallbackReason = session.TimeUp
                ? CpuSearchFallbackReason.TimeUp
                : budget < limits.MaxNodesPerPlan
                    ? CpuSearchFallbackReason.TurnNodeBudget
                    : CpuSearchFallbackReason.PlanIncomplete;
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

    /// <summary>
    /// このカード使用で新たに予約した攻撃・ブロックを、味方CPUの行動記録と同じ形で返す
    /// （行動再生の「予定」表示用。値は予約時点の能力値で評価）。
    /// </summary>
    private static CpuCommittedIntentDelta BuildPlannedIntentDelta(
        BattleState state, CombatActor before, CombatActor after)
    {
        var added = after.PlannedEffects.Skip(before.PlannedEffects.Length)
            .Select(planned => (planned.Source, Effect: EffectApplier.ResolveActorStatAtExecution(
                planned.Effect, state, after)))
            .ToArray();
        ImmutableArray<AttackHit> Hits(Cards.EffectScope scope) => added
            .Where(item => item.Effect.Action == "attack" && item.Effect.Scope == scope)
            .Select(item => new AttackHit(item.Effect.Amount, item.Source, DamageCauseChain.Empty))
            .ToImmutableArray();
        var blocks = added.Where(item => item.Effect.Action == "block").ToArray();
        return new CpuCommittedIntentDelta(
            Hits(Cards.EffectScope.Single),
            Hits(Cards.EffectScope.Random),
            Hits(Cards.EffectScope.All),
            BlockSumDelta: blocks.Sum(item => item.Effect.Amount),
            BlockAddCountDelta: blocks.Length);
    }

    public static bool TryGetParticipant(
        BattleState state, string enemyInstanceId, out BattleParticipantState participant)
    {
        if (!state.EnemyParticipants.IsDefaultOrEmpty)
        {
            foreach (var candidate in state.EnemyParticipants)
            {
                if (string.Equals(
                        candidate.ActorInstanceId, enemyInstanceId, StringComparison.Ordinal))
                {
                    participant = candidate;
                    return true;
                }
            }
        }
        participant = null!;
        return false;
    }

    internal static BattleState ReplaceParticipant(
        BattleState state, BattleParticipantState participant)
    {
        for (int i = 0; i < state.EnemyParticipants.Length; i++)
        {
            if (string.Equals(
                    state.EnemyParticipants[i].ParticipantId,
                    participant.ParticipantId,
                    StringComparison.Ordinal))
            {
                return state with
                {
                    EnemyParticipants = state.EnemyParticipants.SetItem(i, participant),
                };
            }
        }
        throw new InvalidOperationException(
            $"Enemy participant '{participant.ParticipantId}' does not exist.");
    }

    private static CombatActor? FindEnemy(BattleState state, string instanceId)
    {
        foreach (var enemy in state.Enemies)
            if (string.Equals(enemy.InstanceId, instanceId, StringComparison.Ordinal))
                return enemy;
        return null;
    }

    private static BattleState ReplaceEnemy(
        BattleState state, string instanceId, Func<CombatActor, CombatActor> update)
    {
        for (int i = 0; i < state.Enemies.Length; i++)
        {
            if (string.Equals(state.Enemies[i].InstanceId, instanceId, StringComparison.Ordinal))
                return state with { Enemies = state.Enemies.SetItem(i, update(state.Enemies[i])) };
        }
        return state;
    }
}
