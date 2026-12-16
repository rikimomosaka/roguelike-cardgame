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

/// <summary>
/// ダウン（戦闘中に HP が 0 になった主人公）の間は、手札の入れ替えをせず、カードを引かず、
/// カード・戦技・奥義・ポーションを使えない。
/// </summary>
public class BattlePartyDownedTests
{
    private static readonly string[] Duo = { "default", "striker_shion" };

    private static BattleState Start() =>
        BattleEngine.Start(AllHuman(PartyRun(Duo)), Encounter, new SequentialRng(7UL), Catalog).Item1;

    private static BattleState Down(BattleState state, string heroId) =>
        state with
        {
            Allies = state.Allies
                .Select(a => a.InstanceId == heroId ? a with { CurrentHp = 0 } : a)
                .ToImmutableArray(),
        };

    private static (string[] Hand, string[] Draw, string[] Discard, int Energy) Zones(BattleParticipantState p) =>
        (p.Hand.Select(c => c.InstanceId).ToArray(),
         p.DrawPile.Select(c => c.InstanceId).ToArray(),
         p.DiscardPile.Select(c => c.InstanceId).ToArray(),
         p.Energy);

    private static void AssertSameZones(BattleParticipantState before, BattleParticipantState after)
    {
        var (h1, d1, x1, e1) = Zones(before);
        var (h2, d2, x2, e2) = Zones(after);
        Assert.Equal(h1, h2);
        Assert.Equal(d1, d2);
        Assert.Equal(x1, x2);
        Assert.Equal(e1, e2);
    }

    [Fact]
    public void A_downed_guest_keeps_its_hand_and_draws_nothing_over_a_turn()
    {
        var state = Down(Start(), "hero_inst_1");
        var before = state.Participants[1];
        Assert.NotEmpty(before.Hand);
        int turn = state.Turn;

        (state, _) = BattleEngine.SetParticipantReady(state, "player:0", true, new SequentialRng(11UL), Catalog);

        Assert.Equal(turn + 1, state.Turn);
        AssertSameZones(before, state.Participants[1]);
        // 生きている人は今までどおり引き直している。
        Assert.NotEmpty(state.Participants[0].Hand);
    }

    [Fact]
    public void A_downed_host_keeps_its_hand_and_draws_nothing_over_a_turn()
    {
        var state = Down(Start(), "hero_inst");
        var before = state.Participants[0];
        Assert.NotEmpty(before.Hand);
        int turn = state.Turn;

        (state, _) = BattleEngine.SetParticipantReady(state, "player:1", true, new SequentialRng(11UL), Catalog);

        Assert.Equal(turn + 1, state.Turn);
        AssertSameZones(before, state.Participants[0]);
        Assert.Equal(before.Hand.Select(c => c.InstanceId), state.Hand.Select(c => c.InstanceId)); // 直下の写しも同じ
    }

    [Fact]
    public void A_downed_hero_cannot_use_cards_skills_or_potions()
    {
        var state = Down(Start(), "hero_inst_1");
        var guest = state.Participants[1];
        string potion = Catalog.Potions.Keys.OrderBy(k => k, StringComparer.Ordinal).First();
        state = BattleParticipantAccess.Replace(state, guest with
        {
            Energy = 9, ComboGauge = 99, Backpack = BackpackState.FromItems([potion]),
        });
        var rng = new SequentialRng(3UL);

        Assert.Throws<InvalidOperationException>(() => BattleEngine.PlayCard(state, "player:1", 0, null, null, rng, Catalog));
        Assert.Throws<InvalidOperationException>(() => BattleEngine.UsePotion(state, "player:1", 1, 0, null, rng, Catalog));
        Assert.Throws<InvalidOperationException>(() => BattleEngine.UseTacticalSkill(state, "player:1"));
        Assert.Throws<InvalidOperationException>(() => BattleEngine.UseUltimateSkill(state, "player:1", Catalog));
        Assert.Throws<InvalidOperationException>(() => BattleEngine.SetParticipantReady(state, "player:1", true, rng, Catalog));
    }
}
