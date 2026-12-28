using System.Text.Json;
using Microsoft.Extensions.Options;

namespace RoguelikeCardGame.Server.Services.FileBacked;

/// <summary>1データルート1サーバー。上限判定と追記を同じ順番待ちに入れる。</summary>
public sealed class FeedbackLog(IOptions<DataStorageOptions> options, TimeProvider clock)
{
    private readonly string _root = options.Value.RootDirectory;
    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly Dictionary<string, Queue<DateTime>> _recent = new(StringComparer.OrdinalIgnoreCase);
    private bool _loaded;

    public async Task<bool> TryAppendAsync(string accountId, string text, string? build, string screen,
        bool room, string? runId, CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            var at = clock.GetUtcNow().UtcDateTime;
            var cutoff = at.AddHours(-1);
            var path = Path.Combine(_root, "feedback.jsonl");
            if (!_loaded)
            {
                Directory.CreateDirectory(_root);
                if (File.Exists(path))
                    LoadRecent(path, cutoff);
                _loaded = true;
            }

            var times = TimesFor(accountId);
            while (times.TryPeek(out var oldest) && oldest <= cutoff)
                times.Dequeue();
            if (times.Count >= 10) return false;

            var line = JsonSerializer.Serialize(new { at, accountId, text, build, screen, room, runId });
            // 追記を始めたら通信切断で行の途中で打ち切らない。
            await File.AppendAllTextAsync(path, line + "\n", CancellationToken.None);
            times.Enqueue(at);
            return true;
        }
        finally { _gate.Release(); }
    }

    private Queue<DateTime> TimesFor(string id) =>
        _recent.TryGetValue(id, out var times) ? times : _recent[id] = new();

    private sealed record Stamp(DateTime At, string AccountId);

    private void LoadRecent(string path, DateTime cutoff)
    {
        // 再起動直後の最初の投稿時だけ、本文を保持せず直近1時間の時刻を読み戻す。
        _recent.Clear();
        foreach (var line in File.ReadLines(path))
        {
            try
            {
                var stamp = JsonSerializer.Deserialize<Stamp>(line, JsonSerializerOptions.Web);
                if (stamp is { AccountId: not null } && stamp.At > cutoff)
                    TimesFor(stamp.AccountId).Enqueue(stamp.At);
            }
            catch (JsonException) { /* 過去の壊れた行は数えない。 */ }
        }
    }
}
