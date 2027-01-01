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
    private readonly ChoiceRandom choices = new(initial.RngSeed);
    private int sequence;
    internal Journal Log { get; } = new(initial, data);

    private SystemRng Stream(RunRngPurpose purpose) =>
        new(RunRngSeed.Derive(State.RngSeed, State.CurrentAct, State.CurrentNodeId, purpose));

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
        var decision = policy.Choose(View(State, map, Log), point, options, choices);
        var move = options.SingleOrDefault(o => o.Id == decision.MoveId)
            ?? throw new InvalidOperationException($"{policy.Id} returned invalid move {decision.MoveId} at {point}");
        var before = Log.Capture(State);
        var source = State.ActiveReward?.Source.ToString() ?? State.ActiveEvent?.EventId;
        var after = apply(move);
        var step = Log.Record(State, after, $"{kind}/{move.Kind}", move,
            removed: move.Kind == "remove-card" ? [int.Parse(move.Id)] : removed);
        Log.Decisions.Add(new(step.Order, point, source, options, move.Id, decision.ReasonCode,
            decision.Forecasts.IsDefault ? [] : decision.Forecasts, before, step.Delta));
        State = after;
        return move;
    }

    internal string Walk()
    {
        Log.Mark("act-entry", State);
        while (true)
        {
            var offer = ActStartActions.GenerateChoices(State, State.CurrentAct, data, Stream(RunRngPurpose.ActStartRelic));
            State = State with { ActiveActStartRelicChoice = offer };
            Decide("act-start-relic", offer.RelicIds.Select(Relic), m =>
                ActStartActions.ChooseRelic(State, m.ItemId!, data) with { VisitedNodeIds = [map.StartNodeId] });

            Log.Mark("act-ready", State);
            var visited = new HashSet<int>();
            while (State.CurrentNodeId != map.BossNodeId)
            {
                if (!visited.Add(State.CurrentNodeId)) throw new NoProgressException("Route cycle");
                Decide("route", map.GetNode(State.CurrentNodeId).OutgoingNodeIds.Select(id =>
                    new LegalMove(id.ToString(), "route", map.GetNode(id).Kind.ToString())),
                    m => RunMover.Advance(State, int.Parse(m.Id), 0, start, data).Advanced);
                ResolveEvent();
                if (State.CurrentHp <= 0 || State.Progress == RunProgress.GameOver) return "defeat";
                if (State.ActiveRestPending) Rest();
                if (State.ActiveBattle != null && Fight() is { } stop) return stop;
                if (State.ActiveReward != null) Reward();
            }
            Cleared = State.CurrentAct;
            var exit = Log.Mark("act-exit", State);
            if (Cleared == RunConstants.MaxAct) return "victory";
            Advance(exit);
        }
    }

    internal void Advance(Snapshot exit)
    {
        var next = start.AdvanceAct(State, data);
        map = next.Map;
        Change("act-transition", next.State);
        Journal.VerifyTransition(exit, Log.Mark("act-entry", State));
    }

    private void Change(string reason, RunState after)
    {
        Log.Record(State, after, reason);
        State = after;
    }

    private void Settle()
    {
        if (State.Backpack.NeedsSorting) Change("storage", BackpackActions.SettleCpu(State));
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

    internal void Reward()
    {
        var r = State.ActiveReward!;
        if (!r.GoldClaimed) Change("reward-gold", RewardApplier.ApplyGold(State));
        if (r.RelicId != null && !r.RelicClaimed) Change("reward-relic", RewardApplier.ClaimRelic(State, data));
        if (r.PotionId != null && !r.PotionClaimed) Change("reward-item", RewardApplier.ApplyPotion(State, data, autoOnly: true));
        if (r.CardStatus == CardRewardStatus.Pending && !r.CardChoices.IsEmpty)
            Decide("card-reward", r.CardChoices.Select((id, i) => new LegalMove($"take:{i}", "take-card", id, id))
                .Append(new("skip", "skip", "見送り")), m => m.Kind == "skip"
                    ? RewardApplier.SkipCard(State) : RewardApplier.PickCard(State, m.CardId!, data));
        Change("proceed", RewardApplier.Proceed(State));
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
                    Decide("event-cards", indices.Except(selected).Select(i => Card(i, cards.Operation.ToString())), m =>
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
                        Price: e.Choices[i].Effects.OfType<EventEffect.PayGold>().FirstOrDefault()?.Amount)),
                    m => EventResolver.ApplyChoice(State, int.Parse(m.Id), data, Stream(RunRngPurpose.EventChoice)));
            Settle();
        }
    }
}
