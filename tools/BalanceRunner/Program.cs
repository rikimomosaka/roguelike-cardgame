using BalanceRunner;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Run.Cpu;

try
{
    var options = new Dictionary<string, string>();
    for (int i = 0; i < args.Length; i += 2)
    {
        if (i + 1 == args.Length || args[i] is not ("--out" or "--workers" or "--characters" or "--policies" or "--runs" or "--seed" or "--card-values"
            or "--branches" or "--scenes" or "--candidates" or "--futures" or "--sampling" or "--include-skip"
            or "--overrides" or "--enemy-weights"))
            throw new ArgumentException($"Unknown or incomplete option: {args[i]}");
        options.Add(args[i], args[i + 1]);
    }
    if (!options.TryGetValue("--out", out var folder))
        throw new ArgumentException("--out DIR [--workers 8] [--characters default,striker_shion] [--policies Skip,Random,Highest,Initial,Sera,Roster,Roster2,Roster3] [--runs 1] [--seed 7919] [--card-values FILE] [--overrides DIR] [--enemy-weights enemy|hero]");
    var overrides = options.TryGetValue("--overrides", out var overrideFolder) ? Overrides.Load(overrideFolder) : null;
    var data = overrides?.Data ?? EmbeddedDataLoader.LoadCatalog();
    var names = data.Characters.Keys.Where(k => k != "tutorial_tsukasa").Order(StringComparer.Ordinal).ToArray();
    Batch.Limits = options.GetValueOrDefault("--enemy-weights", "enemy") switch
    {
        "enemy" => Batch.Limits,
        "hero" => Batch.Limits with { EnemyUsesHeroWeights = true },
        var other => throw new ArgumentException($"Unknown enemy weights: {other}"),
    };
    bool branch = options.ContainsKey("--branches");
    if (!branch && options.Keys.Any(k => k is "--scenes" or "--candidates" or "--futures" or "--sampling" or "--include-skip"))
        throw new ArgumentException("Branch options require --branches card-reward,rest");
    var characters = options.GetValueOrDefault("--characters")?.Split(',') ?? (branch ? ["default"] : names);
    var policies = options.GetValueOrDefault("--policies", branch ? "Sera" : "Skip,Random,Highest").Split(',');
    if (branch && (characters is not ["default"] || policies is not ["Sera" or "Sera1"]))
        throw new ArgumentException("Branch runs require default and one of Sera, Sera1.");
    int workers = int.Parse(options.GetValueOrDefault("--workers", "8"));
    int count = int.Parse(options.GetValueOrDefault("--runs", branch ? "50" : "1"));
    int seed = int.Parse(options.GetValueOrDefault("--seed", branch ? BranchPlan.SourceSeed.ToString() : "7919"));
    if (characters.Except(names).Any() || workers < 1 || count < 1 || seed < 0)
        throw new ArgumentException("Invalid character, worker count, run count or seed.");
    var registry = new PolicyRegistry();
    BranchStudy? study = null;
    if (options.TryGetValue("--card-values", out var cardValuesPath))
    {
        var json = File.ReadAllText(cardValuesPath);
        void Register(string name, Func<string, DataCatalog, IRunPolicy> factory)
        {
            IRunPolicy? shared = null;
            registry.Register(name, catalog => shared ??= factory(json, catalog));
        }
        Register("Sera", StandardRunPolicy.Create);
        Register("Sera1", StandardRunPolicy.CreateV1);
        Register("Roster", RosterRunPolicy.Create);
        Register("Roster2", RosterRunPolicy.CreateV2);
        Register("Roster3", RosterRunPolicy.CreateV3);
        if (branch)
        {
            var table = RunValueTable.Load(json, data);
            var plan = BranchPlan.Parse(options, seed, registry.Create(policies[0], data).Id, table.RulesFingerprint);
            study = new(plan, new DeckWorkEstimator(table, data));
        }
    }
    else if (policies.Any(p => p is "Sera" or "Sera1" or "Roster" or "Roster2" or "Roster3"))
        throw new ArgumentException("Sera/Roster policy requires --card-values FILE.");
    var jobs = Batch.Prepare(data, characters, policies, count, seed, registry);
    return Batch.Execute(folder, jobs, workers, study, overrides);
}
catch (Exception e)
{
    Console.Error.WriteLine(e.Message);
    return 2;
}
