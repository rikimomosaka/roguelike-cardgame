using System.Collections.Immutable;
using RoguelikeCardGame.Core.Battle.State;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// 死亡判定後に対象を自動切替するヘルパー。最小スロット生存者へ。
/// 親 spec §7-4 参照。
/// </summary>
internal static class TargetingAutoSwitch
{
    public static BattleState Apply(BattleState state)
    {
        if (state.Participants.IsDefaultOrEmpty)
        {
            return state with
            {
                TargetEnemyIndex = NormalizeTargetIndex(
                    state.Enemies, state.TargetEnemyIndex),
                TargetAllyIndex = NormalizeAllyTargetIndex(
                    state.Allies, state.TargetAllyIndex),
            };
        }

        ImmutableArray<BattleParticipantState>.Builder? changed = null;
        for (int i = 0; i < state.Participants.Length; i++)
        {
            var participant = state.Participants[i];
            var enemy = NormalizeTargetIndex(state.Enemies, participant.TargetEnemyIndex);
            var ally = NormalizeAllyTargetIndex(state.Allies, participant.TargetAllyIndex, participant.ActorInstanceId);
            if (enemy == participant.TargetEnemyIndex && ally == participant.TargetAllyIndex) continue;
            changed ??= state.Participants.ToBuilder();
            changed[i] = participant with { TargetEnemyIndex = enemy, TargetAllyIndex = ally };
        }

        var updatedParticipants = changed?.MoveToImmutable() ?? state.Participants;
        var primary = updatedParticipants[0];
        if (changed is null && state.TargetEnemyIndex == primary.TargetEnemyIndex
            && state.TargetAllyIndex == primary.TargetAllyIndex)
            return state;
        return state with
        {
            Participants = updatedParticipants,
            // Participant zero is authoritative; the legacy root remains its
            // compatibility mirror even when secondary targets differ.
            TargetEnemyIndex = primary.TargetEnemyIndex,
            TargetAllyIndex = primary.TargetAllyIndex,
        };
    }

    private static int? NormalizeTargetIndex(
        ImmutableArray<CombatActor> actors,
        int? targetIndex)
    {
        if (targetIndex is null)
            return null;

        int index = targetIndex.Value;
        if (index >= 0 && index < actors.Length && actors[index].IsAlive)
            return index;

        // Target indices are DTO array indices. SlotIndex is stable visual
        // placement metadata and must never be written into this field.
        for (int candidateIndex = 0; candidateIndex < actors.Length; candidateIndex++)
        {
            if (actors[candidateIndex].IsAlive)
                return candidateIndex;
        }

        return null;
    }

    /// <summary>
    /// 味方の対象が無効になった時の既定: 生きている主人公のうちスロットが一番小さい人。
    /// 主人公が誰も生きていなければ、今までどおり並びの最初の生きている味方。
    /// </summary>
    private static int? NormalizeAllyTargetIndex(
        ImmutableArray<CombatActor> actors,
        int? targetIndex, string? ownerId = null)
    {
        if (targetIndex is null)
            return null;

        int index = targetIndex.Value;
        if (index >= 0 && index < actors.Length && actors[index].IsAlive)
            return index;

        // かばう相手が倒れても、別の味方を自動でかばい始めない。
        foreach (var actor in actors)
            if (actor.InstanceId == ownerId && actor.CharacterClass == Data.CharacterClass.Guardian)
                return null;

        int best = -1;
        for (int i = 0; i < actors.Length; i++)
        {
            if (!actors[i].IsAlive || actors[i].DefinitionId != "hero")
                continue;
            if (best < 0 || actors[i].SlotIndex < actors[best].SlotIndex)
                best = i;
        }
        return best >= 0 ? best : NormalizeTargetIndex(actors, targetIndex);
    }
}
