using System;
using System.Collections.Immutable;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// バフ「執行」（断絶鎌魔カインの奥義、2026-12-06〜）。
/// 執行がある間、そのキャラの筋力は「自分の除外にあるカードの枚数」だけ上がる（一時的な筋力）。
/// 執行は元気と同じく、ターン終了時に 1 減る。
/// </summary>
/// <remarks>
/// 上げた分は <see cref="CombatActor.ExecutionStrengthBonus"/> に覚えておき、筋力（status "strength"）へ実際に足す。
/// ダメージ計算・行動予告・カードの数値の表示は筋力をそのまま読むので、どこも同じ値になる。
/// <see cref="Sync"/> は「あるべき上げ幅」との差だけを筋力に足し引きするので、何度呼んでもずれない。
/// 効果を 1 つ実行した後・カードが除外された後・ターン終了時のカウントダウンの後に呼ぶ。
/// </remarks>
internal static class ExecutionRules
{
    /// <summary>
    /// 味方全員の「執行による筋力」を合わせ直す。
    /// rootActorInstanceId は、今の state の手札・山札・捨札・除外の持ち主（行動中のキャラ）。
    /// そのキャラだけ除外の枚数が分かるので上げ幅を更新する。ほかのキャラは、執行が切れていれば上げた分を戻すだけ。
    /// </summary>
    public static BattleState Sync(BattleState state, string? rootActorInstanceId = null)
    {
        var allies = state.Allies;
        ImmutableArray<CombatActor>.Builder? builder = null;
        for (int i = 0; i < allies.Length; i++)
        {
            var actor = allies[i];
            int execution = actor.GetStatus(BattleStatusIds.Execution);
            int bonus = actor.ExecutionStrengthBonus;
            if (execution <= 0 && bonus == 0) continue;

            int desired;
            if (execution <= 0)
                desired = 0;
            else if (string.Equals(actor.InstanceId, rootActorInstanceId, StringComparison.Ordinal))
                desired = state.ExhaustPile.IsDefault ? 0 : state.ExhaustPile.Length;
            else
                desired = bonus;
            if (desired == bonus) continue;

            builder ??= allies.ToBuilder();
            builder[i] = WithStrengthDelta(actor, desired - bonus) with { ExecutionStrengthBonus = desired };
        }
        return builder is null ? state : state with { Allies = builder.ToImmutable() };
    }

    private static CombatActor WithStrengthDelta(CombatActor actor, int delta)
    {
        int before = actor.GetStatus(BattleStatusIds.Strength);
        int after = (int)Math.Clamp((long)before + delta, int.MinValue, int.MaxValue);
        var order = BattleStatusRules.NormalizeStatusDisplayOrder(actor);
        if (after == 0)
        {
            return actor with
            {
                Statuses = actor.Statuses.Remove(BattleStatusIds.Strength),
                StatusSources = actor.StatusSources.Remove(BattleStatusIds.Strength),
                StatusDisplayOrder = order.Remove(BattleStatusIds.Strength),
            };
        }
        return actor with
        {
            Statuses = actor.Statuses.SetItem(BattleStatusIds.Strength, after),
            StatusDisplayOrder = before == 0
                ? order.Remove(BattleStatusIds.Strength).Add(BattleStatusIds.Strength)
                : order,
        };
    }
}
