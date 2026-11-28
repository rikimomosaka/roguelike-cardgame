using System.Linq;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Relics;

namespace RoguelikeCardGame.Core.Run;

/// <summary>「？」マスの中身を決める（入った時、またはイベントで見えるようにした時）。</summary>
public static class UnknownTileRolls
{
    /// <summary>
    /// マスの中身。決まっていればそれ、イベントで種類が指定されていればそれ、どちらでもなければ
    /// マス専用の乱数で抽選する（中身の抽選はマスごとに独立なので、いつ決めても結果は同じ）。
    /// </summary>
    public static TileKind Resolve(RunState s, int nodeId, DataCatalog data)
    {
        if (s.UnknownResolutions.TryGetValue(nodeId, out var cached)) return cached;
        if (s.UnknownRoomOverride is TileKind forced) return forced;
        var config = data.UnknownConfig
            ?? MapGenerationConfigLoader.LoadAct1().UnknownResolutionWeights;
        var weights = PassiveModifiers.ApplyUnknownWeightDeltas(config, s, data);
        if (weights.Values.Sum() <= 0)
            weights = config.Weights;
        var kindRng = new SystemRng(RunRngSeed.Derive(
            s.RngSeed, s.CurrentAct, nodeId, RunRngPurpose.UnknownKind));
        return UnknownResolver.ResolveOne(weights, kindRng);
    }

    /// <summary>この層の「？」マスの中身を全て決めて記録する（見えるようにする効果用）。</summary>
    public static RunState ResolveAll(RunState s, DungeonMap map, DataCatalog data)
    {
        var resolutions = s.UnknownResolutions;
        foreach (var node in map.Nodes.Where(n => n.Kind == TileKind.Unknown))
        {
            if (resolutions.ContainsKey(node.Id)) continue;
            resolutions = resolutions.SetItem(node.Id, Resolve(s, node.Id, data));
        }
        return s with { UnknownResolutions = resolutions };
    }
}
