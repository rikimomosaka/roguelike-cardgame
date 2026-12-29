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
        RunState run, EncounterPool pool, RewardTable table, DataCatalog data, IRng rng,
        IReadOnlyList<string>? defeatedEnemyIds = null)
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
            // サモンカード: 倒した敵ごとに、メンバーごとに抽選する（人によって出たり出なかったりする）。
            reward = WithSummonDrop(reward, member, data, rng, defeatedEnemyIds);
            var next = RewardActions.AssignReward(member, reward, newRng, data);
            return next.ActiveReward is { CardChoices.Length: > 0 } active
                ? BestiaryTracker.NoteCardsSeen(next, active.CardChoices)
                : next;
        });
    }

    /// <summary>倒した敵からサモンカードが落ちたら、報酬の別枠に置く（落ちなければそのまま）。</summary>
    public static RewardState WithSummonDrop(
        RewardState reward, RunState member, DataCatalog data, IRng rng, IReadOnlyList<string>? defeatedEnemyIds)
    {
        if (defeatedEnemyIds is null || defeatedEnemyIds.Count == 0) return reward;
        var pickerClass = data.TryGetCharacter(member.CharacterId, out var character)
            ? CardPoolRules.ToCardPoolClass(character.CharacterClass)
            : CardPoolClass.Universal;
        // テストプレイのランは、落ちる確率を置き換える（RunState.SummonDropPercentOverride）。
        var rollData = member.SummonDropPercentOverride is { } percent
            ? data with { Summons = data.Summons with { DropPercentOverride = percent } }
            : data;
        string? cardId = Summons.SummonDropRoller.Roll(rollData, defeatedEnemyIds, pickerClass, rng);
        return cardId is null
            ? reward
            : reward with { SummonCardId = cardId, SummonCardClaimed = false };
    }

    /// <summary>
    /// 選び残しのある、人間が操作しているメンバー（スロット順）。この一覧が空になるまで次のマスへ進めない。
    /// 選び残し = 報酬が残っている／イベントをまだ選んでいない（選んだ後のカード・レリックの選択も含む）／休憩をまだ選んでいない／
    /// 層の最初のレリックをまだ選んでいない。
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
                member.Backpack.NeedsSorting || member.ActiveReward is not null
                || member.ActiveEvent is { ChosenIndex: null } or { HasPendingSelection: true }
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
    /// 全員で 1 つの答えにそろえるイベント（<see cref="IsSharedDecision"/>）には手を出さない（その場にいる人の投票の結果に倣う）。
    /// </summary>
    public static RunState SettleAbsentMembers(RunState run, DataCatalog data, IRng rng)
    {
        ArgumentNullException.ThrowIfNull(run);
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(rng);
        if (!IsParty(run)) return run;
        return ForEach(run, member => SettleOne(member, data, rng), absentOnly: true);
    }

    /// <summary>
    /// パーティで 1 つの答えにそろえるイベントか: まだ選んでいなくて、戦闘が始まるかもしれない選択肢を持つ物。
    /// 各自が別々に選ぶと「戦った人」と「見逃した人」の結果が混ざるので、投票で決める。
    /// </summary>
    public static bool IsSharedDecision(EventInstance instance)
    {
        ArgumentNullException.ThrowIfNull(instance);
        return instance.ChosenIndex is null
            && !instance.HasPendingSelection
            && instance.Choices.Any(choice => CanStartBattle(choice.Effects));
    }

    /// <summary>
    /// 全員で 1 つの答えにそろえるイベントに、メンバーが票を入れる（確定するまで何度でも入れ直せる）。
    /// その場にいる人間のメンバー全員の票がそろったら確定する: 一番多い選択肢、同数ならホストの票（ホストの票が同数の中に無ければ上の選択肢）。
    /// 確定した選択肢は、不在のメンバーも含めて全員に適用する。確率の分かれ目も全員で同じ目になるよう、同じ乱数の種で適用する。
    /// その選択肢の条件を満たせないメンバーは、効果なしで選んだ扱いになる。
    /// 1 人のランでは、そのまま選んだ扱い（<see cref="EventResolver.ApplyChoice"/>）。
    /// </summary>
    public static RunState VoteEventChoice(
        RunState run, string memberId, int choiceIndex, DataCatalog data, IRng rng)
    {
        ArgumentNullException.ThrowIfNull(run);
        ArgumentException.ThrowIfNullOrWhiteSpace(memberId);
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(rng);
        if (!IsParty(run))
            return EventResolver.ApplyChoice(run, choiceIndex, data, rng);

        var voter = RunPartyAccess.ProjectMemberToRoot(RunPartyAccess.CaptureRootIntoHost(run), memberId);
        var instance = voter.ActiveEvent ?? throw new InvalidOperationException("No active event");
        if (!IsSharedDecision(instance))
            throw new InvalidOperationException(
                "This event is not a shared decision; each member chooses with EventResolver.ApplyChoice");
        if (choiceIndex < 0 || choiceIndex >= instance.Choices.Length)
            throw new ArgumentOutOfRangeException(nameof(choiceIndex));
        if (instance.Choices[choiceIndex].Condition is { } condition && !condition.IsSatisfied(voter, data))
            throw new InvalidOperationException($"Condition not met for choice {choiceIndex}");

        var current = RunPartyAccess.CommitRootToMember(
            voter with { ActiveEvent = instance with { VoteIndex = choiceIndex } }, memberId);

        // その場にいる人間のメンバー全員の票がそろうまで待つ。
        var voters = current.PartyMembers
            .Where(m => m.ControlMode == RunMemberControlMode.Human)
            .Where(m => m.ActiveEvent is { } e && e.EventId == instance.EventId && IsSharedDecision(e))
            .ToArray();
        if (voters.Any(m => m.ActiveEvent!.VoteIndex is null))
            return current;

        var tally = voters
            .GroupBy(m => m.ActiveEvent!.VoteIndex!.Value)
            .Select(g => (Choice: g.Key, Count: g.Count()))
            .ToArray();
        int top = tally.Max(t => t.Count);
        var tied = tally.Where(t => t.Count == top).Select(t => t.Choice).OrderBy(c => c).ToArray();
        string hostId = RunPartyAccess.EffectiveHostMemberId(current);
        int? hostVote = voters.FirstOrDefault(m => m.MemberId == hostId)?.ActiveEvent!.VoteIndex;
        int winner = hostVote is { } h && tied.Contains(h) ? h : tied[0];

        // 全員が同じ目を引くように、同じ種の乱数で 1 人ずつ適用する。
        ulong seed = (ulong)rng.NextInt(0, int.MaxValue) + 1UL;
        var resolved = ForEachMember(current, member =>
        {
            if (member.ActiveEvent is not { } own || own.EventId != instance.EventId || !IsSharedDecision(own))
                return member;
            var cleared = member with { ActiveEvent = own with { VoteIndex = null } };
            bool allowed = own.Choices[winner].Condition?.IsSatisfied(cleared, data) ?? true;
            return allowed
                ? EventResolver.ApplyChoice(cleared, winner, data, new SequentialRng(seed))
                : cleared with { ActiveEvent = cleared.ActiveEvent! with { ChosenIndex = winner } };
        });
        // 最初の1人が共通の戦闘を開始すると、後続の StartBattle は何もしない。
        // 選択条件を満たさなかった席も含め、戦闘に入る全員の会話をここで終える。
        return resolved.ActiveBattle is null ? resolved
            : ForEachMember(resolved, member => member with { ActiveEvent = null });
    }

    /// <summary>
    /// 複数人で遊ぶ時のイベントの選び方（ルームのラン）: 各自が仮の選択を入れ、まだ選んでいないイベントを持つ
    /// 人間のメンバー全員に仮の選択が入った時に、スロット順に 1 人ずつ本人の選択を適用する（一斉に確定）。
    /// 確定するまでは入れ直せて、ほかの人から <see cref="EventInstance.VoteIndex"/> で見える。
    /// 全員でそろえるイベント（<see cref="IsSharedDecision"/>）は多数決（<see cref="VoteEventChoice"/>）へ渡す。
    /// 1 人のランは、そのまま選んだ扱い。不在のメンバーは待たず、ここでは触らない（進む時に <see cref="SettleAbsentMembers"/>）。
    /// </summary>
    public static RunState PickEventChoice(
        RunState run, string memberId, int choiceIndex, DataCatalog data, IRng rng)
    {
        ArgumentNullException.ThrowIfNull(run);
        ArgumentException.ThrowIfNullOrWhiteSpace(memberId);
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(rng);
        if (!IsParty(run))
            return EventResolver.ApplyChoice(run, choiceIndex, data, rng);

        var picker = RunPartyAccess.ProjectMemberToRoot(RunPartyAccess.CaptureRootIntoHost(run), memberId);
        var instance = picker.ActiveEvent ?? throw new InvalidOperationException("No active event");
        if (IsSharedDecision(instance))
            return VoteEventChoice(run, memberId, choiceIndex, data, rng);
        if (instance.ChosenIndex is not null)
            throw new InvalidOperationException("Event already resolved");
        if (choiceIndex < 0 || choiceIndex >= instance.Choices.Length)
            throw new ArgumentOutOfRangeException(nameof(choiceIndex));
        if (instance.Choices[choiceIndex].Condition is { } condition && !condition.IsSatisfied(picker, data))
            throw new InvalidOperationException($"Condition not met for choice {choiceIndex}");

        var current = RunPartyAccess.CommitRootToMember(
            picker with { ActiveEvent = instance with { VoteIndex = choiceIndex } }, memberId);

        static bool IsPicking(RunPartyMemberState m) =>
            m.ControlMode == RunMemberControlMode.Human
            && m.ActiveEvent is { ChosenIndex: null } e && !IsSharedDecision(e);
        var pickers = current.PartyMembers.Where(IsPicking).OrderBy(m => m.SlotIndex).ToArray();
        if (pickers.Any(m => m.ActiveEvent!.VoteIndex is null))
            return current;

        foreach (var member in pickers)
        {
            var scoped = RunPartyAccess.ProjectMemberToRoot(current, member.MemberId);
            int choice = scoped.ActiveEvent!.VoteIndex!.Value;
            scoped = scoped with { ActiveEvent = scoped.ActiveEvent with { VoteIndex = null } };
            // 仮の選択の後に条件を満たさなくなっていたら、効果なしで選んだ扱いにする（止めない）。
            bool allowed = scoped.ActiveEvent.Choices[choice].Condition?.IsSatisfied(scoped, data) ?? true;
            scoped = allowed
                ? EventResolver.ApplyChoice(scoped, choice, data, rng)
                : scoped with { ActiveEvent = scoped.ActiveEvent with { ChosenIndex = choice } };
            current = RunPartyAccess.CommitRootToMember(scoped, member.MemberId);
        }
        return current;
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
        member = BackpackActions.SettleCpu(member);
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

            if (IsSharedDecision(active)) break; // 投票の結果に倣う

            var current = member;
            var choices = Enumerable.Range(0, active.Choices.Length)
                .Where(i => active.Choices[i].Condition?.IsSatisfied(current, data) ?? true)
                .Where(i => !active.Choices[i].Effects.OfType<EventEffect.GainPotion>().Any()
                    || current.Backpack.FindSpace(PackShape.Bottle) != null)
                .Where(i => !active.Choices[i].Effects.OfType<EventEffect.GainLegendaryConsumable>().Any()
                    || current.Backpack.FindSpace(PackShape.Card) != null)
                .ToArray();
            if (choices.Length == 0) break; // 選べる物が無い時は、選ばないまま進む
            member = EventResolver.ApplyChoice(member, choices[rng.NextInt(0, choices.Length)], data, rng);
            member = BackpackActions.SettleCpu(member);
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
        return BackpackActions.SettleCpu(member);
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
