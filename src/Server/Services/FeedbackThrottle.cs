namespace RoguelikeCardGame.Server.Services;

/// <summary>FeedbackLog のロック内だけで使う。各窓は棄却も含めて直近の上限件だけを持つ。</summary>
internal sealed class FeedbackThrottle
{
    private readonly Buckets _accounts = new(10, TimeSpan.FromHours(1));
    private readonly Buckets _ips = new(24, TimeSpan.FromMinutes(1));
    private readonly Window _global = new(60, TimeSpan.FromMinutes(1));
    private readonly Window _burst = new(30, TimeSpan.FromSeconds(10));
    private DateTime _closedUntil;

    internal void RestoreAccount(string accountId, DateTime at) => _accounts.Count(accountId, at);

    internal string? Count(string accountId, string ipHash, DateTime at)
    {
        // 先に全窓へ記録。既に制限中の送信も他の枠や再開時の判定に含める。
        bool account = _accounts.Count(accountId, at);
        bool ip = _ips.Count(ipHash, at);
        bool global = _global.Count(at);
        bool burst = _burst.Count(at);
        if (at < _closedUntil) return "cooldown";
        if (burst)
        {
            _closedUntil = at.AddMinutes(2);
            return "shutdown";
        }
        if (global) return "global_rate";
        if (ip) return "ip_rate";
        return account ? "account_rate" : null;
    }

    private sealed class Buckets(int limit, TimeSpan duration)
    {
        private readonly Dictionary<string, Window> _windows = new(StringComparer.OrdinalIgnoreCase);
        private DateTime _nextSweep;

        public bool Count(string key, DateTime at)
        {
            if (at >= _nextSweep)
            {
                foreach (var (id, window) in _windows)
                    if (window.Last <= at - duration) _windows.Remove(id);
                _nextSweep = at.AddMinutes(1);
            }
            if (!_windows.TryGetValue(key, out var current))
            {
                // 多数の異なる送信元を作られても辞書を増やし続けない。
                if (_windows.Count >= 8192) return true;
                _windows[key] = current = new Window(limit, duration);
            }
            return current.Count(at);
        }
    }

    private sealed class Window(int limit, TimeSpan duration)
    {
        private readonly Queue<DateTime> _times = new();
        public DateTime Last { get; private set; }

        public bool Count(DateTime at)
        {
            while (_times.TryPeek(out var oldest) && oldest <= at - duration)
                _times.Dequeue();
            bool over = _times.Count == limit;
            if (over) _times.Dequeue();
            _times.Enqueue(at);
            Last = at;
            return over;
        }
    }
}
