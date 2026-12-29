using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Run;

/// <summary>
/// 戦闘が始まる選択肢を持つイベントは、パーティで 1 つの答えにそろえる（多数決。同数ならホストの票）。
/// 「戦う人」と「見逃す人」が混ざらないようにする。
/// </summary>
public class PartyEventVoteTests
{
    private const int Fight = 0;
    private const int Leave = 1;

    private static readonly ImmutableArray<EventChoice> FightOrLeave = ImmutableArray.Create(
        new EventChoice("戦う", null, ImmutableArray.Create<EventEffect>(
            new EventEffect.GainGold(10), new EventEffect.StartBattle(Encounter))),
        new EventChoice("見逃す", null, ImmutableArray.Create<EventEffect>(new EventEffect.GainGold(3))));

    private static RunPartyMemberState Member(RunState run, string id) =>
        run.PartyMembers.Single(m => m.MemberId == id);

    private static RunState WithEvent(RunState run, ImmutableArray<EventChoice> choices) =>
        PartyNodeFlow.ForEachMember(run, m => m with { ActiveEvent = new EventInstance("test_event", choices) });

    private static RunState Vote(RunState run, string memberId, int choice) =>
        PartyNodeFlow.VoteEventChoice(run, memberId, choice, Catalog, new SequentialRng(5UL));

    [Fact]
    public void An_event_with_a_battle_choice_is_a_shared_decision()
    {
        var shared = new EventInstance("test_event", FightOrLeave);
        var own = new EventInstance("test_event", ImmutableArray.Create(FightOrLeave[Leave]));

        Assert.True(PartyNodeFlow.IsSharedDecision(shared));
        Assert.False(PartyNodeFlow.IsSharedDecision(own));
    }

    [Fact]
    public void Nothing_happens_until_every_present_member_has_voted()
    {
        var run = WithEvent(AllHuman(PartyRun(Trio)), FightOrLeave);

        run = Vote(run, "player:0", Fight);
        run = Vote(run, "player:1", Leave);

        Assert.Null(run.ActiveBattle);
        Assert.All(run.PartyMembers, m => Assert.Null(m.ActiveEvent!.ChosenIndex));
        Assert.Equal(new[] { "player:0", "player:1", "player:2" }, PartyNodeFlow.UnsettledMemberIds(run));
        // 票は、確定するまで替えられる。
        run = Vote(run, "player:1", Fight);
        Assert.Equal(Fight, Member(run, "player:1").ActiveEvent!.VoteIndex);
    }

    [Fact]
    public void The_majority_decides_and_everyone_follows()
    {
        var run = WithEvent(AllHuman(PartyRun(Trio)), FightOrLeave);
        int gold = Member(run, "player:0").Gold;

        run = Vote(run, "player:0", Fight);
        run = Vote(run, "player:1", Leave);
        run = Vote(run, "player:2", Leave);

        // 2 対 1 で「見逃す」。戦うに入れたホストも、見逃す側の結果になる。
        Assert.Null(run.ActiveBattle);
        Assert.All(run.PartyMembers, m => Assert.Equal(Leave, m.ActiveEvent!.ChosenIndex));
        Assert.All(run.PartyMembers, m => Assert.Equal(gold + 3, m.Gold));
        Assert.Empty(PartyNodeFlow.UnsettledMemberIds(run));
    }

