using System;
using System.Collections.Generic;

namespace RoguelikeCardGame.Server.Services;

/// <summary>
/// パスワードの総当たりを遅くする。同じアカウント ID で続けて
/// <see cref="MaxFailures"/> 回まちがえると、<see cref="LockSeconds"/> 秒のあいだログインを受け付けない。
/// 記録はメモリ上だけ（サーバーを再起動すると消える）。
/// </summary>
public sealed class LoginThrottle
{
    public const int MaxFailures = 5;
    public const int LockSeconds = 30;
    private const int MaxTrackedAccounts = 10_000;

    private readonly TimeProvider _time;
    private readonly object _gate = new();
    private readonly Dictionary<string, Entry> _entries = new(StringComparer.OrdinalIgnoreCase);

    public LoginThrottle(TimeProvider? time = null) => _time = time ?? TimeProvider.System;

    /// <summary>いまログインを試せるなら 0、待つ必要があれば残り秒数（切り上げ）。</summary>
    public int SecondsUntilAllowed(string accountId)
    {
        lock (_gate)
        {
            if (!_entries.TryGetValue(accountId, out var entry)) return 0;
            var remaining = entry.LockedUntil - _time.GetUtcNow();
            return remaining > TimeSpan.Zero ? (int)Math.Ceiling(remaining.TotalSeconds) : 0;
        }
    }

    public void RecordFailure(string accountId)
    {
        lock (_gate)
        {
            var now = _time.GetUtcNow();
            if (_entries.Count >= MaxTrackedAccounts && !_entries.ContainsKey(accountId))
                PruneExpired(now);

            _entries.TryGetValue(accountId, out var entry);
            var failures = entry.Failures + 1;
            var lockedUntil = failures >= MaxFailures
                ? now.AddSeconds(LockSeconds)
                : entry.LockedUntil;
            _entries[accountId] = new Entry(failures, lockedUntil, now);
        }
    }

    public void RecordSuccess(string accountId)
    {
        lock (_gate)
        {
            _entries.Remove(accountId);
        }
    }

    private void PruneExpired(DateTimeOffset now)
    {
        var stale = new List<string>();
        foreach (var (id, entry) in _entries)
        {
            if (entry.LockedUntil <= now && now - entry.LastFailure > TimeSpan.FromMinutes(10))
                stale.Add(id);
        }
        foreach (var id in stale) _entries.Remove(id);
        // それでも溢れるなら全部忘れる（記録が無いだけで、照合そのものは変わらない）。
        if (_entries.Count >= MaxTrackedAccounts) _entries.Clear();
    }

    private readonly record struct Entry(int Failures, DateTimeOffset LockedUntil, DateTimeOffset LastFailure);
}
