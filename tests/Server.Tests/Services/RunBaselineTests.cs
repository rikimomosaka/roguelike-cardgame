using System.Text;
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
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Tests.Services;

public sealed class RunBaselineTests
{
    private sealed class NoSave : ISaveRepository
    {
        public Task SaveAsync(string accountId, RunState state, CancellationToken ct) => Task.CompletedTask;
        public Task<RunState?> TryLoadAsync(string accountId, CancellationToken ct) => throw new NotSupportedException();
        public Task DeleteAsync(string accountId, CancellationToken ct) => throw new NotSupportedException();
    }

    private enum Pick { Skip, Random, Highest }
    private sealed record Row(string Character, Pick Policy, ulong Seed, int Act, int Deck, string? Defeat, bool Capped = false);
    private static readonly DataCatalog Data = EmbeddedDataLoader.LoadCatalog();

    [Fact]
    public async Task Write_run_baseline()
    {
        if (Environment.GetEnvironmentVariable("RCG_WALK_OUT") is not { Length: > 0 } path) return;
        int runs = int.Parse(Environment.GetEnvironmentVariable("RCG_WALK_RUNS") ?? "4");
        bool first = Environment.GetEnvironmentVariable("RCG_WALK_STRIKERS_ACT1") == "1";
        var jobs = (from i in Enumerable.Range(0, runs)
                    from id in Data.Characters.Keys.Order(StringComparer.Ordinal)
                    where id != "tutorial_tsukasa" && (!first || id is "default" or "striker_shion" or "striker_cain")
                    from policy in Enum.GetValues<Pick>()
                    select (id, policy, seed: 7919 + i * 104729)).ToArray();
        File.WriteAllText(path + ".partial", "");
        var rows = new List<Row>[jobs.Length];
        await Parallel.ForEachAsync(Enumerable.Range(0, jobs.Length),
            new ParallelOptions { MaxDegreeOfParallelism = 4 }, async (index, ct) =>
            {
                var (id, policy, seed) = jobs[index];
                try
                {
                    rows[index] = await Walk(id, policy, seed, first, ct);
                    lock (rows)
                        File.AppendAllLines(path + ".partial", rows[index].Select(row => JsonSerializer.Serialize(row)));
                }
                catch (Exception ex) { throw new InvalidOperationException($"{id} {policy} seed={seed}", ex); }
            });
        var all = rows.SelectMany(a => a).ToArray();
        File.WriteAllLines(path + ".jsonl", all.Select(row => JsonSerializer.Serialize(row)));
        var table = new StringBuilder();
        table.AppendLine("|キャラ|方針|層（目標%）|到達%|突破%|終了時平均枚数|敗北・打切（件数）|");
        table.AppendLine("|---|---|---:|---:|---:|---:|---|");
        foreach (var g in all.GroupBy(x => (x.Character, x.Policy)))
        for (int act = 1; act <= (first ? 1 : RunConstants.MaxAct); act++)
        {
            var here = g.Where(x => x.Act == act).ToArray();
            int goal = act switch { 1 => 70, 2 => 40, _ => 10 };
            var losses = here.Where(x => x.Defeat != null).GroupBy(x => (x.Capped ? "打切 " : "") + x.Defeat)
                .Select(d => $"{d.Key}×{d.Count()}");
            string deck = here.Length == 0 ? "—" : here.Average(x => x.Deck).ToString("F1");
            table.AppendLine($"|{Data.Characters[g.Key.Character].Name}|{g.Key.Policy}|{act}（{goal}）|" +
                $"{100.0 * here.Length / runs:F1}|{100.0 * here.Count(x => x.Defeat == null) / runs:F1}|" +
                $"{deck}|{string.Join("、", losses)}|");
        }
        File.WriteAllText(path + ".md", table.ToString());
    }

