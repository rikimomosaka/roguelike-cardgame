using System.Diagnostics;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Run.Cpu;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services;

namespace BalanceRunner;

internal sealed record Departure(string JobId, string CharacterId, string PolicyId, int RequestedSeed,
    ulong? ActualSeed, int Attempts, string? Error);
internal sealed record Job(Departure Info, Walker? Walker);

internal static class Batch
{
    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };
    // Program が走らせる前に 1 度だけ決める（比較実験の --enemy-weights）。
    internal static CpuSearchLimits Limits { get; set; } = CpuSearchLimits.Default with
        { MaxMillisecondsPerCall = 0, ThrowOnSearchError = true };

    private sealed class NoSave : ISaveRepository
    {
        public Task SaveAsync(string id, RunState state, CancellationToken ct) => Task.CompletedTask;
        public Task<RunState?> TryLoadAsync(string id, CancellationToken ct) => throw new NotSupportedException();
        public Task DeleteAsync(string id, CancellationToken ct) => throw new NotSupportedException();
    }

    internal static List<Job> Prepare(DataCatalog data, string[] characters, string[] policies, int count, int seed, PolicyRegistry? registry = null)
    {
        registry ??= new PolicyRegistry();
        var jobs = new List<Job>();
        var seen = new HashSet<(string, string, ulong)>();
        for (int i = 0; i < count; i++)
        foreach (string character in characters)
        foreach (string name in policies)
        {
            int requested = checked(seed + i * 104729);
            var policy = registry.Create(name, data);
            var info = new Departure($"job-{jobs.Count:D6}", character, policy.Id, requested, null, 0, null);
            int attempts = 0;
            Walker walker;
            try
            {
                var start = new RunStartService(new DungeonMapGenerator(), MapGenerationConfigLoader.LoadAct1(),
                    new NoSave(), () => DateTimeOffset.UnixEpoch, () => checked(requested + attempts++), () => data);
                var (state, map) = start.StartAsync("simulation", character, default).GetAwaiter().GetResult();
                info = info with { ActualSeed = state.RngSeed, Attempts = attempts };
                walker = new(data, start, state, map, policy);
            }
            catch (Exception e)
            {
                jobs.Add(new(info with { Attempts = attempts, Error = e.ToString() }, null));
                continue;
            }
            if (!seen.Add((character, policy.Id, info.ActualSeed!.Value)))
                throw new ArgumentException($"Duplicate departure: {info}");
            jobs.Add(new(info, walker));
        }
        return jobs;
    }

    private static string Fingerprint()
    {
        var core = typeof(DataCatalog).Assembly;
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        foreach (var name in core.GetManifestResourceNames().Order(StringComparer.Ordinal))
        {
            using var input = core.GetManifestResourceStream(name)!;
            hash.AppendData(Encoding.UTF8.GetBytes(name));
            hash.AppendData(SHA256.HashData(input));
        }
        return Convert.ToHexString(hash.GetHashAndReset());
    }

    internal static StreamWriter Open(string folder, string file) =>
        new(File.Open(Path.Combine(folder, file), FileMode.CreateNew, FileAccess.Write));

    internal static int Execute(string folder, List<Job> jobs, int workers, BranchStudy? study = null,
        Overrides? overrides = null)
    {
        Directory.CreateDirectory(folder);
        using (var manifest = Open(folder, "manifest.json"))
            manifest.WriteLine(JsonSerializer.Serialize(new
            {
                schema = 1, commit = typeof(Batch).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()!
                    .InformationalVersion.Split('+').Last(),
                runtime = Environment.Version.ToString(), workers, serverGc = System.Runtime.GCSettings.IsServerGC,
                data = overrides == null ? "embedded" : "embedded+overrides", dataSha256 = Fingerprint(),
                overridesSha256 = overrides?.Sha256, overrideFiles = overrides?.Files, cpu = Limits, turnLimit = Walker.TurnLimit,
                firstAct = FirstActPattern.Default.Id, alchemy = "all", jobs = jobs.Select(j => j.Info),
                branchSchema = study == null ? 0 : 1, branch = study?.Plan
            }, Json));
        using var runs = Open(folder, "runs.jsonl");
        using var decisions = Open(folder, "decisions.jsonl");
        using var battles = Open(folder, "battles.jsonl");
        int errors = 0;
        var timer = Stopwatch.StartNew();
        // 受け取ったジョブを消費し、書き出したランの履歴は保持しない。
        var pending = jobs.ToArray();
        jobs.Clear();
        Parallel.For(0, pending.Length, new ParallelOptions { MaxDegreeOfParallelism = workers }, index =>
        {
            var job = pending[index];
            pending[index] = job with { Walker = null };
            var w = job.Walker;
            string result = "error";
            string? error = job.Info.Error;
            var elapsed = Stopwatch.StartNew();
            try
            {
                using var scope = CpuSearchLimits.Use(Limits);
                if (w != null)
                {
                    w.Sampling = study;
                    w.SourceId = job.Info.JobId;
                    result = w.Walk();
                }
            }
            catch (NoProgressException ex) { result = "stalled"; error = ex.Message; }
            catch (Exception ex) { error = ex.ToString(); }
            elapsed.Stop();
            var line = JsonSerializer.Serialize(new { job.Info.JobId, job.Info.CharacterId, job.Info.PolicyId,
                job.Info.ActualSeed, result, error, reachedAct = w?.State.CurrentAct ?? 0, clearedActs = w?.Cleared ?? 0,
                final = w?.Log.Capture(w.State), checkpoints = w?.Log.Checkpoints, steps = w?.Log.Steps,
                rewardLog = w?.State.RewardLog, elapsedMs = elapsed.Elapsed.TotalMilliseconds }, Json);
            lock (runs)
            {
                if (w != null)
                {
                    foreach (var choice in w.Log.Decisions)
                        decisions.WriteLine(JsonSerializer.Serialize(new { job.Info.JobId, job.Info.PolicyId, choice }, Json));
                    foreach (var battle in w.Log.Battles)
                        battles.WriteLine(JsonSerializer.Serialize(new { job.Info.JobId, battle }, Json));
                }
                runs.WriteLine(line);
                if (error != null) errors++;
            }
        });
        decisions.Flush();
        battles.Flush();
        runs.Flush();
        Console.WriteLine($"jobs={pending.Length} errors={errors} wallSeconds={timer.Elapsed.TotalSeconds:F3}");
        if (study != null) return study.Execute(folder, workers, errors);
        return errors == 0 ? 0 : 1;
    }
}
