using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Run;

public class RunStateFactoryTests
{
    private static readonly DateTimeOffset FixedNow = new(2026, 4, 20, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public void NewSoloRun_InitialValues()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        var state = RunState.NewSoloRun(
            catalog,
            rngSeed: 42UL,
            startNodeId: 0,
            unknownResolutions: ImmutableDictionary<int, TileKind>.Empty,
            encounterQueueWeak: ImmutableArray<string>.Empty,
            encounterQueueStrong: ImmutableArray<string>.Empty,
            encounterQueueElite: ImmutableArray<string>.Empty,
            encounterQueueBoss: ImmutableArray<string>.Empty,
            nowUtc: FixedNow);

        Assert.Equal(RunState.CurrentSchemaVersion, state.SchemaVersion);
        Assert.Equal(1, state.CurrentAct);
        Assert.Equal(0, state.CurrentNodeId);
        Assert.Empty(state.VisitedNodeIds);
        Assert.Empty(state.UnknownResolutions);
        Assert.Equal("default", state.CharacterId);
        // セラの最大HP は 2026-12-02 に 80 → 70。
        Assert.Equal(70, state.CurrentHp);
        Assert.Equal(70, state.MaxHp);
        Assert.Equal(99, state.Gold);
        Assert.Equal(10, state.Deck.Length);
        Assert.Equal(2, state.Deck.Count(ci => ci.Id == "universal_basic_attack"));
        Assert.Equal(2, state.Deck.Count(ci => ci.Id == "universal_basic_defense"));
        // 2026-11-29: セラの初期デッキ（0→1→2→3 コストの攻撃列と、防御の基本とは別の防御 1 枚）。
        Assert.Equal(1, state.Deck.Count(ci => ci.Id == "striker_basic_quickdraw"));
        Assert.Equal(1, state.Deck.Count(ci => ci.Id == "striker_basic_parry"));
        Assert.Equal(1, state.Deck.Count(ci => ci.Id == "striker_basic_step"));
        Assert.Equal(2, state.Deck.Count(ci => ci.Id == "striker_basic_kesa_slash"));
        Assert.Equal(1, state.Deck.Count(ci => ci.Id == "striker_basic_finishing_slash"));
        Assert.Equal(3, state.PotionSlotCount);
        Assert.Equal(3, state.Potions.Length);
        Assert.All(state.Potions, p => Assert.Equal("", p));
        Assert.Null(state.ActiveBattle);
        Assert.Null(state.ActiveReward);
        Assert.Empty(state.Relics);
        Assert.Equal(0L, state.PlaySeconds);
        Assert.Equal(42UL, state.RngSeed);
        Assert.Equal(FixedNow, state.SavedAtUtc);
        Assert.Equal(RunProgress.InProgress, state.Progress);
    }

    [Fact]
    public void NewSoloRun_ThrowsWhenStarterCardMissingFromCatalog()
    {
        var emptyCatalog = DataCatalog.LoadFromStrings(
            cards: Array.Empty<string>(),
            relics: Array.Empty<string>(),
            potions: Array.Empty<string>(),
            enemies: Array.Empty<string>(),
            encounters: Array.Empty<string>(),
            rewardTables: Array.Empty<string>(),
            characters: Array.Empty<string>());

        var ex = Assert.Throws<InvalidOperationException>(
            () => RunState.NewSoloRun(
                emptyCatalog,
                rngSeed: 0UL,
                startNodeId: 0,
                unknownResolutions: ImmutableDictionary<int, TileKind>.Empty,
                encounterQueueWeak: ImmutableArray<string>.Empty,
                encounterQueueStrong: ImmutableArray<string>.Empty,
                encounterQueueElite: ImmutableArray<string>.Empty,
                encounterQueueBoss: ImmutableArray<string>.Empty,
                nowUtc: FixedNow));
        Assert.Contains("default", ex.Message);
    }
}
