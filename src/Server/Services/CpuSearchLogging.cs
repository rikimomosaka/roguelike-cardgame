using Microsoft.Extensions.Logging;
using RoguelikeCardGame.Core.Battle.Engine;

namespace RoguelikeCardGame.Server.Services;

/// <summary>
/// CPU の探索が貪欲法へ切り替えた知らせを、サーバーのログへ出す（docs/current-cpu-card-play-policy.md §7）。
/// 本番の探索は、不具合が出ても例外を握りつぶして戦闘を続ける。Core は記録先を知らないので、ここでログへつなぐ。
/// </summary>
internal static class CpuSearchLogging
{
    /// <summary>ログの分類名。</summary>
    public const string Category = "RoguelikeCardGame.CpuSearch";

    /// <summary>このプロセスの知らせ先を、loggers のログにする（起動時に 1 回呼ぶ）。</summary>
    public static void Attach(ILoggerFactory loggers)
    {
        var logger = loggers.CreateLogger(Category);
        CpuSearchDiagnostics.FallbackSink = fallback => Write(logger, fallback);
    }

    /// <summary>知らせ 1 件をログへ書く。探索の不具合は警告（例外つき）、時間切れは情報。</summary>
    internal static void Write(ILogger logger, CpuSearchFallback fallback)
    {
        string side = fallback.IsEnemy ? "敵" : "味方";
        if (fallback.IsBug)
        {
            logger.LogWarning(
                fallback.Exception,
                "CPU の探索が失敗したので、{Side} {ActorId} のこのターンの残りは貪欲法で決めました（探索の不具合。理由: {Reason}）。",
                side, fallback.ActorId, fallback.Reason);
        }
        else
        {
            logger.LogInformation(
                "CPU の探索が時間の上限を超えたので、{Side} {ActorId} のこのターンの残りは貪欲法で決めました（理由: {Reason}）。",
                side, fallback.ActorId, fallback.Reason);
        }
    }
}
