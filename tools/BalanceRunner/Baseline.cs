using System.Text.Json;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run.Cpu;

namespace BalanceRunner;

internal sealed class ChoiceRandom(ulong seed) : IChoiceRandom
{
    private readonly SequentialRng rng = new(seed);
    internal int Position { get; private set; }
    public int NextInt(int exclusiveMax)
    {
        if (exclusiveMax > 0) Position++;
        return rng.NextInt(0, exclusiveMax);
    }

    public double NextDouble()
    {
        Position++;
        return rng.NextDouble();
    }

    // SequentialRng は有効な範囲への抽選 1 回につき 1 ステップ。
    internal ChoiceRandom At(int position)
    {
        var copy = new ChoiceRandom(seed);
        for (int i = 0; i < position; i++) copy.NextDouble();
        return copy;
    }
}

internal sealed record VisibleNode(int Id, int Row, TileKind Kind, int[] Next);

internal sealed class Baseline(string name, DataCatalog data) : IRunPolicy
{
    public string Id { get; } = name is "Skip" or "Random" or "Highest" or "Initial" ? name + "/1"
        : throw new ArgumentException($"Unknown policy: {name}");

    public RunDecision Choose(VisibleRun view, DecisionPoint point, IReadOnlyList<LegalMove> options, IChoiceRandom policyRandom)
    {
        RunDecision Take(LegalMove move, string reason) => new(move.Id, reason, []);
        switch (point.Kind)
        {
            case "route":
                var nodes = JsonSerializer.Deserialize<VisibleNode[]>(view.MapSummary, Batch.Json)!.ToDictionary(n => n.Id);
                var costs = new Dictionary<int, int>();
                int Count(int id) => costs.TryGetValue(id, out int cost) ? cost :
                    costs[id] = (nodes[id].Kind == TileKind.Elite ? 1 : 0)
                        + nodes[id].Next.Select(Count).DefaultIfEmpty().Min();
                return Take(options.OrderBy(o => Count(int.Parse(o.Id))).ThenBy(o => int.Parse(o.Id)).First(), "fewest-elites");
            case "card-reward":
                var cards = options.Where(o => o.Kind == "take-card").ToArray();
                return name switch
                {
                    "Skip" or "Initial" => Take(options.Single(o => o.Kind == "skip"), "skip"),
                    "Random" => Take(cards[policyRandom.NextInt(cards.Length)], "random"),
                    _ => Take(cards.OrderByDescending(c => data.Cards[c.CardId!].Rarity).First(), "highest")
                };
            case "rest":
                // Initial は初期デッキのみの計測用: 強化せず常に回復する。
                if (name == "Initial")
                    return Take(options.FirstOrDefault(o => o.Kind == "heal") ?? options[0], "heal");
                return view.Hp * 10 < view.MaxHp * 6 || options.Count == 1
                    ? Take(options[0], "heal") : Take(options[^1], "upgrade-last");
            case "event": return Take(options[^1], "last");
            case "merchant": return Take(options.Single(o => o.Kind == "leave"), "leave");
            default:
                // Initial は報酬アイテム（金・ポーション・レリック・サモン）も見送る。
                // 開始レリックのように見送りが無い選択だけ先頭を取る。
                if (name == "Initial" && options.FirstOrDefault(o => o.Kind == "skip") is { } skip)
                    return Take(skip, "skip");
                return Take(options[0], "first");
        }
    }
}
