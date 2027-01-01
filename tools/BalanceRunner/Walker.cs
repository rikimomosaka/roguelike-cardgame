using System.Collections.Immutable;
using System.Text.Json;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Rest;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Run.Cpu;
using RoguelikeCardGame.Server.Services;

namespace BalanceRunner;

internal sealed class NoProgressException(string reason) : Exception(reason);

internal sealed partial class Walker(DataCatalog data, RunStartService start, RunState initial, DungeonMap initialMap, IRunPolicy policy)
{
    internal const int TurnLimit = 40;
    internal RunState State { get; private set; } = initial;
    internal int Cleared { get; private set; }
    private DungeonMap map = initialMap;
    private ChoiceRandom choices = new(initial.RngSeed);
    private int sequence;
    internal Journal Log { get; } = new(initial, data);
    internal VisibleRun CurrentView => View(State, map, Log);

    private SystemRng Stream(RunRngPurpose purpose) =>
        new(RunRngSeed.Derive(futureSeed ?? State.RngSeed, State.CurrentAct, State.CurrentNodeId, purpose));

    internal static VisibleRun View(RunState state, DungeonMap map, Journal log) => new(
        state.CharacterId, state.CurrentAct, map.GetNode(state.CurrentNodeId).Row,
        state.CurrentHp, state.MaxHp, state.Gold,
        [.. state.Deck.Select((c, i) => new VisibleCard(log.Key(i), c.Id, c.Upgraded))],
        [.. state.Relics], [.. state.Backpack.Items.Select(i => i.DefinitionId)],
        JsonSerializer.Serialize(map.Nodes.OrderBy(n => n.Id).Select(n =>
            new VisibleNode(n.Id, n.Row, n.Kind, [.. n.OutgoingNodeIds])), Batch.Json));

    private LegalMove Decide(string kind, IEnumerable<LegalMove> candidates, Func<LegalMove, RunState> apply, IReadOnlyCollection<int>? removed = null)
    {
        var options = candidates.ToImmutableArray();
        if (options.IsEmpty) throw new NoProgressException($"No options for {kind}");
        var point = new DecisionPoint(kind, ++sequence, State.CurrentAct, State.CurrentNodeId.ToString());
        var view = CurrentView;
        int position = choices.Position;
        var decision = policy.Choose(view, point, options, choices);
        if (forced is { } first)
        {
            if (first.Scene.Point != point || first.Scene.Decision.MoveId != decision.MoveId ||
                view.MapSummary != first.Scene.View.MapSummary || !options.SequenceEqual(first.Scene.Options) ||
                !decision.Forecasts.SequenceEqual(first.Scene.Decision.Forecasts))
                throw new InvalidOperationException($"Decision changed on resume at {point}");
            decision = decision with { MoveId = first.MoveId, ReasonCode = "branch" };
            forced = null;
        }
        var move = options.SingleOrDefault(o => o.Id == decision.MoveId)
            ?? throw new InvalidOperationException($"{policy.Id} returned invalid move {decision.MoveId} at {point}");
        var before = Log.Capture(State);
        var source = State.ActiveReward?.Source.ToString() ?? State.ActiveEvent?.EventId;
        if (!decision.Forecasts.IsDefault && decision.Forecasts.Any(f =>
            !options.Any(o => o.Id == f.MoveId) || !double.IsFinite(f.DeckWork) || !double.IsFinite(f.HpChange)
            || !double.IsFinite(f.ClearThisAct) || !double.IsFinite(f.ClearNextAct) || !double.IsFinite(f.Uncertainty)))
            throw new InvalidOperationException($"Invalid forecast at {point}");
        if (Sampling is { } sampling && options.Length >= 2 && sampling.Kinds.Contains(kind))
            sampling.Collect(new(SourceId, data, start, State, map, policy, choices.At(position), Log.Serial,
                before, view, point, options, decision, [.. Log.Battles.Where(b => b.Act == State.CurrentAct)
                    .Select(b => b.EncounterId)]));
        var after = apply(move);
        var step = Log.Record(State, after, $"{kind}/{move.Kind}", move,
            removed: move.Kind == "remove-card" ? [int.Parse(move.Id)] : removed);
        Log.Decisions.Add(new(step.Order, point, source, options, move.Id, decision.ReasonCode,
            decision.Forecasts.IsDefault ? [] : decision.Forecasts, before, step.Delta, view.Row, kind == "route" ? view.MapSummary : null));
        State = after;
        return move;
    }

    internal string Walk()
    {
        Log.Mark("act-entry", State);
        return Continue(startAct: true);
    }

