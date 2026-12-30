using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace RoguelikeCardGame.Server.Services.FileBacked;

internal readonly record struct FeedbackAttempt(
    DateTime At, string AccountId, string IpHash, string? Reason, string Kind = FeedbackContent.Note);

/// <summary>1データルート1サーバー。試行の計数と書き込みは分離し、本文を待つ間に他の人を止めない。</summary>
public sealed class FeedbackLog(IOptions<DataStorageOptions> options, TimeProvider clock)
{
    private const string Accepted = "feedback.jsonl";
    private const string Rejected = "feedback-rejected.jsonl";
    internal const int AcceptedBytes = 8 * 1024 * 1024;
    internal const int RejectedBytes = 1024 * 1024;
    private readonly string _root = options.Value.RootDirectory;
    private readonly SemaphoreSlim _writer = new(1, 1);
    // 種類ごとに別の枠で数える。落ちた知らせが続いても、人が書いた感想は断られない（逆も同じ）。
    private readonly Dictionary<string, FeedbackThrottle> _throttles = new()
    {
        [FeedbackContent.Note] = new(), [FeedbackContent.Crash] = new(),
    };
    private readonly object _gate = new();
    private readonly byte[] _ipKey = RandomNumberGenerator.GetBytes(32);
    private bool _loaded;
    private long _sampleMinute;
    private int _samples;

    /// <summary>試行を kind の枠へ数える（本文を読む前。kind は URL の ?kind= から。知らない種類は感想の枠）。</summary>
    internal FeedbackAttempt Begin(string accountId, IPAddress? ip, string kind = FeedbackContent.Note)
    {
        var ipHash = Convert.ToHexString(HMACSHA256.HashData(_ipKey, ip?.GetAddressBytes() ?? []));
        if (!_throttles.ContainsKey(kind)) kind = FeedbackContent.Note;
        lock (_gate)
        {
            var at = clock.GetUtcNow().UtcDateTime;
            if (!_loaded)
            {
                Directory.CreateDirectory(_root);
                RestoreAccounts(at);
                _loaded = true;
            }
            return new(at, accountId, ipHash, _throttles[kind].Count(accountId, ipHash, at), kind);
        }
    }

    internal Task RejectAsync(FeedbackAttempt attempt, string reason, long? requestBytes, int? length)
    {
        lock (_gate)
        {
            long minute = clock.GetUtcNow().Ticks / TimeSpan.TicksPerMinute;
            if (minute != _sampleMinute)
            {
                _samples = 0;
                _sampleMinute = minute;
            }
            if (_samples >= 120) return Task.CompletedTask;
            _samples++;
        }

        // 入力・リクエスト・例外は受け取らず、固定の理由コードとメタデータだけを出す。
        return AppendAsync(Rejected, RejectedBytes, new
        {
            at = attempt.At, accountId = attempt.AccountId, ipHash = attempt.IpHash, requestBytes, length, reason,
            kind = attempt.Kind
        });
    }

    internal Task AcceptAsync(FeedbackAttempt attempt, FeedbackSubmission entry, string? runId) =>
        AppendAsync(Accepted, AcceptedBytes, new
        {
            at = attempt.At, accountId = attempt.AccountId, text = entry.Text, build = entry.Build,
            screen = entry.Screen, room = entry.Room, runId, kind = attempt.Kind
        });

    private async Task AppendAsync(string name, int limit, object record)
    {
        // 既定の JSON エスケープを維持し、追記開始後は通信切断でも行を途中で切らない。
        string line = JsonSerializer.Serialize(record) + "\n";
        var file = new FileInfo(Path.Combine(_root, name));
        await _writer.WaitAsync();
        try
        {
            if (file.Exists && file.Length + Encoding.UTF8.GetByteCount(line) > limit)
                File.Move(file.FullName, file.FullName + ".1", overwrite: true);
            await File.AppendAllTextAsync(file.FullName, line, CancellationToken.None);
        }
        finally { _writer.Release(); }
    }

    private sealed record Stamp(DateTime At, string AccountId, string? Kind);

    private void RestoreAccounts(DateTime now)
    {
        // 旧版と同じく再起動時も時間枠を保つ。保存できた試行だけを時刻順に戻す。
        var stamps = new List<Stamp>();
        foreach (string name in new[] { Accepted, Accepted + ".1", Rejected, Rejected + ".1" })
        {
            var path = Path.Combine(_root, name);
            if (!File.Exists(path)) continue;
            foreach (string line in File.ReadLines(path))
            {
                try
                {
                    var stamp = JsonSerializer.Deserialize<Stamp>(line, JsonSerializerOptions.Web);
                    if (stamp is { AccountId: not null } && stamp.At > now.AddHours(-1) && stamp.At <= now)
                        stamps.Add(stamp);
                }
                catch (JsonException) { /* 過去の壊れた行は数えない。 */ }
            }
        }
        // 種類の無い古い行は、感想の枠へ戻す。
        foreach (var stamp in stamps.OrderBy(s => s.At))
            _throttles[stamp.Kind == FeedbackContent.Crash ? FeedbackContent.Crash : FeedbackContent.Note]
                .RestoreAccount(stamp.AccountId, stamp.At);
    }
}
