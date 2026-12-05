using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// 休眠・封印による行動の制限（2026-12-05〜）。Server の表示（DTO）と Core の判定で同じものを使う。
/// </summary>
public static class SleepRules
{
    /// <summary>休眠中か（カード・戦技・奥義を使えず、予約中のアタックも行わない）。</summary>
    public static bool IsAsleep(CombatActor actor) => actor.GetStatus(BattleStatusIds.Sleep) > 0;

    /// <summary>戦技・奥義を使えないか（封印または休眠）。ポーションは止めない。</summary>
    public static bool CharacterSkillsRestricted(CombatActor actor) =>
        actor.GetStatus(BattleStatusIds.Seal) > 0 || IsAsleep(actor);
}
