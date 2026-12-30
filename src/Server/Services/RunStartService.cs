using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using ActMapSeedHelper = RoguelikeCardGame.Core.Run.ActMapSeed;

namespace RoguelikeCardGame.Server.Services;

/// <summary>新規ソロランを構築し永続化するサービス。seed → map → unknown 解決 → RunState → save。</summary>
public sealed class RunStartService
{
    private readonly IDungeonMapGenerator _generator;
    private readonly Func<MapGenerationConfig> _mapConfigSource;
    private readonly Func<DataCatalog> _catalogSource;
    private readonly ISaveRepository _saves;
    private readonly Func<DateTimeOffset> _now;
    private readonly Func<int> _seedSource;
    public Action<RunState, DataCatalog>? PinVersion { get; init; }
    public FirstActPattern Pattern { get; init; } = FirstActPattern.Default;

    public RunStartService(
        IDungeonMapGenerator generator,
        MapGenerationConfig mapConfig,
        ISaveRepository saves,
        Func<DateTimeOffset>? now = null,
        Func<int>? seedSource = null,
        Func<DataCatalog>? catalogSource = null,
        Func<MapGenerationConfig>? mapConfigSource = null)
    {
        _generator = generator;
        _mapConfigSource = mapConfigSource ?? (() => mapConfig);
        _catalogSource = catalogSource ?? EmbeddedDataLoader.LoadCatalog;
        _saves = saves;
        _now = now ?? (() => DateTimeOffset.UtcNow);
        _seedSource = seedSource ?? (() => System.Random.Shared.Next());
    }

    /// <summary>seed を最大 <see cref="MaxSeedAttempts"/> 回振り直して <see cref="MapGenerationException"/> を吸収する。
    /// DungeonMapGenerator は与えられた RNG で <see cref="MapGenerationConfig.MaxRegenerationAttempts"/> 回内部試行するが、
    /// 制約が厳しい seed ではその範囲で成功できないことがあるため、外側でも seed 自体を振り直す。</summary>
    private const int MaxSeedAttempts = 10;

    public Task<(RunState state, DungeonMap map)> StartAsync(
        string accountId,
        CancellationToken ct) => StartAsync(accountId, "default", ct);

    public Task<(RunState state, DungeonMap map)> StartAsync(
        string accountId,
        string characterId,
        CancellationToken ct) => StartAsync(accountId, characterId, startingDeck: null, ct);

    /// <summary>
    /// startingDeck を渡すと、キャラクターの初期デッキの代わりにそのカードで始める
    /// （カードのテストプレイ用。<see cref="PlaytestRun"/>）。
    /// </summary>
    public Task<(RunState state, DungeonMap map)> StartAsync(
        string accountId,
        string characterId,
        IReadOnlyList<string>? startingDeck,
        CancellationToken ct) => StartAsync(accountId, new[] { characterId }, startingDeck, ct);

    /// <summary>
    /// 1〜4 キャラでランを始める（先頭がホスト）。1 つのアカウントで全員を動かすので、全員「その場にいる」（Human）で作る。
    /// startingDeck はホストのデッキだけを差し替える。
    /// </summary>
    public async Task<(RunState state, DungeonMap map)> StartAsync(
        string accountId,
        IReadOnlyList<string> characterIds,
        IReadOnlyList<string>? startingDeck,
        CancellationToken ct)
    {
        var (state, map) = Prepare(characterIds, startingDeck);
        await _saves.SaveAsync(accountId, state, ct);
        return (state, map);
    }

