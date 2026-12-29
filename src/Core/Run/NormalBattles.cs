using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Rewards;

namespace RoguelikeCardGame.Core.Run;

/// <summary>通常戦マスの入口。イベントや強制戦闘はここを通らない。</summary>
internal static class NormalBattles
{
    public static RunState Start(RunState run, DataCatalog data, IRng rng)
    {
        if (run.LastNormalNodeId == run.CurrentNodeId)
        {
            if (run.ActiveBattle != null || run.ActiveReward != null) return run;
            if (run.LastNormalEncounterId is { } previous)
                return BattlePlaceholder.StartEncounter(run, previous, data);
        }

        var group = run.NormalBattleCount < RunConstants.EarlyNormalBattles
            ? EncounterGroup.Early : EncounterGroup.Late;
        var next = BattlePlaceholder.Start(ReconcileQueues(run, data), new(run.CurrentAct, group), data, rng);
        return next with
        {
            NormalBattleCount = run.NormalBattleCount + 1,
            LastNormalNodeId = run.CurrentNodeId,
            LastNormalEncounterId = next.ActiveBattle!.EncounterId
        };
    }

    // 旧抽選列では単体やペアの所属が異なる。元の順を保ち、移籍分だけ新しい列の末尾へ。
    private static RunState ReconcileQueues(RunState run, DataCatalog data)
    {
        bool Early(string id) => data.Encounters.TryGetValue(id, out var e) && e.Pool.Tier == EncounterGroup.Early;
        bool Late(string id) => data.Encounters.TryGetValue(id, out var e) && e.Pool.Tier == EncounterGroup.Late;
        var early = run.EncounterQueueEarly;
        var late = run.EncounterQueueLate;
        if (!early.Any(Late) && !late.Any(Early)) return run;
        return run with
        {
            EncounterQueueEarly = [.. early.Where(Early), .. late.Where(Early)],
            EncounterQueueLate = [.. late.Where(Late), .. early.Where(Late)]
        };
    }

    // v12以前。地図と訪問済みの「？」だけを照合する。イベント戦も含む戦闘ログの件数では数えない。
    public static RunState Restore(RunState run)
    {
        DungeonMap? map = null;
        if (!run.VisitedNodeIds.IsDefaultOrEmpty)
        {
            var seed = unchecked((int)ActMapSeed.Derive(run.RngSeed, run.CurrentAct));
            try { map = new DungeonMapGenerator().Generate(new SystemRng(seed), MapGenerationConfigLoader.LoadAct1()); }
            catch (MapGenerationException) { /* 再生成できなければ確定した「？」だけで復元する。 */ }
        }
        bool Normal(int id)
        {
            if (run.UnknownResolutions.TryGetValue(id, out var kind)) return kind == TileKind.Enemy;
            return map != null && id >= 0 && id < map.Nodes.Length && map.GetNode(id).Kind == TileKind.Enemy;
        }
        var visits = run.VisitedNodeIds.IsDefault ? [] : run.VisitedNodeIds.Where(Normal).Distinct().ToArray();
        var active = run.ActiveBattle;
        var encounter = active?.EncounterId ?? run.BattleLog.LastOrDefault(b =>
            b.Act == run.CurrentAct && b.NodeId == run.CurrentNodeId)?.EncounterId;
        // 移籍前の戦闘・報酬は、保存されていた列の所属を優先する。
        EncounterGroup? group = encounter == null ? null
            : run.EncounterQueueEarly.Contains(encounter) ? EncounterGroup.Early
            : run.EncounterQueueLate.Contains(encounter) ? EncounterGroup.Late
            : run.EncounterQueueElite.Contains(encounter) ? EncounterGroup.Elite
            : run.EncounterQueueBoss.Contains(encounter) ? EncounterGroup.Boss : null;
        RewardState? RestoreReward(RewardState? reward) =>
            reward is { BattleGroup: null, Source: RewardSource.Battle } ? reward with { BattleGroup = group } : reward;
        return run with
        {
            NormalBattleCount = visits.Length,
            LastNormalNodeId = visits.Length == 0 ? null : visits[^1],
            LastNormalEncounterId = visits.Contains(run.CurrentNodeId) ? encounter : null,
            ActiveBattle = active == null ? null : active with { Group = active.Group ?? group },
            ActiveReward = RestoreReward(run.ActiveReward),
            PartyMembers = [.. run.PartyMembers.Select(m => m with { ActiveReward = RestoreReward(m.ActiveReward) })]
        };
    }
}
