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
/// 各自が選ぶイベントは、その場にいる人間のメンバー全員が選び終えた時に一斉に確定する（ルームのラン）。
/// 確定するまでは仮の選択で、ほかの人から見え、入れ直せる。
/// </summary>
public class PartyEventPickTests
{
    private static readonly string[] Duo = { "default", "striker_shion" };

    private static readonly ImmutableArray<EventChoice> SmallOrBig = ImmutableArray.Create(
        new EventChoice("少し", null, ImmutableArray.Create<EventEffect>(new EventEffect.GainGold(3))),
        new EventChoice("たくさん", null, ImmutableArray.Create<EventEffect>(new EventEffect.GainGold(10))),
        new EventChoice("大金が要る", new EventCondition.MinGold(100000), ImmutableArray.Create<EventEffect>(new EventEffect.GainGold(1))));

    private static readonly ImmutableArray<EventChoice> FightOrLeave = ImmutableArray.Create(
        new EventChoice("戦う", null, ImmutableArray.Create<EventEffect>(new EventEffect.StartBattle(Encounter))),
        new EventChoice("見逃す", null, ImmutableArray.Create<EventEffect>(new EventEffect.GainGold(3))));

    private static RunPartyMemberState Member(RunState run, string id) =>
        run.PartyMembers.Single(m => m.MemberId == id);

    private static RunState WithEvent(RunState run, ImmutableArray<EventChoice> choices) =>
        PartyNodeFlow.ForEachMember(run, m => m with { ActiveEvent = new EventInstance("test_event", choices) });

    private static RunState Pick(RunState run, string memberId, int choice) =>
        PartyNodeFlow.PickEventChoice(run, memberId, choice, Catalog, new SequentialRng(5UL));

    [Theory]
    [InlineData(0)]
    [InlineData(2)]
    public void Room_fortune_teller_draws_separately_when_everyone_picks_the_same_choice(int choice)
    {
        var party = AllHuman(PartyRun("default", "guardian_mireille", "tactician_yuno", "enhancer_lyra"));
        var run = WithEvent(PartyNodeFlow.ForEachMember(party, m => m with { Gold = 2000 }),
            Catalog.Events["fortune_teller"].Choices);
        foreach (var member in party.PartyMembers)
            run = Pick(run, member.MemberId, choice);

        var results = run.PartyMembers.Select(m => choice == 0
            ? Assert.Single(m.Relics)
            : string.Join(",", m.ActiveEvent!.PendingRelicSelection!.RelicIds.Order()));
        Assert.True(results.Distinct().Count() > 1);
    }

    [Fact]
    public void A_pick_is_held_until_every_human_has_picked()
    {
        var run = WithEvent(AllHuman(PartyRun(Duo)), SmallOrBig);
        int gold = Member(run, "player:0").Gold;

        run = Pick(run, "player:0", 1);

        Assert.Equal(gold, Member(run, "player:0").Gold);
        Assert.Null(Member(run, "player:0").ActiveEvent!.ChosenIndex);
        Assert.Equal(1, Member(run, "player:0").ActiveEvent!.VoteIndex);
        Assert.Equal(new[] { "player:0", "player:1" }, PartyNodeFlow.UnsettledMemberIds(run));
    }

    [Fact]
    public void When_the_last_human_picks_everyone_gets_their_own_choice()
    {
        var run = WithEvent(AllHuman(PartyRun(Duo)), SmallOrBig);
        int gold0 = Member(run, "player:0").Gold;
        int gold1 = Member(run, "player:1").Gold;

        run = Pick(run, "player:0", 0);
        run = Pick(run, "player:1", 1);

        Assert.Equal(gold0 + 3, Member(run, "player:0").Gold);
        Assert.Equal(gold1 + 10, Member(run, "player:1").Gold);
        Assert.Equal(0, Member(run, "player:0").ActiveEvent!.ChosenIndex);
        Assert.Equal(1, Member(run, "player:1").ActiveEvent!.ChosenIndex);
        Assert.All(run.PartyMembers, m => Assert.Null(m.ActiveEvent!.VoteIndex));
        Assert.Empty(PartyNodeFlow.UnsettledMemberIds(run));
        // 直下はホストの写し。
        Assert.Equal(gold0 + 3, run.Gold);
    }

    [Fact]
    public void A_pick_can_be_changed_before_it_is_settled()
    {
        var run = WithEvent(AllHuman(PartyRun(Duo)), SmallOrBig);
        int gold0 = Member(run, "player:0").Gold;

        run = Pick(run, "player:0", 0);
        run = Pick(run, "player:0", 1);
        run = Pick(run, "player:1", 0);

        Assert.Equal(gold0 + 10, Member(run, "player:0").Gold);
    }

    [Fact]
    public void An_absent_member_is_not_waited_for()
    {
        var run = WithMember(WithEvent(AllHuman(PartyRun(Duo)), SmallOrBig), "player:1",
            m => m with { ControlMode = RunMemberControlMode.Cpu });
        int gold0 = Member(run, "player:0").Gold;
        int gold1 = Member(run, "player:1").Gold;

        run = Pick(run, "player:0", 1);

        Assert.Equal(gold0 + 10, Member(run, "player:0").Gold);
        // 不在の人の分は、進む時に SettleAbsentMembers が決める。ここでは触らない。
        Assert.Equal(gold1, Member(run, "player:1").Gold);
        Assert.Null(Member(run, "player:1").ActiveEvent!.ChosenIndex);
    }

    [Fact]
    public void A_shared_decision_event_still_goes_to_the_vote()
    {
        var run = WithEvent(AllHuman(PartyRun(Duo)), FightOrLeave);

        run = Pick(run, "player:0", 1);
        run = Pick(run, "player:1", 0);

        // 同数はホストの票（見逃す）。2 人とも見逃す側の結果になる。
        Assert.Null(run.ActiveBattle);
        Assert.All(run.PartyMembers, m => Assert.Equal(1, m.ActiveEvent!.ChosenIndex));
    }

    [Fact]
    public void A_solo_run_applies_the_choice_at_once()
    {
        var run = PartyRun(new[] { "default" });
        run = run with { ActiveEvent = new EventInstance("test_event", SmallOrBig) };
        int gold = run.Gold;

        run = Pick(run, "player:0", 1);

        Assert.Equal(gold + 10, run.Gold);
        Assert.Equal(1, run.ActiveEvent!.ChosenIndex);
    }

    [Fact]
    public void A_pick_whose_condition_is_not_met_is_rejected()
    {
        var run = WithEvent(AllHuman(PartyRun(Duo)), SmallOrBig);
        Assert.Throws<InvalidOperationException>(() => Pick(run, "player:0", 2));
    }
}
