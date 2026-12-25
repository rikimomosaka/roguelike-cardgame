using System.Collections.Immutable;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Dtos;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Dtos;

public class RunSnapshotDtoMapperPhase7Tests
{
    private static RunState FreshDefault(DataCatalog cat)
    {
        return RunState.NewSoloRun(
            cat,
            rngSeed: 0,
            startNodeId: 0,
            unknownResolutions: ImmutableDictionary<int, TileKind>.Empty,
            encounterQueueWeak: ImmutableArray<string>.Empty,
            encounterQueueStrong: ImmutableArray<string>.Empty,
            encounterQueueElite: ImmutableArray<string>.Empty,
            encounterQueueBoss: ImmutableArray<string>.Empty,
            nowUtc: DateTimeOffset.UnixEpoch);
    }

    [Fact]
    public void Maps_ActiveActStartRelicChoice_WhenPresent()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        var s = FreshDefault(cat) with
        {
            ActiveActStartRelicChoice = new ActStartRelicChoice(
                ImmutableArray.Create("a", "b", "c")),
        };
        var map = new DungeonMap(
            StartNodeId: s.CurrentNodeId,
            BossNodeId: s.CurrentNodeId + 100,
            Nodes: ImmutableArray.Create(new MapNode(
                Id: s.CurrentNodeId, Row: 0, Column: 0,
                Kind: TileKind.Start,
                OutgoingNodeIds: ImmutableArray<int>.Empty)));
        var dto = RunSnapshotDtoMapper.From(s, map, cat);
        Assert.NotNull(dto.Run.ActiveActStartRelicChoice);
        Assert.Equal(new[] { "a", "b", "c" }, dto.Run.ActiveActStartRelicChoice!.RelicIds);
    }

    [Fact]
    public void Each_party_member_carries_its_own_hero_stats()
    {
        // マップでカードの「5(自身のA)」を出すのに使う。メンバーごとの能力値（初期値 + 補正）。
        var cat = EmbeddedDataLoader.LoadCatalog();
        var s = FreshDefault(cat) with { StatBonuses = new RunStatBonuses(Attack: 2, Defense: 1, Energy: 0, Draw: 0) };
        var map = new DungeonMap(
            StartNodeId: s.CurrentNodeId,
            BossNodeId: s.CurrentNodeId + 100,
            Nodes: ImmutableArray.Create(new MapNode(
                Id: s.CurrentNodeId, Row: 0, Column: 0,
                Kind: TileKind.Start,
                OutgoingNodeIds: ImmutableArray<int>.Empty)));

        var dto = RunSnapshotDtoMapper.From(s, map, cat);

        var member = Assert.Single(dto.Run.PartyMembers);
        Assert.NotNull(dto.Run.HeroStats);
        Assert.Equal(dto.Run.HeroStats, member.HeroStats);
        Assert.Equal(cat.Characters[s.CharacterId].Attack + 2, member.HeroStats!.Attack);
    }

    [Fact]
    public void Maps_authoritative_rest_heal_preview_with_relic_bonus()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        var s = FreshDefault(cat) with
        {
            CurrentHp = 30,
            MaxHp = 80,
            Relics = new[] { "warm_blanket" },
            ActiveRestPending = true,
            ActiveRestCompleted = false,
        };
        var map = new DungeonMap(
            StartNodeId: s.CurrentNodeId,
            BossNodeId: s.CurrentNodeId + 100,
            Nodes: ImmutableArray.Create(new MapNode(
                Id: s.CurrentNodeId, Row: 0, Column: 0,
                Kind: TileKind.Rest,
                OutgoingNodeIds: ImmutableArray<int>.Empty)));

        var preview = RunSnapshotDtoMapper.From(s, map, cat).Run.RestHealPreview;

        Assert.NotNull(preview);
        Assert.Equal(30, preview!.CurrentHpBefore);
        Assert.Equal(64, preview.CurrentHpAfter);
        Assert.Equal(30, preview.BasePercent);
        Assert.Equal(10, preview.PassiveBonusAmount);
        Assert.Empty(preview.SummonCards);
    }

    [Fact]
    public void Maps_rest_heal_preview_of_summon_cards_by_deck_index()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        Assert.True(cat.TryGetUnit("jaw_worm", out var worm));
        var fresh = FreshDefault(cat);
        var s = fresh with
        {
            Deck = fresh.Deck.Add(new CardInstance("summon.jaw_worm.r2.c1.h5", Upgraded: false)),
            ActiveRestPending = true,
            ActiveRestCompleted = false,
        };
        var map = new DungeonMap(
            StartNodeId: s.CurrentNodeId,
            BossNodeId: s.CurrentNodeId + 100,
            Nodes: ImmutableArray.Create(new MapNode(
                Id: s.CurrentNodeId, Row: 0, Column: 0,
                Kind: TileKind.Rest,
                OutgoingNodeIds: ImmutableArray<int>.Empty)));

        var run = RunSnapshotDtoMapper.From(s, map, cat).Run;

        var card = Assert.Single(run.RestHealPreview!.SummonCards);
        Assert.Equal(s.Deck.Length - 1, card.DeckIndex);
        Assert.Equal(5, card.HpBefore);
        Assert.Equal(worm.Hp, card.MaxHp);
        Assert.True(card.HpAfter > 5 && card.HpAfter <= worm.Hp);
        // 1 人の旅でも、メンバーの写しに同じ予告が入る。
        Assert.Equal(card, Assert.Single(Assert.Single(run.PartyMembers).RestHealPreview!.SummonCards));
    }

    [Fact]
    public void Maps_reroll_available_only_for_class_card_rewards()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        var classReward = new RewardState(
            Gold: 0,
            GoldClaimed: true,
            PotionId: null,
            PotionClaimed: true,
            CardChoices: ImmutableArray.Create("reward_common_01"),
            CardStatus: CardRewardStatus.Pending,
            CardPoolKind: CardRewardPoolKind.Class);
        var state = FreshDefault(cat) with
        {
            Relics = new[] { "magic_pouch" },
            ActiveReward = classReward,
        };
        var map = new DungeonMap(
            StartNodeId: state.CurrentNodeId,
            BossNodeId: state.CurrentNodeId + 100,
            Nodes: ImmutableArray.Create(new MapNode(
                Id: state.CurrentNodeId,
                Row: 0,
                Column: 0,
                Kind: TileKind.Enemy,
                OutgoingNodeIds: ImmutableArray<int>.Empty)));

        var classDto = RunSnapshotDtoMapper.From(state, map, cat);
        var universalDto = RunSnapshotDtoMapper.From(
            state with
            {
                ActiveReward = classReward with
                {
                    CardPoolKind = CardRewardPoolKind.Universal,
                },
            },
            map,
            cat);

        Assert.True(classDto.Run.ActiveReward!.RerollAvailable);
        Assert.False(universalDto.Run.ActiveReward!.RerollAvailable);
        // 引いたプールと出所は、画面がカードパックの表紙を選ぶのに使う。
        Assert.Equal("Class", classDto.Run.ActiveReward.CardPoolKind);
        Assert.Equal("Battle", classDto.Run.ActiveReward.Source);
        Assert.Equal("Universal", universalDto.Run.ActiveReward.CardPoolKind);

        var mixedEliteDto = RunSnapshotDtoMapper.From(
            state with
            {
                ActiveReward = classReward with
                {
                    CardPoolKind = CardRewardPoolKind.Mixed,
                    Source = RewardSource.Elite,
                },
            },
            map,
            cat);
        Assert.Equal("Mixed", mixedEliteDto.Run.ActiveReward!.CardPoolKind);
        Assert.Equal("Elite", mixedEliteDto.Run.ActiveReward.Source);
        Assert.False(mixedEliteDto.Run.ActiveReward.RerollAvailable);
        // 1 人の旅でも、メンバーの写しに同じ物が入る。
        Assert.Equal("Elite", Assert.Single(mixedEliteDto.Run.PartyMembers).ActiveReward!.Source);
    }

    [Fact]
    public void Captures_latest_legacy_root_values_into_host_party_projection()
    {
        var cat = EmbeddedDataLoader.LoadCatalog();
        var original = FreshDefault(cat);
        var staleHost = Assert.Single(original.PartyMembers);
        var changed = original with
        {
            CurrentHp = original.CurrentHp - 7,
            Gold = original.Gold + 31,
        };
        Assert.NotEqual(changed.CurrentHp, staleHost.CurrentHp);
        Assert.NotEqual(changed.Gold, staleHost.Gold);
        var map = new DungeonMap(
            StartNodeId: changed.CurrentNodeId,
            BossNodeId: changed.CurrentNodeId + 100,
            Nodes: ImmutableArray.Create(new MapNode(
                Id: changed.CurrentNodeId,
                Row: 0,
                Column: 0,
                Kind: TileKind.Start,
                OutgoingNodeIds: ImmutableArray<int>.Empty)));

        var dto = RunSnapshotDtoMapper.From(changed, map, cat);

        var host = Assert.Single(dto.Run.PartyMembers);
        Assert.Equal(dto.Run.HostMemberId, host.MemberId);
        Assert.Equal(changed.CurrentHp, host.CurrentHp);
        Assert.Equal(changed.Gold, host.Gold);
        Assert.Equal(dto.Run.CurrentHp, host.CurrentHp);
        Assert.Equal(dto.Run.Gold, host.Gold);
    }
}
