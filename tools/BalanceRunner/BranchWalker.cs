using System.Collections.Immutable;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Run.Cpu;
using RoguelikeCardGame.Server.Services;

namespace BalanceRunner;

// State は同一プロセス内の再開専用。方針・公開ログには渡さない。
internal sealed record Scene(string JobId, DataCatalog Data, RunStartService Start, RunState State, DungeonMap Map,
    IRunPolicy Policy, ChoiceRandom Random, int Serial, Snapshot Before, VisibleRun View, DecisionPoint Point,
    ImmutableArray<LegalMove> Options, RunDecision Decision, string[] Encountered)
{
    internal string Id => $"{JobId}-{Point.Sequence}";

    // Forecast に内部の経路価値は含まれない。セラのこの3種類は他候補に依存しないので、
    // 同じ判断乱数で最善手を順に除いて実際の順位を得る（同点時の提示順も維持）。
    internal IEnumerable<string> Ranking()
    {
        var remaining = Options;
        var best = Decision.MoveId;
        while (true)
        {
            yield return best;
            remaining = remaining.Remove(remaining.Single(m => m.Id == best));
            if (remaining.IsEmpty) yield break;
            best = remaining.Length == 1 ? remaining[0].Id :
                Policy.Choose(View, Point, remaining, Random.At(Random.Position)).MoveId;
        }
    }

    internal double Gap(string second)
    {
        double Score(string id)
        {
            var f = Decision.Forecasts.Single(f => f.MoveId == id);
            return f.ClearThisAct * f.ClearNextAct;
        }
        return Math.Abs(Score(Decision.MoveId) - Score(second));
    }
}

internal sealed partial class Walker
{
    internal BranchStudy? Sampling { get; set; }
    internal string SourceId { get; set; } = "";
    private ulong? futureSeed;
    private (Scene Scene, string MoveId)? forced;

    internal static Walker Resume(Scene scene, string moveId, ulong seed)
    {
        var state = ShuffleEncounters(scene.State, seed, scene.Encountered);
        var w = new Walker(scene.Data, scene.Start, state, scene.Map, scene.Policy)
        {
            futureSeed = seed, forced = (scene, moveId), sequence = scene.Point.Sequence - 1,
            choices = scene.Random.At(scene.Random.Position), Cleared = state.CurrentAct - 1
        };
        w.Log.Restore(scene.Before.Deck, scene.Serial);
        switch (scene.Point.Kind)
        {
            case "card-reward": w.CardReward(); break;
            case "rest": w.Rest(); break;
            case "merchant": w.Shop(); break;
            default: throw new ArgumentException(scene.Point.Kind);
        }
        if (w.forced != null) throw new InvalidOperationException("Branch move was not applied");
        return w;
    }

    // 回転する列の既出部分は後ろにそのまま残す。廃都では場に合う先頭が選ばれる。
    // 未登場の集合は ID 順から混ぜ、元の隠れた順序に依存させない。
    internal static RunState ShuffleEncounters(RunState s, ulong seed, string[] encountered)
    {
        var rng = new SystemRng(RunRngSeed.Derive(seed, s.CurrentAct, s.CurrentNodeId, RunRngPurpose.ActTransition));
        ImmutableArray<string> Shuffle(ImmutableArray<string> queue)
        {
            var ids = queue.Except(encountered).Order(StringComparer.Ordinal).ToArray();
            for (int i = ids.Length - 1; i > 0; i--)
            {
                int j = rng.NextInt(0, i + 1);
                (ids[i], ids[j]) = (ids[j], ids[i]);
            }
            return [.. ids, .. queue.Where(encountered.Contains)];
        }
        return s with
        {
            EncounterQueueEarly = Shuffle(s.EncounterQueueEarly), EncounterQueueLate = Shuffle(s.EncounterQueueLate),
            EncounterQueueElite = Shuffle(s.EncounterQueueElite), EncounterQueueBoss = Shuffle(s.EncounterQueueBoss)
        };
    }

    // RunMover は地図・マスの種類・中身を同じ種から派生する。分岐はソロ専用で、
    // イベント・宝箱だけ中身の乱数を分離する。未公開の「？」も入場時まで解決しない。
    internal RunState MoveTo(int id)
    {
        if (futureSeed is null) return RunMover.Advance(State, id, 0, start, data).Advanced;
        var next = RunActions.SelectNextNode(State, map, id);
        var node = map.GetNode(id);
        var kind = next.UnknownResolutions.GetValueOrDefault(id, node.Kind);
        if (kind == TileKind.Unknown)
        {
            kind = UnknownTileRolls.Resolve(next, id, data);
            next = next with { UnknownResolutions = next.UnknownResolutions.SetItem(id, kind) };
        }
        var seed = kind is TileKind.Event or TileKind.Treasure ? futureSeed.Value : next.RngSeed;
        var rng = new SystemRng(RunRngSeed.Derive(seed, next.CurrentAct, id, RunRngPurpose.NodeContent));
        return NodeEffectResolver.Resolve(next, kind, node.Row, data, rng);
    }

    // 層末の永続能力・パッシブを使う。戦闘用や方針用の乱数は消費しない。
    internal double Work(Snapshot s, DeckWorkEstimator estimator)
    {
        var hero = data.Characters[State.CharacterId];
        var run = State with { Relics = s.Relics };
        var b = s.Bonuses;
        var fighter = new RunFighter(
            Math.Max(0, PassiveModifiers.ApplyAttackPowerBonus(hero.Attack, run, data) + b.Attack),
            Math.Max(0, PassiveModifiers.ApplyDefensePowerBonus(hero.Defense, run, data) + b.Defense),
            Math.Max(0, PassiveModifiers.ApplyEnergyPerTurnBonus(hero.EnergyPerTurn, run, data) + b.Energy),
            Math.Max(0, PassiveModifiers.ApplyCardsDrawnPerTurnBonus(hero.DrawPerTurn, run, data) + b.Draw),
            hero.Trait?.AllClauses().Any(c => c.Clause.Trigger == CharacterTraitTrigger.OnFinisherUsed &&
                c.Clause.Effects.Any(e => e.Action == "saveComboAttacks")) == true);
        return estimator.Work(s.Deck.Select(c => new RunDeckCard(c.InstanceKey, c.Card.Id, c.Card.Upgraded))
            .ToArray(), fighter, seed: 0, samples: 256);
    }
}