    // 最後まで見えている強敵だけを数える。未解決の「？」は参照しない。
    private static int Next(DungeonMap map, int current)
    {
        var counts = new Dictionary<int, int>();
        int Count(int id)
        {
            if (counts.TryGetValue(id, out int n)) return n;
            var node = map.GetNode(id);
            return counts[id] = (node.Kind == TileKind.Elite ? 1 : 0)
                + node.OutgoingNodeIds.Select(Count).DefaultIfEmpty().Min();
        }
        return map.GetNode(current).OutgoingNodeIds.OrderBy(Count).ThenBy(id => id).First();
    }

    [Fact]
    public void Avoids_a_later_elite_even_when_first_steps_are_equal()
    {
        var map = new DungeonMap([new(0, 0, 0, TileKind.Start, [1, 2]),
            new(1, 1, 0, TileKind.Enemy, [3]), new(2, 1, 1, TileKind.Enemy, [4]),
            new(3, 2, 0, TileKind.Elite, [5]), new(4, 2, 1, TileKind.Unknown, [5]),
            new(5, 3, 0, TileKind.Boss, [])], 0, 5);
        Assert.Equal(2, Next(map, 0));
    }

    private static SystemRng Stream(RunState s, RunRngPurpose purpose) =>
        new(RunRngSeed.Derive(s.RngSeed, s.CurrentAct, s.CurrentNodeId, purpose));

    private static async Task<List<Row>> Walk(string id, Pick policy, int seed, bool first, CancellationToken ct)
    {
        using var scope = CpuSearchLimits.Use(CpuSearchLimits.Default with
            { MaxMillisecondsPerCall = 0, ThrowOnSearchError = true });
        var start = new RunStartService(new DungeonMapGenerator(), MapGenerationConfigLoader.LoadAct1(),
            new NoSave(), seedSource: () => seed++, catalogSource: () => Data);
        var (run, map) = await start.StartAsync("simulation", id, ct);
        var choices = new SequentialRng(run.RngSeed);
        var rows = new List<Row>();
        while (true)
        {
            var offer = ActStartActions.GenerateChoices(run, run.CurrentAct, Data, Stream(run, RunRngPurpose.ActStartRelic));
            run = ActStartActions.ChooseRelic(run with { ActiveActStartRelicChoice = offer }, offer.RelicIds[0], Data)
                with { VisitedNodeIds = [map.StartNodeId] };
            while (run.CurrentNodeId != map.BossNodeId)
            {
                (run, _) = RunMover.Advance(run, Next(map, run.CurrentNodeId), 0, start, Data);
                if (run.ActiveEvent != null) run = ResolveEvent(run);
                if (run.ActiveRestPending)
                {
                    int index = Enumerable.Range(0, run.Deck.Length).Reverse()
                        .FirstOrDefault(i => CardUpgrade.CanUpgrade(run.Deck[i], Data), -1);
                    run = run.CurrentHp * 10 < run.MaxHp * 6 || index < 0
                        ? RestActions.Heal(run, Data) : RestActions.UpgradeCard(run, index, Data);
                }
                if (run.ActiveBattle is { } fight)
                {
                    var enc = Data.Encounters[fight.EncounterId];
                    var rng = Stream(run, RunRngPurpose.Battle);
                    var (battle, _) = BattleEngine.Start(run, enc.Id, rng, Data);
                    foreach (var p in battle.Participants.Where(p => p.CharacterId == Data.Alchemist))
                        battle = BattleParticipantAccess.Replace(battle, p with { AlchemyPool = Alchemy.DrawPool(Data, Data.Potions.Keys) });
                    for (int turn = 0; battle.Outcome == BattleOutcome.Pending; turn++)
                    {
                        if (turn >= 40)
                        {
                            rows.Add(new(id, policy, run.RngSeed, run.CurrentAct, run.Deck.Length, enc.Id, Capped: true));
                            return rows;
                        }
                        battle = BattleEngine.AutoPlayTurn(battle, BattleParticipantAccess.DefaultPrimaryParticipantId, rng, Data).State;
                    }
                    (run, _) = BattleEngine.Finalize(battle, run);
                    if (battle.Outcome != BattleOutcome.Victory)
                    {
                        rows.Add(new(id, policy, run.RngSeed, run.CurrentAct, run.Deck.Length, enc.Id));
                        return rows;
                    }
                    var reward = Stream(run, RunRngPurpose.BattleReward);
                    run = enc.Pool.Tier == EncounterGroup.Boss
                        ? BossRewardFlow.Resolve(run, Data, reward, enc.EnemyIds)
                        : PartyNodeFlow.GenerateBattleRewards(run, enc.Pool, Data.RewardTables[$"act{run.CurrentAct}"], Data, reward, enc.EnemyIds);
                }
                if (run.CurrentHp <= 0 || run.Progress == RunProgress.GameOver)
                {
                    rows.Add(new(id, policy, run.RngSeed, run.CurrentAct, run.Deck.Length, "event:" + run.ActiveEvent?.EventId));
                    return rows;
                }
                if (run.ActiveReward != null) run = TakeReward(run, policy, choices);
            }
            rows.Add(new(id, policy, run.RngSeed, run.CurrentAct, run.Deck.Length, null));
            if (first || run.CurrentAct == RunConstants.MaxAct) return rows;
            int act = run.CurrentAct + 1;
            var next = start.RehydrateMap(run.RngSeed, act);
            var advance = new SystemRng(RunRngSeed.Derive(run.RngSeed, act, next.StartNodeId, RunRngPurpose.ActTransition));
            run = ActTransition.AdvanceAct(run, map, next, Data, advance, start.ResolveUnknownsForAct(next, run.RngSeed, act));
            map = next;
        }
    }

