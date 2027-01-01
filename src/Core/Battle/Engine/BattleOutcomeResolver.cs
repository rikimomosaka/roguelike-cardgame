using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// Single authoritative checkpoint for battle completion.  Defeat is checked
/// before victory so a mutual knockout can never be reported as a win.
/// </summary>
internal static class BattleOutcomeResolver
{
    public static RoguelikeCardGame.Core.Battle.State.BattleOutcome Evaluate(
        BattleState state)
    {
        if (state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending)
            return state.Outcome;

        if (!IsRequiredPlayerAlive(state))
            return RoguelikeCardGame.Core.Battle.State.BattleOutcome.Defeat;
        if (!state.Enemies.Any(enemy => enemy.IsAlive))
            return RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory;
        return RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending;
    }

    public static (BattleState State, IReadOnlyList<BattleEvent> Events)
        ApplyIfTerminal(BattleState state, int orderStart = 0)
    {
        var outcome = Evaluate(state);
        if (outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
            || state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending)
            return (state, ImmutableArray<BattleEvent>.Empty);

        var participants = state.Participants.IsDefault
            ? ImmutableArray<BattleParticipantState>.Empty
            : state.Participants
                .Select(participant => participant with
                {
                    PendingCardPlay = null,
                    IsReady = true,
                })
                .ToImmutableArray();
        var terminal = state with
        {
            Phase = BattlePhase.Resolved,
            Outcome = outcome,
            ComboCount = 0,
            MaxComboThisTurn = 0,
            LastPlayedOrigCost = null,
            NextCardComboFreePass = false,
            WildUsedInCurrentCombo = false,
            UsedCharacterSkillIdsThisTurn = ImmutableHashSet<string>.Empty,
            CharacterSkillUsesThisTurn = ImmutableDictionary<string, int>.Empty,
            CardUseLockedThisTurn = false,
            CardUsesThisTurn = ImmutableDictionary<string, int>.Empty,
            PotionUsesThisTurn = ImmutableDictionary<string, int>.Empty,
            PendingCardPlay = null,
            Participants = participants,
        };
        terminal = BattleCardCostModifierLifecycle.Remove(
            terminal, CardCostModifierDuration.UntilTurnEnd);
        terminal = terminal with
        {
            Enemies = terminal.Enemies.Select(actor => actor with { Charge = 0 }).ToImmutableArray(),
            Allies = terminal.Allies.Select(actor => actor with
            {
                Charge = 0,
                Statuses = actor.Statuses
                    .Remove(BattleCardCostCalculator.HandCostReductionStatusId)
                    .Remove(BattleCardCostCalculator.HandCostIncreaseStatusId),
                StatusSources = actor.StatusSources
                    .Remove(BattleCardCostCalculator.HandCostReductionStatusId)
                    .Remove(BattleCardCostCalculator.HandCostIncreaseStatusId),
            }).ToImmutableArray(),
        };
        terminal = BattleParticipantTurnLifecycle.ApplyTerminalReset(terminal);

        return (
            terminal,
            ImmutableArray.Create(new BattleEvent(
                BattleEventKind.BattleEnd,
                Order: orderStart,
                Note: outcome.ToString())));
    }

    /// <summary>
    /// 敗北しない条件: 持ち主が人間の主人公（参加者の HumanOwned）が 1 人でも生きている。
    /// 不在のメンバーの主人公や召喚だけが残っても敗北（居る人がいない戦闘を続けない）。
    /// 自分のキャラを CPU に任せても、持ち主は人間のまま（全員 CPU に任せても敗北にならない）。
    /// 持ち主の記録が無い古い状態は、人間が操作している参加者、それも無ければ先頭の参加者で判定する。
    /// </summary>
    private static bool IsRequiredPlayerAlive(BattleState state)
    {
        if (!state.Participants.IsDefaultOrEmpty)
        {
            // 1人なら所有者・操作種別・先頭へのフォールバックのどれでも同じ参加者。
            if (state.Participants.Length == 1)
            {
                foreach (var actor in state.Allies)
                    if (actor.IsAlive && actor.InstanceId == state.Participants[0].ActorInstanceId)
                        return true;
                return false;
            }
            var humans = state.Participants
                .Where(p => p.HumanOwned)
                .Select(p => p.ActorInstanceId)
                .ToArray();
            if (humans.Length == 0)
                humans = state.Participants
                    .Where(p => p.ControllerKind == BattleParticipantControllerKind.Human)
                    .Select(p => p.ActorInstanceId)
                    .ToArray();
            if (humans.Length == 0)
                humans = new[] { state.Participants[0].ActorInstanceId };
            return state.Allies.Any(actor => actor.IsAlive
                && humans.Contains(actor.InstanceId, System.StringComparer.Ordinal));
        }

        return state.Allies.Any(actor =>
            actor.DefinitionId == "hero" && actor.IsAlive);
    }
}
