using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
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
        ForEach(run, perMember, absentOnly: false);

    /// <summary>
    /// 戦闘の報酬を、全員に 1 つずつ作る（カードの候補は各自のキャラのプールから）。
    /// 不在で CPU が代わっているメンバーにも作るが、受け取らないまま進む。
    /// </summary>
    public static RunState GenerateBattleRewards(
        RunState run, EnemyPool pool, RewardTable table, DataCatalog data, IRng rng)
    {
        ArgumentNullException.ThrowIfNull(run);
        ArgumentNullException.ThrowIfNull(pool);
        ArgumentNullException.ThrowIfNull(table);
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(rng);
        return ForEachMember(run, member =>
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
    /// 不在で CPU が代わっているメンバーの「必ず選ぶ物」を、ランダムに選んで済ませる。
    /// 層の最初のレリックは候補から 1 つ、イベントは選べる選択肢から 1 つ（その先のカード・レリックの選択もランダム）、
    /// 休憩は回復かカードの強化のどちらか。選ばなくても進める物（報酬・商人）には触らない（受け取らない）。
    /// 戦闘が始まるかもしれない選択肢は選ばない（不在の人の選択で、全員の戦闘を始めない）。
    /// </summary>
    public static RunState SettleAbsentMembers(RunState run, DataCatalog data, IRng rng)
    {
        ArgumentNullException.ThrowIfNull(run);
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(rng);
        if (!IsParty(run)) return run;
        return ForEach(run, member => SettleOne(member, data, rng), absentOnly: true);
    }

    /// <summary>効果の中に（確率・次の段も含めて）戦闘開始があるか。</summary>
    public static bool CanStartBattle(ImmutableArray<EventEffect> effects)
    {
        if (effects.IsDefaultOrEmpty) return false;
        foreach (var effect in effects)
        {
            switch (effect)
            {
                case EventEffect.StartBattle:
                    return true;
                case EventEffect.Chance chance:
                    if (chance.Outcomes.Any(outcome => CanStartBattle(outcome.Effects))) return true;
                    break;
                case EventEffect.Continue next:
                    if (next.Choices.Any(choice => CanStartBattle(choice.Effects))) return true;
                    break;
            }
        }
        return false;
    }

    private static RunState SettleOne(RunState member, DataCatalog data, IRng rng)
    {
        if (member.ActiveActStartRelicChoice is { RelicIds.Length: > 0 } actStart)
        {
            member = ActStartActions.ChooseRelic(
                member, actStart.RelicIds[rng.NextInt(0, actStart.RelicIds.Length)], data);
        }

        // イベント: 多段のイベントは次の段もまた選ぶ（念のため回数に上限を置く）。
        for (int step = 0; step < 16 && member.ActiveEvent is { } active; step++)
        {
            if (active.PendingCardSelection is { } cards)
            {
                var eligible = EventResolver
                    .EligibleDeckIndices(member, cards.Operation, cards.Filter, data, cards.Engrave)
                    .ToList();
                int required = Math.Min(cards.Count, eligible.Count);
                var picked = new System.Collections.Generic.List<int>();
                for (int i = 0; i < required; i++)
                {
                    int at = rng.NextInt(0, eligible.Count);
                    picked.Add(eligible[at]);
                    eligible.RemoveAt(at);
                }
                member = EventResolver.SelectCards(member, picked, data, rng);
                continue;
            }
            if (active.PendingRelicSelection is { } relics)
            {
                if (relics.RelicIds.IsDefaultOrEmpty) break;
                member = EventResolver.ChooseRelic(
                    member, relics.RelicIds[rng.NextInt(0, relics.RelicIds.Length)], data, rng);
                continue;
            }
            if (active.ChosenIndex is not null) break;

            var current = member;
            var choices = Enumerable.Range(0, active.Choices.Length)
                .Where(i => active.Choices[i].Condition?.IsSatisfied(current, data) ?? true)
                .Where(i => !CanStartBattle(active.Choices[i].Effects))
                .ToArray();
            if (choices.Length == 0) break; // 選べる物が無い時は、選ばないまま進む
            member = EventResolver.ApplyChoice(member, choices[rng.NextInt(0, choices.Length)], data, rng);
        }

        if (member.ActiveRestPending && !member.ActiveRestCompleted)
        {
            var upgradable = Enumerable.Range(0, member.Deck.Length)
                .Where(i => Cards.CardUpgrade.CanUpgrade(member.Deck[i], data))
                .ToArray();
            member = upgradable.Length > 0 && rng.NextInt(0, 2) == 1
                ? Rest.RestActions.UpgradeCard(member, upgradable[rng.NextInt(0, upgradable.Length)], data)
                : Rest.RestActions.Heal(member, data);
        }
        return member;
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

    private static RunState ForEach(RunState run, Func<RunState, RunState> perMember, bool absentOnly)
    {
        ArgumentNullException.ThrowIfNull(run);
        ArgumentNullException.ThrowIfNull(perMember);
        if (!IsParty(run)) return perMember(run);

        var current = RunPartyAccess.CaptureRootIntoHost(run);
        var order = current.PartyMembers
            .OrderBy(member => member.SlotIndex)
            .Where(member => !absentOnly || member.ControlMode == RunMemberControlMode.Cpu)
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
