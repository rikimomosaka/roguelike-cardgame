using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// Resolves the Guardian-specific mitigation that is allowed only for enemy
/// Attack hits. Ordinary Cover spends Block, selected Guardians also take HP damage.
/// </summary>
internal static class GuardianCombatRules
{
    // 入力中に選択した個体を記録。READY 後の配列の詰め直しや効果の一時的な対象変更には追従しない。
    internal static BattleState FollowSelection(BattleState state, string actorId, int? index)
    {
        var guard = state.Allies.FirstOrDefault(a => a.InstanceId == actorId);
        if (guard?.CharacterClass != CharacterClass.Guardian) return state;
        var targetId = guard.IsAlive && index is int i && i >= 0 && i < state.Allies.Length &&
            state.Allies[i] is { IsAlive: true, CharacterClass: not CharacterClass.Guardian } target
            ? target.InstanceId : null;
        return targetId == guard.GuardTargetInstanceId ? state : state with
        {
            Allies = state.Allies.Replace(guard, guard with { GuardTargetInstanceId = targetId }),
        };
    }

    internal static BattleState SelectForCpu(BattleState state, string actorId)
    {
        var guard = state.Allies.FirstOrDefault(a => a.InstanceId == actorId);
        if (guard is not { IsAlive: true, CharacterClass: CharacterClass.Guardian }) return state;
        var candidates = state.Allies.Where(a => a.IsAlive && a.CharacterClass != CharacterClass.Guardian);
        var target = candidates.FirstOrDefault(a => a.InstanceId == guard.GuardTargetInstanceId)
            ?? candidates.MaxBy(a => a.SlotIndex);
        var owner = state.Participants.First(p => p.ActorInstanceId == actorId);
        int index = state.Allies.IndexOf(target ?? guard);
        state = BattleParticipantAccess.Replace(state, owner with { TargetAllyIndex = index });
        return FollowSelection(state, actorId, index);
    }

    internal static BattleState EndGuarding(BattleState state)
    {
        foreach (var actor in state.Allies)
            if (actor.GuardTargetInstanceId != null)
                state = state with { Allies = state.Allies.Replace(actor, actor with { GuardTargetInstanceId = null }) };
        return state;
    }

    internal static BattleState ClearDownedSelections(BattleState state)
    {
        foreach (var actor in state.Allies)
            if (actor.GuardTargetInstanceId is { } id &&
                (!actor.IsAlive || !state.Allies.Any(a => a.InstanceId == id && a.IsAlive)))
                state = state with { Allies = state.Allies.Replace(actor, actor with { GuardTargetInstanceId = null }) };
        return state;
    }

    internal sealed record EnemyAttackResolution(
        BattleState State,
        CombatActor UpdatedTarget,
        IReadOnlyList<BattleEvent> Events,
        bool DiedNow,
        string? FullyBlockingActorInstanceId);