    internal (RunState State, DungeonMap Map) Prepare(IReadOnlyList<string> characterIds,
        IReadOnlyList<string>? startingDeck = null)
    {
        ArgumentNullException.ThrowIfNull(characterIds);
        if (characterIds.Count is < 1 or > 4)
            throw new ArgumentException("Between 1 and 4 characters are required.", nameof(characterIds));

        // Validate before consuming a seed, generating a map, or touching the save.
        var catalog = _catalogSource();
        foreach (string characterId in characterIds)
        {
            if (string.IsNullOrWhiteSpace(characterId))
                throw new ArgumentException("Character ID must not be empty.", nameof(characterIds));
            if (!catalog.TryGetCharacter(characterId, out _))
                throw new ArgumentException(
                    $"Character '{characterId}' was not found.", nameof(characterIds));
        }

        var mapConfig = _mapConfigSource();
        int seed = 0;
        DungeonMap? map = null;
        MapGenerationException? last = null;
        for (int attempt = 0; attempt < MaxSeedAttempts; attempt++)
        {
            seed = _seedSource();
            var act1Seed = unchecked((int)(uint)ActMapSeedHelper.Derive((ulong)(uint)seed, 1));
            try
            {
                map = _generator.Generate(new SystemRng(act1Seed), mapConfig);
                // 開始直後の状態取得・移動で作り直さないよう、第 1 幕のマップを記憶しておく。
                Remember(MapCacheFor(mapConfig), act1Seed, map);
                break;
            }
            catch (MapGenerationException ex)
            {
                last = ex;
            }
        }
        if (map is null) throw last!;
        // Phase 10.6.B T8: lazy resolve に切替。ここでは pre-resolve しない。
        // NodeEffectResolver.Resolve が Unknown マスに踏み込んだ時点で解決し cache に追記する。
        var resolutions = ImmutableDictionary<int, TileKind>.Empty;
        // Encounter 用に seed+2..+5 を割り当てる (seed+1 は以前 UnknownResolver で使用していたが不要になった)。
        ImmutableArray<string> Queue(EncounterGroup tier, int offset) =>
            EncounterQueue.Initialize(new EncounterPool(1, tier), catalog, new SystemRng(unchecked(seed + offset)), Pattern);

        var state = RunState.NewPartyRun(
            catalog,
            characterIds.ToArray(),
            rngSeed: unchecked((ulong)(uint)seed),
            startNodeId: map.StartNodeId,
            unknownResolutions: resolutions,
            encounterQueueEarly: Queue(EncounterGroup.Early, 2),
            encounterQueueLate: Queue(EncounterGroup.Late, 3),
            encounterQueueElite: Queue(EncounterGroup.Elite, 4),
            encounterQueueBoss: Queue(EncounterGroup.Boss, 5),
            nowUtc: _now());
        // NewPartyRun はホスト以外を「不在」で作る。1 つのアカウントで全員を動かすので、全員その場にいる扱いにする。
        state = state with
        {
            FirstActPatternId = Pattern.Id,
            PartyMembers = ImmutableArray.CreateRange(state.PartyMembers.Select(member =>
                member with { ControlMode = RunMemberControlMode.Human })),
        };
        if (startingDeck is not null)
        {
            var missing = startingDeck.FirstOrDefault(id => !catalog.TryGetCard(id, out _));
            if (missing is not null)
                throw new ArgumentException($"Card '{missing}' was not found.", nameof(startingDeck));
            var deck = ImmutableArray.CreateRange(startingDeck.Select(id => new RoguelikeCardGame.Core.Cards.CardInstance(id, false)));
            var seen = ImmutableArray.CreateRange(startingDeck.Distinct());
            state = state with
            {
                Deck = deck,
                SeenCardBaseIds = seen,
                PartyMembers = ImmutableArray.CreateRange(state.PartyMembers.Select((member, index) =>
                    index == 0 ? member with { Deck = deck, SeenCardBaseIds = seen } : member)),
            };
        }

        // Phase 7: 層開始レリック選択はスタートマスを踏んだ時のイベントとして発動する。
        // ここでは生成せず、ActStartController.Enter が生成を担当する。
        PinVersion?.Invoke(state, catalog);
        return (state, map);
    }

