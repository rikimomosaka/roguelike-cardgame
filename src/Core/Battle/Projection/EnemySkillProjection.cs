using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;

namespace RoguelikeCardGame.Core.Battle.Projection;

/// <summary>支払い済みの予約と、今のゲージで支払えるかを区別する。計画や乱数の再実行はしない。</summary>
public sealed record EnemySkillProjection(bool Planned, bool Ready, long? NextTurn, long? TurnsRemaining, string? UnavailableReason)
{
    public static EnemySkillProjection Project(
        EnemySkillDefinition skill, string id, CombatActor actor, BattleState state, int gauge)
    {
        bool planned = actor.IsAlive && !actor.PlannedEffects.IsDefaultOrEmpty
            && actor.PlannedEffects.Any(p => p.Source.Kind == CombatSourceKind.CharacterSkill
                && p.Source.DefinitionId == id);
        // 周期が来ても封印などで予約がなければ、その次の周期を案内する。
        var party = actor.Side == ActorSide.Enemy ? state.EnemyParticipants : state.Participants;
        var participant = party.IsDefaultOrEmpty ? null : party.FirstOrDefault(p => p.ActorInstanceId == actor.InstanceId);
        if (actor.Side == ActorSide.Ally) planned = participant?.UsedCharacterSkillIdsThisTurn.Contains(id) == true;
        var projected = participant == null ? state : BattleParticipantAccess.ProjectDetachedToRoot(state, participant);
        var reason = SleepRules.CharacterSkillsRestricted(actor)
            ? actor.GetStatus("sleep") > 0 ? "休眠中" : "封印中"
            : Cards.UseLimit.Reason(projected, actor, "skill:" + id, skill.Limit, skill.UseCondition)
                ?? (gauge < skill.GaugeCost ? $"ゲージ {gauge}/{skill.GaugeCost}" : null);
        long? left = skill.Limit?.Remaining(state, actor, "skill:" + id);
        if (left.HasValue) left = planned ? 0 : Math.Max(1, left.Value);
        bool ready = skill.GaugeCost.HasValue ? actor.IsAlive && reason == null : planned;
        return new(planned, ready, state.Turn + left, left, planned ? null : reason);
    }
}
