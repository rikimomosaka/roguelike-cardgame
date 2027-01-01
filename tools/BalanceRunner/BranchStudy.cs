using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text.Json;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Run.Cpu;

namespace BalanceRunner;

internal sealed record BranchPlan(string[] Kinds, int Scenes, int Candidates, int Futures, string Sampling,
    bool IncludeSkip, int SeedBase, string PolicyId, string RulesFingerprint)
{
    internal const int SourceSeed = 777001;
    internal static BranchPlan Parse(Dictionary<string, string> args, int seed, string policy, string fingerprint)
    {
        var p = new BranchPlan(args["--branches"].Split(','), int.Parse(args.GetValueOrDefault("--scenes", "50")),
            int.Parse(args.GetValueOrDefault("--candidates", "2")), int.Parse(args.GetValueOrDefault("--futures", "16")),
            args.GetValueOrDefault("--sampling", "mixed"), bool.Parse(args.GetValueOrDefault("--include-skip", "false")),
            seed, policy, fingerprint);
        if (seed != SourceSeed || p.Scenes < 1 || p.Candidates < 2 || p.Futures < 1 ||
            p.Sampling is not ("mixed" or "close" or "random") ||
            p.Kinds.Distinct().Count() != p.Kinds.Length ||
            p.Kinds.Any(k => k is not ("card-reward" or "rest" or "merchant")))
            throw new ArgumentException("Invalid branch plan. Use --branches card-reward,rest[,merchant] --scenes 50 --candidates 2 --futures 16 --sampling mixed|close|random --seed 777001");
        return p;
    }
}

internal sealed record Sample(Scene Scene, string Stratum, double Gap, string[] Ranking, string[] Moves);
internal sealed record BranchJob(string SceneId, int Future, long FutureSeed, string MoveId);

internal sealed class BranchStudy(BranchPlan plan, DeckWorkEstimator estimator)
{
    internal BranchPlan Plan => plan;
    internal string[] Kinds => plan.Kinds;
    private readonly ConcurrentBag<Scene> scenes = [];

    internal void Collect(Scene scene)
    {
        if (scene.Decision.Forecasts.Length != scene.Options.Length ||
            scene.Decision.Forecasts.Select(f => f.MoveId).Distinct().Count() != scene.Options.Length)
            throw new InvalidOperationException($"Missing forecasts at {scene.Id}");
        scenes.Add(scene);
    }

    internal IEnumerable<Sample> Select()
    {
        foreach (string kind in Kinds)
        {
            // 先に一様抽出し、その残りから僅差を採る。同点の並びも無作為。並列の完了順に依存しない。
            var pool = scenes.Where(s => s.Point.Kind == kind).OrderBy(s => s.JobId, StringComparer.Ordinal)
                .ThenBy(s => s.Point.Sequence).ToArray();
            new Random(plan.SeedBase + Array.IndexOf(Kinds, kind)).Shuffle(pool);
            int random = plan.Sampling switch { "close" => 0, "random" => plan.Scenes, _ => plan.Scenes / 2 };
            var close = pool.Skip(random).Select(s => (Scene: s, Gap: s.Gap(s.Ranking().ElementAt(1))))
                .OrderBy(x => x.Gap).Take(plan.Scenes - random).Select(x => x.Scene);
            int i = 0;
            foreach (var s in pool.Take(random).Concat(close))
            {
                var ranking = s.Ranking().ToArray();
                var moves = ranking.Take(plan.Candidates).ToList();
                if (kind == "card-reward" && plan.IncludeSkip)
                {
                    if (!moves.Contains("skip")) moves.Add("skip");
                    if (!s.Options.Any(m => m.Kind == "take-card" && moves.Contains(m.Id)))
                        moves.Add(ranking.First(id => s.Options.Any(m => m.Id == id && m.Kind == "take-card")));
                }
                yield return new(s, i++ < random ? "random" : "close", s.Gap(ranking[1]), ranking, [.. moves]);
            }
        }
    }