    public static EnemyAttackResolution ApplyEnemyAttack(
        BattleState state,
        CombatActor attacker,
        string targetInstanceId,
        int baseAmount,
        string scopeNote,
        int orderBase,
        DataCatalog catalog,
        IRng rng,
        int? hitIndex = null,
        HitContext? context = null)
    {
        int targetIndex = FindAllyIndex(state, targetInstanceId);
        if (targetIndex < 0)
            throw new System.InvalidOperationException(
                $"Enemy attack target '{targetInstanceId}' is not an allied actor.");

        var originalTarget = state.Allies[targetIndex];
        context ??= HitContext.Attack(CombatSource.Unattributed, hitIndex);
        int power = DealDamageHelper.CalculateTotalAttack(attacker, baseAmount);
        int totalAttack = DealDamageHelper.MarkedPower(originalTarget, power);
        if (totalAttack > power) originalTarget = originalTarget with { MarkTriggered = true };
        var s = state with { Allies = state.Allies.SetItem(targetIndex, originalTarget) };
        var blockEvents = new List<BattleEvent>();
        var reactions = new List<BattleEvent>();
        int reactionOrder = 0;

        // 本人と肩代わりで同じ処理。補充 → 判定 → 特性 → 実消費の順で、次の対象にも即座に反映する。
        BlockImpact BlockHit(CombatActor actor, int incoming)
        {
            bool direct = actor.InstanceId == targetInstanceId;
            if (context.DamageType == DamageType.Attack && incoming > 0)
            {
                // 既存の単発補充は本人のみ。ターン中の補充枠はかばう・護衛にも使う。
                if (direct && actor.NextAttackBlockLimit > 0)
                {
                    int gain = System.Math.Clamp(incoming - actor.EffectiveBlock(), 0, actor.NextAttackBlockLimit);
                    actor = Supplement(actor with { NextAttackBlockLimit = 0 }, gain, "nextAttackBlock");
                }
                if (actor.BlockReserve > 0)
                {
                    int gain = System.Math.Clamp(incoming - actor.EffectiveBlock(), 0, actor.BlockReserve);
                    actor = Supplement(actor with { BlockReserve = actor.BlockReserve - gain }, gain, "blockReserve");
                }
                (rng as AttackPreview)?.Meet(actor, incoming);
            }

            var impact = DealDamageHelper.MeasureBlock(actor, incoming);
            if (context.DamageType == DamageType.Attack && impact.Kind == GuardKind.JustGuard)
            {
                s = s with { Allies = s.Allies.SetItem(FindAllyIndex(s, actor.InstanceId),
                    actor with { JustGuardCount = actor.JustGuardCount + 1 }) };
                s = AwardJustGuard(s, actor, hitIndex, reactions, ref reactionOrder);
                s = CharacterTraitRuntime.FireForActor(s, actor.InstanceId, CharacterTraitTrigger.OnJustGuard,
                    catalog, rng, reactions, ref reactionOrder);
                actor = s.Allies[FindAllyIndex(s, actor.InstanceId)];
                if (actor.PreserveBlockThisTurn) impact = impact with { Consumed = 0 };
            }
            if (direct || impact.Absorbed > 0)
                s = s with { Allies = s.Allies.SetItem(FindAllyIndex(s, actor.InstanceId),
                    DealDamageHelper.ConsumeBlock(actor, impact)) };
            return impact;
        }

        CombatActor Supplement(CombatActor actor, int gain, string note)
        {
            gain = CombatActor.Cracked(gain, actor.GetStatus("crack"));
            if (gain == 0) return actor;
            blockEvents.Add(new BattleEvent(BattleEventKind.GainBlock, Order: 0,
                CasterInstanceId: actor.InstanceId, TargetInstanceId: actor.InstanceId,
                Amount: gain, Note: note, HitIndex: hitIndex,
                Source: note == "blockReserve"
                    ? BattleEngine.CharacterSkillSource(actor, BattleEngine.UltimateSkillId)
                    : new CombatSource(CombatSourceKind.CardEffect, actor.OwnerPlayerSlot ?? actor.SlotIndex,
                        actor.OwnerActorInstanceId ?? actor.InstanceId, actor.InstanceId)));
            return actor with { Block = actor.Block with { Fixed = actor.Block.Fixed + gain } };
        }

        var targetBlock = BlockHit(originalTarget, totalAttack);
        int remaining = targetBlock.Remaining;
        string? fullyBlockingActorId = targetBlock.Kind.HasValue ? originalTarget.InstanceId : null;

        // Higher ally slots are closer to the enemy in the S1,S2,S3,P1..P4
        // formation.  Snapshot only identities/order; every actor is re-fetched
        // before paying so an earlier guard's live Block is authoritative.
        // 通常の護衛は従来どおり、選択と独立してブロックを支払う。
        var guardIds = s.Allies
            .Where(actor => actor.IsAlive && actor.InstanceId != targetInstanceId
                && actor.GetStatus(BattleStatusIds.Cover) > 0)
            .OrderByDescending(actor => actor.SlotIndex)
            .ThenBy(actor => actor.InstanceId, System.StringComparer.Ordinal)
            .Select(actor => actor.InstanceId)
            .ToList();

        foreach (string guardId in guardIds)
        {
            if (remaining <= 0) break;

            int guardIndex = FindAllyIndex(s, guardId);
            if (guardIndex < 0) continue;
            var guard = s.Allies[guardIndex];
            if (!guard.IsAlive || guard.GetStatus(BattleStatusIds.Cover) <= 0) continue;

            var guarded = BlockHit(guard, remaining);
            if (guarded.Absorbed <= 0) continue;
            (rng as AttackPreview)?.Hit(guardId, guarded.Absorbed);

            blockEvents.Add(new BattleEvent(
                BattleEventKind.CoverBlockSpent,
                Order: 0,
                CasterInstanceId: attacker.InstanceId,
                TargetInstanceId: guard.InstanceId,
                Amount: guarded.Absorbed,
                BlockImpact: context.DamageType == DamageType.Attack ? guarded : null,
                Note: BattleStatusIds.Cover,
                HitIndex: hitIndex,
                DamageType: context.DamageType,
                Source: context.Source,
                CauseChain: context.CauseChain,
                HitLanded: totalAttack > 0));
            remaining = guarded.Remaining;
            if (remaining == 0)
                fullyBlockingActorId = guardId;
        }

        // Re-fetch because a defensive helper must never overwrite a newer actor
        // value written while processing another Block provider.
        targetIndex = FindAllyIndex(s, targetInstanceId);
        var targetAfterAllBlock = s.Allies[targetIndex];
        // 本人の手薄・バリアまで解決した後、HPに届く分だけを一人へ移す。
        var protector = context.DamageType == DamageType.Attack && remaining > 0 &&
            targetAfterAllBlock.CharacterClass != CharacterClass.Guardian && targetAfterAllBlock.GetStatus("barrier") <= 0
            ? s.Allies.Where(a => a.IsAlive && a.GuardTargetInstanceId == targetInstanceId &&
                ClassTraitRuntime.HasTrigger(a, ClassTraitTrigger.OnAllyAttacked)).MaxBy(a => a.SlotIndex)
            : null;
        // 本人に残るのは、自分の防御分と、ほかの人へ渡さなかった分。
        (rng as AttackPreview)?.Hit(targetInstanceId, targetBlock.Absorbed + (protector is null ? remaining : 0));
        var (updatedTarget, events, diedNow) = DealDamageHelper.ApplyAfterBlock(
            attacker,
            targetAfterAllBlock,
            totalAttack,
            protector is null ? remaining : 0,
            targetBlock,
            scopeNote,
            orderBase,
            hitIndex,
            context, markBonus: totalAttack - power);
        s = s with { Allies = s.Allies.SetItem(targetIndex, updatedTarget) };
        if (protector is not null)
        {
            int incoming = DealDamageHelper.AfterVulnerable(targetAfterAllBlock, remaining);
            (rng as AttackPreview)?.Hit(protector.InstanceId, incoming);
            blockEvents.Add(ClassTraitRuntime.Activation(protector, 0, incoming, targetInstanceId, hitIndex));
            var paid = BlockHit(protector, incoming);
            if (paid.Absorbed > 0)
                blockEvents.Add(new BattleEvent(BattleEventKind.CoverBlockSpent, Order: 0,
                    CasterInstanceId: attacker.InstanceId, TargetInstanceId: protector.InstanceId,
                    Amount: paid.Absorbed, BlockImpact: paid, Note: BattleStatusIds.Cover,
                    HitIndex: hitIndex, DamageType: context.DamageType, Source: context.Source,
                    CauseChain: context.CauseChain, HitLanded: true));
            if (paid.Remaining == 0)
                fullyBlockingActorId = protector.InstanceId;
            else
            {
                // 元の一撃の AttackFire と支払いは既に記録済み。手薄も二重には掛けない。
                int index = FindAllyIndex(s, protector.InstanceId);
                var redirected = DealDamageHelper.ApplyAfterBlock(attacker, s.Allies[index], incoming,
                    paid.Remaining, new BlockImpact(paid.Remaining, 0, 0), scopeNote, orderBase, hitIndex,
                    context, redirected: true);
                updatedTarget = redirected.updatedTarget;
                diedNow = redirected.diedNow;
                s = s with { Allies = s.Allies.SetItem(index, updatedTarget) };
                events = events.Concat(redirected.events.Skip(1)).ToArray();
            }
        }

        // Keep the AttackFire first, then attribute each Cover payment to its
        // actual provider before the target's DealDamage boundary. This lets
        // live and replay presentation reduce the correct Block pools.
        if (blockEvents.Count > 0 || reactions.Count > 0)
        {
            var attributed = new List<BattleEvent>(events.Count + blockEvents.Count + reactions.Count);
            foreach (var battleEvent in events)
            {
                if (battleEvent.Kind == BattleEventKind.DealDamage && battleEvent.TargetInstanceId == targetInstanceId)
                    foreach (var payment in blockEvents)
                        attributed.Add(payment with { Order = orderBase + attributed.Count });
                attributed.Add(battleEvent with { Order = orderBase + attributed.Count });
            }
            foreach (var reaction in reactions)
                attributed.Add(reaction with { Order = orderBase + attributed.Count, HitIndex = hitIndex });
            events = attributed;
        }

        if (diedNow)
        {
            var rescue = new List<BattleEvent>();
            int deathOrder = events.Single(e => e.Kind == BattleEventKind.ActorDeath).Order;
            if (ClassTraitRuntime.TryRescue(ref s, updatedTarget, rescue, ref deathOrder, rng, catalog, hitIndex))
            {
                // このヒットの末尾の ActorDeath を救護・回復に置き換える。
                events = events.Where(e => e.Kind != BattleEventKind.ActorDeath).Concat(rescue).ToArray();
                updatedTarget = s.Allies[FindAllyIndex(s, updatedTarget.InstanceId)];
                diedNow = false;
            }
        }

        return new EnemyAttackResolution(
            s, updatedTarget, events, diedNow, fullyBlockingActorId);
    }