    [Fact]
    public void When_the_party_fights_everyone_gets_the_fight_result_and_one_battle_starts()
    {
        var run = WithEvent(AllHuman(PartyRun(Trio)), FightOrLeave);
        int gold = Member(run, "player:0").Gold;

        run = Vote(run, "player:0", Fight);
        run = Vote(run, "player:1", Fight);
        run = Vote(run, "player:2", Leave);

        Assert.Equal(Encounter, run.ActiveBattle!.EncounterId);
        Assert.All(run.PartyMembers, m => Assert.Equal(gold + 10, m.Gold));
        Assert.Empty(PartyNodeFlow.UnsettledMemberIds(run));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Shared_fight_leaves_only_rewards_for_every_viewer(bool room)
    {
        var run = WithEvent(AllHuman(PartyRun(Trio)), FightOrLeave);
        foreach (var member in run.PartyMembers)
            run = room
                ? PartyNodeFlow.PickEventChoice(run, member.MemberId, Fight, Catalog, new SequentialRng(5UL))
                : Vote(run, member.MemberId, Fight);
        Assert.NotNull(run.ActiveBattle);
        var won = PartyNodeFlow.GenerateBattleRewards(run with { ActiveBattle = null },
            new EncounterPool(1, EncounterGroup.Early), Catalog.RewardTables["act1"], Catalog, new SequentialRng(9UL));
        foreach (var seat in won.PartyMembers)
        {
            var view = RunPartyAccess.ProjectMemberToRoot(won, seat.MemberId);
            Assert.Null(view.ActiveEvent);
            Assert.NotNull(view.ActiveReward);
        }
    }

    [Fact]
    public void A_tie_goes_to_the_host()
    {
        var duo = new[] { "default", "striker_shion" };
        var run = WithEvent(AllHuman(PartyRun(duo)), FightOrLeave);

        run = Vote(run, "player:1", Fight);
        run = Vote(run, "player:0", Leave);

        Assert.Null(run.ActiveBattle);
        Assert.All(run.PartyMembers, m => Assert.Equal(Leave, m.ActiveEvent!.ChosenIndex));
    }

    [Fact]
    public void Absent_members_do_not_vote_but_follow_the_result()
    {
        // ホスト以外は不在（CPU）。ホスト 1 人の票で決まり、不在の 2 人もそれに倣う。
        var run = WithEvent(PartyRun(Trio), FightOrLeave);
        int gold = Member(run, "player:1").Gold;

        // 不在の人のランダム選択は、全員でそろえるイベントには手を出さない。
        var settled = PartyNodeFlow.SettleAbsentMembers(run, Catalog, new SequentialRng(4UL));
        Assert.All(settled.PartyMembers, m => Assert.Null(m.ActiveEvent!.ChosenIndex));

        run = Vote(settled, "player:0", Fight);

        Assert.Equal(Encounter, run.ActiveBattle!.EncounterId);
        Assert.All(run.PartyMembers, m => Assert.Equal(gold + 10, m.Gold));
    }

    [Fact]
    public void A_chance_inside_a_shared_decision_rolls_the_same_for_everyone()
    {
        var gamble = ImmutableArray.Create(
            new EventChoice("賭ける", null, ImmutableArray.Create<EventEffect>(new EventEffect.Chance(ImmutableArray.Create(
                new EventOutcome(1, ImmutableArray.Create<EventEffect>(new EventEffect.StartBattle(Encounter))),
                new EventOutcome(1, ImmutableArray.Create<EventEffect>(new EventEffect.GainGold(50))))))),
            FightOrLeave[Leave]);

        for (ulong seed = 1; seed <= 20; seed++)
        {
            var run = WithEvent(AllHuman(PartyRun(Trio)), gamble);
            int gold = Member(run, "player:0").Gold;
            foreach (var id in new[] { "player:0", "player:1", "player:2" })
                run = PartyNodeFlow.VoteEventChoice(run, id, 0, Catalog, new SequentialRng(seed));

            // 全員が同じ目: 全員 +50 か、全員が戦闘（誰も +50 を得ない）。
            bool battle = run.ActiveBattle is not null;
            Assert.All(run.PartyMembers, m => Assert.Equal(battle ? gold : gold + 50, m.Gold));
        }
    }

    [Fact]
    public void An_event_without_a_battle_choice_cannot_be_voted_on()
    {
        var run = WithEvent(AllHuman(PartyRun(Trio)), ImmutableArray.Create(FightOrLeave[Leave]));

        Assert.Throws<InvalidOperationException>(() => Vote(run, "player:0", 0));
    }

    // ---- 今のイベントのデータの検査 ----
    // 投票で決まった選択肢は、同じ種の乱数で 1 人ずつ適用する。確率の分かれ目より前に「人によって乱数を引く回数が変わる効果」
    // （ランダムなカード・レリック・ポーション。持ち物によって引く回数が変わる）があると、分かれ目の出目が人によってずれて、
    // 「戦闘になった人」と「ならなかった人」が混ざる。戦闘が始まるかもしれない選択肢に、その並びが無いことを確かめる。

    /// <summary>乱数を引く回数が、その人の持ち物で変わりうる効果か。</summary>
    private static bool DrawsDependOnTheMember(EventEffect effect) => effect switch
    {
        EventEffect.GainRelicRandom => true,
        EventEffect.GainRelic relic => relic.Mode != EventPickMode.Specific,
        EventEffect.LoseRelic relic => relic.Mode == EventPickMode.Random,
        EventEffect.GrantCardReward => true,
        EventEffect.ModifyDeck deck => deck.Mode == EventPickMode.Random || deck.Operation == EventDeckOperation.Transform,
        EventEffect.GainPotion potion => potion.Mode == EventPickMode.Random,
        EventEffect.LosePotion potion => potion.Mode == EventPickMode.Random,
        EventEffect.UpgradePotion potion => potion.Mode == EventPickMode.Random,
        _ => false,
    };

    /// <summary>
    /// 戦闘に分かれる確率の前に、人によって引く回数が変わる効果がある所を集める。
    /// 次の段（Continue）は別の投票・別の乱数で適用するので、そこからは数え直す。
    /// </summary>
    private static void FindDivergingChances(
        string where, ImmutableArray<EventEffect> effects, bool drawsDiffer, System.Collections.Generic.List<string> found)
    {
        if (effects.IsDefaultOrEmpty) return;
        foreach (var effect in effects)
        {
            switch (effect)
            {
                case EventEffect.Chance chance:
                    if (drawsDiffer && chance.Outcomes.Any(o => PartyNodeFlow.CanStartBattle(o.Effects)))
                        found.Add(where);
                    foreach (var outcome in chance.Outcomes)
                        FindDivergingChances(where, outcome.Effects, drawsDiffer, found);
                    drawsDiffer |= chance.Outcomes.Any(o => !o.Effects.IsDefaultOrEmpty && o.Effects.Any(DrawsDependOnTheMember));
                    break;
                case EventEffect.Continue next:
                    for (int i = 0; i < next.Choices.Length; i++)
                        FindDivergingChances($"{where} > {next.Choices[i].Label}", next.Choices[i].Effects, false, found);
                    break;
                default:
                    drawsDiffer |= DrawsDependOnTheMember(effect);
                    break;
            }
        }
    }

    [Fact]
    public void The_check_finds_a_battle_chance_that_follows_a_member_dependent_draw()
    {
        var battleOrGold = new EventEffect.Chance(ImmutableArray.Create(
            new EventOutcome(1, ImmutableArray.Create<EventEffect>(new EventEffect.StartBattle(Encounter))),
            new EventOutcome(1, ImmutableArray.Create<EventEffect>(new EventEffect.GainGold(50)))));
        var randomRemoval = new EventEffect.ModifyDeck(EventDeckOperation.Remove, EventPickMode.Random);
        var bad = new System.Collections.Generic.List<string>();
        var good = new System.Collections.Generic.List<string>();

        FindDivergingChances("bad", ImmutableArray.Create<EventEffect>(randomRemoval, battleOrGold), false, bad);
        FindDivergingChances("good", ImmutableArray.Create<EventEffect>(new EventEffect.GainGold(5), battleOrGold, randomRemoval), false, good);

        Assert.Equal(new[] { "bad" }, bad);
        Assert.Empty(good);
    }

    [Fact]
    public void No_event_rolls_for_a_battle_after_a_member_dependent_draw()
    {
        var found = new System.Collections.Generic.List<string>();
        foreach (var definition in Catalog.Events.Values.OrderBy(e => e.Id, StringComparer.Ordinal))
            foreach (var choice in definition.Choices)
                FindDivergingChances($"{definition.Id} > {choice.Label}", choice.Effects, false, found);

        Assert.True(found.Count == 0,
            "戦闘に分かれる確率の前に、人によって乱数の回数が変わる効果があります（効果の順を入れ替える）: "
            + string.Join(" / ", found));
        // 検査が空振りしていない事: 戦闘が始まる選択肢を持つイベントが、データに 1 つはある。
        Assert.Contains(Catalog.Events.Values, e => e.Choices.Any(c => PartyNodeFlow.CanStartBattle(c.Effects)));
    }
}
