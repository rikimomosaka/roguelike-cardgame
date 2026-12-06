using System.Collections.Immutable;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Rewards;

namespace RoguelikeCardGame.Core.Run;

/// <summary>
/// The persistent, member-owned part of a run. Map progress, encounters and battle
/// resolution remain on <see cref="RunState"/> because they are shared by the party.
/// </summary>
public sealed record RunPartyMemberState(
    string MemberId,
    int SlotIndex,
    string CharacterId,
    RunMemberControlMode ControlMode,
    int CurrentHp,
    int MaxHp,
    int Gold,
    ImmutableArray<CardInstance> Deck,
    ImmutableArray<string> Potions,
    int PotionSlotCount,
    ImmutableArray<string> Relics,
    RewardRngState RewardRngState,
    RewardState? ActiveReward,
    MerchantInventory? ActiveMerchant,
    EventInstance? ActiveEvent,
    bool ActiveRestPending,
    bool ActiveRestCompleted,
    ActStartRelicChoice? ActiveActStartRelicChoice,
    ImmutableArray<string> SeenCardBaseIds,
    ImmutableArray<string> AcquiredRelicIds,
    ImmutableArray<string> AcquiredPotionIds,
    int DiscardUsesSoFar = 0)
{
    /// <summary>
    /// イベント等で得た、ラン中ずっと続く能力値の補正。選んだ本人にだけ付く
    /// （直下の <see cref="RunState.StatBonuses"/> はホストの写し）。
    /// </summary>
    public RunStatBonuses StatBonuses { get; init; } = RunStatBonuses.None;

    /// <summary>
    /// 次の戦闘（何回か）だけに持ち越す効果。得た本人の物（直下の <see cref="RunState.PendingBattleEffects"/> はホストの写し）。
    /// </summary>
    public ImmutableArray<PendingBattleEffect> PendingBattleEffects { get; init; } =
        ImmutableArray<PendingBattleEffect>.Empty;
}

/// <summary>
/// Preferred controller outside the shared resolution phase. This is deliberately
/// independent from account ownership; network authorization belongs to Server.
/// </summary>
public enum RunMemberControlMode
{
    Human,
    Cpu,
}
