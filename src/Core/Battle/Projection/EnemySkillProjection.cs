using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;

namespace RoguelikeCardGame.Core.Battle.Projection;

/// <summary>支払い済みの予約と、今のゲージで支払えるかを区別する。計画や乱数の再実行はしない。</summary>
public sealed record EnemySkillProjection(bool Planned, bool Ready, long? NextTurn, long? TurnsRemaining)
{
    public static EnemySkillProjection Project(
        EnemySkillDefinition skill, string id, CombatActor actor, int turn, int gauge)
    {
        bool planned = actor.IsAlive && !actor.PlannedEffects.IsDefaultOrEmpty
            && actor.PlannedEffects.Any(p => p.Source.Kind == CombatSourceKind.CharacterSkill
                && p.Source.DefinitionId == id);
        // 周期が来ても封印などで予約がなければ、その次の周期を案内する。
        long? next = skill.NextTurn(planned ? turn : (long)turn + 1);
        bool ready = skill.GaugeCost.HasValue
            ? actor.IsAlive && !SleepRules.CharacterSkillsRestricted(actor) && skill.CanPayOrDue(turn, gauge)
            : planned;
        return new(planned, ready, next, next - turn);
    }
}
