using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>戦闘の終了で、結果を各メンバーへ書き戻す（マルチプレイ段階 1）。</summary>
public class BattlePartyFinalizeTests
{
    private static readonly string PotionId =
        Catalog.Potions.Keys.OrderBy(k => k, StringComparer.Ordinal).First();

    private static BattleState Resolved(
        RunState run, RoguelikeCardGame.Core.Battle.State.BattleOutcome outcome, params (string Hero, int Hp)[] hp)
    {
        var state = BattleEngine.Start(run, Encounter, new SequentialRng(7UL), Catalog).Item1;
        return state with
        {
            Phase = BattlePhase.Resolved,
            Outcome = outcome,
            Allies = state.Allies
                .Select(a => hp.Any(x => x.Hero == a.InstanceId)
                    ? a with { CurrentHp = hp.First(x => x.Hero == a.InstanceId).Hp }
                    : a)
                .ToImmutableArray(),
        };
    }

    private static RunPartyMemberState Member(RunState run, string id) =>
        run.PartyMembers.Single(m => m.MemberId == id);

    [Fact]
    public void Only_the_guest_loses_their_taken_card_after_save_and_reload()
    {
        var bag = BackpackState.Empty.ReceiveCard(new("universal_basic_attack")).Move(1, new(0, 0)).Close([]);
        var run = WithMember(AllHuman(PartyRun(Trio)), "player:1", m => m with { Backpack = bag })
            with { Backpack = bag };
        run = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(run));
        var rng = new SequentialRng(7UL);
        var (start, _) = BattleEngine.Start(run, Encounter, rng, Catalog);
        var taken = BattleEngine.AddBackpackCardToHand(start, "player:1", 1, rng, Catalog);
        var guest = taken.Participants[1];
        var (played, _) = BattleEngine.PlayCard(taken, guest.ParticipantId, guest.Hand.Length - 1, 0, null, rng, Catalog);
        Assert.Contains(guest.Hand[^1], played.Participants[1].DiscardPile);
        Assert.DoesNotContain(played.DiscardPile, c => c.Consumable);

        var (after, _) = BattleEngine.Finalize(played with { Phase = BattlePhase.Resolved, Outcome = BattleOutcome.Victory }, run);
        var saved = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(after));
        Assert.True(saved.Backpack.Get(1).Consumable);
        Assert.True(Member(saved, "player:0").Backpack.Get(1).Consumable);
        Assert.Empty(Member(saved, "player:1").Backpack.Items);
        foreach (var member in run.PartyMembers)
            Assert.Equal<Core.Cards.CardInstance>(member.Deck, Member(saved, member.MemberId).Deck);
    }

    [Fact]
    public void Victory_writes_hp_and_potions_back_to_each_member()
    {
        var run = WithMember(PartyRun(Trio), "player:1", m => m with { Backpack = BackpackState.FromItems([PotionId]) });
        var state = Resolved(run, RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory,
            ("hero_inst", 40), ("hero_inst_1", 25), ("hero_inst_2", 9));
        // player:1 が戦闘中にポーションを使った。
        var guest = state.Participants[1];
        state = BattleParticipantAccess.Replace(state, guest with { Backpack = guest.Backpack.UsePotion(1) });

        var (after, summary) = BattleEngine.Finalize(state, run);

        Assert.Equal(40, Member(after, "player:0").CurrentHp);
        Assert.Equal(25, Member(after, "player:1").CurrentHp);
        Assert.Equal(9, Member(after, "player:2").CurrentHp);
        Assert.Empty(Member(after, "player:1").Backpack.Items);
        Assert.Equal(40, after.CurrentHp); // 直下はホストの写し
        Assert.Null(after.ActiveBattle);
        Assert.Equal(RunProgress.InProgress, after.Progress);

        Assert.Equal(new[] { "player:0", "player:1", "player:2" }, summary.Members.Select(m => m.MemberId));
        Assert.Equal(new[] { 40, 25, 9 }, summary.Members.Select(m => m.FinalHp));
        Assert.Equal(new[] { PotionId }, summary.Members[1].ConsumedPotionIds);
        Assert.Empty(summary.Members[0].ConsumedPotionIds);
        Assert.Equal(40, summary.FinalHeroHp);
        Assert.Empty(summary.ConsumedPotionIds);
    }

    [Fact]
    public void A_member_who_fell_in_a_won_battle_returns_with_1_hp()
    {
        var run = PartyRun(Trio);
        var state = Resolved(run, RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory,
            ("hero_inst", 40), ("hero_inst_1", 0), ("hero_inst_2", -5));

        var (after, summary) = BattleEngine.Finalize(state, run);

        Assert.Equal(1, Member(after, "player:1").CurrentHp);
        Assert.Equal(1, Member(after, "player:2").CurrentHp);
        Assert.Equal(new[] { false, true, true }, summary.Members.Select(m => m.Fell));
        Assert.Equal(new[] { 40, 1, 1 }, summary.Members.Select(m => m.FinalHp));
    }

    [Fact]
    public void Defeat_ends_the_run_for_everyone()
    {
        var run = PartyRun(Trio);
        var state = Resolved(run, RoguelikeCardGame.Core.Battle.State.BattleOutcome.Defeat,
            ("hero_inst", 0), ("hero_inst_1", 0), ("hero_inst_2", 12));

        var (after, summary) = BattleEngine.Finalize(state, run);

        Assert.Equal(RunProgress.GameOver, after.Progress);
        Assert.Equal(0, Member(after, "player:0").CurrentHp);
        Assert.Equal(0, Member(after, "player:1").CurrentHp);
        Assert.Equal(12, Member(after, "player:2").CurrentHp);
        Assert.Equal(0, summary.FinalHeroHp);
    }

    [Fact]
    public void Solo_finalize_is_unchanged()
    {
        var run = WithMember(PartyRun("default"), "player:0", m => m with { Backpack = BackpackState.FromItems([PotionId]) });
        run = RunPartyAccess.ProjectMemberToRoot(run, "player:0");
        var state = Resolved(run, RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory, ("hero_inst", 31));
        state = state with { Backpack = state.Backpack.UsePotion(1) };

        var (after, summary) = BattleEngine.Finalize(state, run);

        Assert.Equal(31, after.CurrentHp);
        Assert.Empty(after.Backpack.Items);
        Assert.Equal(31, summary.FinalHeroHp);
        Assert.Equal(new[] { PotionId }, summary.ConsumedPotionIds);
        var only = Assert.Single(summary.Members);
        Assert.Equal(("player:0", 31, false), (only.MemberId, only.FinalHp, only.Fell));
    }
}
