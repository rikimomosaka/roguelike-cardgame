using System;
using System.Collections.Generic;
using System.Linq;

namespace RoguelikeCardGame.Core.Run;

/// <summary>
/// 複数人で遊ぶ時の行き先の決め方: その場にいる人間のメンバー全員が同じマスを選んだ時だけ決まる。
/// CPU が代わっているメンバー（不在）は待たないし、票にも数えない。
/// </summary>
public static class PartyDestinationVote
{
    /// <returns>決まったマスの ID。まだ決まらない時は <c>null</c>。</returns>
    public static int? Decide(RunState run, IReadOnlyDictionary<string, int> votesByMemberId)
    {
        ArgumentNullException.ThrowIfNull(run);
        ArgumentNullException.ThrowIfNull(votesByMemberId);
        var humans = RunPartyAccess.EffectiveMembers(run)
            .Where(member => member.ControlMode == RunMemberControlMode.Human)
            .ToArray();
        if (humans.Length == 0) return null;

        int? decided = null;
        foreach (var member in humans)
        {
            if (!votesByMemberId.TryGetValue(member.MemberId, out int node)) return null;
            if (decided is { } first && first != node) return null;
            decided = node;
        }
        return decided;
    }
}
