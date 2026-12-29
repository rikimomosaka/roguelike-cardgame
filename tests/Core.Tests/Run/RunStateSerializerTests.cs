using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Run;

public class RunStateSerializerTests
{
    private static RunState SampleV4()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        var state = RunState.NewSoloRun(
            catalog,
            rngSeed: 42UL,
            startNodeId: 0,
            unknownResolutions: ImmutableDictionary<int, TileKind>.Empty.Add(5, TileKind.Enemy),
            encounterQueueEarly: ImmutableArray.Create("encounter-weak-a", "encounter-weak-b"),
            encounterQueueLate: ImmutableArray<string>.Empty,
            encounterQueueElite: ImmutableArray<string>.Empty,
            encounterQueueBoss: ImmutableArray<string>.Empty,
            nowUtc: new DateTimeOffset(2026, 4, 21, 0, 0, 0, TimeSpan.Zero));
        return state;
    }

    [Fact]
    public void RoundTrip_V4_PreservesAllFields()
    {
        var original = SampleV4();
        var json = RunStateSerializer.Serialize(original);
        var loaded = RunStateSerializer.Deserialize(json);
        Assert.Equal(RunState.CurrentSchemaVersion, loaded.SchemaVersion);
        Assert.Equal(0, loaded.CurrentNodeId);
        Assert.Empty(loaded.VisitedNodeIds);
        Assert.Equal(TileKind.Enemy, loaded.UnknownResolutions[5]);
        Assert.Equal("default", loaded.CharacterId);
        Assert.Equal(70, loaded.MaxHp); // セラの最大HP（2026-12-02〜）
        Assert.Equal(1000, loaded.Gold);
        Assert.Equal(original.Deck.AsEnumerable(), loaded.Deck.AsEnumerable());
        Assert.Equal(original.Backpack.Items.AsEnumerable(), loaded.Backpack.Items.AsEnumerable());
        Assert.Equal(3, loaded.Backpack.Width);
        Assert.Null(loaded.ActiveBattle);
        Assert.Null(loaded.ActiveReward);
        Assert.Equal(original.EncounterQueueEarly.AsEnumerable(), loaded.EncounterQueueEarly.AsEnumerable());
        Assert.Equal(original.RewardRngState, loaded.RewardRngState);
    }

    [Fact]
    public void Deserialize_V3Json_MigratesToV4_DeckBecomesCardInstances()
    {
        // v3: Deck は string[]。v4 では CardInstance[] に自動変換されるべき。
        var v3 = """
        {
          "schemaVersion": 3,
          "currentAct": 1,
          "currentNodeId": 0,
          "visitedNodeIds": [0],
          "unknownResolutions": {},
          "characterId": "default",
          "currentHp": 80,
          "maxHp": 80,
          "gold": 99,
          "deck": ["strike", "defend"],
          "potions": ["", "", ""],
          "potionSlotCount": 3,
          "activeBattle": null,
          "activeReward": null,
          "encounterQueueWeak": [],
          "encounterQueueStrong": [],
          "encounterQueueElite": [],
          "encounterQueueBoss": [],
          "rewardRngState": { "potionChancePercent": 40, "rareChanceBonusPercent": 0 },
          "relics": [],
          "playSeconds": 0,
          "rngSeed": 0,
          "savedAtUtc": "2026-04-21T00:00:00+00:00",
          "progress": "InProgress"
        }
        """;
        var loaded = RunStateSerializer.Deserialize(v3);
        Assert.Equal(RunState.CurrentSchemaVersion, loaded.SchemaVersion);
        Assert.Equal(2, loaded.Deck.Length);
        // 削除したストライク・防御（2026-12-02）は、キャラのクラスの基本カードに置き換わる（セーブは壊れない）。
        Assert.Equal("universal_basic_attack", loaded.Deck[0].Id);
        Assert.False(loaded.Deck[0].Upgraded);
        Assert.Equal("universal_basic_defense", loaded.Deck[1].Id);
        Assert.All(loaded.PartyMembers, member => Assert.DoesNotContain(member.Deck, card => card.Id is "strike" or "defend"));
        Assert.Null(loaded.ActiveMerchant);
        Assert.Null(loaded.ActiveEvent);
        Assert.False(loaded.ActiveRestPending);
    }

    [Fact]
    public void Deserialize_replaces_retired_cards_with_the_class_basics_of_the_character()
    {
        var json = RunStateSerializer.Serialize(TestRunStates.FreshDefault(EmbeddedDataLoader.LoadCatalog()) with
        {
            CharacterId = "guardian_mireille",
            Deck = System.Collections.Immutable.ImmutableArray.Create(
                new RoguelikeCardGame.Core.Cards.CardInstance("strike", Upgraded: true),
                new RoguelikeCardGame.Core.Cards.CardInstance("defend", Upgraded: false)),
        });
        var loaded = RunStateSerializer.Deserialize(json);
        Assert.Equal("universal_basic_attack", loaded.Deck[0].Id);
        Assert.True(loaded.Deck[0].Upgraded);
        Assert.Equal("universal_basic_defense", loaded.Deck[1].Id);
    }

    [Fact]
    public void Deserialize_V1Json_ThrowsSerializerException()
    {
        var v1 = "{\"schemaVersion\":1,\"currentAct\":1,\"currentTileIndex\":0,\"currentHp\":80,\"maxHp\":80,\"gold\":99,\"deck\":[],\"relics\":[],\"potions\":[],\"playSeconds\":0,\"rngSeed\":0,\"savedAtUtc\":\"2026-04-21T00:00:00+00:00\",\"progress\":\"InProgress\"}";
        Assert.Throws<RunStateSerializerException>(() => RunStateSerializer.Deserialize(v1));
    }

    [Fact]
    public void Deserialize_V2Json_ThrowsSerializerException()
    {
        // v2 shape: no CharacterId / Potions / ActiveBattle / ... fields.
        var v2 = "{\"schemaVersion\":2,\"currentAct\":1,\"currentNodeId\":0,\"visitedNodeIds\":[0],\"unknownResolutions\":{},\"currentHp\":80,\"maxHp\":80,\"gold\":99,\"deck\":[\"strike\"],\"relics\":[],\"potions\":[],\"playSeconds\":0,\"rngSeed\":0,\"savedAtUtc\":\"2026-04-21T00:00:00+00:00\",\"progress\":\"InProgress\"}";
        Assert.Throws<RunStateSerializerException>(() => RunStateSerializer.Deserialize(v2));
    }

    [Fact]
    public void Deserialize_WrongSchemaVersionOnly_ThrowsSerializerException()
    {
        // v3 の shape で schemaVersion だけ 99 にした JSON。
        // UnmappedMemberHandling.Disallow に引っかからず、schemaVersion check に到達する。
        var json = RunStateSerializer.Serialize(SampleV4());
        json = System.Text.RegularExpressions.Regex.Replace(
            json, "\"schemaVersion\":\\d+", "\"schemaVersion\":99");
        var ex = Assert.Throws<RunStateSerializerException>(() => RunStateSerializer.Deserialize(json));
        Assert.Contains("schemaVersion", ex.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Serialize_InvalidState_ThrowsBeforeWritingJson()
    {
        var invalid = SampleV4() with { Backpack = BackpackState.Empty with { Height = 2 } };

        var ex = Assert.Throws<RunStateSerializerException>(() =>
            RunStateSerializer.Serialize(invalid));

        Assert.Contains("before serialization", ex.Message);
        Assert.Contains("backpack", ex.Message);
    }

    [Fact]
    public void Deserialize_StructurallyInvalidCurrentState_Throws()
    {
        var json = RunStateSerializer.Serialize(SampleV4());
        json = System.Text.RegularExpressions.Regex.Replace(
            json, "\"height\":3", "\"height\":2");

        var ex = Assert.Throws<RunStateSerializerException>(() =>
            RunStateSerializer.Deserialize(json));

        Assert.Contains("after deserialization", ex.Message);
        Assert.Contains("backpack", ex.Message);
    }

    [Fact]
    public void Deserialize_V3WithMalformedDeck_Throws()
    {
        // deck 要素に数値が混ざっている。migration 時に RunStateSerializerException 経由で拒否されるべき。
        var v3 = """
        {
          "schemaVersion": 3,
          "currentAct": 1,
          "currentNodeId": 0,
          "visitedNodeIds": [0],
          "unknownResolutions": {},
          "characterId": "default",
          "currentHp": 80,
          "maxHp": 80,
          "gold": 99,
          "deck": ["strike", 42],
          "potions": ["", "", ""],
          "potionSlotCount": 3,
          "activeBattle": null,
          "activeReward": null,
          "encounterQueueWeak": [],
          "encounterQueueStrong": [],
          "encounterQueueElite": [],
          "encounterQueueBoss": [],
          "rewardRngState": { "potionChancePercent": 40, "rareChanceBonusPercent": 0 },
          "relics": [],
          "playSeconds": 0,
          "rngSeed": 0,
          "savedAtUtc": "2026-04-21T00:00:00+00:00",
          "progress": "InProgress"
        }
        """;
        Assert.Throws<RunStateSerializerException>(() => RunStateSerializer.Deserialize(v3));
    }
}
