using System;
using System.Threading;
using System.Threading.Tasks;

namespace RoguelikeCardGame.Server.Abstractions;

/// <summary>
/// アカウントごとのチュートリアルの進み具合（2026-12-02）。
/// Offered: 初回ログイン時の「戦い方を教えようか？」に答えた（始めた・断った）。Completed: 最後まで終えた。
/// </summary>
public sealed record TutorialProgress(bool Offered, bool Completed, DateTimeOffset? CompletedAt = null)
{
    public static TutorialProgress None { get; } = new(false, false);
}

/// <summary>アカウント別のチュートリアルの進み具合を永続化する。</summary>
/// <remarks>Server 専用。VR 移植時は UdonSharp の PlayerData API に置き換える。</remarks>
public interface ITutorialProgressRepository
{
    /// <summary>保存が無い場合は <see cref="TutorialProgress.None"/> を返す。</summary>
    Task<TutorialProgress> GetOrDefaultAsync(string accountId, CancellationToken ct);

    Task UpsertAsync(string accountId, TutorialProgress progress, CancellationToken ct);
}
