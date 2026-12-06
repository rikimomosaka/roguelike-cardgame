using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Run;

/// <summary>次の層へ進む時、パーティの全員を回復し、全員の前の層の状態を片付ける。</summary>
public class PartyActTransitionTests
{
    private static DungeonMap FakeMap(int startNodeId) =>
        new(StartNodeId: startNodeId, BossNodeId: startNodeId + 100,
            Nodes: ImmutableArray.Create(new MapNode(
                Id: startNodeId, Row: 0, Column: 0, Kind: TileKind.Start,
                OutgoingNodeIds: ImmutableArray<int>.Empty)));

    private static readonly RewardState Leftover = new(
        Gold: 0, GoldClaimed: true, PotionId: null, PotionClaimed: true,
        CardChoices: ImmutableArray<string>.Empty, CardStatus: CardRewardStatus.Claimed);

    private static RunState Advance(RunState run) =>
        ActTransition.AdvanceAct(run, FakeMap(0), FakeMap(1), Catalog, new SystemRng(1));

    [Fact]
    public void Advancing_the_act_heals_every_member()
    {
        var run = AllHuman(PartyRun(Trio));
        run = WithMember(run, "player:1", m => m with { CurrentHp = 1 });
        run = WithMember(run, "player:2", m => m with { CurrentHp = 7 });
        run = run with { CurrentHp = 10 };

        var next = Advance(run);

        Assert.All(next.PartyMembers, m => Assert.Equal(m.MaxHp, m.CurrentHp));
        Assert.Equal(next.MaxHp, next.CurrentHp);
    }

    [Fact]
    public void Advancing_the_act_closes_every_members_shop()
    {
        var shop = new MerchantInventory(
            ImmutableArray<MerchantOffer>.Empty, ImmutableArray<MerchantOffer>.Empty,
            ImmutableArray<MerchantOffer>.Empty, DiscardSlotUsed: false, DiscardPrice: 0);
        var run = WithMember(AllHuman(PartyRun(Trio)), "player:1", m => m with { ActiveMerchant = shop });

        var next = Advance(run);

        Assert.All(next.PartyMembers, m => Assert.Null(m.ActiveMerchant));
    }

    [Fact]
    public void Cannot_advance_the_act_while_another_human_member_has_a_reward_left()
    {
        var run = WithMember(AllHuman(PartyRun(Trio)), "player:2", m => m with { ActiveReward = Leftover });

        var ex = Assert.Throws<InvalidOperationException>(() => Advance(run));
        Assert.Contains("player:2", ex.Message);
    }

    [Fact]
    public void An_absent_members_leftover_reward_does_not_block_the_next_act()
    {
        var run = WithMember(AllHuman(PartyRun(Trio)), "player:2",
            m => m with { ActiveReward = Leftover, ControlMode = RunMemberControlMode.Cpu });

        var next = Advance(run);

        Assert.Equal(2, next.CurrentAct);
        Assert.Null(next.PartyMembers.Single(m => m.MemberId == "player:2").ActiveReward);
    }
}
