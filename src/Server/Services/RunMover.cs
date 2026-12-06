using System;
using System.Collections.Immutable;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.History;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Services;

/// <summary>
/// 次のマスへ進む処理（行き先のマスの中身を決めて起こす所まで）。
/// 移動の API と、ルームの見張り（席を外した人が CPU に替わって、残った人の票がそろった時）が同じ処理を使う。
/// </summary>
public static class RunMover
{
    /// <exception cref="ArgumentException">進めないマス。</exception>
    /// <exception cref="InvalidOperationException">今は進めない（選び残しがある等）。</exception>
    public static (RunState Advanced, DungeonMap Map) Advance(
        RunState state, int targetNodeId, long elapsedSeconds, RunStartService runStart, DataCatalog data)
    {
        var map = runStart.RehydrateMap(state.RngSeed, state.CurrentAct);
        RunState advanced;
        // 不在で CPU が代わっているメンバーの「必ず選ぶ物」は、進む時にランダムで選ぶ（1 人のランでは何も引かない）。
        var absentRng = new SystemRng(RunRngSeed.Derive(
            state.RngSeed, state.CurrentAct, state.CurrentNodeId, RunRngPurpose.AbsentMemberChoice));
        advanced = RunActions.SelectNextNode(state, map, targetNodeId, data, absentRng);

        var node = map.GetNode(targetNodeId);
        TileKind actualKind;
        if (advanced.UnknownResolutions.TryGetValue(node.Id, out var cachedKind))
        {
            actualKind = cachedKind;
        }
        else if (node.Kind == TileKind.Unknown)
        {
            // Resolve the tile kind on its own stream. Random draws made by the
            // concrete tile can therefore change without changing the tile kind.
            // イベントで種類が指定されていればそれになる（UnknownTileRolls）。
            actualKind = UnknownTileRolls.Resolve(advanced, node.Id, data);
            advanced = advanced with
            {
                UnknownResolutions = advanced.UnknownResolutions.SetItem(node.Id, actualKind),
            };
        }
        else
        {
            actualKind = node.Kind;
        }

        var effectRng = new SystemRng(RunRngSeed.Derive(
            advanced.RngSeed, advanced.CurrentAct, node.Id, RunRngPurpose.NodeContent));
        advanced = NodeEffectResolver.Resolve(advanced, actualKind, node.Row, data, effectRng);

        advanced = advanced with
        {
            PlaySeconds = advanced.PlaySeconds + elapsedSeconds,
            SavedAtUtc = DateTimeOffset.UtcNow,
        };
        return (advanced, map);
    }
}
