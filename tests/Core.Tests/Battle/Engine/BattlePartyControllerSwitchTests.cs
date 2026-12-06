using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Random;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;
using Outcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// 戦闘中の手動／CPU の切り替え。次のターンから効く。敗北は「持ち主が人間の主人公が 1 人も生きていない」で、
/// 自分のキャラを CPU に任せても持ち主は人間のまま。
/// </summary>
public class BattlePartyControllerSwitchTests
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

    private static BattleState Ready(BattleState state, string id, ulong seed = 11UL) =>
        BattleEngine.SetParticipantReady(state, id, true, new SequentialRng(seed), Catalog).Item1;

    private static BattleState KeepEveryoneAlive(BattleState state) => state with
    {
        Allies = state.Allies.Select(a => a with { CurrentHp = a.MaxHp }).ToImmutableArray(),
    };

    [Fact]
    public void Heroes_of_present_members_are_human_owned()
    {
        var state = Start();
        Assert.True(P(state, "player:0").HumanOwned);
        Assert.True(P(state, "player:1").HumanOwned);

        var withAbsent = BattleEngine.Start(PartyRun(Duo), Encounter, new SequentialRng(7UL), Catalog).Item1;
        Assert.True(P(withAbsent, "player:0").HumanOwned);
        Assert.False(P(withAbsent, "player:1").HumanOwned);
    }

    [Fact]
    public void A_requested_switch_takes_effect_next_turn()
    {
        var state = BattleEngine.RequestController(Start(), "player:1", Cpu);

        Assert.Equal(Human, P(state, "player:1").ControllerKind);
        Assert.Equal(Cpu, P(state, "player:1").PendingControllerKind);
        // 頼んだターンは、まだ自分で READY を押す。
        state = Ready(state, "player:0");
        Assert.Equal(1, state.Turn);
        state = Ready(state, "player:1");

        Assert.Equal(2, state.Turn);
        Assert.Equal(Cpu, P(state, "player:1").ControllerKind);
        Assert.Null(P(state, "player:1").PendingControllerKind);
        Assert.True(P(state, "player:1").IsReady); // 新しいターンの計画を CPU が済ませている
        Assert.False(P(state, "player:0").IsReady);
    }

    [Fact]
    public void Switching_back_to_manual_also_waits_for_next_turn()
    {
        var state = BattleEngine.RequestController(Start(), "player:1", Cpu);
        state = Ready(Ready(state, "player:0"), "player:1");
        Assert.Equal(Cpu, P(state, "player:1").ControllerKind);

        state = BattleEngine.RequestController(state, "player:1", Human);
        Assert.Equal(Cpu, P(state, "player:1").ControllerKind);
        Assert.Equal(Human, P(state, "player:1").PendingControllerKind);
        state = Ready(KeepEveryoneAlive(state), "player:0", 13UL);

        Assert.Equal(3, state.Turn);
        Assert.Equal(Human, P(state, "player:1").ControllerKind);
        Assert.False(P(state, "player:1").IsReady);
        Assert.NotEmpty(P(state, "player:1").Hand);
    }

    [Fact]
    public void Asking_for_the_current_kind_cancels_a_pending_switch()
    {
        var state = BattleEngine.RequestController(Start(), "player:1", Cpu);

        state = BattleEngine.RequestController(state, "player:1", Human);

        Assert.Null(P(state, "player:1").PendingControllerKind);
    }

    [Fact]
    public void All_heroes_on_cpu_is_not_a_defeat()
    {
        var state = BattleEngine.RequestController(Start(), "player:0", Cpu);
        state = BattleEngine.RequestController(state, "player:1", Cpu);

        state = Ready(Ready(state, "player:0"), "player:1");

        Assert.Equal(2, state.Turn);
        Assert.Equal(Cpu, P(state, "player:0").ControllerKind);
        Assert.Equal(Cpu, P(state, "player:1").ControllerKind);
        Assert.Equal(Outcome.Pending, state.Outcome);
    }

    [Fact]
    public void A_battle_with_every_hero_on_cpu_resolves_turns_by_itself()
    {
        var state = BattleEngine.RequestController(Start(), "player:0", Cpu);
        state = BattleEngine.RequestController(state, "player:1", Cpu);
        Assert.Throws<InvalidOperationException>(() =>
            BattleEngine.AdvanceCpuOnlyTurn(state, new SequentialRng(5UL), Catalog)); // まだ人間が操作している
        state = KeepEveryoneAlive(Ready(Ready(state, "player:0"), "player:1"));

        var result = BattleEngine.AdvanceCpuOnlyTurn(state, new SequentialRng(5UL), Catalog);

        Assert.True(result.DidResolve);
        Assert.Equal(3, result.State.Turn);
    }

    [Fact]
    public void Summons_cannot_be_switched()
    {
        var state = Start();
        var host = P(state, "player:0");
        var wisp = new BattleCardInstance("wisp_a", "starter_summon_3", false, null);
        state = BattleParticipantAccess.Replace(state, host with { Hand = host.Hand.Add(wisp), Energy = 3 });
        state = BattleEngine.PlayCard(
            state, "player:0", host.Hand.Length, null, null, new SequentialRng(3UL), Catalog).Item1;
        state = BattleCpuPlanningCoordinator.EnsureParticipants(state, new SequentialRng(3UL), Catalog);
        string summonId = state.Participants.Single(p => !p.ParticipantId.StartsWith("player:")).ParticipantId;

        Assert.Throws<InvalidOperationException>(() => BattleEngine.RequestController(state, summonId, Human));
        Assert.Throws<InvalidOperationException>(() => BattleEngine.RequestController(state, "player:9", Cpu));
    }

    [Fact]
    public void Old_battle_state_without_ownership_still_works()
    {
        // 古い保存: HumanOwned が無い（全員 false で読まれる）。今までどおり「人間が操作している主人公」で敗北を見る。
        var old = Start();
        old = old with
        {
            Participants = old.Participants.Select(p => p with { HumanOwned = false }).ToImmutableArray(),
        };

        // 切り替えを頼んだ時に、その時点で人間が操作している主人公を持ち主として覚える。
        var state = BattleEngine.RequestController(old, "player:0", Cpu);
        state = BattleEngine.RequestController(state, "player:1", Cpu);
        Assert.True(P(state, "player:0").HumanOwned);
        Assert.True(P(state, "player:1").HumanOwned);
        state = Ready(Ready(state, "player:0"), "player:1");

        Assert.Equal(Outcome.Pending, state.Outcome);
    }

    [Fact]
    public void Defeat_when_no_human_owned_hero_is_alive_even_if_an_absent_members_hero_lives()
    {
        // player:1 は不在（持ち主が CPU）。ホストが倒れたら敗北。
        var state = BattleEngine.Start(PartyRun(Duo), Encounter, new SequentialRng(7UL), Catalog).Item1;
        state = state with
        {
            Allies = state.Allies
                .Select(a => a.InstanceId == "hero_inst" ? a with { CurrentHp = 0 } : a)
                .ToImmutableArray(),
        };

        Assert.Equal(Outcome.Defeat, BattleOutcomeResolver.Evaluate(state));
    }
}
