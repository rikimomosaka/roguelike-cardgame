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

/// <summary>パーティの敗北の決まりと、倒れた主人公の扱い（マルチプレイ段階 1）。</summary>
public class BattlePartyOutcomeTests
{
    private static BattleState Start(RunState run) =>
        BattleEngine.Start(run, Encounter, new SequentialRng(7UL), Catalog).Item1;

    private static BattleState Fallen(BattleState state, params string[] heroIds) =>
        state with
        {
            Allies = state.Allies
                .Select(a => heroIds.Contains(a.InstanceId) ? a with { CurrentHp = 0 } : a)
                .ToImmutableArray(),
        };

    [Fact]
    public void Battle_continues_while_one_human_hero_lives()
    {
        var state = Fallen(Start(AllHuman(PartyRun(Trio))), "hero_inst", "hero_inst_1");

        Assert.Equal(
            RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending,
            BattleOutcomeResolver.Evaluate(state));
    }

    [Fact]
    public void Battle_is_lost_when_only_cpu_heroes_remain()
    {
        // player:1 だけが人間。その 1 人が倒れたら、CPU の 2 人が生きていても敗北。
        var run = PartyRun(Trio);
        run = WithMember(run, "player:0", m => m with { ControlMode = RunMemberControlMode.Cpu });
        run = WithMember(run, "player:1", m => m with { ControlMode = RunMemberControlMode.Human });
        var state = Fallen(Start(run), "hero_inst_1");

        Assert.Equal(
            RoguelikeCardGame.Core.Battle.State.BattleOutcome.Defeat,
            BattleOutcomeResolver.Evaluate(state));
    }

    [Fact]
    public void A_fallen_hero_is_not_waited_for()
    {
        var state = Fallen(Start(AllHuman(PartyRun(Trio))), "hero_inst_2");
        int turn = state.Turn;
        var rng = new SequentialRng(11UL);

        (state, _) = BattleEngine.SetParticipantReady(state, "player:0", true, rng, Catalog);
        Assert.Equal(turn, state.Turn); // player:1 を待っている
        (state, _) = BattleEngine.SetParticipantReady(state, "player:1", true, rng, Catalog);

        // 倒れた player:2 は READY でなくても、残り 2 人の READY でターンが解決する。
        Assert.True(
            state.Turn == turn + 1
            || state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending,
            $"turn={state.Turn} phase={state.Phase}");
    }

    [Fact]
    public void A_fallen_hero_cannot_act()
    {
        var state = Fallen(Start(AllHuman(PartyRun(Trio))), "hero_inst_2");
        // 払えるだけのエナジーはある（倒れているから使えない、を確かめる）。
        var fallen = state.Participants[2];
        state = BattleParticipantAccess.Replace(state, fallen with { Energy = 9 });

        Assert.Throws<InvalidOperationException>(() =>
            BattleEngine.PlayCard(state, "player:2", 0, null, null, new SequentialRng(3UL), Catalog));
        Assert.Throws<InvalidOperationException>(() =>
            BattleEngine.SetTarget(state, "player:2", ActorSide.Enemy, 0));
        // 生きている人は今までどおり動ける。
        BattleEngine.SetTarget(state, "player:1", ActorSide.Enemy, 0);
    }

    [Fact]
    public void Default_ally_target_skips_fallen_heroes()
    {
        var state = Start(AllHuman(PartyRun(Trio)));
        // 並びの先頭に召喚がいても、既定の対象は「生きている主人公のうちスロットが一番小さい人」。
        var summon = state.Allies[0] with
        {
            InstanceId = "summon_inst", DefinitionId = "wisp", SlotIndex = 3,
            OwnerPlayerSlot = 1, OwnerActorInstanceId = "hero_inst_1", CharacterId = null,
        };
        state = Fallen(state with { Allies = state.Allies.Insert(0, summon) }, "hero_inst");
        // 全員が、倒れた hero_inst（並びの 1 番目）を対象にしている。
        foreach (var p in state.Participants)
            state = BattleParticipantAccess.Replace(state, p with { TargetAllyIndex = 1 });

        var after = TargetingAutoSwitch.Apply(state);

        int expected = after.Allies.ToList().FindIndex(a => a.InstanceId == "hero_inst_1");
        Assert.All(after.Participants, p => Assert.Equal(expected, p.TargetAllyIndex));
        Assert.Equal(expected, after.TargetAllyIndex);
    }
}
