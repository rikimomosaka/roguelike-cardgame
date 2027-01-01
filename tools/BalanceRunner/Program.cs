using BalanceRunner;
using RoguelikeCardGame.Core.Data;

try
{
    var data = EmbeddedDataLoader.LoadCatalog();
    var names = data.Characters.Keys.Where(k => k != "tutorial_tsukasa").Order(StringComparer.Ordinal).ToArray();
    var options = new Dictionary<string, string>();
    for (int i = 0; i < args.Length; i += 2)
    {
        if (i + 1 == args.Length || args[i] is not ("--out" or "--workers" or "--characters" or "--policies" or "--runs" or "--seed"))
            throw new ArgumentException($"Unknown or incomplete option: {args[i]}");
        options.Add(args[i], args[i + 1]);
    }
    if (!options.TryGetValue("--out", out var folder))
        throw new ArgumentException("--out DIR [--workers 8] [--characters default,striker_shion] [--policies Skip,Random,Highest] [--runs 1] [--seed 7919]");
    var characters = options.GetValueOrDefault("--characters")?.Split(',') ?? names;
    var policies = options.GetValueOrDefault("--policies", "Skip,Random,Highest").Split(',');
    int workers = int.Parse(options.GetValueOrDefault("--workers", "8"));
    int count = int.Parse(options.GetValueOrDefault("--runs", "1"));
    int seed = int.Parse(options.GetValueOrDefault("--seed", "7919"));
    if (characters.Except(names).Any() || workers < 1 || count < 1 || seed < 0)
        throw new ArgumentException("Invalid character, worker count, run count or seed.");
    var registry = new PolicyRegistry();
    var jobs = Batch.Prepare(data, characters, policies, count, seed, registry);
    return Batch.Execute(folder, jobs, workers);
}
catch (Exception e)
{
    Console.Error.WriteLine(e.Message);
    return 2;
}
