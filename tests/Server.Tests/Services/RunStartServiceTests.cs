using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Dtos;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Services;

public class RunStartServiceTests
{
    private static readonly DateTimeOffset FixedNow = new(2026, 4, 22, 0, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData("wa-forest-shrine", 20)]
    [InlineData("legacy", 21)]
    public async Task First_act_pattern_owns_all_four_queues_and_survives_reload(string id, int count)
    {
        var data = EmbeddedDataLoader.LoadCatalog();
        var service = new RunStartService(new FlakeyGenerator(0, StubMap()), MapGenerationConfigLoader.LoadAct1(),
            new InMemorySaveRepository(), seedSource: () => 58)
            { Pattern = FirstActPattern.Find(id)! };
        var (state, map) = await service.StartAsync("alice", CancellationToken.None);
        var saved = RunStateSerializer.Serialize(state);
        var loaded = RunStateSerializer.Deserialize(saved);
        Assert.Equal(id, loaded.FirstActPatternId);
        Assert.Equal(id, RunSnapshotDtoMapper.From(loaded, map, data).Run.FirstAct.Id);
        var ids = loaded.EncounterQueueWeak.Concat(loaded.EncounterQueueStrong)
            .Concat(loaded.EncounterQueueElite).Concat(loaded.EncounterQueueBoss).ToArray();
        Assert.Equal(count, ids.Distinct().Count());
        Assert.All(ids, key => Assert.Equal(id, data.Encounters[key].FirstActPool));
        if (id != "legacy") return;

        var old = System.Text.Json.Nodes.JsonNode.Parse(saved)!.AsObject();
        Assert.True(old.Remove("firstActPatternId"));
        var resumed = RunStateSerializer.Deserialize(old.ToJsonString());
        Assert.Equal("legacy", resumed.FirstActPatternId);
        Assert.Equal(state.EncounterQueueWeak.ToArray(), resumed.EncounterQueueWeak.ToArray());
        Assert.Equal(state.EncounterQueueStrong.ToArray(), resumed.EncounterQueueStrong.ToArray());
        Assert.Equal(state.EncounterQueueElite.ToArray(), resumed.EncounterQueueElite.ToArray());
        Assert.Equal(state.EncounterQueueBoss.ToArray(), resumed.EncounterQueueBoss.ToArray());
    }

    [Fact]
    public async Task StartAsync_RetriesSeedOnMapGenerationException()
    {
        var config = MapGenerationConfigLoader.LoadAct1();
        // 最初の 3 回は強制失敗、4 回目はスタブマップを返すジェネレータ。実ジェネレータの
        // seed 運によるテスト揺らぎを避けるため、スタブマップで retry ロジックだけを検証する。
        var gen = new FlakeyGenerator(failFirst: 3, success: StubMap());
        var saves = new InMemorySaveRepository();
        int callCount = 0;
        var service = new RunStartService(gen, config, saves,
            now: () => FixedNow,
            seedSource: () => { callCount++; return 1000 + callCount; });

        var (state, map) = await service.StartAsync("alice", CancellationToken.None);

        Assert.Equal(4, gen.Calls);
        Assert.Equal("wa-forest-shrine", state.FirstActPatternId);
        Assert.Equal(StubMap(), map);
        Assert.Equal(1004UL, state.RngSeed);
        Assert.NotNull(await saves.TryLoadAsync("alice", CancellationToken.None));
    }

    private static DungeonMap StubMap()
    {
        var nodes = System.Collections.Immutable.ImmutableArray.Create(
            new MapNode(0, 0, 0, TileKind.Start,
                System.Collections.Immutable.ImmutableArray.Create(1)),
            new MapNode(1, 1, 0, TileKind.Boss,
                System.Collections.Immutable.ImmutableArray<int>.Empty));
        return new DungeonMap(nodes, 0, 1);
    }

    [Fact]
    public async Task StartAsync_GivesUpAfterMaxAttempts()
    {
        var config = MapGenerationConfigLoader.LoadAct1();
        var gen = new AlwaysFailingGenerator();
        var saves = new InMemorySaveRepository();
        var service = new RunStartService(gen, config, saves,
            now: () => FixedNow,
            seedSource: () => 42);

        await Assert.ThrowsAsync<MapGenerationException>(() =>
            service.StartAsync("bob", CancellationToken.None));
        Assert.Equal(10, gen.Calls);
        Assert.Null(await saves.TryLoadAsync("bob", CancellationToken.None));
    }

    [Fact]
    public async Task StartAsync_SelectedCharacter_InitializesRootAndHostFromThatDefinition()
    {
        var embedded = EmbeddedDataLoader.LoadCatalog();
        var selected = embedded.Characters["default"] with
        {
            Id = "selected-character",
            MaxHp = 123,
            StartingGold = 456,
        };
        var characters = new Dictionary<string, CharacterDefinition>(embedded.Characters)
        {
            [selected.Id] = selected,
        };
        var catalog = embedded with { Characters = characters };
        var gen = new FlakeyGenerator(failFirst: 0, success: StubMap());
        var saves = new InMemorySaveRepository();
        var service = new RunStartService(
            gen,
            MapGenerationConfigLoader.LoadAct1(),
            saves,
            now: () => FixedNow,
            seedSource: () => 77,
            catalogSource: () => catalog);

        var (state, _) = await service.StartAsync(
            "selected-account",
            selected.Id,
            CancellationToken.None);

        Assert.Equal(selected.Id, state.CharacterId);
        Assert.Equal(selected.MaxHp, state.CurrentHp);
        Assert.Equal(selected.MaxHp, state.MaxHp);
        Assert.Equal(selected.StartingGold, state.Gold);
        var host = Assert.Single(state.PartyMembers);
        Assert.Equal(state.HostMemberId, host.MemberId);
        Assert.Equal(selected.Id, host.CharacterId);
        Assert.Equal(selected.MaxHp, host.CurrentHp);
        Assert.Equal(selected.StartingGold, host.Gold);
        Assert.Equal(selected.Deck, host.Deck.Select(card => card.Id).ToArray());
        Assert.Equal(1, saves.SaveCalls);
    }

