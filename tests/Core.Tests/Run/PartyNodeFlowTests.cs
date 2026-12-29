using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Run;

/// <summary>戦闘の外をメンバーごとに出し、全員が済むまで進めない（マルチプレイ段階 1）。</summary>
public class PartyNodeFlowTests
{
    private static RunPartyMemberState Member(RunState run, string id) =>
        run.PartyMembers.Single(m => m.MemberId == id);

    private static RunState Resolve(RunState run, TileKind kind, ulong seed = 5UL) =>
        NodeEffectResolver.Resolve(run, kind, currentRow: 3, Catalog, new SequentialRng(seed));

    private static bool IsFor(string cardId, string characterId) =>
        CardPoolRules.IsEligibleForCharacter(Catalog.Cards[cardId], Catalog.Characters[characterId]);

    /// <summary>キャラ専用のカードが、少なくとも 1 枚は候補に出るまで seed を変えて試す時の上限。</summary>
    private const int SeedsToTry = 40;

    [Theory]
    [InlineData(TileKind.Merchant)]
    [InlineData(TileKind.Treasure)]
    [InlineData(TileKind.Event)]
    [InlineData(TileKind.Rest)]
    [InlineData(TileKind.Start)]
    public void Solo_node_effects_are_unchanged(TileKind kind)
    {
        // メンバー 1 人のラン（PartyMembers あり）と、今までの 1 人用のランで結果が同じ。
        var solo = RunState.NewSoloRun(
            Catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 12, 6, 0, 0, 0, TimeSpan.Zero), "default", "party-run");
        var one = PartyRun("default");

        var a = Resolve(solo, kind);
        var b = Resolve(one, kind);