    /// <summary>
    /// Records every full blocker (even without DefensiveStance) and grants the stance gauge. Callers
    /// own the per-hit set so an All attack cannot reward the same Cover actor
    /// once per target.
    /// </summary>
    public static BattleState AwardDefensiveStance(
        BattleState state,
        string? actorInstanceId,
        ISet<string> rewardedActorsForLogicalHit,
        int? hitIndex,
        List<BattleEvent> events,
        ref int order)
    {
        if (actorInstanceId is null
            || !rewardedActorsForLogicalHit.Add(actorInstanceId))
            return state;

        int actorIndex = FindAllyIndex(state, actorInstanceId);
        if (actorIndex < 0) return state;
        var actor = state.Allies[actorIndex];
        if (actor.GetStatus(BattleStatusIds.DefensiveStance) <= 0) return state;

        var source = actor.GetStatusSource(BattleStatusIds.DefensiveStance)
            ?? new CombatSource(CombatSourceKind.Status,
                OwnerSlot: actor.OwnerPlayerSlot ?? actor.SlotIndex,
                OwnerInstanceId: actor.OwnerActorInstanceId ?? actor.InstanceId,
                ActorInstanceId: actor.InstanceId, DefinitionId: BattleStatusIds.DefensiveStance);
        return AwardGauge(state, actor, source, hitIndex, events, ref order);
    }

