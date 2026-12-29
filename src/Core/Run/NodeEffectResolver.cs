using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Rewards;

namespace RoguelikeCardGame.Core.Run;

/// <summary>TileKind に応じて RunState を遷移させるルータ。各マス種別のロジックは個別モジュールに委譲する。</summary>
public static class NodeEffectResolver
{
    public static RunState Resolve(
        RunState state, TileKind kind, int currentRow, DataCatalog data, IRng rng)
    {
        if (PartyNodeFlow.IsParty(state))
            return ResolveParty(state, kind, currentRow, data, rng);

        // 前のマスの未完了状態をクリア（次のマスに入った時点で閉じる）
        state = state with
        {
            ActiveMerchant = null,
            ActiveEvent = null,
            ActiveRestPending = false,
            ActiveRestCompleted = false,
            ActiveActStartRelicChoice = null,
        };

        var next = kind == TileKind.Unknown
            ? ResolveUnknownAndDispatch(state, currentRow, data, rng)
            : ResolveConcreteKind(state, kind, currentRow, data, rng);

        // Unknown is dispatched directly to its concrete kind, so this fires once per
        // public Resolve call rather than once for Unknown and again for the result.
        return NonBattleRelicEffects.ApplyOnMapTileResolved(next, data);
    }

    /// <summary>
    /// パーティ（2 人以上）のマスの処理。「？」の中身と戦闘は全員で 1 つ、
    /// 商人・宝箱・休憩・層の最初のレリックは各自に 1 つずつ、イベントは同じ物を各自が選ぶ。
    /// 乱数はスロット順（ホストが最初）に引く。
    /// </summary>
    private static RunState ResolveParty(
        RunState state, TileKind kind, int currentRow, DataCatalog data, IRng rng)
    {
        state = PartyNodeFlow.ForEachMember(state, member => member with
        {
            ActiveMerchant = null,
            ActiveEvent = null,
            ActiveRestPending = false,
            ActiveRestCompleted = false,
            ActiveActStartRelicChoice = null,
        });

        if (kind == TileKind.Unknown)
            (state, kind) = ResolveUnknownKind(state, data, rng);

        var concrete = kind;
        var next = concrete switch
        {
            TileKind.Enemy or TileKind.Elite or TileKind.Boss =>
                ResolveConcreteKind(state, concrete, currentRow, data, rng),
            TileKind.Event => StartPartyEvent(state, data, rng),
            _ => PartyNodeFlow.ForEachMember(
                state, member => ResolveConcreteKind(member, concrete, currentRow, data, rng)),
        };

        return PartyNodeFlow.ForEachMember(
            next, member => NonBattleRelicEffects.ApplyOnMapTileResolved(member, data));
    }

    /// <summary>イベントは 1 回だけ選び（条件はホストで見る）、各自に同じイベントを出す。</summary>
    private static RunState StartPartyEvent(RunState state, DataCatalog data, IRng rng)
    {
        var pool = ImmutableArray.CreateRange(data.Events.Values);
        var def = EventPool.Pick(pool, state.CurrentAct, state, rng, data);
        var instance = EventInstance.Create(def, rng);
        return PartyNodeFlow.ForEachMember(
            state, member => member with { ActiveEvent = instance });
    }

    private static RunState ResolveConcreteKind(
        RunState state, TileKind kind, int currentRow, DataCatalog data, IRng rng)
    {
        string rewardTableId = $"act{state.CurrentAct}";
        if (!data.RewardTables.TryGetValue(rewardTableId, out var table))
            throw new InvalidOperationException(
                $"RewardTable \"{rewardTableId}\" is not configured for the current act");

        return kind switch
        {
            TileKind.Start => state with {
                ActiveActStartRelicChoice = ActStartActions.GenerateChoices(state, state.CurrentAct, data, rng),
            },
            TileKind.Enemy => BattlePlaceholder.Start(state,
                RouteEnemyPool(table, state.CurrentAct, currentRow), data, rng),
            TileKind.Elite => BattlePlaceholder.Start(state,
                new EncounterPool(state.CurrentAct, EncounterGroup.Elite), data, rng),
            TileKind.Boss => BattlePlaceholder.Start(state,
                new EncounterPool(state.CurrentAct, EncounterGroup.Boss), data, rng),
            TileKind.Rest => NonBattleRelicEffects.ApplyOnEnterRestSite(
                state with { ActiveRestPending = true }, data),
            TileKind.Merchant => StartMerchant(state, data, rng),
            TileKind.Treasure => StartTreasure(state, table, data, rng),
            TileKind.Event => StartEvent(state, data, rng),
            _ => throw new ArgumentOutOfRangeException(nameof(kind))
        };
    }

