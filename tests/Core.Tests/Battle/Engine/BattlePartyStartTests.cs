using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>戦闘の開始で、パーティの全員に主人公と参加者を作る（マルチプレイ段階 1）。</summary>
public class BattlePartyStartTests
{
    internal static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();
    internal const string Encounter = "enc_b_guardian";
    internal static readonly string[] Trio = { "default", "striker_shion", "striker_cain" };

    internal static RunState PartyRun(params string[] characterIds) =>
        RunState.NewPartyRun(
            Catalog, characterIds, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 12, 6, 0, 0, 0, TimeSpan.Zero), runId: "party-run");

    internal static RunState WithMember(RunState run, string memberId, Func<RunPartyMemberState, RunPartyMemberState> change)
    {
        var members = run.PartyMembers;
        int index = members.ToList().FindIndex(m => m.MemberId == memberId);
        return run with { PartyMembers = members.SetItem(index, change(members[index])) };
    }

    internal static RunState AllHuman(RunState run) =>
        run.PartyMembers.Aggregate(run, (current, member) =>
            WithMember(current, member.MemberId, m => m with { ControlMode = RunMemberControlMode.Human }));

    private static BattleState Start(RunState run, ulong seed = 7UL) =>
        BattleEngine.Start(run, Encounter, new SequentialRng(seed), Catalog).Item1;

    [Fact]
    public void Solo_start_is_unchanged()
    {
        var solo = RunState.NewSoloRun(
            Catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 12, 6, 0, 0, 0, TimeSpan.Zero), "default", "party-run");
        var one = PartyRun("default");

        var (soloState, soloEvents) = BattleEngine.Start(solo, Encounter, new SequentialRng(7UL), Catalog);
        var (oneState, oneEvents) = BattleEngine.Start(one, Encounter, new SequentialRng(7UL), Catalog);

        Assert.Equal(soloState.Hand.Select(c => c.InstanceId), oneState.Hand.Select(c => c.InstanceId));
        Assert.Equal(soloState.DrawPile.Select(c => c.InstanceId), oneState.DrawPile.Select(c => c.InstanceId));
        Assert.Equal(soloState.Energy, oneState.Energy);
        Assert.Equal(soloEvents.Select(e => (e.Kind, e.Amount, e.Note)), oneEvents.Select(e => (e.Kind, e.Amount, e.Note)));
        Assert.Single(oneState.Allies);
        Assert.Single(oneState.Participants);
    }

    [Fact]
    public void Each_member_gets_a_hero_actor()
    {
        var run = WithMember(PartyRun(Trio), "player:1", m => m with { CurrentHp = 33 });

        var state = Start(run);

        var heroes = state.Allies.Where(a => a.DefinitionId == "hero").OrderBy(a => a.SlotIndex).ToList();
        Assert.Equal(new[] { "hero_inst", "hero_inst_1", "hero_inst_2" }, heroes.Select(h => h.InstanceId));
        Assert.Equal(Trio, heroes.Select(h => h.CharacterId));
        Assert.Equal(new int?[] { 0, 1, 2 }, heroes.Select(h => h.OwnerPlayerSlot));
        Assert.Equal(heroes.Select(h => h.InstanceId), heroes.Select(h => h.OwnerActorInstanceId));
        Assert.Equal(33, heroes[1].CurrentHp);
        for (int i = 0; i < Trio.Length; i++)
            Assert.Equal(Catalog.Characters[Trio[i]].MaxHp, heroes[i].MaxHp);
    }

    [Fact]
    public void Each_member_gets_its_own_participant()
    {
        var run = PartyRun(Trio);

        var state = Start(run);

        Assert.Equal(new[] { "player:0", "player:1", "player:2" }, state.Participants.Select(p => p.ParticipantId));
        for (int i = 0; i < Trio.Length; i++)
        {
            var participant = state.Participants[i];
            var character = Catalog.Characters[Trio[i]];
            Assert.Equal(Trio[i], participant.CharacterId);
            Assert.Equal(i, participant.OwnerPlayerSlot);
            Assert.Equal(i == 0 ? "hero_inst" : $"hero_inst_{i}", participant.ActorInstanceId);
            Assert.Equal(character.DrawPerTurn, participant.Hand.Length);
            Assert.Equal(character.Deck.Count, participant.Hand.Length + participant.DrawPile.Length);
            Assert.Equal(character.EnergyPerTurn, participant.EnergyPerTurn);
            Assert.Equal(character.EnergyPerTurn, participant.Energy);
            Assert.False(participant.IsReady);
        }
        // 直下はホストの写し。
        Assert.Equal(state.Participants[0].Hand.Select(c => c.InstanceId), state.Hand.Select(c => c.InstanceId));
        Assert.Equal("default", state.CharacterId);
    }

    [Fact]
    public void Members_do_not_share_cards()
    {
        var state = Start(PartyRun(Trio));

        var ids = state.Participants
            .SelectMany(p => p.Hand.Concat(p.DrawPile))
            .Select(c => c.InstanceId)
            .ToList();
        Assert.Equal(ids.Count, ids.Distinct().Count());
        // 各自のカードは各自のデッキの物。
        for (int i = 0; i < Trio.Length; i++)
        {
            var expected = Catalog.Characters[Trio[i]].Deck.OrderBy(x => x, StringComparer.Ordinal);
            var actual = state.Participants[i].Hand.Concat(state.Participants[i].DrawPile)
                .Select(c => c.CardDefinitionId).OrderBy(x => x, StringComparer.Ordinal);
            Assert.Equal(expected, actual);
        }
    }

    [Fact]
    public void Stats_and_relics_are_per_member()
    {
        // act1_start_04: 攻撃力 -2・ターン開始時のエナジー +1。
        var run = WithMember(PartyRun(Trio), "player:1", m => m with { Relics = ImmutableArray.Create("act1_start_04") });

        var state = Start(run);

        var shion = Catalog.Characters["striker_shion"];
        var hero1 = state.Allies.Single(a => a.InstanceId == "hero_inst_1");
        Assert.Equal(Math.Max(0, shion.Attack - 2), hero1.AttackPower);
        Assert.Equal(shion.EnergyPerTurn + 1, state.Participants[1].EnergyPerTurn);
        Assert.Equal(new[] { "act1_start_04" }, state.Participants[1].OwnedRelicIds);
        // ほかの 2 人には効かない。
        Assert.Equal(Catalog.Characters["default"].Attack, state.Allies.Single(a => a.InstanceId == "hero_inst").AttackPower);
        Assert.Equal(Catalog.Characters["striker_cain"].EnergyPerTurn, state.Participants[2].EnergyPerTurn);
        Assert.Empty(state.Participants[0].OwnedRelicIds);
        Assert.Empty(state.Participants[2].OwnedRelicIds);
    }

    [Fact]
    public void Potions_are_per_member()
    {
        var run = WithMember(PartyRun(Trio), "player:2", m => m with
        {
            Backpack = BackpackState.FromItems([Catalog.Potions.Keys.OrderBy(k => k, StringComparer.Ordinal).First()]),
        });

        var state = Start(run);

        Assert.Empty(state.Participants[0].Backpack.Items);
        Assert.NotEqual("", state.Participants[2].Backpack.Items[0].DefinitionId);
    }

    [Fact]
    public void Cpu_member_becomes_a_cpu_participant()
    {
        // NewPartyRun はホスト以外を CPU にする。player:1 だけ人間に替える。
        var run = WithMember(PartyRun(Trio), "player:1", m => m with { ControlMode = RunMemberControlMode.Human });

        var state = Start(run);

        Assert.Equal(
            new[] { BattleParticipantControllerKind.Human, BattleParticipantControllerKind.Human, BattleParticipantControllerKind.Cpu },
            state.Participants.Select(p => p.ControllerKind));
    }

    [Fact]
    public void Summon_of_a_guest_belongs_to_the_guest()
    {
        var state = Start(AllHuman(PartyRun(Trio)));
        // player:1 の手札にウィスプ（コスト 3 の召喚）を足し、払えるだけのエナジーを持たせる。
        var guest = state.Participants[1];
        var wisp = new BattleCardInstance("guest_wisp", "summon.wisp.r1.c3.hf", false, null);
        state = BattleParticipantAccess.Replace(state, guest with { Hand = guest.Hand.Add(wisp), Energy = 3 });
        int handIndex = state.Participants[1].Hand.Length - 1;

        var (after, _) = BattleEngine.PlayCard(state, "player:1", handIndex, null, null, new SequentialRng(3UL), Catalog);

        var summon = after.Allies.Single(a => a.DefinitionId == "wisp");
        Assert.Equal(1, summon.OwnerPlayerSlot);
        Assert.Equal("hero_inst_1", summon.OwnerActorInstanceId);
        Assert.Contains(after.Participants[1].SummonHeld, c => c.InstanceId == "guest_wisp");
        Assert.DoesNotContain(after.Participants[0].SummonHeld, c => c.InstanceId == "guest_wisp");

        // 召喚が倒れたら、カードは出した人の置き場から消える（誰の捨札にも戻らない。2026-12-09〜）。
        var dead = after with
        {
            Allies = after.Allies.Select(a => a.InstanceId == summon.InstanceId ? a with { CurrentHp = 0 } : a).ToImmutableArray(),
        };
        var events = new System.Collections.Generic.List<RoguelikeCardGame.Core.Battle.Events.BattleEvent>();
        int order = 0;
        var cleaned = SummonCleanup.Apply(dead, events, ref order);
        Assert.DoesNotContain(cleaned.Participants[1].SummonHeld, c => c.InstanceId == "guest_wisp");
        Assert.DoesNotContain(cleaned.Participants[1].DiscardPile, c => c.InstanceId == "guest_wisp");
        Assert.DoesNotContain(cleaned.Participants[0].DiscardPile, c => c.InstanceId == "guest_wisp");
        Assert.Contains("guest_wisp", cleaned.LostSummonCardInstanceIds);
    }
}
