using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.History;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.History;

public class RunHistoryBuilderTests
{
    private static DungeonMap FakeMap()
        => new DungeonMap(
            StartNodeId: 0,
            BossNodeId: 0,
            Nodes: ImmutableArray.Create(new MapNode(
                Id: 0, Row: 0, Column: 0,
                Kind: TileKind.Start,
                OutgoingNodeIds: ImmutableArray<int>.Empty)));

    [Fact]
    public void Choices_skips_and_fatal_encounter_survive_saving()
    {
        var data = EmbeddedDataLoader.LoadCatalog();
        var run = TestRunStates.FreshDefault(data);
        string id = run.Deck[0].Id;
        var reward = new Core.Rewards.RewardState(0, true, null, true, [id], Core.Rewards.CardRewardStatus.Pending);
        for (int i = 0; i < 2; i++)
        {
            run = Core.Rewards.RewardActions.AssignReward(run, reward, run.RewardRngState, data);
            run = Core.Rewards.RewardApplier.Proceed(i == 0 ? Core.Rewards.RewardApplier.SkipCard(run)
                : Core.Rewards.RewardApplier.PickCard(run, id, data));
        }
        var (battle, _) = Core.Battle.Engine.BattleEngine.Start(run, "enc_w_beat", new Core.Random.SequentialRng(8), data);
        battle = battle with { Phase = Core.Battle.State.BattlePhase.Resolved, Outcome = Core.Battle.State.BattleOutcome.Defeat,
            Allies = battle.Allies.SetItem(0, battle.Allies[0] with { CurrentHp = 0 }), Turn = 4 };
        (run, _) = Core.Battle.Engine.BattleEngine.Finalize(battle, run);
        var saved = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(run));
        var rec = RunHistoryBuilder.From("a", saved, FakeMap(), RunProgress.GameOver);
        Assert.Equal(2, rec.RewardLog.Length);
        Assert.Null(rec.RewardLog[0].Selected);
        Assert.Equal(id, rec.RewardLog[1].Selected);
        Assert.Equal(id, Assert.Single(rec.RewardLog[0].Candidates));
        Assert.Equal("enc_w_beat", rec.DefeatedEncounterId);
        var row = Assert.Single(rec.BattleLog);
        Assert.Equal((run.MaxHp, 0, 4), (row.HpBefore, row.HpAfter, row.Turns));
    }

    [Fact]
    public void From_CopiesBasicFields()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        var s = TestRunStates.FreshDefault(cat) with
        {
            CurrentAct = 2,
            CurrentHp = 30,
            MaxHp = 80,
            Gold = 123,
            PlaySeconds = 456,
            VisitedNodeIds = ImmutableArray.Create(0),
            JourneyLog = ImmutableArray.Create(
                new JourneyEntry(1, 10, TileKind.Enemy, null),
                new JourneyEntry(1, 11, TileKind.Rest, null)),
        };
        var rec = RunHistoryBuilder.From("acc_abc", s, FakeMap(), RunProgress.GameOver);
        Assert.Equal(RunHistoryRecord.CurrentSchemaVersion, rec.SchemaVersion);
        Assert.Equal("acc_abc", rec.AccountId);
        Assert.Equal(s.RunId, rec.RunId);
        Assert.Equal(RunProgress.GameOver, rec.Outcome);
        Assert.Equal(2, rec.ActReached);
        Assert.Equal(30, rec.FinalHp);
        Assert.Equal(80, rec.FinalMaxHp);
        Assert.Equal(123, rec.FinalGold);
        Assert.Equal(456, rec.PlaySeconds);
        Assert.Equal(3, rec.NodesVisited);
    }

    [Fact]
    public void From_CopiesBestiaryFields()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        var state = TestRunStates.FreshDefault(cat) with
        {
            SeenCardBaseIds = ImmutableArray.Create("strike", "defend"),
            AcquiredRelicIds = ImmutableArray.Create("burning_blood"),
            AcquiredPotionIds = ImmutableArray.Create("fire_potion"),
            EncounteredEnemyIds = ImmutableArray.Create("jaw_worm"),
        };
        var rec = RunHistoryBuilder.From("acct", state, FakeMap(), RunProgress.Cleared);
        Assert.Equal(new[] { "strike", "defend" }, rec.SeenCardBaseIds.ToArray());
        Assert.Equal(new[] { "burning_blood" }, rec.AcquiredRelicIds.ToArray());
        Assert.Equal(new[] { "fire_potion" }, rec.AcquiredPotionIds.ToArray());
        Assert.Equal(new[] { "jaw_worm" }, rec.EncounteredEnemyIds.ToArray());
        Assert.Equal(RunHistoryRecord.CurrentSchemaVersion, rec.SchemaVersion);
    }

    [Fact]
    public void From_records_the_member_when_one_seat_of_a_party_is_asked_for()
    {
        // ルームのラン: 席ごとの記録には、ホストではなく、その席の主人公・HP・ゴールド・デッキ・レリックを書く。
        var cat = EmbeddedDataLoader.LoadCatalog();
        var run = RunPartyAccess.CaptureRootIntoHost(TestRunStates.FreshDefault(cat) with
        {
            CurrentHp = 30, MaxHp = 80, Gold = 123,
            EncounteredEnemyIds = ImmutableArray.Create("jaw_worm"),
        });
        var guest = run.PartyMembers[0] with
        {
            MemberId = "player:1", SlotIndex = 1, CharacterId = "striker_shion",
            CurrentHp = 7, MaxHp = 90, Gold = 5,
            Deck = ImmutableArray.Create(new CardInstance("universal_basic_attack")),
            Relics = ImmutableArray.Create("guest_relic"),
            SeenCardBaseIds = ImmutableArray.Create("universal_basic_attack"),
            AcquiredRelicIds = ImmutableArray.Create("guest_relic"),
            AcquiredPotionIds = ImmutableArray.Create("guest_potion"),
        };
        run = run with { PartyMembers = run.PartyMembers.Add(guest) };

        var host = RunHistoryBuilder.From("host", run, FakeMap(), RunProgress.GameOver, "player:0");
        var mine = RunHistoryBuilder.From("guest", run, FakeMap(), RunProgress.GameOver, "player:1");
        var whole = RunHistoryBuilder.From("host", run, FakeMap(), RunProgress.GameOver);

        Assert.Equal("striker_shion", mine.CharacterId);
        Assert.Equal((7, 90, 5), (mine.FinalHp, mine.FinalMaxHp, mine.FinalGold));
        Assert.Equal(new[] { "universal_basic_attack" }, mine.FinalDeck.Select(card => card.Id));
        Assert.Equal(new[] { "guest_relic" }, mine.FinalRelics);
        Assert.Equal(new[] { "guest_relic" }, mine.AcquiredRelicIds);
        Assert.Equal(new[] { "guest_potion" }, mine.AcquiredPotionIds);
        Assert.Equal(new[] { "universal_basic_attack" }, mine.SeenCardBaseIds);
        // 出会った敵・歩いた道・時間は、全員で同じ。
        Assert.Equal(new[] { "jaw_worm" }, mine.EncounteredEnemyIds);
        Assert.Equal(host.JourneyLog.AsEnumerable(), mine.JourneyLog);
        // ホストと、席を指定しない時（1 人のラン）は、今までどおり。
        Assert.Equal((run.CharacterId, 30, 80, 123), (host.CharacterId, host.FinalHp, host.FinalMaxHp, host.FinalGold));
        Assert.Equal((run.CharacterId, 30, 80, 123), (whole.CharacterId, whole.FinalHp, whole.FinalMaxHp, whole.FinalGold));
    }
}
