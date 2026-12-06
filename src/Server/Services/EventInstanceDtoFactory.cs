using System.Linq;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Dtos;

namespace RoguelikeCardGame.Server.Services;

public static class EventInstanceDtoFactory
{
    public static EventInstanceDto From(EventInstance inst, RunState s, DataCatalog catalog)
    {
        var def = catalog.Events[inst.EventId];
        // 今の段の選択肢（多段イベントでは差し替わっている）。条件を満たさず「隠す」ものは出さない。
        var choices = inst.Choices
            .Select((c, index) => (Choice: c, Index: index))
            .Select(item =>
            {
                var c = item.Choice;
                bool met = c.Condition is null || c.Condition.IsSatisfied(s, catalog);
                string? summary = c.Condition is null ? null : EventText.DescribeCondition(c.Condition, catalog);
                return (Dto: new EventChoiceSnapshotDto(c.Label, summary, met, c.ResultMessage, item.Index),
                    Hidden: c.HideWhenUnmet && !met && inst.ChosenIndex != item.Index);
            })
            .Where(item => !item.Hidden)
            .Select(item => item.Dto)
            .ToList();

        string? resultMessage = inst.ChosenIndex is int chosen && chosen >= 0 && chosen < inst.Choices.Length
            ? inst.ResultMessage ?? inst.Choices[chosen].ResultMessage
            : null;

        return new EventInstanceDto(
            inst.EventId,
            def.Name,
            inst.Message ?? def.StartMessage,
            choices,
            inst.ChosenIndex,
            resultMessage,
            ToCardSelection(inst, s, catalog),
            ToRelicSelection(inst),
            def.BackgroundId ?? def.Id,
            SharedDecision: PartyNodeFlow.IsParty(s) && PartyNodeFlow.IsSharedDecision(inst),
            VoteIndex: inst.VoteIndex);
    }

    private static EventCardSelectionDto? ToCardSelection(EventInstance inst, RunState s, DataCatalog catalog)
    {
        if (inst.PendingCardSelection is not { } pending) return null;
        var eligible = EventResolver.EligibleDeckIndices(s, pending.Operation, pending.Filter, catalog, pending.Engrave);
        int count = System.Math.Min(pending.Count, eligible.Length);
        string verb = pending.Operation switch
        {
            EventDeckOperation.Remove => "削除する",
            EventDeckOperation.Upgrade => "強化する",
            EventDeckOperation.Duplicate => "複製する",
            EventDeckOperation.Engrave => $"刻印【{EventText.EngraveLabel(pending.Engrave)}】する",
            _ => "変化させる",
        };
        return new EventCardSelectionDto(
            pending.Operation.ToString().ToLowerInvariant(),
            count,
            $"{verb}カードを{count}枚選んでください",
            eligible.Select(i =>
            {
                var card = CardInstanceDto.From(s.Deck[i], catalog);
                return new EventDeckCandidateDto(i, card.Id, card.Upgraded, card.Description, card.UpgradedDescription);
            }).ToList());
    }

    private static EventRelicSelectionDto? ToRelicSelection(EventInstance inst)
    {
        if (inst.PendingRelicSelection is not { } pending) return null;
        return new EventRelicSelectionDto(
            pending.Lose,
            pending.Lose ? "手放すレリックを1つ選んでください" : "入手するレリックを1つ選んでください",
            pending.RelicIds);
    }
}
