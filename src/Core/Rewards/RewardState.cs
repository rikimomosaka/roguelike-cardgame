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
    /// <summary>クラスとユニバーサルの両方から引いた（イベントの pool: any）。リロールできないのは Universal と同じ。</summary>
    Mixed,
}

/// <summary>
/// 報酬の出所。戦闘は、カードの候補を引いた表（通常・強敵・ボス）で分ける。
/// 画面が、カードパックの表紙を選ぶのに使う（進行の判定には使わない。ボスの進行は <see cref="RewardState.IsBossReward"/>）。
/// Battle が 0 なので、この項目が無い頃のセーブは通常の戦闘として読む。
/// </summary>
public enum RewardSource
{
    Battle = 0,
    Elite,
    Boss,
    Event,
    Treasure,
}

public enum NonBattleRewardKind { Event, Treasure }

public abstract record RewardContext
{
    public sealed record FromEnemy(EncounterPool Pool) : RewardContext;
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
    bool SummonCardClaimed = true,
    RewardSource Source = RewardSource.Battle,
    EncounterGroup? BattleGroup = null);

public sealed record RewardRngState(
    int PotionChancePercent,
    int RareChanceBonusPercent);
