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

    private RosterRunPolicy(string id, ImmutableDictionary<string, StandardRunPolicy> policies) =>
        (Id, _policies) = (id, policies);

    /// <summary>較正前の版（roster-standard/1）。査定 JSON（12 人分）から作る。較正用の記録もこの版で採る。</summary>
    public static RosterRunPolicy Create(string cardValuesJson, DataCatalog catalog) =>
        Create(1, cardValuesJson, catalog);

    /// <summary>
    /// 1 回目の較正後の版（roster-standard/2）。11 人の係数は、査定 JSON に入っている実測を使う。セラは sera-standard/2。
    /// 較正の無い・古い・別の版のキャラが 1 人でもいれば <see cref="StaleRunValuesException"/>（版の混ざった計測をしないため）。
    /// </summary>
    public static RosterRunPolicy CreateV2(string cardValuesJson, DataCatalog catalog) =>
        Create(2, cardValuesJson, catalog);

    /// <summary>
    /// 2 回目の較正後の版（roster-standard/3）。敵の強化と戦闘 CPU の更新の後に採り直した実測を、セラも含む 12 人が使う。
    /// 始められない条件は <see cref="CreateV2"/> と同じ。
    /// </summary>
    public static RosterRunPolicy CreateV3(string cardValuesJson, DataCatalog catalog) =>
        Create(3, cardValuesJson, catalog);

    private static RosterRunPolicy Create(int version, string cardValuesJson, DataCatalog catalog)
    {
        var values = RunValueTable.Load(cardValuesJson, catalog);
        return new($"roster-standard/{version}", RunTactics.All.Keys.Append("default").ToImmutableDictionary(
            character => character,
            character => StandardRunPolicy.CreateFor(values, catalog, character, version), StringComparer.Ordinal));
    }

    public string Id { get; }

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