    /// <summary>
    /// 保存済み seed から map の構造のみを再生成して返す（move / current 用）。
    /// Unknown の解決結果は含まれない — それは <see cref="RunState.UnknownResolutions"/> に永続化されている。
    /// </summary>
    /// <param name="rngSeed">ランの生の RNG seed（RunState.RngSeed）。</param>
    /// <param name="act">act 番号（1 始まり）。ActMapSeed.Derive で per-act seed に変換する。</param>
    public DungeonMap RehydrateMap(ulong rngSeed, int act = 1)
    {
        var derived = ActMapSeedHelper.Derive(rngSeed, act);
        int seed = unchecked((int)(uint)derived);
        var config = _mapConfigSource();
        var cache = MapCacheFor(config);
        if (cache.TryGetValue(seed, out var cached)) return cached;
        var map = _generator.Generate(new SystemRng(seed), config);
        Remember(cache, seed, map);
        return map;
    }

    // ===== 生成済みマップの使い回し（2026-12-05〜） =====
    // マップは「幕ごとの seed」と生成設定だけで決まる（同じなら毎回同じマップ）。生成は seed によって
    // 1 回数百 ms かかることがあり、移動・状態取得・報酬などの要求のたびに作り直すと待ちが目立つので、
    // 一度作ったマップを記憶して返す。DungeonMap は不変なので共有してよい。
    // 生成設定が差し替わったら（開発用の再読み込みなど）、記憶を捨てて新しい設定で作り直す。

    /// <summary>記憶しておくマップの上限。超えたら全部捨てて作り直す（1 マップは数 KB）。</summary>
    private const int MapCacheCapacity = 256;
    private readonly object _mapCacheLock = new();
    private MapGenerationConfig? _mapCacheConfig;
    private System.Collections.Concurrent.ConcurrentDictionary<int, DungeonMap> _mapCache = new();

    private System.Collections.Concurrent.ConcurrentDictionary<int, DungeonMap> MapCacheFor(MapGenerationConfig config)
    {
        lock (_mapCacheLock)
        {
            if (!ReferenceEquals(_mapCacheConfig, config))
            {
                _mapCacheConfig = config;
                _mapCache = new();
            }
            return _mapCache;
        }
    }

    private static void Remember(
        System.Collections.Concurrent.ConcurrentDictionary<int, DungeonMap> cache, int seed, DungeonMap map)
    {
        if (cache.Count >= MapCacheCapacity) cache.Clear();
        cache[seed] = map;
    }

    /// <summary>ボス報酬の後と開発用スキップで同じ地図・遭遇列を使う。開始レリックは入場時に選ぶ。</summary>
    public (RunState State, DungeonMap Map) AdvanceAct(RunState state, DataCatalog catalog)
    {
        int nextAct = state.CurrentAct + 1;
        var oldMap = RehydrateMap(state.RngSeed, state.CurrentAct);
        var newMap = RehydrateMap(state.RngSeed, nextAct);
        var resolutions = ResolveUnknownsForAct(newMap, state.RngSeed, nextAct);
        var rng = new SystemRng(RunRngSeed.Derive(
            state.RngSeed, nextAct, newMap.StartNodeId, RunRngPurpose.ActTransition));
        return (ActTransition.AdvanceAct(state, oldMap, newMap, catalog, rng, resolutions), newMap);
    }

    /// <summary>
    /// アクト遷移時に新マップの Unknown ノードを解決する。
    /// Phase 10.6.B T8: lazy resolve に切替、ここでは pre-resolve しない。
    /// 戻り値の Empty を RunState.UnknownResolutions に設定し、ノード入場時に lazy 解決する。
    /// </summary>
    public ImmutableDictionary<int, TileKind> ResolveUnknownsForAct(
        DungeonMap map, ulong rngSeed, int act)
    {
        // Phase 10.6.B T8: lazy resolve に切替。Empty を返すことで NodeEffectResolver が
        // Unknown マス踏み込み時に PassiveModifiers 適用後に解決する。
        return ImmutableDictionary<int, TileKind>.Empty;
    }
}
