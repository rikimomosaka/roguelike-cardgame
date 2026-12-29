using System.Collections.Immutable;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Rewards;

namespace RoguelikeCardGame.Core.Run;

public static class BossRewardFlow
{
    /// <summary>
    /// ボス報酬を生成して <see cref="RunState.ActiveReward"/> に設定し、
    /// <c>OnRewardGenerated</c> トリガーを発火した RunState を返す。
    /// 最終アクトの場合は ActiveReward を設定せずそのまま返す。
    /// </summary>
    public static RunState Resolve(
        RunState state, DataCatalog catalog, IRng rng,
        System.Collections.Generic.IReadOnlyList<string>? defeatedEnemyIds = null) =>
        // パーティでは、各自にボス報酬を 1 つずつ作る（1 人のランは今までどおり 1 回）。
        PartyNodeFlow.ForEachMember(state, member =>
        {
            var (reward, newRng) = GenerateBossReward(member, catalog, rng);
            if (reward is null) return member;
            // ボスもサモンカードを落とす（確率は低い）。メンバーごとに抽選する。
            reward = PartyNodeFlow.WithSummonDrop(reward, member, catalog, rng, defeatedEnemyIds);
            return RewardActions.AssignReward(member, reward, newRng, catalog);
        });

    public static (RewardState? reward, RewardRngState newRng) GenerateBossReward(
        RunState state, DataCatalog catalog, IRng rng)
    {
        if (state.CurrentAct >= RunConstants.MaxAct)
            return (null, state.RewardRngState);

        var tableId = $"act{state.CurrentAct}";
        if (!catalog.RewardTables.TryGetValue(tableId, out var table))
            table = catalog.RewardTables["act1"];

        var (reward, newRng) = RewardGenerator.Generate(
            new RewardContext.FromEnemy(new EncounterPool(state.CurrentAct, EncounterGroup.Boss)),
            state.RewardRngState,
            ImmutableArray.Create("strike", "defend"),
            table, catalog, rng, state);
        return (reward with { IsBossReward = true }, newRng);
    }
}
