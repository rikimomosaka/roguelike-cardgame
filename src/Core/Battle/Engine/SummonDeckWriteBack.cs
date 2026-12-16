using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Globalization;
using System.Linq;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Summons;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// 戦闘が終わった時、サモンカードの結果をデッキへ書き戻す。
/// - 呼んだユニットが生き残った: その時の HP をカードに書く（減っていれば減ったまま、戦闘中に回復していればその分戻る）。
/// - 呼んだユニットが倒れた: カードはデッキから消える。
/// - 使わなかった・追加効果だけ使った: そのまま。
/// 戦闘用のカード ID（<see cref="BattlePartySetup.CardInstanceId"/>）がデッキの何枚目かを表すので、それで元のカードを探す。
/// </summary>
internal static class SummonDeckWriteBack
{
    private const int Lost = -1;

    public static RunState Apply(BattleState state, RunState run)
    {
        // スロット → (デッキの位置 → 残り HP。満タンは null、失った時は Lost)
        var changes = new Dictionary<int, Dictionary<int, int?>>();
        void Record(string? cardInstanceId, int? hp)
        {
            if (!TryParseDeckCard(cardInstanceId, out int slot, out int index)) return;
            if (!changes.TryGetValue(slot, out var bySlot))
                changes[slot] = bySlot = new Dictionary<int, int?>();
            bySlot[index] = hp;
        }

        foreach (var actor in state.Allies)
        {
            if (actor.DefinitionId == "hero" || !actor.IsAlive) continue;
            if (actor.AssociatedSummonHeldInstanceId is null) continue;
            Record(actor.AssociatedSummonHeldInstanceId,
                actor.CurrentHp >= actor.MaxHp ? null : Math.Max(1, actor.CurrentHp));
        }
        if (!state.LostSummonCardInstanceIds.IsDefaultOrEmpty)
        {
            foreach (var lostId in state.LostSummonCardInstanceIds)
                Record(lostId, Lost);
        }
        // 通常は別枠のサモン報酬。元デッキに場所のない消耗個体だけ、生存時に追加で戻す。
        foreach (var owner in BattleParticipantAccess.EffectiveParticipants(state))
        foreach (var card in owner.SummonHeld.Where(c => c.Consumable && SummonCardId.IsSummonCardId(c.CardDefinitionId)))
        {
            var alive = state.Allies.FirstOrDefault(a => a.IsAlive && a.AssociatedSummonHeldInstanceId == card.InstanceId);
            if (alive == null) continue;
            var returned = new CardInstance(SummonCardId.WithCurrentHp(card.CardDefinitionId,
                alive.CurrentHp == alive.MaxHp ? null : alive.CurrentHp), card.IsUpgraded);
            var projected = RunPartyAccess.ProjectMemberToRoot(RunPartyAccess.CaptureRootIntoHost(run), owner.ParticipantId);
            run = RunPartyAccess.CommitRootToMember(projected with { Deck = projected.Deck.Add(returned) }, owner.ParticipantId);
        }
        if (changes.Count == 0) return run;

        var members = RunPartyAccess.EffectiveMembers(run);
        string hostMemberId = RunPartyAccess.EffectiveHostMemberId(run);
        int hostSlot = members.FirstOrDefault(m =>
            string.Equals(m.MemberId, hostMemberId, StringComparison.Ordinal))?.SlotIndex ?? 0;

        var after = run;
        if (changes.TryGetValue(hostSlot, out var hostChanges))
            after = after with { Deck = ApplyToDeck(after.Deck, hostChanges) };
        if (!after.PartyMembers.IsDefaultOrEmpty)
        {
            after = after with
            {
                PartyMembers = after.PartyMembers
                    .Select(member => changes.TryGetValue(member.SlotIndex, out var memberChanges)
                        ? member with { Deck = ApplyToDeck(member.Deck, memberChanges) }
                        : member)
                    .ToImmutableArray(),
            };
        }
        return after;
    }

    private static ImmutableArray<CardInstance> ApplyToDeck(
        ImmutableArray<CardInstance> deck, Dictionary<int, int?> changes)
    {
        if (deck.IsDefaultOrEmpty) return deck;
        var builder = deck.ToBuilder();
        // 後ろから処理する（消しても前の位置がずれない）。
        foreach (var (index, hp) in changes.OrderByDescending(pair => pair.Key))
        {
            if (index < 0 || index >= builder.Count) continue;
            var card = builder[index];
            if (!SummonCardId.IsSummonCardId(card.Id)) continue;
            if (hp == Lost) builder.RemoveAt(index);
            else builder[index] = card with { Id = SummonCardId.WithCurrentHp(card.Id, hp) };
        }
        return builder.ToImmutable();
    }

    /// <summary>card_inst_{n}（スロット 0）・card_inst_p{スロット}_{n} を読む。戦闘中に作られたカードは別の形なので外れる。</summary>
    private static bool TryParseDeckCard(string? cardInstanceId, out int slot, out int index)
    {
        slot = 0;
        index = 0;
        const string head = "card_inst_";
        if (cardInstanceId is null || !cardInstanceId.StartsWith(head, StringComparison.Ordinal)) return false;
        var rest = cardInstanceId.AsSpan(head.Length);
        if (rest.Length > 0 && rest[0] == 'p')
        {
            int separator = rest.IndexOf('_');
            if (separator < 2) return false;
            if (!int.TryParse(rest[1..separator], NumberStyles.None, CultureInfo.InvariantCulture, out slot)) return false;
            rest = rest[(separator + 1)..];
        }
        return int.TryParse(rest, NumberStyles.None, CultureInfo.InvariantCulture, out index);
    }
}