        Assert.Equal(a.ActiveReward?.CardChoices.ToArray(), b.ActiveReward?.CardChoices.ToArray());
        Assert.Equal(a.ActiveReward?.Gold, b.ActiveReward?.Gold);
        Assert.Equal(a.ActiveReward?.RelicId, b.ActiveReward?.RelicId);
        Assert.Equal(a.ActiveMerchant?.Cards.Select(c => c.Id), b.ActiveMerchant?.Cards.Select(c => c.Id));
        Assert.Equal(a.ActiveEvent?.EventId, b.ActiveEvent?.EventId);
        Assert.Equal(a.ActiveRestPending, b.ActiveRestPending);
        Assert.Equal(a.ActiveActStartRelicChoice?.RelicIds.ToArray(), b.ActiveActStartRelicChoice?.RelicIds.ToArray());
    }

    [Fact]
    public void Battle_rewards_are_generated_for_every_member()
    {
        var run = AllHuman(PartyRun(Trio));
        var pool = new EncounterPool(1, EncounterGroup.Early);

        var after = PartyNodeFlow.GenerateBattleRewards(
            run, pool, Catalog.RewardTables["act1"], Catalog, new SequentialRng(9UL));

        for (int i = 0; i < Trio.Length; i++)
        {
            var member = Member(after, $"player:{i}");
            Assert.NotNull(member.ActiveReward);
            Assert.NotEmpty(member.ActiveReward!.CardChoices);
            // カードの候補は、その人のキャラが使えるカードだけ。見たカードとして各自に記録する。
            Assert.All(member.ActiveReward.CardChoices, id => Assert.True(IsFor(id, Trio[i]), $"{id} for {Trio[i]}"));
            Assert.All(member.ActiveReward.CardChoices, id => Assert.Contains(id, member.SeenCardBaseIds));
        }
        // 直下はホストの写し。
        Assert.Equal(
            Member(after, "player:0").ActiveReward!.CardChoices.ToArray(),
            after.ActiveReward!.CardChoices.ToArray());
        // 3 人とも同じ候補、にはならない（各自で引く）。
        Assert.False(
            Member(after, "player:0").ActiveReward!.CardChoices.SequenceEqual(Member(after, "player:1").ActiveReward!.CardChoices)
            && Member(after, "player:1").ActiveReward!.CardChoices.SequenceEqual(Member(after, "player:2").ActiveReward!.CardChoices));
    }

    [Fact]
    public void Solo_battle_reward_matches_the_old_generation()
    {
        var run = PartyRun("default");
        var pool = new EncounterPool(1, EncounterGroup.Early);
        var table = Catalog.RewardTables["act1"];

        var (reward, newRng) = RewardGenerator.Generate(
            new RewardContext.FromEnemy(pool), run.RewardRngState, ImmutableArray<string>.Empty,
            table, Catalog, new SequentialRng(9UL), run);
        var expected = RewardActions.AssignReward(run, reward, newRng, Catalog);
        var actual = PartyNodeFlow.GenerateBattleRewards(run, pool, table, Catalog, new SequentialRng(9UL));

        Assert.Equal(expected.ActiveReward!.CardChoices.ToArray(), actual.ActiveReward!.CardChoices.ToArray());
        Assert.Equal(expected.ActiveReward.Gold, actual.ActiveReward.Gold);
        Assert.Equal(expected.ActiveReward.PotionId, actual.ActiveReward.PotionId);
        Assert.Equal(expected.RewardRngState, actual.RewardRngState);
    }

    [Fact]
    public void Each_member_gets_their_own_shop()
    {
        var after = Resolve(AllHuman(PartyRun(Trio)), TileKind.Merchant);

        for (int i = 0; i < Trio.Length; i++)
        {
            var shop = Member(after, $"player:{i}").ActiveMerchant;
            Assert.NotNull(shop);
            Assert.NotEmpty(shop!.Cards);
            Assert.All(shop.Cards, offer => Assert.True(IsFor(offer.Id, Trio[i]), $"{offer.Id} for {Trio[i]}"));
        }
        Assert.NotNull(after.ActiveMerchant);
    }

    [Fact]
    public void A_shop_can_offer_a_card_only_its_own_member_can_use()
    {
        // どこかの seed で、シオン専用のカードがシオンの店にだけ並ぶ（各自のプールから引いている証拠）。
        bool found = false;
        for (ulong seed = 1; seed <= SeedsToTry && !found; seed++)
        {
            var after = Resolve(AllHuman(PartyRun(Trio)), TileKind.Merchant, seed);
            found = Member(after, "player:1").ActiveMerchant!.Cards.Any(o => !IsFor(o.Id, "default"));
        }
        Assert.True(found);
    }

    [Fact]
    public void Everyone_meets_the_same_event_with_their_own_choice()
    {
        var after = Resolve(AllHuman(PartyRun(Trio)), TileKind.Event);

        var ids = after.PartyMembers.Select(m => m.ActiveEvent?.EventId).ToList();
        Assert.All(ids, id => Assert.NotNull(id));
        Assert.Single(ids.Distinct());
        Assert.Equal(ids[0], after.ActiveEvent!.EventId);

        // player:1 が選んでも、ほかの人のイベントは選ぶ前のまま残る。
        var asGuest = RunPartyAccess.ProjectMemberToRoot(after, "player:1");
        int choice = Enumerable.Range(0, asGuest.ActiveEvent!.Choices.Length)
            .First(i => asGuest.ActiveEvent.Choices[i].Condition?.IsSatisfied(asGuest, Catalog) ?? true);
        var chosen = RunPartyAccess.CommitRootToMember(
            EventResolver.ApplyChoice(asGuest, choice, Catalog, new SequentialRng(2UL)), "player:1");

        Assert.Equal(choice, Member(chosen, "player:1").ActiveEvent!.ChosenIndex);
        Assert.Null(Member(chosen, "player:0").ActiveEvent!.ChosenIndex);
        Assert.Null(Member(chosen, "player:2").ActiveEvent!.ChosenIndex);
        Assert.Null(chosen.ActiveEvent!.ChosenIndex);
    }

    [Fact]
    public void Rest_and_treasure_are_per_member()
    {
        var rest = Resolve(AllHuman(PartyRun(Trio)), TileKind.Rest);
        Assert.All(rest.PartyMembers, m => Assert.True(m.ActiveRestPending));
        Assert.All(rest.PartyMembers, m => Assert.False(m.ActiveRestCompleted));

        var treasure = Resolve(AllHuman(PartyRun(Trio)), TileKind.Treasure);
        Assert.All(treasure.PartyMembers, m => Assert.NotNull(m.ActiveReward));
        Assert.All(treasure.PartyMembers, m => Assert.NotNull(m.ActiveReward!.RelicId));

        var start = Resolve(AllHuman(PartyRun(Trio)), TileKind.Start);
        Assert.All(start.PartyMembers, m => Assert.NotNull(m.ActiveActStartRelicChoice));
    }

    [Fact]
    public void The_battle_of_a_tile_is_shared()
    {
        var run = AllHuman(PartyRun(Trio)) with { EncounterQueueEarly = ImmutableArray.Create(Encounter) };

        var after = NodeEffectResolver.Resolve(run, TileKind.Enemy, currentRow: 0, Catalog, new SequentialRng(5UL));

        Assert.Equal(Encounter, after.ActiveBattle!.EncounterId);
        Assert.All(after.PartyMembers, m => Assert.Null(m.ActiveReward));
    }

    [Fact]
    public void Absent_members_are_offered_everything_too()
    {
        // NewPartyRun のままだと、ホスト以外は CPU（不在のゲスト）。不在でも報酬・商人・イベント・休憩は出る（受け取らないだけ）。
        var run = PartyRun(Trio);

        var rewarded = PartyNodeFlow.GenerateBattleRewards(
            run, new EncounterPool(1, EncounterGroup.Early), Catalog.RewardTables["act1"], Catalog, new SequentialRng(9UL));
        Assert.All(rewarded.PartyMembers, m => Assert.NotNull(m.ActiveReward));

        Assert.All(Resolve(run, TileKind.Merchant).PartyMembers, m => Assert.NotNull(m.ActiveMerchant));
        Assert.All(Resolve(run, TileKind.Event).PartyMembers, m => Assert.NotNull(m.ActiveEvent));
        Assert.All(Resolve(run, TileKind.Rest).PartyMembers, m => Assert.True(m.ActiveRestPending));
    }

    [Fact]
    public void Absent_members_do_not_take_optional_things()
    {
        var run = PartyNodeFlow.GenerateBattleRewards(
            PartyRun(Trio), new EncounterPool(1, EncounterGroup.Early), Catalog.RewardTables["act1"], Catalog, new SequentialRng(9UL));
        var before = Member(run, "player:1");

        var settled = PartyNodeFlow.SettleAbsentMembers(run, Catalog, new SequentialRng(4UL));

        var after = Member(settled, "player:1");
        Assert.NotNull(after.ActiveReward); // 受け取らないまま残り、進む時に消える
        Assert.Equal(before.Gold, after.Gold);
        Assert.Equal(before.Deck.Length, after.Deck.Length);
    }

    [Fact]
    public void Absent_members_get_a_random_act_start_relic()
    {
        var run = Resolve(PartyRun(Trio), TileKind.Start);
        var offered = Member(run, "player:1").ActiveActStartRelicChoice!.RelicIds;

        var settled = PartyNodeFlow.SettleAbsentMembers(run, Catalog, new SequentialRng(4UL));

        var guest = Member(settled, "player:1");
        Assert.Null(guest.ActiveActStartRelicChoice);
        Assert.Contains(Assert.Single(guest.Relics), offered);
        Assert.Null(Member(settled, "player:2").ActiveActStartRelicChoice);
        // 人間（ホスト）の選択には触らない。
        Assert.NotNull(Member(settled, "player:0").ActiveActStartRelicChoice);
        Assert.NotNull(settled.ActiveActStartRelicChoice);
    }

    [Fact]
    public void Absent_members_rest_at_random()
    {
        var run = Resolve(PartyRun(Trio), TileKind.Rest);

        var settled = PartyNodeFlow.SettleAbsentMembers(run, Catalog, new SequentialRng(4UL));

        Assert.True(Member(settled, "player:1").ActiveRestCompleted);
        Assert.True(Member(settled, "player:2").ActiveRestCompleted);
        Assert.False(Member(settled, "player:0").ActiveRestCompleted);
    }

    [Fact]
    public void Absent_members_choose_an_event_option_at_random()
    {
        for (ulong seed = 1; seed <= SeedsToTry; seed++)
        {
            var run = Resolve(PartyRun(Trio), TileKind.Event, seed);

            var settled = PartyNodeFlow.SettleAbsentMembers(run, Catalog, new SequentialRng(seed + 100));

            foreach (var id in new[] { "player:1", "player:2" })
            {
                var asMember = RunPartyAccess.ProjectMemberToRoot(run, id);
                // 全員でそろえるイベント（戦闘が始まる選択肢を持つ物）は、投票の結果に倣うので選ばない。
                bool couldChoose = !PartyNodeFlow.IsSharedDecision(asMember.ActiveEvent!)
                    && asMember.ActiveEvent!.Choices.Any(c => c.Condition?.IsSatisfied(asMember, Catalog) ?? true);
                var ev = Member(settled, id).ActiveEvent!;
                Assert.Equal(couldChoose, ev.ChosenIndex is not null);
                Assert.False(ev.HasPendingSelection);
            }
            // 人間（ホスト）のイベントは選ぶ前のまま。不在の人の選択で戦闘は始まらない。
            Assert.Null(Member(settled, "player:0").ActiveEvent!.ChosenIndex);
            Assert.Null(settled.ActiveBattle);
        }
    }

    [Fact]
    public void Moving_on_settles_absent_members_first()
    {
        var (map, run, target) = OnTheMap();
        run = Resolve(run, TileKind.Start);
        // ホストは自分で選び終えた。
        run = ActStartActions.ChooseRelic(run, run.ActiveActStartRelicChoice!.RelicIds[0], Catalog);

        var moved = RunActions.SelectNextNode(run, map, target, Catalog, new SequentialRng(4UL));

        Assert.Equal(target, moved.CurrentNodeId);
        Assert.Single(Member(moved, "player:1").Relics);
        Assert.Single(Member(moved, "player:2").Relics);
    }

    private static (DungeonMap Map, RunState Run, int Target) OnTheMap()
    {
        var map = new DungeonMapGenerator().Generate(new SystemRng(58), MapGenerationConfigLoader.LoadAct1());
        var run = RunState.NewPartyRun(
            Catalog, Trio, 58UL, map.StartNodeId,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 12, 6, 0, 0, 0, TimeSpan.Zero), runId: "party-run");
        run = run with { VisitedNodeIds = ImmutableArray.Create(map.StartNodeId) };
        return (map, run, map.GetNode(map.StartNodeId).OutgoingNodeIds.First());
    }

    [Fact]
    public void Cannot_move_on_while_a_human_member_has_something_left()
    {
        var (map, run, target) = OnTheMap();
        run = Resolve(AllHuman(run), TileKind.Rest);

        Assert.Equal(new[] { "player:0", "player:1", "player:2" }, PartyNodeFlow.UnsettledMemberIds(run));
        Assert.Throws<InvalidOperationException>(() => RunActions.SelectNextNode(run, map, target));

        // ホストと player:1 だけ済ませても、player:2 が残っているので進めない。
        run = WithMember(run, "player:1", m => m with { ActiveRestCompleted = true });
        run = RunPartyAccess.ProjectMemberToRoot(
            WithMember(run, "player:0", m => m with { ActiveRestCompleted = true }), "player:0");
        Assert.Equal(new[] { "player:2" }, PartyNodeFlow.UnsettledMemberIds(run));
        var ex = Assert.Throws<InvalidOperationException>(() => RunActions.SelectNextNode(run, map, target));
        Assert.Contains("player:2", ex.Message);

        run = WithMember(run, "player:2", m => m with { ActiveRestCompleted = true });
        Assert.Empty(PartyNodeFlow.UnsettledMemberIds(run));
        Assert.Equal(target, RunActions.SelectNextNode(run, map, target).CurrentNodeId);
    }

    [Fact]
    public void Cannot_move_on_while_a_human_member_is_still_picking_cards_or_a_relic_of_an_event()
    {
        // 選択肢を選んだ後に、カードやレリックを選ぶ所が残っている間も、選び残し（進めてしまうと、選ぶ権利が消える）。
        var (map, run, target) = OnTheMap();
        var picking = new EventInstance("an_event", ImmutableArray<EventChoice>.Empty, ChosenIndex: 0);
        run = WithMember(AllHuman(run), "player:1", m => m with
        {
            ActiveEvent = picking with { PendingCardSelection = new EventPendingCardSelection(EventDeckOperation.Upgrade, 1) },
        });
        run = WithMember(run, "player:2", m => m with
        {
            ActiveEvent = picking with { PendingRelicSelection = new EventPendingRelicSelection(false, ImmutableArray.Create("a", "b")) },
        });

        Assert.Equal(new[] { "player:1", "player:2" }, PartyNodeFlow.UnsettledMemberIds(run));
        Assert.Throws<InvalidOperationException>(() => RunActions.SelectNextNode(run, map, target));

        run = WithMember(run, "player:1", m => m with { ActiveEvent = picking });
        run = WithMember(run, "player:2", m => m with { ActiveEvent = picking });
        Assert.Empty(PartyNodeFlow.UnsettledMemberIds(run));
        Assert.Equal(target, RunActions.SelectNextNode(run, map, target).CurrentNodeId);
    }

    [Fact]
    public void A_shop_does_not_block_moving_on_and_is_closed_for_everyone()
    {
        var (map, run, target) = OnTheMap();
        run = Resolve(AllHuman(run), TileKind.Merchant);
        Assert.Empty(PartyNodeFlow.UnsettledMemberIds(run));

        var moved = RunActions.SelectNextNode(run, map, target);

        Assert.All(moved.PartyMembers, m => Assert.Null(m.ActiveMerchant));
        Assert.Null(moved.ActiveMerchant);
    }

    [Fact]
    public void Cpu_members_do_not_block_moving_on()
    {
        var (map, run, target) = OnTheMap();
        // 報酬を出した後で player:1 が抜けた（CPU に替わった）。
        run = PartyNodeFlow.GenerateBattleRewards(
            AllHuman(run), new EncounterPool(1, EncounterGroup.Early), Catalog.RewardTables["act1"], Catalog, new SequentialRng(9UL));
        run = WithMember(run, "player:1", m => m with { ControlMode = RunMemberControlMode.Cpu });
        run = WithMember(run, "player:2", m => m with { ActiveReward = null });
        run = RunPartyAccess.ProjectMemberToRoot(
            WithMember(run, "player:0", m => m with { ActiveReward = null }), "player:0");
        Assert.NotNull(Member(run, "player:1").ActiveReward);

        Assert.Empty(PartyNodeFlow.UnsettledMemberIds(run));
        var moved = RunActions.SelectNextNode(run, map, target);

        Assert.Equal(target, moved.CurrentNodeId);
        Assert.Null(Member(moved, "player:1").ActiveReward); // 取り損ねた報酬は消える
    }
}
