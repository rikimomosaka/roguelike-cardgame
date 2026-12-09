using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Battle.Engine;

public static partial class BattleEngine
{
    public static (RunState, BattleSummary) Finalize(BattleState state, RunState before)
    {
        if (state.Phase != BattlePhase.Resolved)
            throw new InvalidOperationException($"Finalize requires Phase=Resolved, got {state.Phase}");

        bool defeat = state.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Defeat;
        var heroes = state.Allies.Where(a => a.DefinitionId == "hero").ToArray();
        if (heroes.Length == 0)
            throw new InvalidOperationException("hero not found in Allies");

        var members = RunPartyAccess.EffectiveMembers(before);
        string hostMemberId = RunPartyAccess.EffectiveHostMemberId(before);

        // メンバーごとの結果。直下（state / before の直下の値）はホストの写しなので、ホストは直下から読む。
        var results = ImmutableArray.CreateBuilder<BattleMemberResult>(members.Length);
        var potionsAfter = new Dictionary<string, ImmutableArray<string>>(StringComparer.Ordinal);
        foreach (var member in members.OrderBy(m => m.SlotIndex))
        {
            bool isHost = string.Equals(member.MemberId, hostMemberId, StringComparison.Ordinal);
            var hero = heroes.FirstOrDefault(a => (a.OwnerPlayerSlot ?? a.SlotIndex) == member.SlotIndex)
                       ?? (members.Length == 1 ? heroes[0] : null)
                       ?? throw new InvalidOperationException(
                           $"hero of party member '{member.MemberId}' not found in Allies");

            var beforePotions = isHost ? before.Potions : member.Potions;
            var afterPotions = isHost
                ? state.Potions
                : BattleParticipantAccess.TryGet(state, member.MemberId, out var participant)
                    ? participant.Potions
                    : member.Potions;
            // 消費したポーション: スロット順に、戦闘前にあって戦闘後に空の物。
            var consumed = ImmutableArray.CreateBuilder<string>();
            int slotCount = Math.Min(beforePotions.Length, afterPotions.Length);
            for (int i = 0; i < slotCount; i++)
            {
                if (beforePotions[i] != "" && afterPotions[i] == "")
                    consumed.Add(beforePotions[i]);
            }

            // 勝った戦闘の中で倒れたメンバーは、HP 1 で戻る（HP 0 のまま次の戦闘へ行かない）。
            int hp = Math.Max(0, hero.CurrentHp);
            bool fell = !defeat && hp <= 0;
            if (fell) hp = 1;

            potionsAfter[member.MemberId] = afterPotions;
            results.Add(new BattleMemberResult(member.MemberId, hp, fell, consumed.ToImmutable()));
        }

        var hostResult = results.First(r => string.Equals(r.MemberId, hostMemberId, StringComparison.Ordinal));
        var after = before with
        {
            CurrentHp = hostResult.FinalHp,
            Potions = state.Potions,                              // 10.2.E: 消費反映 (丸ごとコピー)
            ActiveBattle = null,
            PendingBattleEffects = PendingBattleEffectRules.AfterBattle(before.PendingBattleEffects),
            Progress = defeat ? RunProgress.GameOver : before.Progress,
        };

        // パーティとして保存されているランでは、各メンバーへ書き戻す（直下はホストの写しのまま）。
        if (!after.PartyMembers.IsDefaultOrEmpty)
        {
            after = after with
            {
                PartyMembers = after.PartyMembers
                    .Select(member =>
                    {
                        var result = results.FirstOrDefault(r =>
                            string.Equals(r.MemberId, member.MemberId, StringComparison.Ordinal));
                        return result is null
                            ? member
                            : member with
                            {
                                CurrentHp = result.FinalHp,
                                Potions = potionsAfter[member.MemberId],
                                // 次の戦闘への持ち越しは各自の物。ホストの分は直下（上で減らした物）が正。
                                PendingBattleEffects = string.Equals(member.MemberId, hostMemberId, StringComparison.Ordinal)
                                    ? after.PendingBattleEffects
                                    : PendingBattleEffectRules.AfterBattle(member.PendingBattleEffects),
                            };
                    })
                    .ToImmutableArray(),
            };
        }

        after = SummonDeckWriteBack.Apply(state, after);

        var summary = new BattleSummary(
            FinalHeroHp: hostResult.FinalHp,
            Outcome: state.Outcome,
            EncounterId: state.EncounterId,
            ConsumedPotionIds: hostResult.ConsumedPotionIds)
        {
            Members = results.ToImmutable(),
        };

        return (after, summary);
    }
}
