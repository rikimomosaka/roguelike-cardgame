using System.Collections.Generic;
using RoguelikeCardGame.Core.Run;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Run;

/// <summary>行き先は、その場にいる人間のメンバー全員が同じマスを選んだ時だけ決まる。</summary>
public class PartyDestinationVoteTests
{
    private static readonly string[] Duo = { "default", "striker_shion" };

    private static Dictionary<string, int> Votes(params (string Member, int Node)[] votes)
    {
        var map = new Dictionary<string, int>();
        foreach (var (member, node) in votes) map[member] = node;
        return map;
    }

    [Fact]
    public void All_humans_on_the_same_node_decide_it()
    {
        var run = AllHuman(PartyRun(Duo));
        Assert.Equal(3, PartyDestinationVote.Decide(run, Votes(("player:0", 3), ("player:1", 3))));
    }

    [Fact]
    public void A_split_vote_decides_nothing()
    {
        var run = AllHuman(PartyRun(Duo));
        Assert.Null(PartyDestinationVote.Decide(run, Votes(("player:0", 3), ("player:1", 4))));
    }

    [Fact]
    public void A_missing_human_vote_decides_nothing()
    {
        var run = AllHuman(PartyRun(Duo));
        Assert.Null(PartyDestinationVote.Decide(run, Votes(("player:0", 3))));
    }

    [Fact]
    public void A_cpu_member_is_not_waited_for_and_not_counted()
    {
        var run = WithMember(AllHuman(PartyRun(Duo)), "player:1", m => m with { ControlMode = RunMemberControlMode.Cpu });
        Assert.Equal(3, PartyDestinationVote.Decide(run, Votes(("player:0", 3))));
        Assert.Equal(3, PartyDestinationVote.Decide(run, Votes(("player:0", 3), ("player:1", 4))));
    }

    [Fact]
    public void No_humans_decide_nothing()
    {
        var run = PartyNodeFlow.ForEachMember(AllHuman(PartyRun(Duo)), m => m);
        foreach (var id in new[] { "player:0", "player:1" })
            run = WithMember(run, id, m => m with { ControlMode = RunMemberControlMode.Cpu });
        Assert.Null(PartyDestinationVote.Decide(run, Votes(("player:0", 3), ("player:1", 3))));
    }
}
