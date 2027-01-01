using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Rest;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Summons;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Summons;

/// <summary>サモンカードの入手（戦闘の報酬の別枠）と、休憩での回復。</summary>
public class SummonRewardTests
{
    private static DataCatalog WithDropPercent(double percent) =>
        Catalog with
        {
            Summons = Catalog.Summons with
            {
                DropPercentByTier = Enum.GetValues<EnemyTier>().ToDictionary(tier => tier, _ => percent),
            },
        };

    private static RunState SoloRun() =>
        RunState.NewSoloRun(
            Catalog, 1UL, 0,
            ImmutableDictionary<int, TileKind>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            ImmutableArray<string>.Empty, ImmutableArray<string>.Empty,
            new DateTimeOffset(2026, 12, 9, 0, 0, 0, TimeSpan.Zero), "default", "summon-run");

    private static RunState Rewarded(RunState run, DataCatalog catalog, params string[] defeated) =>
        PartyNodeFlow.GenerateBattleRewards(
            run, new EncounterPool(1, EncounterGroup.Early), catalog.RewardTables["act1"], catalog,
            new SequentialRng(5UL), defeated);

    [Fact]
    public void Battle_reward_can_carry_a_summon_card_of_a_defeated_enemy()
    {
        var run = Rewarded(SoloRun(), WithDropPercent(100), "jaw_worm");

        var reward = run.ActiveReward!;
        Assert.NotNull(reward.SummonCardId);
        Assert.False(reward.SummonCardClaimed);
        Assert.True(SummonCardId.TryParse(reward.SummonCardId, out var spec));
        Assert.Equal("jaw_worm", spec.SourceId);
    }

    [Fact]
    public void A_run_marked_for_testing_always_drops()
    {
        // テストプレイのランに付く印。データの確率が 0% でも落ちる。印の無いランは変わらない。
        var marked = SoloRun() with { SummonDropPercentOverride = 100 };

        Assert.NotNull(Rewarded(marked, WithDropPercent(0), "jaw_worm").ActiveReward!.SummonCardId);
        Assert.Null(Rewarded(SoloRun(), WithDropPercent(0), "jaw_worm").ActiveReward!.SummonCardId);
        Assert.Null(SoloRun().SummonDropPercentOverride);
    }

    [Fact]
    public void No_summon_card_when_the_roll_misses()
    {
        var run = Rewarded(SoloRun(), WithDropPercent(0), "jaw_worm");

        Assert.Null(run.ActiveReward!.SummonCardId);
        Assert.True(run.ActiveReward.SummonCardClaimed);
    }

    [Fact]
    public void Claiming_adds_the_card_to_the_deck_once()
    {
        var catalog = WithDropPercent(100);
        var run = Rewarded(SoloRun(), catalog, "jaw_worm");
        string cardId = run.ActiveReward!.SummonCardId!;

        var claimed = RewardApplier.ClaimSummonCard(run, catalog);

        Assert.Equal(run.Deck.Length + 1, claimed.Deck.Length);
        Assert.Equal(cardId, claimed.Deck[^1].Id);
        Assert.True(claimed.ActiveReward!.SummonCardClaimed);
        Assert.Throws<InvalidOperationException>(() => RewardApplier.ClaimSummonCard(claimed, catalog));
    }

    [Fact]
    public void Summon_cards_are_not_recorded_in_the_card_bestiary()
    {
        var catalog = WithDropPercent(100);
        var run = RewardApplier.ClaimSummonCard(Rewarded(SoloRun(), catalog, "jaw_worm"), catalog);
        run = RoguelikeCardGame.Core.Bestiary.BestiaryTracker.NoteCardsSeen(run, run.Deck.Select(c => c.Id));

        Assert.DoesNotContain(run.SeenCardBaseIds, SummonCardId.IsSummonCardId);
    }

    [Fact]
    public void Each_party_member_rolls_their_own_card()
    {
        var catalog = WithDropPercent(100);
        var run = Rewarded(AllHuman(PartyRun(Trio)), catalog, "jaw_worm");
        run = RunPartyAccess.CaptureRootIntoHost(run);

        Assert.All(run.PartyMembers, member =>
        {
            Assert.NotNull(member.ActiveReward!.SummonCardId);
            Assert.False(member.ActiveReward.SummonCardClaimed);
        });
    }

    [Fact]
    public void Boss_reward_rolls_a_summon_card_too()
    {
        var catalog = WithDropPercent(100);
        var run = BossRewardFlow.Resolve(SoloRun(), catalog, new SequentialRng(5UL), new[] { "slime_king" });

        Assert.True(run.ActiveReward!.IsBossReward);
        Assert.True(SummonCardId.TryParse(run.ActiveReward.SummonCardId, out var spec));
        Assert.Equal("slime_king", spec.SourceId);
    }

    [Fact]
    public void Summon_cards_cannot_be_upgraded()
    {
        Assert.False(CardUpgrade.CanUpgrade(new CardInstance("summon.jaw_worm.r4.c0.hf.own_strength_1"), Catalog));
    }

    [Fact]
    public void Rest_heals_summon_cards_by_the_same_percent()
    {
        int maxHp = Catalog.Enemies["jaw_worm"].Hp;
        int recovery = (int)Math.Ceiling(maxHp * 0.3m);
        var run = SoloRun();
        int first = run.Deck.Length;
        run = run with
        {
            Deck = run.Deck
                .Add(new CardInstance("summon.jaw_worm.r1.c1.h10"))
                .Add(new CardInstance($"summon.jaw_worm.r1.c1.h{maxHp - 1}"))
                .Add(new CardInstance("summon.jaw_worm.r1.c1.hf")),
            ActiveRestPending = true,
        };

        var rested = RestActions.Heal(run, Catalog);

        Assert.Equal($"summon.jaw_worm.r1.c1.h{10 + recovery}", rested.Deck[first].Id);
        Assert.Equal("summon.jaw_worm.r1.c1.hf", rested.Deck[first + 1].Id);
        Assert.Equal("summon.jaw_worm.r1.c1.hf", rested.Deck[first + 2].Id);
    }
}
