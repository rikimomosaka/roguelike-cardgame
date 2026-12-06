using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Run;

/// <summary>
/// 戦闘が始まる選択肢を持つイベントは、パーティで 1 つの答えにそろえる（多数決。同数ならホストの票）。
/// 「戦う人」と「見逃す人」が混ざらないようにする。
/// </summary>
public class PartyEventVoteTests
{
    private const int Fight = 0;
    private const int Leave = 1;

    private static readonly ImmutableArray<EventChoice> FightOrLeave = ImmutableArray.Create(
        new EventChoice("戦う", null, ImmutableArray.Create<EventEffect>(
            new EventEffect.GainGold(10), new EventEffect.StartBattle(Encounter))),
        new EventChoice("見逃す", null, ImmutableArray.Create<EventEffect>(new EventEffect.GainGold(3))));

    private static RunPartyMemberState Member(RunState run, string id) =>
        run.PartyMembers.Single(m => m.MemberId == id);

    private static RunState WithEvent(RunState run, ImmutableArray<EventChoice> choices) =>
        PartyNodeFlow.ForEachMember(run, m => m with { ActiveEvent = new EventInstance("test_event", choices) });

    private static RunState Vote(RunState run, string memberId, int choice) =>
        PartyNodeFlow.VoteEventChoice(run, memberId, choice, Catalog, new SequentialRng(5UL));

    [Fact]
    public void An_event_with_a_battle_choice_is_a_shared_decision()
    {
        var shared = new EventInstance("test_event", FightOrLeave);
        var own = new EventInstance("test_event", ImmutableArray.Create(FightOrLeave[Leave]));

        Assert.True(PartyNodeFlow.IsSharedDecision(shared));
        Assert.False(PartyNodeFlow.IsSharedDecision(own));
    }

    [Fact]
    public void Nothing_happens_until_every_present_member_has_voted()
    {
        var run = WithEvent(AllHuman(PartyRun(Trio)), FightOrLeave);

        run = Vote(run, "player:0", Fight);
        run = Vote(run, "player:1", Leave);

        Assert.Null(run.ActiveBattle);
        Assert.All(run.PartyMembers, m => Assert.Null(m.ActiveEvent!.ChosenIndex));
        Assert.Equal(new[] { "player:0", "player:1", "player:2" }, PartyNodeFlow.UnsettledMemberIds(run));
        // 票は、確定するまで替えられる。
        run = Vote(run, "player:1", Fight);
        Assert.Equal(Fight, Member(run, "player:1").ActiveEvent!.VoteIndex);
    }

    [Fact]
    public void The_majority_decides_and_everyone_follows()
    {
        var run = WithEvent(AllHuman(PartyRun(Trio)), FightOrLeave);
        int gold = Member(run, "player:0").Gold;

        run = Vote(run, "player:0", Fight);
        run = Vote(run, "player:1", Leave);
        run = Vote(run, "player:2", Leave);

        // 2 対 1 で「見逃す」。戦うに入れたホストも、見逃す側の結果になる。
        Assert.Null(run.ActiveBattle);
        Assert.All(run.PartyMembers, m => Assert.Equal(Leave, m.ActiveEvent!.ChosenIndex));
        Assert.All(run.PartyMembers, m => Assert.Equal(gold + 3, m.Gold));
        Assert.Empty(PartyNodeFlow.UnsettledMemberIds(run));
    }

    [Fact]
    public void When_the_party_fights_everyone_gets_the_fight_result_and_one_battle_starts()
    {
        var run = WithEvent(AllHuman(PartyRun(Trio)), FightOrLeave);
        int gold = Member(run, "player:0").Gold;

        run = Vote(run, "player:0", Fight);
        run = Vote(run, "player:1", Fight);
        run = Vote(run, "player:2", Leave);

        Assert.Equal(Encounter, run.ActiveBattle!.EncounterId);
        Assert.All(run.PartyMembers, m => Assert.Equal(gold + 10, m.Gold));
        Assert.Empty(PartyNodeFlow.UnsettledMemberIds(run));
    }

    [Fact]
    public void A_tie_goes_to_the_host()
    {
        var duo = new[] { "default", "striker_shion" };
        var run = WithEvent(AllHuman(PartyRun(duo)), FightOrLeave);

        run = Vote(run, "player:1", Fight);
        run = Vote(run, "player:0", Leave);

        Assert.Null(run.ActiveBattle);
        Assert.All(run.PartyMembers, m => Assert.Equal(Leave, m.ActiveEvent!.ChosenIndex));
    }

    [Fact]
    public void Absent_members_do_not_vote_but_follow_the_result()
    {
        // ホスト以外は不在（CPU）。ホスト 1 人の票で決まり、不在の 2 人もそれに倣う。
        var run = WithEvent(PartyRun(Trio), FightOrLeave);
        int gold = Member(run, "player:1").Gold;

        // 不在の人のランダム選択は、全員でそろえるイベントには手を出さない。
        var settled = PartyNodeFlow.SettleAbsentMembers(run, Catalog, new SequentialRng(4UL));
        Assert.All(settled.PartyMembers, m => Assert.Null(m.ActiveEvent!.ChosenIndex));

        run = Vote(settled, "player:0", Fight);

        Assert.Equal(Encounter, run.ActiveBattle!.EncounterId);
        Assert.All(run.PartyMembers, m => Assert.Equal(gold + 10, m.Gold));
    }

    [Fact]
    public void A_chance_inside_a_shared_decision_rolls_the_same_for_everyone()
    {
        var gamble = ImmutableArray.Create(
            new EventChoice("賭ける", null, ImmutableArray.Create<EventEffect>(new EventEffect.Chance(ImmutableArray.Create(
                new EventOutcome(1, ImmutableArray.Create<EventEffect>(new EventEffect.StartBattle(Encounter))),
                new EventOutcome(1, ImmutableArray.Create<EventEffect>(new EventEffect.GainGold(50))))))),
            FightOrLeave[Leave]);

        for (ulong seed = 1; seed <= 20; seed++)
        {
            var run = WithEvent(AllHuman(PartyRun(Trio)), gamble);
            int gold = Member(run, "player:0").Gold;
            foreach (var id in new[] { "player:0", "player:1", "player:2" })
                run = PartyNodeFlow.VoteEventChoice(run, id, 0, Catalog, new SequentialRng(seed));

            // 全員が同じ目: 全員 +50 か、全員が戦闘（誰も +50 を得ない）。
            bool battle = run.ActiveBattle is not null;
            Assert.All(run.PartyMembers, m => Assert.Equal(battle ? gold : gold + 50, m.Gold));
        }
    }

    [Fact]
    public void An_event_without_a_battle_choice_cannot_be_voted_on()
    {
        var run = WithEvent(AllHuman(PartyRun(Trio)), ImmutableArray.Create(FightOrLeave[Leave]));

        Assert.Throws<InvalidOperationException>(() => Vote(run, "player:0", 0));
    }
}
