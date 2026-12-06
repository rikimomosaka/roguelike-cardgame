using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Random;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// 戦闘中に席を外した人（切断・放置）の主人公を CPU へ渡す。今のターンは READY にして止めず、次のターンから CPU が動かす。
/// </summary>
public class BattlePartyHandOverTests
{
    private static readonly string[] Duo = { "default", "striker_shion" };
    private const BattleParticipantControllerKind Cpu = BattleParticipantControllerKind.Cpu;
    private const BattleParticipantControllerKind Human = BattleParticipantControllerKind.Human;

    private static BattleState Start() =>
        BattleEngine.Start(AllHuman(PartyRun(Duo)), Encounter, new SequentialRng(7UL), Catalog).Item1;

    private static BattleParticipantState P(BattleState state, string id)
    {
        Assert.True(BattleParticipantAccess.TryGet(state, id, out var participant));
        return participant;
    }

    private static BattleState HandOver(BattleState state, string id) =>
        BattleEngine.HandOverToCpu(state, id, new SequentialRng(13UL), Catalog).State;

    private static BattleState Ready(BattleState state, string id) =>
        BattleEngine.SetParticipantReady(state, id, true, new SequentialRng(11UL), Catalog).Item1;

    [Fact]
    public void Handing_over_readies_the_hero_now_and_switches_next_turn()
    {
        var state = HandOver(Start(), "player:1");

        Assert.Equal(1, state.Turn);
        Assert.True(P(state, "player:1").IsReady);
        Assert.Equal(Cpu, P(state, "player:1").PendingControllerKind);
        Assert.Equal(Human, P(state, "player:1").ControllerKind);
        Assert.False(P(state, "player:0").IsReady);
    }

    [Fact]
    public void The_turn_resolves_when_the_other_humans_are_already_ready()
    {
        var state = HandOver(Ready(Start(), "player:0"), "player:1");

        Assert.Equal(2, state.Turn);
        Assert.Equal(Cpu, P(state, "player:1").ControllerKind);
        Assert.Null(P(state, "player:1").PendingControllerKind);
    }

    [Fact]
    public void The_hero_keeps_its_human_owner()
    {
        var state = HandOver(Ready(Start(), "player:0"), "player:1");
        Assert.True(P(state, "player:1").HumanOwned);
    }

    [Fact]
    public void A_pending_card_choice_is_settled_before_readying()
    {
        var state = Start();
        var guest = P(state, "player:1");
        // 手札の先頭を「選ぶ」効果のあるカードにして使い、選択待ちにする。
        var template = guest.Hand[0];
        var hand = ImmutableArray.Create(
            template with { InstanceId = "choose_card", CardDefinitionId = "striker_common_offensive_breath", IsUpgraded = true },
            template with { InstanceId = "attack_a", CardDefinitionId = "universal_basic_attack" },
            template with { InstanceId = "attack_b", CardDefinitionId = "universal_basic_attack" },
            template with { InstanceId = "attack_c", CardDefinitionId = "universal_basic_attack" });
        state = BattleParticipantAccess.Replace(state, guest with { Hand = hand, Energy = 9 });
        state = BattleEngine.PlayCard(state, "player:1", 0, 0, 1, new SequentialRng(3UL), Catalog).Item1;
        Assert.NotNull(P(state, "player:1").PendingCardPlay);

        state = HandOver(state, "player:1");

        Assert.Null(P(state, "player:1").PendingCardPlay);
        Assert.True(P(state, "player:1").IsReady);
        Assert.Equal(Cpu, P(state, "player:1").PendingControllerKind);
    }

    [Fact]
    public void Handing_over_twice_changes_nothing()
    {
        var once = HandOver(Start(), "player:1");
        var twice = HandOver(once, "player:1");
        Assert.Equal(once, twice);
    }

    [Fact]
    public void A_cpu_hero_a_downed_hero_and_a_summon_are_left_alone()
    {
        // 不在のメンバー（最初から CPU）。
        var withAbsent = BattleEngine.Start(PartyRun(Duo), Encounter, new SequentialRng(7UL), Catalog).Item1;
        Assert.Equal(withAbsent, HandOver(withAbsent, "player:1"));

        // ダウン中。
        var state = Start();
        var downed = state with
        {
            Allies = state.Allies
                .Select(a => a.InstanceId == P(state, "player:1").ActorInstanceId ? a with { CurrentHp = 0 } : a)
                .ToImmutableArray(),
        };
        Assert.Equal(downed, HandOver(downed, "player:1"));

        // 知らない参加者。
        Assert.Equal(state, HandOver(state, "player:9"));
    }

    [Fact]
    public void Returning_takes_effect_from_the_next_turn()
    {
        var state = HandOver(Ready(Start(), "player:0"), "player:1");
        Assert.Equal(Cpu, P(state, "player:1").ControllerKind);

        state = BattleEngine.RequestController(state, "player:1", Human);
        Assert.Equal(Cpu, P(state, "player:1").ControllerKind);
        state = Ready(state, "player:0");

        Assert.Equal(3, state.Turn);
        Assert.Equal(Human, P(state, "player:1").ControllerKind);
        Assert.False(P(state, "player:1").IsReady);
    }
}
