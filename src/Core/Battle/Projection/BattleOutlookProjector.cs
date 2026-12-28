using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Battle.Projection;

public sealed record BattleOutlook(IReadOnlyList<AllyOutlook> Allies, IReadOnlyList<EnemyOutlook> Enemies);
public sealed record AllyOutlook(string InstanceId, int IncomingTotal, int IncomingRandomTotal,
    IReadOnlyList<int> Hits, int HpLossAfterBlock, int? JustGuardShortfall, bool HasUncertain);
public sealed record EnemyOutlook(string InstanceId, bool KillableByReserved, int? AttackTotal, int? AttackBaseTotal);

/// <summary>入力時点の予約だけで進める。次のターンの処理・ドロー・CPUの再計画は行わない。</summary>
public static class BattleOutlookProjector
{
    public static BattleOutlook? Project(BattleState state, DataCatalog catalog)
    {
        // 行動再生の途中や決着後に、消化した攻撃をもう一度当てない。
        if (state.Phase != BattlePhase.PlayerInput || state.Outcome != State.BattleOutcome.Pending)
            return null;

        var preview = new AttackPreview
        {
            HasUncertain = state.PendingCardPlay != null ||
                (!state.Participants.IsDefaultOrEmpty && state.Participants.Any(p => p.PendingCardPlay != null))
        };
        var (reserved, _) = PlayerAttackingResolver.Resolve(
            state with { Phase = BattlePhase.PlayerAttacking }, preview, catalog);
        var enemies = state.Enemies.Where(e => e.IsAlive).Select(enemy =>
        {
            var intent = CombatIntentProjector.Project(state, enemy, catalog, null, out var baseTotal);
            var total = AttackTotal(intent?.AttackSingle, intent?.AttackRandom, intent?.AttackAll);
            bool killed = reserved.Enemies.Any(e => e.InstanceId == enemy.InstanceId && !e.IsAlive);
            return new EnemyOutlook(enemy.InstanceId, killed, total, total is null ? null : baseTotal);
        }).ToArray();

        var hpLoss = new Dictionary<string, int>();
        if (BattleOutcomeResolver.Evaluate(reserved) == State.BattleOutcome.Pending)
        {
            var (beforeEnemy, _) = SideStatusCountdown.ApplyForSide(TargetingAutoSwitch.Apply(reserved), ActorSide.Ally, 0);
            var (after, events) = EnemyAttackingResolver.Resolve(
                ExecutionRules.Sync(beforeEnemy) with { Phase = BattlePhase.EnemyAttacking }, preview, catalog);
            // 伏策・残光の選択待ち以降は未確定。HPは実際に失った量だけ（過剰分・反射を除く）。
            preview.HasUncertain |= reserved.PendingTurnResolution != null || after.PendingTurnResolution != null;
            foreach (var ev in events)
            {
                if (ev is { Kind: BattleEventKind.DealDamage, DamageType: DamageType.Attack,
                    TargetInstanceId: { } id, ActualHpLoss: > 0 })
                    hpLoss[id] = hpLoss.GetValueOrDefault(id) + ev.ActualHpLoss.Value;
            }
        }

        var allies = state.Allies.Where(a => a.IsAlive).Select(actor =>
        {
            string id = actor.InstanceId;
            var hits = preview.Hits.GetValueOrDefault(id)?.ToArray() ?? [];
            int block = actor.EffectiveBlock();
            int? shortfall = hits.Where(n => n >= block).Select(n => (int?)(n - block)).Min();
            return new AllyOutlook(id, hits.Sum(), preview.RandomTotals.GetValueOrDefault(id),
                hits, hpLoss.GetValueOrDefault(id), shortfall, preview.HasUncertain);
        }).ToArray();
        return new BattleOutlook(allies, enemies);
    }

    public static int? AttackTotal(int? single, int? random, int? all) =>
        single is null && random is null && all is null ? null : (single ?? 0) + (random ?? 0) + (all ?? 0);
}
