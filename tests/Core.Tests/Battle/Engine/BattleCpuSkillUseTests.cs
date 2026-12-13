using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Random;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// CPU の戦技・奥義。2026-12-13 からは、カードと同じ探索の中で「使った方が得か」を比べて決める
/// （使える条件を満たしていても、得にならなければゲージを残す。奥義に届かなくなるなら戦技を我慢する）。
/// 探索を使わない時の貪欲法（ChooseSkill）は今までどおり「使えるなら、戦技 → 奥義の順にすぐ使う」。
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

    /// <summary>手札・山札・捨札を決めた中身に置き換える（山札と捨札は空にできる = 引いても何も来ない）。</summary>
    private static BattleState WithCards(
        BattleState state, string id, string[] hand, string[]? drawPile = null)
    {
        static ImmutableArray<BattleCardInstance> Cards(string prefix, string[] ids) =>
            ids.Select((cardId, index) => new BattleCardInstance($"{prefix}_{index}", cardId, false, null))
                .ToImmutableArray();
        return BattleParticipantAccess.Replace(state, P(state, id) with
        {
            Hand = Cards("test_hand", hand),
            DrawPile = Cards("test_draw", drawPile ?? System.Array.Empty<string>()),
            DiscardPile = ImmutableArray<BattleCardInstance>.Empty,
        });
    }

    private static CpuCommittedAction[] ActionsOf(BattleReadyTransitionResult result, string id) =>
        result.CpuActionsBeforeResolution.Where(action => action.ParticipantId == id).ToArray();

    [Fact]
    public void Cpu_uses_the_tactical_skill_when_the_extra_energy_lets_it_use_another_card()
    {
        // セラの戦技「瞬歩」（ゲージ 3）= 1 枚引く + エナジー +1。エナジー 3 で 2 コストが 2 枚: 戦技を使えば 2 枚とも使える。
        var state = WithCards(
            WithGauge(Start(), "player:0", 3), "player:0",
            new[] { "striker_basic_kesa_slash", "striker_basic_kesa_slash" });

        var result = Auto(state, "player:0");

        var actions = ActionsOf(result, "player:0");
        var skill = Assert.Single(actions, a => a.SkillId == "tactical");
        Assert.Contains(skill.Events, e => e.Kind == BattleEventKind.UseCharacterSkill);
        Assert.Equal(2, actions.Count(a => a.CardDefinitionId == "striker_basic_kesa_slash"));
        Assert.Equal(1, P(result.State, "player:0").CharacterSkillUsesThisTurn.GetValueOrDefault("tactical"));
    }

    [Fact]
    public void Cpu_keeps_the_gauge_when_the_tactical_skill_would_gain_nothing()
    {
        // 手札は 1 コストが 1 枚だけ、山札も捨札も空: 戦技を使っても何も引けず、増えたエナジーの使い道も無い。
        var state = WithCards(
            WithGauge(Start(), "player:0", 3), "player:0",
            new[] { "universal_basic_defense" });

        var result = Auto(state, "player:0");

        var actions = ActionsOf(result, "player:0");
        Assert.Contains(actions, a => a.CardDefinitionId == "universal_basic_defense");
        Assert.DoesNotContain(actions, a => a.SkillId is not null);
        Assert.True(P(result.State, "player:0").ComboGauge >= 3);

        // 探索を使わない貪欲法は、使えるならすぐ使う（比べるための確認）。
        BattleReadyTransitionResult greedy;
        using (CpuSearchLimits.Use(CpuSearchLimits.GreedyOnly))
            greedy = Auto(state, "player:0");
        Assert.Contains(ActionsOf(greedy, "player:0"), a => a.SkillId == "tactical");
    }

    [Fact]
    public void Cpu_holds_back_the_tactical_skill_to_reach_the_ultimate_and_ends_on_its_strongest_attack()
    {
        // ゲージ 3: 戦技（3）を使うと、このターンに奥義（6）へ届かなくなる。使わずにカードでゲージを貯めれば届く。
        // セラの奥義は残光 1 = このターン最後のアタックカードをもう一度実行するので、いちばん強い袈裟斬り（13）を最後のアタックにする。
        var state = WithCards(
            WithGauge(Start(), "player:0", 3), "player:0",
            new[]
            {
                "universal_basic_attack", "universal_basic_defense", "striker_basic_kesa_slash",
                "universal_basic_attack", "striker_basic_quickdraw",
            });

        var result = Auto(state, "player:0");

        var actions = ActionsOf(result, "player:0");
        Assert.DoesNotContain(actions, a => a.SkillId == "tactical");
        Assert.Contains(actions, a => a.SkillId == "ultimate");
        string lastAttack = actions
            .Where(a => a.SkillId is null && Catalog.Cards[a.CardDefinitionId].CardType == CardType.Attack)
            .Select(a => a.CardDefinitionId)
            .Last();
        Assert.Equal("striker_basic_kesa_slash", lastAttack);
    }

    [Fact]
    public void Cpu_spends_a_large_gauge_on_more_than_one_skill_in_a_turn()
    {
        // ゲージ 9 = 戦技 3 + 奥義 6。1 ターンに 2 回以上、戦技・奥義を使える。
        var state = WithGauge(Start(), "player:0", 9);

        var result = Auto(state, "player:0");

        // 探索は「得な方」を選ぶ: セラの奥義（残光 1）は 1 ターンに何度でも使えるので、
        // 奥義 → カードでゲージを 3 貯める → もう一度奥義（残光 2 = 最後のアタックを 2 回やり直す）が、戦技 + 奥義より強い。
        // どちらの組み合わせでも、「2 回以上使う」「奥義を含む」は変わらない。
        var skills = SkillIds(result, "player:0").Where(id => id is not null).ToArray();
        Assert.True(skills.Length >= 2, $"使った戦技・奥義: [{string.Join(", ", skills)}]");
        Assert.Contains("ultimate", skills);

        // 探索を使わない貪欲法は、今までどおり「戦技 → 奥義」の順にすぐ使う。
        BattleReadyTransitionResult greedy;
        using (CpuSearchLimits.Use(CpuSearchLimits.GreedyOnly))
            greedy = Auto(state, "player:0");
        var greedySkills = SkillIds(greedy, "player:0").Where(id => id is not null).ToArray();
        Assert.Equal(new[] { "tactical", "ultimate" }, greedySkills.Take(2));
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
