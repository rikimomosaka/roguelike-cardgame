using System;
using System.Collections.Generic;
using System.Linq;

namespace RoguelikeCardGame.Server.Services.Rooms;

/// <summary>
/// 誰が今つながっているか・最後にいつ操作したか（メモリだけ。サーバーを再起動すると全員「つながっていない」から始まる）。
/// つながっている = ハブへの接続が 1 本以上ある。
/// </summary>
public sealed class RoomPresence
{
    private readonly object _gate = new();
    private readonly TimeProvider _time;
    private readonly DateTimeOffset _startedAt;
    private readonly Dictionary<string, string> _accountByConnection = new(StringComparer.Ordinal);
    // 最後の接続が切れるまで同じ印。再接続・再起動後に以前の取引を復活させない。
    private readonly Dictionary<string, Guid> _sessions = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, int> _connections = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, DateTimeOffset> _lastAction = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, DateTimeOffset> _disconnectedAt = new(StringComparer.OrdinalIgnoreCase);

    public RoomPresence(TimeProvider? time = null)
    {
        _time = time ?? TimeProvider.System;
        _startedAt = _time.GetUtcNow();
    }

    public void Connected(string accountId, string connectionId)
    {
        lock (_gate)
        {
            _accountByConnection[connectionId] = accountId;
            if (!_connections.ContainsKey(accountId)) _sessions[accountId] = Guid.NewGuid();
            _connections[accountId] = _connections.GetValueOrDefault(accountId) + 1;
            _disconnectedAt.Remove(accountId);
        }
    }

    /// <returns>切れた接続のアカウント。知らない接続なら null。</returns>
    public string? Disconnected(string connectionId)
    {
        lock (_gate)
        {
            if (!_accountByConnection.Remove(connectionId, out var accountId)) return null;
            int left = _connections.GetValueOrDefault(accountId) - 1;
            if (left > 0)
            {
                _connections[accountId] = left;
            }
            else
            {
                _connections.Remove(accountId);
                _sessions.Remove(accountId);
                _disconnectedAt[accountId] = _time.GetUtcNow();
            }
            return accountId;
        }
    }

    /// <summary>ルームの API を叩いた（操作した・画面が取り直した）。</summary>
    public void Touch(string accountId)
    {
        lock (_gate) _lastAction[accountId] = _time.GetUtcNow();
    }

    public IReadOnlyDictionary<string, Guid> Sessions(Room room)
    {
        lock (_gate)
            return room.Seats.Where(seat => _sessions.ContainsKey(seat.AccountId))
                .ToDictionary(seat => seat.MemberId, seat => _sessions[seat.AccountId]);
    }

    public bool IsConnected(string accountId)
    {
        lock (_gate) return _connections.GetValueOrDefault(accountId) > 0;
    }

    /// <summary>最後に操作した時刻。まだ何もしていなければ、サーバーの起動時刻。</summary>
    public DateTimeOffset LastActionAt(string accountId)
    {
        lock (_gate) return _lastAction.TryGetValue(accountId, out var at) ? at : _startedAt;
    }

    /// <summary>
    /// いつから居ないか。つながっていれば null。一度もつながっていない人は、最後に API を叩いた時刻（無ければ起動時刻）から。
    /// </summary>
    public DateTimeOffset? AwaySince(string accountId)
    {
        lock (_gate)
        {
            if (_connections.GetValueOrDefault(accountId) > 0) return null;
            var candidates = new List<DateTimeOffset> { _startedAt };
            if (_disconnectedAt.TryGetValue(accountId, out var cut)) candidates.Add(cut);
            if (_lastAction.TryGetValue(accountId, out var acted)) candidates.Add(acted);
            return candidates.Max();
        }
    }

    /// <summary>その場にいる扱いか: つながっている、または居なくなってから <paramref name="graceSeconds"/> 秒たっていない。</summary>
    public bool IsPresent(string accountId, int graceSeconds)
    {
        var since = AwaySince(accountId);
        return since is null || (_time.GetUtcNow() - since.Value).TotalSeconds < graceSeconds;
    }
}