    internal string Continue(bool startAct = false)
    {
        while (true)
        {
            if (startAct)
            {
                var offer = ActStartActions.GenerateChoices(State, State.CurrentAct, data, Stream(RunRngPurpose.ActStartRelic));
                State = State with { ActiveActStartRelicChoice = offer };
                Decide("act-start-relic", offer.RelicIds.Select(Relic), m =>
                    ActStartActions.ChooseRelic(State, m.ItemId!, data) with { VisitedNodeIds = [map.StartNodeId] });
                Log.Mark("act-ready", State);
            }
            var visited = new HashSet<int>();
            while (State.CurrentNodeId != map.BossNodeId)
            {
                if (!visited.Add(State.CurrentNodeId)) throw new NoProgressException("Route cycle");
                Decide("route", map.GetNode(State.CurrentNodeId).OutgoingNodeIds.Select(id =>
                    new LegalMove(id.ToString(), "route", map.GetNode(id).Kind.ToString())),
                    m => MoveTo(int.Parse(m.Id)));
                ResolveEvent();
                if (State.CurrentHp <= 0 || State.Progress == RunProgress.GameOver) return "defeat";
                if (State.ActiveRestPending) Rest();
                if (State.ActiveMerchant != null) Shop();
                if (State.ActiveBattle != null && Fight() is { } stop) return stop;
                if (State.ActiveReward != null) Reward();
            }
            Cleared = State.CurrentAct;
            var exit = Log.Mark("act-exit", State);
            if (Cleared == RunConstants.MaxAct) return "victory";
            Advance(exit);
            startAct = true;
        }
    }

    internal void Advance(Snapshot exit)
    {
        var next = start.AdvanceAct(State, data);
        map = next.Map;
        Change("act-transition", futureSeed is { } seed ? ShuffleEncounters(next.State, seed, []) : next.State);
        Journal.VerifyTransition(exit, Log.Mark("act-entry", State));
    }

    private void Change(string reason, RunState after)
    {
        Log.Record(State, after, reason);
        State = after;
    }

    private static LegalMove Relic(string id) => new(id, "take-relic", id, ItemId: id);
    private LegalMove Card(int i, string kind) => new(i.ToString(), kind, State.Deck[i].Id, State.Deck[i].Id, Log.Key(i));

    internal void Rest()
    {
        var heal = RestActions.PreviewHeal(State, data);
        var upgrades = Enumerable.Range(0, State.Deck.Length).Where(i => CardUpgrade.CanUpgrade(State.Deck[i], data));
        Decide("rest", upgrades.Select(i => Card(i, "upgrade")).Prepend(
            new("heal", "heal", $"HP +{heal.CurrentHpAfter - heal.CurrentHpBefore}")),
            m => m.Kind == "heal" ? RestActions.Heal(State, data) : RestActions.UpgradeCard(State, int.Parse(m.Id), data));
    }

    private int? EventPrice(EventChoice choice)
    {
        if (choice.Effects.OfType<EventEffect.PayGold>().FirstOrDefault() is { } cost) return cost.Amount;
        if (choice.Effects.OfType<EventEffect.PayGoldPercent>().FirstOrDefault() is not { } percent) return null;
        var probe = State with { ActiveEvent = new("price", [new("", null, [percent])]) };
        return State.Gold - EventResolver.ApplyChoice(probe, 0, data, Stream(RunRngPurpose.EventChoice)).Gold;
    }

    internal void ResolveEvent()
    {
        for (int step = 0; State.ActiveEvent is { } e && (e.HasPendingSelection || e.ChosenIndex == null); step++)
        {
            if (step >= 24) throw new NoProgressException($"Event stalled: {e.EventId}");
            if (e.PendingCardSelection is { } cards)
            {
                var indices = EventResolver.EligibleDeckIndices(State, cards.Operation, cards.Filter, data, cards.Engrave);
                var selected = new List<int>();
                int count = Math.Min(cards.Count, indices.Length);
                while (selected.Count < count)
                    Decide("event-cards", indices.Except(selected).Select(i => Card(i, $"event-{cards.Operation.ToString().ToLowerInvariant()}")), m =>
                    {
                        selected.Add(int.Parse(m.Id));
                        return selected.Count == count
                            ? EventResolver.SelectCards(State, selected, data, Stream(RunRngPurpose.EventSelection)) : State;
                    }, cards.Operation == EventDeckOperation.Remove && selected.Count + 1 == count ? selected : null);
                if (count == 0) Change("event-empty", EventResolver.SelectCards(State, [], data, Stream(RunRngPurpose.EventSelection)));
            }
            else if (e.PendingRelicSelection is { } relics)
                Decide("event-relic", relics.RelicIds.Select(id => Relic(id) with { Kind = relics.Lose ? "lose-relic" : "take-relic" }),
                    m => EventResolver.ChooseRelic(State, m.ItemId!, data, Stream(RunRngPurpose.EventSelection)));
            else
                Decide("event", Enumerable.Range(0, e.Choices.Length)
                    .Where(i => e.Choices[i].Condition?.IsSatisfied(State, data) ?? true)
                    .Select(i => new LegalMove(i.ToString(), "event-choice", e.Choices[i].Label,
                        Price: EventPrice(e.Choices[i]))),
                    m => EventResolver.ApplyChoice(State, int.Parse(m.Id), data, Stream(RunRngPurpose.EventChoice)));
            if (State.CurrentHp <= 0 || State.ActiveBattle != null) return;
            Settle();
        }
    }
}
