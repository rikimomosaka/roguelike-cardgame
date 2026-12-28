using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.History;

public sealed record RewardLogEntry(int Act, int NodeId, string CharacterId, RewardSource Source,
    ImmutableArray<string> Candidates, string? Selected = null, bool Rerolled = false,
    string? SummonCardId = null, bool SummonClaimed = false, bool Backpack = false);

public sealed record BattleLogEntry(int Act, int NodeId, string EncounterId, int Turns,
    string CharacterId, int HpBefore, int HpAfter, bool Defeated, bool Fell);

public static class RunLog
{
    // 報酬を出した時点で見送りとして残す。未選択で帰還・層移動した時も候補が消えない。
    // パーティの投影中もログは共有される。キャラは同一ランで重複しない。
    public static RunState Offer(RunState s)
    {
        var reward = s.ActiveReward!;
        var entry = new RewardLogEntry(s.CurrentAct, s.CurrentNodeId, s.CharacterId, reward.Source,
            reward.CardChoices, SummonCardId: reward.SummonCardId);
        return s with { RewardLog = s.RewardLog.Add(entry) };
    }

    public static RunState Select(RunState s, string? selected = null, bool backpack = false,
        bool summon = false, bool rerolled = false)
    {
        var reward = s.ActiveReward!;
        int i = s.RewardLog.Length - 1;
        while (i >= 0 && s.RewardLog[i].CharacterId != s.CharacterId) i--;
        // 途中からv4に移ったランには提示の記録がまだ無い。
        if (i < 0 || s.RewardLog[i].NodeId != s.CurrentNodeId || s.RewardLog[i].Act != s.CurrentAct
            || !s.RewardLog[i].Candidates.SequenceEqual(reward.CardChoices))
        {
            s = Offer(s);
            i = s.RewardLog.Length - 1;
        }
        var old = s.RewardLog[i];
        var entry = old with
        {
            Selected = selected ?? old.Selected,
            Backpack = old.Backpack || backpack,
            SummonClaimed = old.SummonClaimed || summon,
            Rerolled = rerolled,
        };
        return s with { RewardLog = s.RewardLog.SetItem(i, entry) };
    }
}
