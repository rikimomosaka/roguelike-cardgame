using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Random;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>パーティでは、主人公 4 人それぞれが召喚の枠を 1 つ持つ（主人公の枠とは別）。</summary>
public class BattlePartySummonTests
{
    private static BattleState Summon(BattleState state, string participantId, string cardInstanceId)
    {
        BattleParticipantAccess.TryGet(state, participantId, out var participant);
        var wisp = new BattleCardInstance(cardInstanceId, "summon.wisp.r1.c3.hf", false, null);
        state = BattleParticipantAccess.Replace(state, participant with { Hand = participant.Hand.Add(wisp), Energy = 3 });
        BattleParticipantAccess.TryGet(state, participantId, out participant);
        return BattleEngine.PlayCard(
            state, participantId, participant.Hand.Length - 1, null, null, new SequentialRng(3UL), Catalog).Item1;
    }

    private static BattleState Start() =>
        BattleEngine.Start(AllHuman(PartyRun(Trio)), Encounter, new SequentialRng(7UL), Catalog).Item1;

    [Fact]
    public void Every_member_can_have_one_summon_at_the_same_time()
    {
        var state = Start();

        state = Summon(state, "player:0", "wisp_a");
        state = Summon(state, "player:1", "wisp_b");
        state = Summon(state, "player:2", "wisp_c");

        var summons = state.Allies.Where(a => a.DefinitionId == "wisp").OrderBy(a => a.OwnerPlayerSlot).ToList();
        Assert.Equal(new int?[] { 0, 1, 2 }, summons.Select(s => s.OwnerPlayerSlot));
        // 召喚の枠は主人公の枠（0〜3）の後ろで、持ち主のスロットごとに 1 つ。
        Assert.Equal(new[] { 4, 5, 6 }, summons.Select(s => s.SlotIndex));
        Assert.Equal(state.Allies.Length, state.Allies.Select(a => a.SlotIndex).Distinct().Count());
    }

    [Fact]
    public void A_member_cannot_have_a_second_summon()
    {
        var state = Summon(Start(), "player:1", "wisp_a");

        state = Summon(state, "player:1", "wisp_b");

        Assert.Single(state.Allies, a => a.DefinitionId == "wisp");
    }
}