    internal static BattleState AwardJustGuard(
        BattleState state, CombatActor actor, int? hitIndex, List<BattleEvent> events, ref int order)
    {
        var source = new CombatSource(CombatSourceKind.JustGuard,
            OwnerSlot: actor.OwnerPlayerSlot ?? (actor.Side == ActorSide.Ally ? actor.SlotIndex : null),
            OwnerInstanceId: actor.OwnerActorInstanceId ?? actor.InstanceId,
            ActorInstanceId: actor.InstanceId, DefinitionId: "justGuard");
        return AwardGauge(state, actor, source, hitIndex, events, ref order);
    }

    private static BattleState AwardGauge(
        BattleState state, CombatActor actor, CombatSource source,
        int? hitIndex, List<BattleEvent> events, ref int order)
    {
        if (!actor.IsAlive || actor.GetStatus(BattleStatusIds.Stagnation) > 0) return state;
        string actorInstanceId = actor.InstanceId;
        int remainingGauge;
        BattleState updated;
        if (actor.Side == ActorSide.Ally && state.Participants.IsDefaultOrEmpty)
        {
            if (ProvisionalSoloHeroOwnerResolver.Resolve(state)?.Hero.InstanceId != actorInstanceId
                || state.ComboGauge >= BattleEngine.MaxComboGauge) return state;
            remainingGauge = state.ComboGauge + 1;
            updated = state with { ComboGauge = remainingGauge };
        }
        else
        {
            bool enemy = actor.Side == ActorSide.Enemy;
            bool found = enemy
                ? EnemyCardPlanner.TryGetParticipant(state, actorInstanceId, out var participant)
                : BattleParticipantAccess.TryGetByActor(state, actorInstanceId, out participant);
            if (!found || participant.ComboGauge >= BattleEngine.MaxComboGauge) return state;
            remainingGauge = participant.ComboGauge + 1;
            participant = participant with { ComboGauge = remainingGauge };
            updated = enemy ? EnemyCardPlanner.ReplaceParticipant(state, participant)
                : BattleParticipantAccess.Replace(state, participant);
        }

        events.Add(new BattleEvent(
            BattleEventKind.ComboGaugeChanged,
            Order: order++,
            CasterInstanceId: actor.InstanceId,
            TargetInstanceId: actor.InstanceId,
            Amount: 1,
            Note: $"remaining={remainingGauge}",
            HitIndex: hitIndex,
            Source: source));
        return updated;
    }

    private static int FindAllyIndex(BattleState state, string instanceId)
    {
        for (int i = 0; i < state.Allies.Length; i++)
            if (state.Allies[i].InstanceId == instanceId) return i;
        return -1;
    }
}