    [Fact]
    public async Task StartAsync_UnknownCharacter_DoesNotConsumeSeedGenerateMapOrSave()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        var gen = new FlakeyGenerator(failFirst: 0, success: StubMap());
        var saves = new InMemorySaveRepository();
        var seedCalls = 0;
        var mapConfigCalls = 0;
        var service = new RunStartService(
            gen,
            MapGenerationConfigLoader.LoadAct1(),
            saves,
            seedSource: () =>
            {
                seedCalls++;
                return 77;
            },
            catalogSource: () => catalog,
            mapConfigSource: () =>
            {
                mapConfigCalls++;
                return MapGenerationConfigLoader.LoadAct1();
            });

        await Assert.ThrowsAsync<ArgumentException>(() => service.StartAsync(
            "unknown-account",
            "missing-character",
            CancellationToken.None));

        Assert.Equal(0, seedCalls);
        Assert.Equal(0, mapConfigCalls);
        Assert.Equal(0, gen.Calls);
        Assert.Equal(0, saves.SaveCalls);
        Assert.Null(await saves.TryLoadAsync("unknown-account", CancellationToken.None));
    }

    private sealed class FlakeyGenerator : IDungeonMapGenerator
    {
        private readonly int _failFirst;
        private readonly DungeonMap _success;
        public int Calls { get; private set; }

        public FlakeyGenerator(int failFirst, DungeonMap success)
        {
            _failFirst = failFirst;
            _success = success;
        }

        public DungeonMap Generate(IRng rng, MapGenerationConfig config)
        {
            Calls++;
            if (Calls <= _failFirst)
                throw new MapGenerationException(config.MaxRegenerationAttempts, "test-forced");
            return _success;
        }
    }

    [Fact]
    public void RehydrateMap_ReusesTheGeneratedMapForTheSameSeedActAndConfig()
    {
        var config = MapGenerationConfigLoader.LoadAct1();
        var gen = new CountingGenerator(new DungeonMapGenerator());
        var service = new RunStartService(gen, config, new InMemorySaveRepository());

        var first = service.RehydrateMap(49135286UL, 1);
        var again = service.RehydrateMap(49135286UL, 1);

        Assert.Equal(1, gen.Calls);
        Assert.Same(first, again);
        // 作り直したものと同じマップ（使い回しても中身は変わらない）。
        Assert.Equal(new DungeonMapGenerator().Generate(
            new SystemRng(unchecked((int)(uint)ActMapSeed.Derive(49135286UL, 1))), config), first);

        // 幕や seed が違えば別に作る。
        service.RehydrateMap(49135286UL, 2);
        service.RehydrateMap(12345UL, 1);
        Assert.Equal(3, gen.Calls);
    }

    [Fact]
    public void RehydrateMap_RegeneratesWhenTheMapConfigIsReplaced()
    {
        var config = MapGenerationConfigLoader.LoadAct1();
        var gen = new CountingGenerator(new DungeonMapGenerator());
        var current = config;
        var service = new RunStartService(gen, config, new InMemorySaveRepository(),
            mapConfigSource: () => current);

        service.RehydrateMap(777UL, 1);
        current = config with { };
        service.RehydrateMap(777UL, 1);

        Assert.Equal(2, gen.Calls);
    }

    [Fact]
    public async Task StartAsync_RemembersTheFirstActMapSoTheNextRehydrateDoesNotRegenerate()
    {
        var config = MapGenerationConfigLoader.LoadAct1();
        var gen = new CountingGenerator(new FlakeyGenerator(failFirst: 0, success: StubMap()));
        var service = new RunStartService(gen, config, new InMemorySaveRepository(),
            now: () => FixedNow,
            seedSource: () => 4242);

        var (state, map) = await service.StartAsync("carol", CancellationToken.None);
        var rehydrated = service.RehydrateMap(state.RngSeed, 1);

        Assert.Equal(1, gen.Calls);
        Assert.Same(map, rehydrated);
    }

    private sealed class CountingGenerator : IDungeonMapGenerator
    {
        private readonly IDungeonMapGenerator _inner;
        public int Calls { get; private set; }
        public CountingGenerator(IDungeonMapGenerator inner) => _inner = inner;

        public DungeonMap Generate(IRng rng, MapGenerationConfig config)
        {
            Calls++;
            return _inner.Generate(rng, config);
        }
    }

    private sealed class AlwaysFailingGenerator : IDungeonMapGenerator
    {
        public int Calls { get; private set; }

        public DungeonMap Generate(IRng rng, MapGenerationConfig config)
        {
            Calls++;
            throw new MapGenerationException(config.MaxRegenerationAttempts, "test-forced");
        }
    }

    private sealed class InMemorySaveRepository : ISaveRepository
    {
        private readonly Dictionary<string, RunState> _store = new();
        public int SaveCalls { get; private set; }

        public Task SaveAsync(string accountId, RunState state, CancellationToken ct)
        {
            SaveCalls++;
            _store[accountId] = state;
            return Task.CompletedTask;
        }

        public Task<RunState?> TryLoadAsync(string accountId, CancellationToken ct)
            => Task.FromResult(_store.TryGetValue(accountId, out var s) ? s : null);

        public Task DeleteAsync(string accountId, CancellationToken ct)
        {
            _store.Remove(accountId);
            return Task.CompletedTask;
        }
    }
}
