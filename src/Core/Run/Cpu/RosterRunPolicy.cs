using System.Collections.Immutable;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Run.Cpu;

/// <summary>
/// 12 人の標準方針を 1 つにまとめた物。見えているキャラの方針へ渡すだけで、自分では判断しない。
/// 計測ツールは、キャラと方針の名前の組で 1 つの方針を使い回すので、この 1 つを登録すれば全員を動かせる。
/// 1 人でも査定 JSON と合わなければ、計測を始めずに例外にする。
/// </summary>
public sealed class RosterRunPolicy : IRunPolicy
{
    private readonly ImmutableDictionary<string, StandardRunPolicy> _policies;

    private RosterRunPolicy(ImmutableDictionary<string, StandardRunPolicy> policies) => _policies = policies;

    /// <summary>査定 JSON（12 人分）から作る。セラは sera-standard/2 と同じ物。</summary>
    public static RosterRunPolicy Create(string cardValuesJson, DataCatalog catalog)
    {
        var values = RunValueTable.Load(cardValuesJson, catalog);
        return new(RunTactics.All.Keys.Append("default").ToImmutableDictionary(
            id => id, id => StandardRunPolicy.CreateFor(values, catalog, id), StringComparer.Ordinal));
    }

    public string Id => "roster-standard/1";

    /// <summary>キャラの ID → 受け持つ方針の版（shion-standard/1 など）。計測の manifest に残す。</summary>
    public ImmutableDictionary<string, string> PolicyIds =>
        _policies.ToImmutableDictionary(p => p.Key, p => p.Value.Id, StringComparer.Ordinal);

    public RunDecision Choose(
        VisibleRun view, DecisionPoint point, IReadOnlyList<LegalMove> options, IChoiceRandom policyRandom)
    {
        ArgumentNullException.ThrowIfNull(view);
        return _policies.TryGetValue(view.CharacterId, out var policy)
            ? policy.Choose(view, point, options, policyRandom)
            : throw new NotSupportedException($"{Id} は {view.CharacterId} に対応していません");
    }
}
