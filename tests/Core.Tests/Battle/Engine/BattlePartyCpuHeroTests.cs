using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Random;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// CPU が動かす主人公（不在のメンバー・CPU に任せたキャラ）は、召喚と同じ計画の流れでカードを使って READY になる。
/// 行動順は「召喚（スロット順）→ 主人公（スロット順）」。
/// </summary>
public class BattlePartyCpuHeroTests
{
    // PartyRun は、ホスト以外を CPU（不在）で作る。
    private static BattleState Start(params string[] characterIds) =>
        BattleEngine.Start(PartyRun(characterIds), Encounter, new SequentialRng(7UL), Catalog).Item1;

    private static BattleState SummonFor(BattleState state, string participantId, string cardInstanceId)
    {
        BattleParticipantAccess.TryGet(state, participantId, out var participant);
        var wisp = new BattleCardInstance(cardInstanceId, "summon.wisp.r1.c3.hf", false, null);
        state = BattleParticipantAccess.Replace(state, participant with { Hand = participant.Hand.Add(wisp), Energy = 3 });
        BattleParticipantAccess.TryGet(state, participantId, out participant);
        return BattleEngine.PlayCard(
            state, participantId, participant.Hand.Length - 1, null, null, new SequentialRng(3UL), Catalog).Item1;
    }

    [Fact]
    public void A_cpu_hero_plays_cards_and_becomes_ready()
    {
        var state = Start("default", "striker_shion");
        Assert.Equal(BattleParticipantControllerKind.Cpu, state.Participants[1].ControllerKind);
        int turn = state.Turn;

        var result = BattleEngine.SetParticipantReadyDetailed(
            state, "player:0", true, new SequentialRng(11UL), Catalog);

        // 人間 1 人が READY にしただけで、CPU の主人公を待たずにターンが解決する。
        Assert.Equal(turn + 1, result.State.Turn);
        // この戦闘のどこかで、CPU の主人公がカードを使っている（開始時の計画か、READY の時の計画）。
        var cpuPlayedBefore = state.Participants[1].CpuCardPlaysThisTurn
            + result.CpuActionsBeforeResolution.Count(a => a.ParticipantId == "player:1");
        Assert.True(cpuPlayedBefore > 0, "CPU の主人公がカードを 1 枚も使っていない");
    }

    [Fact]
    public void Cpu_heroes_plan_after_summons_in_slot_order()
    {
        var state = Start(Trio);
        state = SummonFor(state, "player:0", "wisp_a");
        // 敵強化（2027-01-02）でボスの打点が上がり、ウィスプが次ターン前に倒れるようになった。
        // このテストの主題は計画順なので、召喚の HP を上げて生存を固定する。
        state = state with
        {
            Allies = state.Allies
                .Select(a => a.InstanceId.StartsWith("hero_inst") ? a : a with { MaxHp = 999, CurrentHp = 999 })
                .ToImmutableArray(),
        };

        // 次のターンの計画（召喚も CPU の主人公も新しい手札で計画する）を見る。
        var result = BattleEngine.SetParticipantReadyDetailed(
            state, "player:0", true, new SequentialRng(11UL), Catalog);
        var order = result.CpuActionsAfterResolution
            .Select(a => a.ParticipantId)
            .Aggregate(ImmutableArray<string>.Empty, (list, id) => list.Contains(id) ? list : list.Add(id));

        var summonIds = result.State.Participants
            .Where(p => p.ParticipantId.StartsWith("player:") is false)
            .Select(p => p.ParticipantId)
            .ToArray();
        Assert.NotEmpty(summonIds);
        Assert.Contains("player:1", order);
        Assert.Contains("player:2", order);
        Assert.True(order.IndexOf("player:1") < order.IndexOf("player:2"));
        foreach (var summonId in summonIds.Where(order.Contains))
            Assert.True(order.IndexOf(summonId) < order.IndexOf("player:1"), "召喚が主人公より後に計画された");
        Assert.Contains(order, summonIds.Contains);
    }

    [Fact]
    public void A_cpu_hero_uses_a_valuable_consumable_and_its_ultimate()
    {
        var run = PartyRun("default", "striker_shion");
        string potion = Catalog.Potions.Keys.OrderBy(k => k, System.StringComparer.Ordinal).First();
        run = WithMember(run, "player:1", m => m with { Backpack = BackpackState.FromItems([potion]) });
        var state = BattleEngine.Start(run, Encounter, new SequentialRng(7UL), Catalog).Item1;
        BattleParticipantAccess.TryGet(state, "player:1", out var guest);
        state = BattleParticipantAccess.Replace(state, guest with { ComboGauge = 10 });

        var result = BattleEngine.SetParticipantReadyDetailed(
            state, "player:0", true, new SequentialRng(11UL), Catalog);

        BattleParticipantAccess.TryGet(result.StateAfterReady, "player:1", out var after);
        Assert.Empty(after.Backpack.Items);
        Assert.Contains(result.CpuActionsBeforeResolution, a => a.ParticipantId == "player:1" && a.BackpackItemId == 1);
        // 戦技・奥義は、使える条件を満たしていれば使う（2026-12-08〜）。シオンの戦技は位相が要るので、ここで使うのは奥義。
        Assert.True(after.ComboGauge < 10, "ゲージが足りているのに、奥義を使っていない");
        Assert.Contains(result.CpuActionsBeforeResolution, a => a.ParticipantId == "player:1" && a.SkillId == "ultimate");
    }

    [Fact]
    public void A_downed_cpu_hero_plans_nothing()
    {
        var state = Start("default", "striker_shion");
        state = state with
        {
            Allies = state.Allies
                .Select(a => a.InstanceId == "hero_inst_1" ? a with { CurrentHp = 0 } : a)
                .ToImmutableArray(),
        };

        var result = BattleEngine.SetParticipantReadyDetailed(
            state, "player:0", true, new SequentialRng(11UL), Catalog);

        Assert.DoesNotContain(result.CpuActions, a => a.ParticipantId == "player:1");
    }

    [Fact]
    public void Solo_planning_is_unchanged()
    {
        // 1 人 + 召喚: 召喚だけが CPU として計画する（主人公は人間のまま）。
        var state = Start("default");
        state = SummonFor(state, "player:0", "wisp_a");

        var result = BattleEngine.SetParticipantReadyDetailed(
            state, "player:0", true, new SequentialRng(11UL), Catalog);

        Assert.All(result.CpuActions, a => Assert.NotEqual("player:0", a.ParticipantId));
        Assert.Equal(BattleParticipantControllerKind.Human, result.State.Participants[0].ControllerKind);
    }
}
