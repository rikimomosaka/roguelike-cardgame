using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.History;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Summons;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Summons;

/// <summary>帰還・クリアで持ち帰るサモンカードと、アカウントのコレクション。</summary>
public class SummonCollectionTests
{
    private const string HurtWorm = "summon.jaw_worm.r2.c1.h7.own_strength_1";
    private const string FullWorm = "summon.jaw_worm.r2.c1.hf.own_strength_1";
    private const string Wisp = "summon.wisp.r1.c1.hf";

    private static DungeonMap FakeMap() => new(
        StartNodeId: 0, BossNodeId: 0,
        Nodes: ImmutableArray.Create(new MapNode(0, 0, 0, TileKind.Start, ImmutableArray<int>.Empty)));

    private static RunState SoloRun(params string[] deck) =>
        RunState.NewSoloRun(
            Catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 12, 9, 0, 0, 0, TimeSpan.Zero), "default", "collection-run")
            with { Deck = deck.Select(id => new CardInstance(id)).ToImmutableArray() };

    [Fact]
    public void Brought_back_cards_are_the_summon_cards_of_the_deck_at_full_hp()
    {
        var run = SoloRun("universal_basic_attack", HurtWorm, Wisp, HurtWorm);

        var cards = SummonCards.BroughtBack(run, memberId: null);

        // 同じ物も 1 枚ずつ残す。HP は満タンに戻す。
        Assert.Equal(new[] { FullWorm, Wisp, FullWorm }, cards);
    }

    [Fact]
    public void Brought_back_cards_of_one_member_come_from_that_members_deck()
    {
        var run = RunPartyAccess.CaptureRootIntoHost(SoloRun(Wisp));
        var host = run.PartyMembers[0];
        var guest = host with
        {
            MemberId = "player:1", SlotIndex = 1, CharacterId = "striker_sera",
            Deck = ImmutableArray.Create(new CardInstance(HurtWorm)),
        };
        run = run with { PartyMembers = run.PartyMembers.Add(guest) };

        Assert.Equal(new[] { FullWorm }, SummonCards.BroughtBack(run, "player:1"));
        Assert.Equal(new[] { Wisp }, SummonCards.BroughtBack(run, host.MemberId));
        Assert.Equal(new[] { Wisp, FullWorm }, SummonCards.BroughtBack(run, memberId: null));
    }

    [Fact]
    public void Host_cards_come_from_the_root_deck_when_the_member_copy_is_stale()
    {
        // 直下（ホストの写し）の方が新しいことがある: ホストのメンバー側のデッキが古いままでも、直下のデッキを持ち帰る。
        var run = RunPartyAccess.CaptureRootIntoHost(SoloRun("universal_basic_attack"));
        var guest = run.PartyMembers[0] with { MemberId = "player:1", SlotIndex = 1, CharacterId = "striker_sera" };
        run = run with
        {
            PartyMembers = run.PartyMembers.Add(guest),
            Deck = run.Deck.Add(new CardInstance(HurtWorm)),
        };

        Assert.Equal(new[] { FullWorm }, SummonCards.BroughtBack(run, memberId: null));
    }

    [Theory]
    [InlineData(RunProgress.Cleared, 1)]
    [InlineData(RunProgress.Returned, 1)]
    [InlineData(RunProgress.GameOver, 0)]
    [InlineData(RunProgress.Abandoned, 0)]
    public void History_record_carries_the_cards_only_when_the_run_came_home(RunProgress outcome, int expected)
    {
        var record = RunHistoryBuilder.From("acc", SoloRun(HurtWorm), FakeMap(), outcome);

        Assert.Equal(expected, record.BroughtBackSummonCardIds.Length);
    }

    [Fact]
    public void Merging_a_record_adds_its_cards_to_the_collection_keeping_duplicates()
    {
        var record = RunHistoryBuilder.From("acc", SoloRun(HurtWorm, Wisp), FakeMap(), RunProgress.Returned);
        var before = BestiaryState.Empty with { SummonCollection = ImmutableArray.Create(FullWorm) };

        var merged = BestiaryUpdater.Merge(before, record);

        Assert.Equal(new[] { FullWorm, FullWorm, Wisp }, merged.SummonCollection);
    }

    [Fact]
    public void Collection_survives_a_save_and_old_files_read_as_empty()
    {
        var state = BestiaryState.Empty with { SummonCollection = ImmutableArray.Create(Wisp, FullWorm, Wisp) };

        var loaded = BestiaryStateSerializer.Deserialize(BestiaryStateSerializer.Serialize(state));
        var old = BestiaryStateSerializer.Deserialize("{\"schemaVersion\":1}");

        // 並びは手に入れた順のまま（ID のように並べ替えない）。
        Assert.Equal(new[] { Wisp, FullWorm, Wisp }, loaded.SummonCollection);
        Assert.Empty(old.SummonCollection);
    }
}