    /// <summary>
    /// Phase 10.6.B T8: Unknown タイルを lazy 解決してから種別に応じた処理を委譲する。
    /// cache hit なら既存の解決値を使い、未解決なら relic modifier を適用して抽選。
    /// 全 weight 0 の fallback は元 config の weights を使う (defensive)。
    /// </summary>
    private static RunState ResolveUnknownAndDispatch(
        RunState state, int currentRow, DataCatalog data, IRng rng)
    {
        var (resolvedState, resolvedKind) = ResolveUnknownKind(state, data, rng);
        // resolved kind で dispatch (resolved は Unknown 以外なので無限ループなし)
        return ResolveConcreteKind(resolvedState, resolvedKind, currentRow, data, rng);
    }

    /// <summary>「？」マスの中身を決める（決まっていればその値）。決めた結果は全員で共有する。</summary>
    private static (RunState State, TileKind Kind) ResolveUnknownKind(
        RunState state, DataCatalog data, IRng rng)
    {
        int nodeId = state.CurrentNodeId;

        // cache hit: 既に解決済みならその値
        if (state.UnknownResolutions.TryGetValue(nodeId, out var cached))
            return (state, cached);

        // 未解決 → modifier 適用後に lazy resolve
        // UnknownConfig が null の場合 (テスト用途等) は MapGenerationConfigLoader からロード
        var config = data.UnknownConfig ?? MapGenerationConfigLoader.LoadAct1().UnknownResolutionWeights;
        var weights = PassiveModifiers.ApplyUnknownWeightDeltas(config, state, data);

        // 全 weight 0 fallback: 元 config に戻す (defensive)
        if (weights.Values.Sum() <= 0)
            weights = config.Weights;

        var resolved = UnknownResolver.ResolveOne(weights, rng);

        // 解決結果を cache に追記
        var newState = state with {
            UnknownResolutions = state.UnknownResolutions.SetItem(nodeId, resolved)
        };

        return (newState, resolved);
    }

    private static EncounterPool RouteEnemyPool(RewardTable table, int act, int row)
    {
        var tier = row < table.EnemyPoolRouting.WeakRowsThreshold
            ? EncounterGroup.Early
            : EncounterGroup.Late;
        return new EncounterPool(act, tier);
    }

    private static RunState StartTreasure(RunState s, RewardTable table, DataCatalog data, IRng rng)
    {
        var owned = ImmutableArray.CreateRange(s.Relics);
        var (reward, newRng) = RewardGenerator.GenerateTreasure(s.RewardRngState, owned, table, data, rng);
        return RewardActions.AssignReward(s, reward, newRng, data);
    }

    private static RunState StartEvent(RunState s, DataCatalog data, IRng rng)
    {
        var pool = ImmutableArray.CreateRange(data.Events.Values);
        var def = EventPool.Pick(pool, s.CurrentAct, s, rng, data);
        var inst = EventInstance.Create(def, rng);
        return s with { ActiveEvent = inst };
    }

    private static RunState StartMerchant(RunState s, DataCatalog data, IRng rng)
    {
        if (data.MerchantPrices is null)
            throw new InvalidOperationException("DataCatalog.MerchantPrices is not configured");
        var inv = MerchantInventoryGenerator.Generate(data, data.MerchantPrices, s, rng);
        var next = s with { ActiveMerchant = inv };
        next = BestiaryTracker.NoteCardsSeen(next, inv.Cards.Select(o => o.Id));
        return NonBattleRelicEffects.ApplyOnEnterShop(next, data);
    }
}
