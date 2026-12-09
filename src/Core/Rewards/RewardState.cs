using System.Collections.Immutable;
using RoguelikeCardGame.Core.Battle.Definitions;

namespace RoguelikeCardGame.Core.Rewards;

public enum CardRewardStatus { Pending, Claimed, Skipped }

/// <summary>
/// Identifies the acquisition pool that produced the displayed card choices.
/// Class is zero so saves created before this field existed remain compatible.
/// </summary>
public enum CardRewardPoolKind
{
    Class = 0,
    Universal,
}

public enum NonBattleRewardKind { Event, Treasure }

public abstract record RewardContext
{
    public sealed record FromEnemy(EnemyPool Pool) : RewardContext;
    public sealed record FromNonBattle(NonBattleRewardKind Kind) : RewardContext;
}

public sealed record RewardState(
    int Gold,
    bool GoldClaimed,
    string? PotionId,
    bool PotionClaimed,
    ImmutableArray<string> CardChoices,
    CardRewardStatus CardStatus,
    string? RelicId = null,
    bool RelicClaimed = true,
    bool IsBossReward = false,
    bool RerollUsed = false,
    CardRewardPoolKind CardPoolKind = CardRewardPoolKind.Class,  // Phase 10.6.B T7
    // サモンカード（倒した敵が落とした物。ほかの報酬とは別枠で、受け取らずに進んでもよい）。null は落ちなかった。
    string? SummonCardId = null,
    bool SummonCardClaimed = true);

public sealed record RewardRngState(
    int PotionChancePercent,
    int RareChanceBonusPercent);
