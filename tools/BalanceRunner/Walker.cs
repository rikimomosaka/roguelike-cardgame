using System.Collections.Immutable;
using System.Text.Json;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Rest;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Run.Cpu;
using RoguelikeCardGame.Server.Services;
using BattleOutcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome;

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

    private SystemRng Stream(RunRngPurpose purpose) =>
        new(RunRngSeed.Derive(State.RngSeed, State.CurrentAct, State.CurrentNodeId, purpose));

    internal VisibleRun View() => new(State.CharacterId, State.CurrentAct, map.GetNode(State.CurrentNodeId).Row,
        State.CurrentHp, State.MaxHp, State.Gold,
        [.. State.Deck.Select((c, i) => new VisibleCard(i.ToString(), c.Id, c.Upgraded))],
        [.. State.Relics], [.. State.Backpack.Items.Select(i => i.DefinitionId)],
        JsonSerializer.Serialize(map.Nodes.Select(n => new VisibleNode(n.Id, n.Row, n.Kind, [.. n.OutgoingNodeIds])), Batch.Json));

    private LegalMove Decide(string kind, IEnumerable<LegalMove> candidates, Func<LegalMove, RunState> apply)
    {
        var options = candidates.ToImmutableArray();
        if (options.IsEmpty) throw new NoProgressException($"No options for {kind}");
        var point = new DecisionPoint(kind, ++sequence, State.CurrentAct, State.CurrentNodeId.ToString());
        var decision = policy.Choose(View(), point, options, choices);
        var move = options.SingleOrDefault(o => o.Id == decision.MoveId)
            ?? throw new InvalidOperationException($"{policy.Id} returned invalid move {decision.MoveId} at {point}");
        State = apply(move);
        return move;
    }

    internal string Walk()
    {
        while (true)
        {
            var offer = ActStartActions.GenerateChoices(State, State.CurrentAct, data, Stream(RunRngPurpose.ActStartRelic));
            State = State with { ActiveActStartRelicChoice = offer };
            Decide("act-start-relic", offer.RelicIds.Select(Relic), m =>
                ActStartActions.ChooseRelic(State, m.ItemId!, data) with { VisitedNodeIds = [map.StartNodeId] });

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
            if (Cleared == RunConstants.MaxAct) return "victory";
            (State, map) = start.AdvanceAct(State, data);
        }
    }

    private string? Fight()
    {
        var enc = data.Encounters[State.ActiveBattle!.EncounterId];
        var rng = Stream(RunRngPurpose.Battle);
        var (battle, _) = BattleEngine.Start(State, enc.Id, rng, data);
        foreach (var p in battle.Participants.Where(p => p.CharacterId == data.Alchemist))
            battle = BattleParticipantAccess.Replace(battle, p with { AlchemyPool = Alchemy.DrawPool(data, data.Potions.Keys) });
        for (int turn = 0; battle.Outcome == BattleOutcome.Pending; turn++)
        {
            if (turn >= TurnLimit) return "capped";
            var next = BattleEngine.AutoPlayTurn(battle, BattleParticipantAccess.DefaultPrimaryParticipantId, rng, data).State;
            if (next.Outcome == BattleOutcome.Pending && next.Turn <= battle.Turn)
                throw new NoProgressException($"Turn stalled: {enc.Id} {battle.Turn}");
            battle = next;
        }
        (State, _) = BattleEngine.Finalize(battle, State);
        if (battle.Outcome != BattleOutcome.Victory) return "defeat";
        var reward = Stream(RunRngPurpose.BattleReward);
        State = enc.Pool.Tier == EncounterGroup.Boss
            ? BossRewardFlow.Resolve(State, data, reward, enc.EnemyIds)
            : PartyNodeFlow.GenerateBattleRewards(State, enc.Pool, data.RewardTables[$"act{State.CurrentAct}"],
                data, reward, enc.EnemyIds);
        return null;
    }

    private static LegalMove Relic(string id) => new(id, "take-relic", id, ItemId: id);
    private LegalMove Card(int i, string kind) => new(i.ToString(), kind, State.Deck[i].Id, State.Deck[i].Id, i.ToString());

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
        if (!r.GoldClaimed) State = RewardApplier.ApplyGold(State);
        if (r.RelicId != null && !r.RelicClaimed) State = RewardApplier.ClaimRelic(State, data);
        if (r.PotionId != null && !r.PotionClaimed) State = RewardApplier.ApplyPotion(State, data, autoOnly: true);
        if (r.CardStatus == CardRewardStatus.Pending && !r.CardChoices.IsEmpty)
            Decide("card-reward", r.CardChoices.Select((id, i) => new LegalMove($"take:{i}", "take-card", id, id))
                .Append(new("skip", "skip", "見送り")), m => m.Kind == "skip"
                    ? RewardApplier.SkipCard(State) : RewardApplier.PickCard(State, m.CardId!, data));
        State = RewardApplier.Proceed(State);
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
                    });
                if (count == 0) State = EventResolver.SelectCards(State, [], data, Stream(RunRngPurpose.EventSelection));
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
            State = BackpackActions.SettleCpu(State);
        }
    }
}
