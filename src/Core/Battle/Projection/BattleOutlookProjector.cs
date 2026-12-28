using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Battle.Projection;

public sealed record BattleOutlook(IReadOnlyList<AllyOutlook> Allies, IReadOnlyList<EnemyOutlook> Enemies);
public sealed record AllyOutlook(string InstanceId, int IncomingTotal, int IncomingRandomTotal,
    IReadOnlyList<int> Hits, int HpLossAfterBlock, int? JustGuardShortfall, bool HasUncertain);
public readonly record struct ReservedAttack(int ReservedHpLoss, bool KillableByReserved);
public sealed record EnemyOutlook(string InstanceId, bool KillableByReserved, int? AttackTotal, int? AttackBaseTotal,
    int ReservedHpLoss, IReadOnlyDictionary<string, ReservedAttack>? ByMember = null);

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
        var attacking = state with { Phase = BattlePhase.PlayerAttacking };
        var (reserved, attacks) = PlayerAttackingResolver.Resolve(attacking, preview, catalog);
        var losses = PersonalLosses(attacking, attacks, catalog);
        var primary = BattleParticipantAccess.GetPrimary(state).ParticipantId;
        var enemies = state.Enemies.Select(enemy =>
        {
            if (!enemy.IsAlive) return new EnemyOutlook(enemy.InstanceId, false, null, null, 0);
            var intent = CombatIntentProjector.Project(state, enemy, catalog, null, out var baseTotal);
            var total = AttackTotal(intent?.AttackSingle, intent?.AttackRandom, intent?.AttackAll);
            bool killed = reserved.Enemies.Any(e => e.InstanceId == enemy.InstanceId && !e.IsAlive);
            ReservedAttack ForMember(string member)
            {
                int loss = Math.Min(enemy.CurrentHp, losses.GetValueOrDefault(member)?.GetValueOrDefault(enemy.InstanceId) ?? 0);
                // 撃破の印は従来どおり味方全員の分も含む。
                return new(loss, killed || loss >= enemy.CurrentHp);
            }
            var mine = ForMember(primary);
            var variants = losses.Count > 1 ? losses.Keys.ToDictionary(id => id, ForMember) : null;
            return new EnemyOutlook(enemy.InstanceId, mine.KillableByReserved, total, total is null ? null : baseTotal,
                mine.ReservedHpLoss, variants);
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

    // 各主人公が今の敵に単独で攻撃した結果。先に動く味方が削ったブロックや
    // 倒した敵による照準変更を引き継がない。単独戦では全体の試算をそのまま使う。
    private static Dictionary<string, Dictionary<string, int>> PersonalLosses(
        BattleState state, IReadOnlyList<BattleEvent> attacks, DataCatalog catalog)
    {
        var result = new Dictionary<string, Dictionary<string, int>>();
        foreach (var member in BattleParticipantAccess.EffectiveParticipants(state))
        {
            string actorId = member.ActorInstanceId;
            if (!state.Allies.Any(a => a.InstanceId == actorId && a.DefinitionId == "hero")) continue;
            var losses = result[member.ParticipantId] = new();
            var events = state.Allies.Length == 1 ? attacks : PlayerAttackingResolver.ResolveRemaining(
                state, [actorId], new AttackPreview(), catalog).Item2;
            foreach (var ev in events)
            {
                if (ev is { Kind: BattleEventKind.DealDamage, DamageType: DamageType.Attack,
                    TargetInstanceId: { } id, ActualHpLoss: > 0 } && ev.CasterInstanceId == actorId)
                    losses[id] = losses.GetValueOrDefault(id) + ev.ActualHpLoss.Value;
            }
        }
        return result;
    }

    public static int? AttackTotal(int? single, int? random, int? all) =>
        single is null && random is null && all is null ? null : (single ?? 0) + (random ?? 0) + (all ?? 0);
}
