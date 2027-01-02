using System.Collections.Generic;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>Resolves one attack or reflection against one target.</summary>
internal static class DealDamageHelper
{
    internal static (CombatActor updatedTarget, IReadOnlyList<BattleEvent> events, bool diedNow)
        ApplyReflection(CombatActor reflector, CombatActor attacker, int amount, HitContext parent, int orderBase)
    {
        var source = new CombatSource(CombatSourceKind.Status, reflector.SlotIndex,
            reflector.InstanceId, reflector.InstanceId, BattleStatusIds.Reflect);
        var context = parent.CreateChild(DamageType.Reflected, source, BattleStatusIds.Reflect);
        return Apply(reflector, attacker, amount, BattleStatusIds.Reflect, orderBase, parent.HitIndex, context);
    }

    public static (CombatActor updatedTarget, IReadOnlyList<BattleEvent> events, bool diedNow) Apply(
        CombatActor attacker, CombatActor target,
        int baseAmount,
        string scopeNote, int orderBase,
        int? hitIndex = null,
        HitContext? context = null)
    {
        context ??= HitContext.Attack(CombatSource.Unattributed, hitIndex);

        bool reflected = context.DamageType is DamageType.Reflected or DamageType.Environment;
        int power = CalculateTotalAttack(attacker, baseAmount);
        int totalAttack = reflected ? baseAmount : MarkedPower(target, power);
        if (!reflected && totalAttack > power) target = target with { MarkTriggered = true };
        List<BattleEvent>? supplements = null;
        if (context.DamageType == DamageType.Attack && target.GetStatus(BattleStatusIds.Mikiri) > 0)
        {
            supplements = new();
            target = ApplyMikiri(target, totalAttack, hitIndex, supplements);
        }
        var block = MeasureBlock(target, totalAttack);
        if (reflected) block = block with { Kind = null };
        return ApplyAfterBlock(
            attacker,
            ConsumeBlock(target, block),
            totalAttack,
            block.Remaining,
            block,
            scopeNote,
            orderBase,
            hitIndex,
            context, markBonus: reflected ? 0 : totalAttack - power, supplements: supplements);
    }

    /// <summary>
    /// Applies attacker-side modifiers once.  Guardian mitigation uses the same
    /// adjusted amount before distributing it across the target and Cover actors.
    /// </summary>
    internal static int MarkedPower(CombatActor target, int power) =>
        (int)Math.Min(int.MaxValue, (long)power * (2 + Math.Clamp(target.GetStatus("marked"), 0, 99)) / 2);

    internal static int CalculateTotalAttack(CombatActor attacker, int baseAmount) =>
        AttackDamageMath.AdjustForAttacker(
            baseAmount,
            attacker.GetStatus("strength"),
            attacker.GetStatus("weak"),
            attacker.GetStatus("vigor"),
            attacker.Phase);

    // 防御なしでこの相手へ届く1撃。実戦はブロックを引いた残りに同じ手薄補正を掛ける。
    internal static int UnblockedPower(CombatActor attacker, CombatActor? target, int baseAmount)
    {
        int attack = CalculateTotalAttack(attacker, baseAmount);
        return target is null ? attack : AfterVulnerable(target, MarkedPower(target, attack));
    }

    internal static int AfterVulnerable(CombatActor target, int damage) =>
        target.GetStatus("vulnerable") > 0 ? damage * 3 / 2 : damage;

    // HPに届くアタックだけが対象。守勢・位相を二重に掛けず、補充が少量でも全て消費する。
    internal static CombatActor ApplyMikiri(CombatActor actor, int incoming, int? hitIndex, List<BattleEvent> events)
    {
        int limit = actor.GetStatus(BattleStatusIds.Mikiri);
        if (limit <= 0 || !actor.IsAlive || actor.GetStatus(BattleStatusIds.Barrier) > 0) return actor;
        int missing = incoming - actor.EffectiveBlock();
        if (missing <= 0) return actor;
        int gain = CombatActor.Cracked(Math.Min(missing, limit), actor.GetStatus("crack"));
        var source = new CombatSource(CombatSourceKind.Status, actor.OwnerPlayerSlot,
            actor.OwnerActorInstanceId ?? actor.InstanceId, actor.InstanceId, BattleStatusIds.Mikiri);
        if (gain > 0)
            events.Add(new BattleEvent(BattleEventKind.GainBlock, 0, actor.InstanceId, actor.InstanceId,
                Amount: gain, Note: BattleStatusIds.Mikiri, HitIndex: hitIndex, Source: source));
        events.Add(new BattleEvent(BattleEventKind.RemoveStatus, 0, actor.InstanceId, actor.InstanceId,
            Note: BattleStatusIds.Mikiri, HitIndex: hitIndex, Source: source));
        return BattleStatusRules.Clear(actor, BattleStatusIds.Mikiri) with
            { Block = actor.Block with { Fixed = actor.Block.Fixed + gain } };
    }

    // かばうの支払者も、対象本人と同じく守勢・位相込みの値で比較する。
    internal static BlockImpact MeasureBlock(CombatActor actor, int attack)
    {
        int damage = System.Math.Max(0, attack);
        int block = actor.EffectiveBlock();
        return new BlockImpact(damage, block, actor.PreserveBlockThisTurn ? 0 : System.Math.Min(damage, block));
    }