    private static RunState TakeReward(RunState run, Pick policy, IRng choices)
    {
        var reward = run.ActiveReward!;
        if (!reward.GoldClaimed) run = RewardApplier.ApplyGold(run);
        if (reward.RelicId != null && !reward.RelicClaimed) run = RewardApplier.ClaimRelic(run, Data);
        if (reward.PotionId != null && !reward.PotionClaimed) run = RewardApplier.ApplyPotion(run, Data, autoOnly: true);
        if (reward.CardStatus == CardRewardStatus.Pending && reward.CardChoices.Length > 0)
        {
            var cards = reward.CardChoices;
            run = policy switch
            {
                Pick.Skip => RewardApplier.SkipCard(run),
                Pick.Random => RewardApplier.PickCard(run, cards[choices.NextInt(0, cards.Length)], Data),
                _ => RewardApplier.PickCard(run, cards.OrderByDescending(c => Data.Cards[c].Rarity).First(), Data)
            };
        }
        return reward.IsBossReward ? run : RewardApplier.Proceed(run);
    }

    private static RunState ResolveEvent(RunState s)
    {
        for (int step = 0; step < 24 && s.ActiveEvent is { } e; step++)
        {
            var rng = Stream(s, RunRngPurpose.EventSelection);
            if (e.PendingCardSelection is { } cards)
            {
                var indices = EventResolver.EligibleDeckIndices(s, cards.Operation, cards.Filter, Data, cards.Engrave);
                s = EventResolver.SelectCards(s, indices.Take(cards.Count).ToArray(), Data, rng);
            }
            else if (e.PendingRelicSelection is { } relics)
                s = EventResolver.ChooseRelic(s, relics.RelicIds[0], Data, rng);
            else if (e.ChosenIndex == null)
            {
                int last = Enumerable.Range(0, e.Choices.Length).Last(i => e.Choices[i].Condition?.IsSatisfied(s, Data) ?? true);
                s = EventResolver.ApplyChoice(s, last, Data, Stream(s, RunRngPurpose.EventChoice));
            }
            else break;
            s = BackpackActions.SettleCpu(s);
        }
        return s;
    }
}
