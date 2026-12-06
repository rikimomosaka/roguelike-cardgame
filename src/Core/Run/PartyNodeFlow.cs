using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Rewards;

namespace RoguelikeCardGame.Core.Run;

/// <summary>
/// 戦闘の外（報酬・商人・イベント・休憩・宝箱・層の最初のレリック）を、パーティのメンバーごとに進める。
/// メンバーを 1 人ずつ直下へ映して今までの 1 人用の処理に通し、結果をそのメンバーへ戻す。
/// 1 人のランでは、今までの処理をそのまま 1 回呼ぶだけ（乱数を引く回数も同じ）。
/// </summary>
public static class PartyNodeFlow
{
    /// <summary>メンバーが 2 人以上のランか。</summary>
    public static bool IsParty(RunState run) =>
        !run.PartyMembers.IsDefaultOrEmpty && run.PartyMembers.Length > 1;

    /// <summary>
    /// スロット順（ホストが最初）に、メンバーを直下へ映して処理し、戻す。最後は直下がホストの写しに戻る。
    /// マップ・次の戦闘など全員で共有する項目は直下に 1 つだけあり、誰の処理で変わっても全員に効く。
    /// </summary>
    public static RunState ForEachMember(RunState run, Func<RunState, RunState> perMember) =>
        ForEach(run, perMember, presentOnly: false);

    /// <summary>
    /// <see cref="ForEachMember"/> と同じだが、その場にいるメンバー（人間が操作しているメンバー）だけを通す。
    /// 不在で CPU が代わっているメンバーには、報酬・商人・イベント・休憩を出さない。
    /// </summary>
    public static RunState ForEachPresentMember(RunState run, Func<RunState, RunState> perMember) =>
        ForEach(run, perMember, presentOnly: true);

    /// <summary>戦闘の報酬を、その場にいる全員に 1 つずつ作る（カードの候補は各自のキャラのプールから）。</summary>
    public static RunState GenerateBattleRewards(
        RunState run, EnemyPool pool, RewardTable table, DataCatalog data, IRng rng)
    {
        ArgumentNullException.ThrowIfNull(run);
        ArgumentNullException.ThrowIfNull(pool);
        ArgumentNullException.ThrowIfNull(table);
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(rng);
        return ForEachPresentMember(run, member =>
        {
            // 戦闘の報酬はデッキとの重複を許す（除外するカードは無し）。
            var (reward, newRng) = RewardGenerator.Generate(
                new RewardContext.FromEnemy(pool),
                member.RewardRngState,
                ImmutableArray<string>.Empty,
                table, data, rng, member);
            var next = RewardActions.AssignReward(member, reward, newRng, data);
            return next.ActiveReward is { CardChoices.Length: > 0 } active
                ? BestiaryTracker.NoteCardsSeen(next, active.CardChoices)
                : next;
        });
    }

    /// <summary>
    /// 選び残しのある、人間が操作しているメンバー（スロット順）。この一覧が空になるまで次のマスへ進めない。
    /// 選び残し = 報酬が残っている／イベントをまだ選んでいない／休憩をまだ選んでいない／層の最初のレリックをまだ選んでいない。
    /// 商人は数えない（買わずに出られる）。CPU が代わっているメンバーも数えない。
    /// </summary>
    public static ImmutableArray<string> UnsettledMemberIds(RunState run)
    {
        ArgumentNullException.ThrowIfNull(run);
        // 直下（ホストの写し）の方が新しいことがあるので、先にホストへ写す。
        var synced = RunPartyAccess.CaptureRootIntoHost(run);
        return synced.PartyMembers
            .Where(member => member.ControlMode == RunMemberControlMode.Human)
            .Where(member =>
                member.ActiveReward is not null
                || member.ActiveEvent is { ChosenIndex: null }
                || (member.ActiveRestPending && !member.ActiveRestCompleted)
                || member.ActiveActStartRelicChoice is not null)
            .OrderBy(member => member.SlotIndex)
            .Select(member => member.MemberId)
            .ToImmutableArray();
    }

    /// <summary>
    /// 次のマスへ進む時の片付け。全員の商人を閉じ、CPU が代わっているメンバーの取り損ねた報酬・選択を消す。
    /// </summary>
    internal static RunState CloseTileForEveryone(RunState run)
    {
        if (!IsParty(run)) return run;
        var synced = RunPartyAccess.CaptureRootIntoHost(run);
        var members = synced.PartyMembers
            .Select(member => member.ControlMode == RunMemberControlMode.Cpu
                ? member with
                {
                    ActiveMerchant = null,
                    ActiveReward = null,
                    ActiveEvent = null,
                    ActiveRestPending = false,
                    ActiveRestCompleted = false,
                    ActiveActStartRelicChoice = null,
                }
                : member with { ActiveMerchant = null })
            .ToImmutableArray();
        return RunPartyAccess.ProjectMemberToRoot(
            synced with { PartyMembers = members }, synced.HostMemberId);
    }

    private static RunState ForEach(RunState run, Func<RunState, RunState> perMember, bool presentOnly)
    {
        ArgumentNullException.ThrowIfNull(run);
        ArgumentNullException.ThrowIfNull(perMember);
        if (!IsParty(run)) return perMember(run);

        var current = RunPartyAccess.CaptureRootIntoHost(run);
        var order = current.PartyMembers
            .OrderBy(member => member.SlotIndex)
            .Where(member => !presentOnly || member.ControlMode == RunMemberControlMode.Human)
            .Select(member => member.MemberId)
            .ToArray();
        foreach (var memberId in order)
        {
            var projected = RunPartyAccess.ProjectMemberToRoot(current, memberId);
            current = RunPartyAccess.CommitRootToMember(perMember(projected), memberId);
        }
        return current;
    }
}
