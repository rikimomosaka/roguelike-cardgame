using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Random;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// CPU の戦技・奥義（2026-12-08〜）。使える条件を満たしていれば、カードより先に使う。
/// 両方使える時は戦技が先。全キャラ共通の決まりで、キャラごとの判断（位相の読みなど）は入れていない。
/// </summary>
public class BattleCpuSkillUseTests
{
    private static readonly string[] Duo = { "default", "striker_shion" };

    private static BattleState Start() =>
        BattleEngine.Start(AllHuman(PartyRun(Duo)), Encounter, new SequentialRng(7UL), Catalog).Item1;

    private static BattleParticipantState P(BattleState state, string id)
    {
        Assert.True(BattleParticipantAccess.TryGet(state, id, out var participant));
        return participant;
    }

    private static BattleState WithGauge(BattleState state, string id, int gauge) =>
        BattleParticipantAccess.Replace(state, P(state, id) with { ComboGauge = gauge });

    /// <summary>AUTO（このターンの残りを CPU が進める）で、CPU の行動を取り出す。</summary>
    private static BattleReadyTransitionResult Auto(BattleState state, string id) =>
        BattleEngine.AutoPlayTurn(state, id, new SequentialRng(21UL), Catalog);

    private static string?[] SkillIds(BattleReadyTransitionResult result, string id) =>
        result.CpuActionsBeforeResolution
            .Where(action => action.ParticipantId == id)
            .Select(action => action.SkillId)
            .ToArray();

    [Fact]
    public void Cpu_uses_the_tactical_skill_before_any_card_when_the_gauge_allows()
    {
        // セラの戦技「瞬歩」はコンボゲージ 3。
        var state = WithGauge(Start(), "player:0", 3);

        var result = Auto(state, "player:0");

        var actions = result.CpuActionsBeforeResolution.Where(a => a.ParticipantId == "player:0").ToArray();
        Assert.Equal("tactical", actions[0].SkillId);
        Assert.Contains(actions[0].Events, e => e.Kind == BattleEventKind.UseCharacterSkill);
        // 戦技の後は、いつもどおりカードを使う。
        Assert.Contains(actions.Skip(1), a => a.SkillId is null && a.CardDefinitionId.Length > 0);
        Assert.Equal(1, P(result.State, "player:0").CharacterSkillUsesThisTurn.GetValueOrDefault("tactical"));
    }

    [Fact]
    public void Cpu_uses_the_tactical_skill_first_and_then_the_ultimate_with_what_is_left()
    {
        // 戦技 3 + 奥義 6。
        var state = WithGauge(Start(), "player:0", 9);

        var result = Auto(state, "player:0");

        var skills = SkillIds(result, "player:0").Where(id => id is not null).ToArray();
        Assert.Equal(new[] { "tactical", "ultimate" }, skills.Take(2));
    }

    [Fact]
    public void Cpu_uses_no_skill_when_the_gauge_is_short()
    {
        var state = WithGauge(Start(), "player:0", 0);

        var result = Auto(state, "player:0");

        var actions = result.CpuActionsBeforeResolution.Where(a => a.ParticipantId == "player:0").ToArray();
        Assert.NotEmpty(actions);
        // 最初の行動はカード（ゲージが足りない間は、戦技を使わない）。
        Assert.Null(actions[0].SkillId);
    }

    [Fact]
    public void Cpu_does_not_use_a_skill_whose_condition_is_not_met()
    {
        // シオンの戦技は位相（静・動）が要る。位相なしの間は、ゲージがあっても使えない。
        var state = WithGauge(Start(), "player:1", 3);
        Assert.Equal(ActorPhase.None, state.Allies.First(a => a.InstanceId == P(state, "player:1").ActorInstanceId).Phase);

        var result = Auto(state, "player:1");

        var actions = result.CpuActionsBeforeResolution.Where(a => a.ParticipantId == "player:1").ToArray();
        Assert.NotEmpty(actions);
        Assert.NotEqual("tactical", actions[0].SkillId);
    }

    [Fact]
    public void ChooseSkill_prefers_tactical_and_returns_null_when_nothing_is_usable()
    {
        // CPU が動かしている参加者にだけ選ぶ。
        Assert.Null(CpuCardPlayPolicy.ChooseSkill(WithGauge(Start(), "player:0", 9), "player:0", Catalog));
        var start = BattleParticipantAccess.Replace(
            Start(), P(Start(), "player:0") with { ControllerKind = BattleParticipantControllerKind.Cpu });

        Assert.Null(CpuCardPlayPolicy.ChooseSkill(WithGauge(start, "player:0", 2), "player:0", Catalog));
        Assert.Equal("tactical", CpuCardPlayPolicy.ChooseSkill(WithGauge(start, "player:0", 9), "player:0", Catalog));
        // READY の参加者・ダウン中は選ばない。
        var ready = BattleParticipantAccess.Replace(
            WithGauge(start, "player:0", 9), P(WithGauge(start, "player:0", 9), "player:0") with { IsReady = true });
        Assert.Null(CpuCardPlayPolicy.ChooseSkill(ready, "player:0", Catalog));
    }
}