    internal IEnumerable<BranchJob> Jobs(Sample sample, int index)
    {
        for (int f = 0; f < plan.Futures; f++)
        {
            // 通常ランの int 種と別領域。JSON/JS で整数を正確に読める範囲。
            long seed = ((long)plan.SeedBase << 32) + checked(index * plan.Futures + f);
            foreach (var move in sample.Moves)
                yield return new(sample.Scene.Id, f, seed, move);
        }
    }

    internal int Execute(string folder, int workers, int sourceErrors)
    {
        var timer = Stopwatch.StartNew();
        using var records = Batch.Open(folder, "scenes.jsonl");
        using var output = Batch.Open(folder, "branches.jsonl");
        var selected = Select().ToArray();
        int errors = sourceErrors;
        foreach (var kind in Kinds)
        {
            int count = selected.Count(s => s.Scene.Point.Kind == kind);
            Console.WriteLine($"{kind} available={scenes.Count(s => s.Point.Kind == kind)} selected={count}/{plan.Scenes}");
            if (count < plan.Scenes) errors++;
        }
        scenes.Clear();
        foreach (var sample in selected)
        {
            var s = sample.Scene;
            records.WriteLine(JsonSerializer.Serialize(new
            {
                sceneId = s.Id, s.JobId, s.Point, s.Before, s.View.MapSummary, s.State.VisitedNodeIds,
                s.State.UnknownResolutions, s.State.UnknownRoomsRevealed, s.State.UnknownRoomOverride,
                s.State.NodeFields, s.State.ActiveMerchant, s.State.ActiveReward, s.State.ActiveRestPending,
                s.Options, s.Decision, sample.Stratum, sample.Gap, sample.Ranking, sample.Moves
            }, Batch.Json));
        }
        records.Flush();
        var jobs = selected.SelectMany((sample, i) => Jobs(sample, i).Select(job => (sample.Scene, Job: job))).ToArray();
        long elapsed = 0;
        Parallel.ForEach(jobs, new ParallelOptions { MaxDegreeOfParallelism = workers }, item =>
        {
            var (scene, job) = item;
            var clock = Stopwatch.StartNew();
            string result = "error";
            string? error = null;
            Walker? w = null;
            object[] acts = [];
            try
            {
                using var scope = CpuSearchLimits.Use(Batch.Limits);
                w = Walker.Resume(scene, job.MoveId, (ulong)job.FutureSeed);
                result = w.Continue();
                acts = w.Log.Checkpoints.Where(c => c.Kind == "act-exit").Select(c => c.State)
                    .Concat(result == "victory" ? [] : new[] { w.Log.Capture(w.State) })
                    .Select(s => new { s.Act, cleared = w.Cleared >= s.Act, deckWork = w.Work(s, estimator) }).ToArray();
            }
            catch (Exception ex) { error = ex.ToString(); result = "error"; }
            clock.Stop();
            Interlocked.Add(ref elapsed, clock.Elapsed.Ticks);
            var line = JsonSerializer.Serialize(new
            {
                job.SceneId, job.MoveId, job.Future, job.FutureSeed, result, error,
                reachedAct = w?.State.CurrentAct, clearedActs = w?.Cleared, acts,
                delta = w?.Log.Decisions.FirstOrDefault()?.Delta, elapsedMs = clock.Elapsed.TotalMilliseconds
            }, Batch.Json);
            lock (output)
            {
                output.WriteLine(line);
                if (error != null) errors++;
            }
        });
        output.Flush();
        Console.WriteLine($"branches={jobs.Length} errorsOrShortages={errors} wallSeconds={timer.Elapsed.TotalSeconds:F3} meanSeconds={TimeSpan.FromTicks(elapsed).TotalSeconds / Math.Max(1, jobs.Length):F3}");
        return errors == 0 ? 0 : 1;
    }
}
