using System;
using System.Threading;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// CPU の探索が、不具合か時間切れで今までの貪欲法へ切り替えた時の知らせ 1 件（docs/current-cpu-card-play-policy.md §7）。
/// </summary>
/// <param name="Reason">
/// 理由。<see cref="CpuSearchFallbackReason.SearchError"/>・<see cref="CpuSearchFallbackReason.StepRejected"/> は探索の不具合、
/// <see cref="CpuSearchFallbackReason.TimeUp"/> は時間の上限（不具合ではない。機械が遅い・混んでいる）。
/// 数の上限で切り替えた時（決めたとおりの動き）は知らせない。
/// </param>
/// <param name="ActorId">切り替えたキャラ（味方は参加者の ID、敵は敵の個体 ID）。</param>
/// <param name="IsEnemy">敵か。</param>
/// <param name="Exception">不具合の時の例外（時間切れの時は null）。</param>
public sealed record CpuSearchFallback(
    CpuSearchFallbackReason Reason,
    string ActorId,
    bool IsEnemy,
    Exception? Exception)
{
    /// <summary>探索の不具合か（時間切れではない）。</summary>
    public bool IsBug => Reason != CpuSearchFallbackReason.TimeUp;
}

/// <summary>
/// CPU の探索が貪欲法へ切り替えた時に、外へ知らせる出口。
/// 本番は例外を握りつぶして戦闘を続けるので（<see cref="CpuSearchLimits.ThrowOnSearchError"/> = false）、
/// 知らせる先が無いと不具合に気づけない。Core は記録先を知らないので、Server が起動時にログへつなぐ。
/// </summary>
public static class CpuSearchDiagnostics
{
    private static Action<CpuSearchFallback>? _sink;
    private static readonly AsyncLocal<Action<CpuSearchFallback>?> Scoped = new();

    /// <summary>
    /// プロセス全体の知らせ先（無ければ null）。ほかのスレッドで動く戦闘から同時に呼ばれることがある。
    /// <see cref="Listen"/> で聞いている呼び出しの流れの中では、そちらだけが呼ばれる。
    /// </summary>
    public static Action<CpuSearchFallback>? FallbackSink
    {
        get => Volatile.Read(ref _sink);
        set => Volatile.Write(ref _sink, value);
    }

    /// <summary>
    /// この呼び出しの流れ（ここから始めた並列の処理も含む）の中だけ、知らせを listener で受ける。戻り値を Dispose すると元に戻る。
    /// ほかのスレッドで動いている戦闘の知らせは混ざらない（テスト用）。
    /// </summary>
    public static IDisposable Listen(Action<CpuSearchFallback> listener)
    {
        ArgumentNullException.ThrowIfNull(listener);
        var previous = Scoped.Value;
        Scoped.Value = listener;
        return new Scope(previous);
    }

    /// <summary>知らせる。知らせる先が投げた例外は捨てる（知らせる先の失敗で戦闘を止めない）。</summary>
    internal static void Report(
        CpuSearchFallbackReason reason, string actorId, bool isEnemy, Exception? exception)
    {
        var listener = Scoped.Value ?? FallbackSink;
        if (listener is null) return;
        try
        {
            listener(new CpuSearchFallback(reason, actorId, isEnemy, exception));
        }
        catch (Exception)
        {
            // 知らせる先の失敗は、戦闘の結果に関係させない。
        }
    }

    private sealed class Scope : IDisposable
    {
        private readonly Action<CpuSearchFallback>? _previous;

        public Scope(Action<CpuSearchFallback>? previous) => _previous = previous;

        public void Dispose() => Scoped.Value = _previous;
    }
}
