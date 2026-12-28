using System.Collections.Immutable;

namespace RoguelikeCardGame.Core.Run;

/// <summary>第1層の抽選と景色をまとめるキー。保存するのは Id のみ。</summary>
public sealed record FirstActPattern(string Id, string Name)
{
    public static readonly FirstActPattern ForestShrine = new("wa-forest-shrine", "森の祠");
    public static readonly FirstActPattern Legacy = new("legacy", "従来");
    public static readonly ImmutableArray<FirstActPattern> All = [ForestShrine, Legacy];
    public static FirstActPattern Default => ForestShrine;

    public static FirstActPattern? Find(string id) => All.FirstOrDefault(p => p.Id == id);
}
