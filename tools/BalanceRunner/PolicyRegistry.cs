using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Run.Cpu;

namespace BalanceRunner;

// CLI 名は呼出側の短縮名。履歴には方針自身の版付き Id を使う。
public sealed class PolicyRegistry
{
    private readonly Dictionary<string, Func<DataCatalog, IRunPolicy>> factories = new(StringComparer.Ordinal);

    public PolicyRegistry()
    {
        foreach (string name in new[] { "Skip", "Random", "Highest", "Initial" })
            Register(name, data => new Baseline(name, data));
    }

    public PolicyRegistry Register(string name, Func<DataCatalog, IRunPolicy> factory)
    {
        factories.Add(name, factory);
        return this;
    }

    internal IRunPolicy Create(string name, DataCatalog data) =>
        factories.TryGetValue(name, out var create) ? create(data) :
            throw new ArgumentException($"Unknown policy: {name} ({string.Join(", ", factories.Keys)})");
}