    internal static CombatActor ConsumeBlock(CombatActor actor, BlockImpact impact) =>
        actor.PreserveBlockThisTurn ? actor : actor with
        {
            Block = actor.Block.Consume(impact.Consumed, actor.GetStatus(BattleStatusIds.Dexterity), actor.Phase),
        };

    /// <summary>
    /// Finishes one hit after all Block providers have paid.  This boundary is
    /// shared by ordinary hits and Guardian Cover so Vulnerable, Barrier, revive,
    /// event attribution and death handling cannot drift between the two paths.
    /// The impact records the target's own Block. Cover providers emit
    /// separate CoverBlockSpent events.
    /// </summary>
    internal static (CombatActor updatedTarget, IReadOnlyList<BattleEvent> events, bool diedNow)
        ApplyAfterBlock(
            CombatActor attacker,
            CombatActor targetAfterBlock,
            int totalAttack,
            int remainingAttack,
            BlockImpact impact,
            string scopeNote,
            int orderBase,
            int? hitIndex,
            HitContext context,
            bool redirected = false, int markBonus = 0,
            IReadOnlyList<BattleEvent>? supplements = null)
    {
        var target = targetAfterBlock;
        int rawDamage = System.Math.Max(0, remainingAttack);
        bool reflected = context.DamageType is DamageType.Reflected or DamageType.Environment;
        int damage = redirected || reflected ? rawDamage : AfterVulnerable(target, rawDamage);
        int hpBefore = System.Math.Max(0, target.CurrentHp);
        bool barrierConsumed = totalAttack > 0
            && target.GetStatus("barrier") > 0
            && damage > 0
            && hpBefore > 0;
        var statuses = target.Statuses;
        var statusSources = target.StatusSources;
        if (barrierConsumed)
        {
            int remaining = target.GetStatus("barrier") - 1;
            statuses = remaining == 0
                ? statuses.Remove("barrier")
                : statuses.SetItem("barrier", remaining);
            if (remaining == 0)
                statusSources = statusSources.Remove("barrier");
        }

        if (barrierConsumed)
            damage = 0;

        bool wasAlive = target.IsAlive;
        int actualHpLoss = System.Math.Min(hpBefore, damage);
        int overkill = System.Math.Max(0, damage - hpBefore);
        var updated = target with
        {
            CurrentHp = System.Math.Max(0, target.CurrentHp - damage),
            Statuses = statuses,
            StatusSources = statusSources,
        };
        // 休眠: ダメージを受けた 1 撃ごとに 1 減る（防ぎきった・バリアで消したヒットは数えない）。
        if (context.DamageType != DamageType.Environment) updated = BattleStatusRules.WakeOnHit(updated, damage > 0);
        bool revived = BattleStatusRules.TryRevive(updated, out var afterRevive);
        updated = afterRevive;
        bool diedNow = wasAlive && !updated.IsAlive;
        bool hitLanded = totalAttack > 0;

        // 反射は元のヒットに紐付く。新しいアタックを発射せず、バリアで防いでも記録の種別は reflect。
        var events = new List<BattleEvent>();
        string note = barrierConsumed && !reflected ? $"{scopeNote};barrier" : scopeNote;
        if (!reflected)
        {
            events.Add(new BattleEvent(BattleEventKind.AttackFire, Order: orderBase,
                CasterInstanceId: attacker.InstanceId, TargetInstanceId: target.InstanceId,
                Amount: totalAttack, Note: note,
                HitIndex: hitIndex, DamageType: context.DamageType, Source: context.Source,
                CauseChain: context.CauseChain, HitLanded: hitLanded) { MarkBonus = markBonus });
        }
        if (supplements != null)
            foreach (var entry in supplements) events.Add(entry with { Order = orderBase + events.Count });
        events.Add(new BattleEvent(BattleEventKind.DealDamage, Order: orderBase + events.Count,
            CasterInstanceId: attacker.InstanceId, TargetInstanceId: target.InstanceId,
            Amount: damage, Note: note, BlockedAmount: impact.Absorbed, HitIndex: hitIndex,
            BlockImpact: context.DamageType is DamageType.Attack or DamageType.Reflected ? impact : null,
            DamageType: context.DamageType, Source: context.Source, CauseChain: context.CauseChain,
            ActualHpLoss: actualHpLoss, Overkill: overkill, HitLanded: hitLanded));
        if (revived)
        {
            events.Add(new BattleEvent(
                BattleEventKind.RemoveStatus, Order: orderBase + events.Count,
                TargetInstanceId: target.InstanceId,
                Note: BattleStatusIds.Revive,
                Source: target.GetStatusSource(BattleStatusIds.Revive)));
            events.Add(new BattleEvent(
                BattleEventKind.Heal, Order: orderBase + events.Count,
                TargetInstanceId: target.InstanceId,
                Amount: updated.CurrentHp,
                Note: BattleStatusIds.Revive));
        }
        if (diedNow)
        {
            events.Add(new BattleEvent(
                BattleEventKind.ActorDeath, Order: orderBase + events.Count,
                CasterInstanceId: attacker.InstanceId, TargetInstanceId: target.InstanceId,
                Note: scopeNote, HitIndex: hitIndex,
                DamageType: context.DamageType, Source: context.Source,
                CauseChain: context.CauseChain,
                ActualHpLoss: actualHpLoss, Overkill: overkill, HitLanded: hitLanded));
        }

        return (updated, events, diedNow);
    }
}
