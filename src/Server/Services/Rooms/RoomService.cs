using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading;
using System.Threading.Tasks;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Server.Services.Rooms;

/// <summary>
/// ルームの置き場。作る・番号で入る・キャラを選ぶ・準備・開始・解散を受け付ける。
/// ルームは <c>{データ}/rooms/{番号}.json</c> に保存し、起動時に読み戻す（サーバーを再起動しても、同じ番号とアカウントで続けられる）。
/// 操作は全部 1 本に並べる（ルームは小さく数も少ないので、ルームごとに分けない）。
/// </summary>
public sealed class RoomService
{
    private static readonly JsonSerializerOptions Json = new()
    {
        WriteIndented = true,
        Converters = { new JsonStringEnumConverter() },
    };

    private readonly object _gate = new();
    private readonly Dictionary<string, Room> _rooms = new(StringComparer.Ordinal);
    private readonly HashSet<string> _starting = new(StringComparer.Ordinal);
    // 行き先の票（ルーム番号 → メンバー → マス）。メモリだけ（サーバーを再起動したら入れ直す）。
    private readonly Dictionary<string, Dictionary<string, int>> _votes = new(StringComparer.Ordinal);
    // マップに引いた線（ルーム番号 → 描いた順）。メモリだけ。
    private readonly Dictionary<string, List<RoomStroke>> _strokes = new(StringComparer.Ordinal);
    /// <summary>線 1 本の数値の上限（x, y で 2 つ。点にして 512）。</summary>
    public const int MaxStrokeValues = 1024;
    /// <summary>1 人が残せる線の本数。越えたら古い物から消す。</summary>
    public const int MaxStrokesPerMember = 60;
    /// <summary>線の太さの範囲（地図を等倍で見た時の px）。</summary>
    public const double MinStrokeWidth = 1d;
    public const double MaxStrokeWidth = 24d;
    private const int MaxStrokeIdLength = 48;
    // 点の範囲。地図の層の中は 0〜1。層の外（余白）にも引けるように、少し外まで許す。
    private const double StrokeMin = -1d;
    private const double StrokeMax = 2d;
    private readonly RoomOptions _options;
    private readonly string _dir;
    private readonly Func<DataCatalog> _catalog;
    private readonly CharacterAvailability _availability;
    private readonly RunStartService _runs;
    private readonly SummonTransfers? _transfers;

    public RoomService(
        RoomOptions options,
        string dataRoot,
        Func<DataCatalog> catalog,
        CharacterAvailability availability,
        RunStartService runs, SummonTransfers? transfers = null)
    {
        ArgumentNullException.ThrowIfNull(options);
        ArgumentException.ThrowIfNullOrWhiteSpace(dataRoot);
        _transfers = transfers;
        _options = options;
        _dir = Path.Combine(dataRoot, "rooms");
        _catalog = catalog ?? throw new ArgumentNullException(nameof(catalog));
        _availability = availability ?? throw new ArgumentNullException(nameof(availability));
        _runs = runs ?? throw new ArgumentNullException(nameof(runs));
        LoadAll();
    }

    public bool Enabled => _options.Enabled;
    public int MaxMembers => Math.Clamp(_options.MaxMembers, 2, 4);

    /// <summary>席・準備・段階が変わった時（番号を渡す）。ハブがルームの全員へ知らせる。</summary>
    public event Action<string>? Changed;

    /// <summary>ルームが閉じた時（閉じる前のルームと理由）。</summary>
    public event Action<Room, string>? Closed;

    public Room? FindByCode(string code)
    {
        lock (_gate) return _rooms.GetValueOrDefault(code ?? string.Empty);
    }

    public Room? FindByAccount(string accountId)
    {
        lock (_gate) return FindByAccountLocked(accountId);
    }

    /// <summary>そのアカウントの席（どのルームの、どのメンバーか）。</summary>
    public (Room Room, RoomSeat Seat)? SeatOf(string accountId)
    {
        lock (_gate)
        {
            var room = FindByAccountLocked(accountId);
            if (room is null) return null;
            return (room, room.Seats.First(seat => SameAccount(seat.AccountId, accountId)));
        }
    }

    /// <summary>ラン中のルームの一覧（見張りが使う）。</summary>
    public ImmutableArray<Room> RoomsInRun()
    {
        lock (_gate) return _rooms.Values.Where(room => room.Phase == RoomPhase.InRun).ToImmutableArray();
    }

    public Room Create(string accountId)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(accountId);
        Room room;
        lock (_gate)
        {
            if (FindByAccountLocked(accountId) is not null)
                throw new RoomException(409, "既にルームに入っています。");
            string code;
            do
            {
                code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
            } while (_rooms.ContainsKey(code));
            room = new Room(code, accountId, RoomPhase.Lobby,
                ImmutableArray.Create(new RoomSeat(MemberIdOf(0), accountId, null, false)));
            Store(room);
        }
        Changed?.Invoke(room.Code);
        return room;
    }

    public Room Join(string accountId, string code)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(accountId);
        Room room;
        lock (_gate)
        {
            var current = FindByAccountLocked(accountId);
            if (!_rooms.TryGetValue(code ?? string.Empty, out var target))
                throw new RoomException(404, "その番号のルームはありません。");
            if (current is not null)
            {
                if (current.Code == target.Code) return current;
                throw new RoomException(409, "既に別のルームに入っています。");
            }
            if (_starting.Contains(target.Code) || target.Phase != RoomPhase.Lobby)
                throw new RoomException(409, "このルームはもう始まっています。");
            if (target.Seats.Length >= MaxMembers)
                throw new RoomException(409, "このルームは満員です。");
            room = target with
            {
                Seats = target.Seats.Add(new RoomSeat(MemberIdOf(target.Seats.Length), accountId, null, false)),
            };
            Store(room);
        }
        Changed?.Invoke(room.Code);
        return room;
    }

    private bool CanPick(DataCatalog catalog, string id) =>
        catalog.Characters.TryGetValue(id, out var character)
        && !character.Hidden && _availability.IsPlayable(character);

    /// <summary>キャラを選ぶ（null で外す）。同じキャラは 1 人だけ。選び直すと準備は外れる。</summary>
    public async Task<Room> SelectAsync(string accountId, string? characterId, string? cardId, CancellationToken ct)
    {
        if (cardId != null)
        {
            if (characterId == null) throw new RoomException(400, "先にキャラクターを選んでください。");
            await _transfers!.CheckAsync(accountId, cardId, _catalog(), ct);
        }
        return SetCharacter(accountId, characterId, cardId);
    }

    public Room SetCharacter(string accountId, string? characterId, string? cardId = null)
    {
        Room room;
        lock (_gate)
        {
            var (current, index) = LobbySeat(accountId);
            if (characterId is not null)
            {
                if (!CanPick(_catalog(), characterId))
                    throw new RoomException(400, "そのキャラクターは選べません。");
                if (current.Seats.Where((_, i) => i != index).Any(seat => seat.CharacterId == characterId))
                    throw new RoomException(409, "そのキャラクターは、ほかの人が選んでいます。");
            }
            room = current with
            {
                Seats = current.Seats.SetItem(index, current.Seats[index] with { CharacterId = characterId, Ready = false, SummonCardId = cardId }),
            };
            Store(room);
        }
        Changed?.Invoke(room.Code);
        return room;
    }

    public Room SetReady(string accountId, bool ready)
    {
        Room room;
        lock (_gate)
        {
            var (current, index) = LobbySeat(accountId);
            if (ready && current.Seats[index].CharacterId is null)
                throw new RoomException(409, "先にキャラクターを選んでください。");
            room = current with { Seats = current.Seats.SetItem(index, current.Seats[index] with { Ready = ready }) };
            Store(room);
        }
        Changed?.Invoke(room.Code);
        return room;
    }

    /// <summary>
    /// ロビーから出る。ホストが出ると解散。ゲストが出ると席が空き、後ろの人は前へ詰める。
    /// 開始した後は出られない（席は最後まで残る。画面を閉じた人は切断の扱い）。
    /// </summary>
    public void Leave(string accountId)
    {
        Room? changed = null;
        (Room Room, string Reason)? closed = null;
        lock (_gate)
        {
            var (current, index) = LobbySeat(accountId);
            if (index == 0)
            {
                Remove(current.Code);
                closed = (current, "disbanded");
            }
            else
            {
                var seats = current.Seats.RemoveAt(index)
                    .Select((seat, i) => seat with { MemberId = MemberIdOf(i) })
                    .ToImmutableArray();
                changed = current with { Seats = seats };
                Store(changed);
            }
        }
        if (changed is not null) Changed?.Invoke(changed.Code);
        if (closed is { } c) Closed?.Invoke(c.Room, c.Reason);
    }

    /// <summary>
    /// 開始（ホストだけ）。2 人以上で、全員がキャラを選んで準備できている時。
    /// 席の順のキャラでランを作り、ホストの別枠に保存する。1 人用のセーブには触らない。
    /// </summary>
    public async Task<Room> StartAsync(string accountId, CancellationToken ct)
    {
        Room lobby;
        lock (_gate)
        {
            var (current, index) = LobbySeat(accountId);
            if (index != 0) throw new RoomException(403, "開始できるのはホストだけです。");
            if (current.Seats.Length < 2) throw new RoomException(409, "2 人以上そろってから開始してください。");
            if (current.Seats.Any(seat => seat.CharacterId is null || !seat.Ready))
                throw new RoomException(409, "準備できていない人がいます。");
            // 再起動前のロビーには、現在は選べないキャラが残っていることがある。
            var catalog = _catalog();
            if (current.Seats.Any(seat => !CanPick(catalog, seat.CharacterId!)))
                throw new RoomException(409, "現在は選べないキャラクターがいます。準備を取り消して選び直してください。");
            if (!_starting.Add(current.Code)) throw new RoomException(409, "開始の処理中です。");
            lobby = current;
        }

        var room = lobby with { Phase = RoomPhase.InRun };
        try
        {
            string key = RunSlots.RoomKey(lobby.HostAccountId);
            var ids = lobby.Seats.Select(seat => seat.CharacterId!).ToArray();
            if (lobby.Seats.Any(seat => seat.SummonCardId != null))
            {
                var (run, _) = _runs.Prepare(ids);
                await _transfers!.StartAsync(key, run, _catalog(), lobby.Seats, room, this, ct);
            }
            else
            {
                await _runs.StartAsync(key, ids, startingDeck: null, ct);
                PublishStart(room);
            }
        }
        finally { lock (_gate) _starting.Remove(lobby.Code); }
        Changed?.Invoke(room.Code);
        return room;
    }

    internal void PublishStart(Room room)
    {
        lock (_gate) Store(room);
    }

    /// <summary>ルームを閉じる（ランが終わった・ホストが戻らなかった）。番号は無効になり、全員の席が空く。</summary>
    public void Close(string code, string reason = "finished")
    {
        Room? room;
        lock (_gate)
        {
            if (!_rooms.TryGetValue(code ?? string.Empty, out room)) return;
            Remove(code!);
        }
        Closed?.Invoke(room, reason);
    }

    /// <summary>ホストがその場にいるか（つながっている、または切れてから瞬断の猶予の内）。</summary>
    public bool IsHostPresent(Room room, RoomPresence presence) =>
        presence.IsPresent(room.HostAccountId, _options.DisconnectGraceSeconds);

    /// <summary>ホストが居ない時の、ランが終わる期限。居れば null。</summary>
    public DateTimeOffset? HostGraceEndsAt(Room room, RoomPresence presence)
    {
        if (room.Phase != RoomPhase.InRun || IsHostPresent(room, presence)) return null;
        return presence.AwaySince(room.HostAccountId)?.AddSeconds(_options.HostGraceSeconds);
    }

    /// <summary>行き先の票（メンバー → マス）。</summary>
    public ImmutableDictionary<string, int> DestinationVotes(string code)
    {
        lock (_gate)
        {
            return _votes.TryGetValue(code ?? string.Empty, out var votes)
                ? votes.ToImmutableDictionary(StringComparer.Ordinal)
                : ImmutableDictionary<string, int>.Empty;
        }
    }

    /// <summary>行き先に票を入れる。同じマスをもう一度入れると取り消し。別のマスなら入れ替え。</summary>
    public ImmutableDictionary<string, int> ToggleDestinationVote(string code, string memberId, int nodeId)
    {
        lock (_gate)
        {
            if (!_votes.TryGetValue(code, out var votes))
                _votes[code] = votes = new Dictionary<string, int>(StringComparer.Ordinal);
            if (votes.TryGetValue(memberId, out int current) && current == nodeId) votes.Remove(memberId);
            else votes[memberId] = nodeId;
            return votes.ToImmutableDictionary(StringComparer.Ordinal);
        }
    }

    /// <summary>1 人の票を消す（CPU へ渡した時）。</summary>
    public void RemoveDestinationVote(string code, string memberId)
    {
        lock (_gate)
        {
            if (_votes.TryGetValue(code ?? string.Empty, out var votes)) votes.Remove(memberId);
        }
    }

    public void ClearDestinationVotes(string code)
    {
        lock (_gate) _votes.Remove(code ?? string.Empty);
    }

    /// <summary>ルームに残っている線（描いた順）。</summary>
    public ImmutableArray<RoomStroke> Strokes(string code)
    {
        lock (_gate)
        {
            return _strokes.TryGetValue(code ?? string.Empty, out var strokes)
                ? strokes.ToImmutableArray()
                : ImmutableArray<RoomStroke>.Empty;
        }
    }

    /// <summary>
    /// 線を置く。同じ ID の自分の線があれば置き換える（描いている途中の線を伸ばして送り直す）。
    /// 形のおかしい物・ほかの人の ID は断る（null）。違う層の線は、置いた時に全員ぶん消える。
    /// </summary>
    public RoomStroke? UpsertStroke(
        string code, string memberId, string strokeId, int act, IReadOnlyList<double>? points,
        double width = RoomStroke.DefaultWidth)
    {
        if (string.IsNullOrWhiteSpace(strokeId) || strokeId.Length > MaxStrokeIdLength
            || points is null || points.Count < 4 || points.Count % 2 != 0 || points.Count > MaxStrokeValues
            || points.Any(value => double.IsNaN(value) || double.IsInfinity(value))
            || double.IsNaN(width))
            return null;
        var stroke = new RoomStroke(
            strokeId, memberId, act, points.Select(value => Math.Clamp(value, StrokeMin, StrokeMax)).ToImmutableArray(),
            Math.Clamp(width, MinStrokeWidth, MaxStrokeWidth));
        lock (_gate)
        {
            if (!_rooms.ContainsKey(code ?? string.Empty)) return null;
            if (!_strokes.TryGetValue(code!, out var strokes)) _strokes[code!] = strokes = new List<RoomStroke>();
            int index = strokes.FindIndex(existing => existing.Id == strokeId);
            if (index >= 0 && strokes[index].MemberId != memberId) return null;
            strokes.RemoveAll(existing => existing.Act != act);
            index = strokes.FindIndex(existing => existing.Id == strokeId);
            if (index >= 0) strokes[index] = stroke;
            else strokes.Add(stroke);
            int extra = strokes.Count(existing => existing.MemberId == memberId) - MaxStrokesPerMember;
            for (; extra > 0; extra--)
                strokes.RemoveAt(strokes.FindIndex(existing => existing.MemberId == memberId));
            return stroke;
        }
    }

    /// <summary>自分が最後に引いた線を 1 本消す。消した線の ID（無ければ null）。</summary>
    public string? UndoStroke(string code, string memberId)
    {
        lock (_gate)
        {
            if (!_strokes.TryGetValue(code ?? string.Empty, out var strokes)) return null;
            int index = strokes.FindLastIndex(existing => existing.MemberId == memberId);
            if (index < 0) return null;
            string id = strokes[index].Id;
            strokes.RemoveAt(index);
            return id;
        }
    }

    /// <summary>自分の線を全部消す。消した線の ID。</summary>
    public ImmutableArray<string> ClearStrokes(string code, string memberId)
    {
        lock (_gate)
        {
            if (!_strokes.TryGetValue(code ?? string.Empty, out var strokes)) return ImmutableArray<string>.Empty;
            var ids = strokes.Where(existing => existing.MemberId == memberId).Select(existing => existing.Id).ToImmutableArray();
            strokes.RemoveAll(existing => existing.MemberId == memberId);
            return ids;
        }
    }

    /// <summary>メモリのルームを全部忘れる（テスト用。ファイルは消さない）。</summary>
    public void Clear()
    {
        lock (_gate)
        {
            _rooms.Clear();
            _starting.Clear();
            _votes.Clear();
        }
    }

    private static string MemberIdOf(int slot) => $"player:{slot}";

    private static bool SameAccount(string a, string b) =>
        string.Equals(a, b, StringComparison.OrdinalIgnoreCase);

    private Room? FindByAccountLocked(string accountId) =>
        _rooms.Values.FirstOrDefault(room => room.Seats.Any(seat => SameAccount(seat.AccountId, accountId)));

    private (Room Room, int SeatIndex) LobbySeat(string accountId)
    {
        var room = FindByAccountLocked(accountId)
            ?? throw new RoomException(404, "ルームに入っていません。");
        if (room.Phase != RoomPhase.Lobby || _starting.Contains(room.Code))
            throw new RoomException(409, "このルームはもう始まっています。");
        int index = room.Seats.ToList().FindIndex(seat => SameAccount(seat.AccountId, accountId));
        return (room, index);
    }

    private string PathFor(string code) => Path.Combine(_dir, code + ".json");

    private void Store(Room room)
    {
        _rooms[room.Code] = room;
        Directory.CreateDirectory(_dir);
        string final = PathFor(room.Code);
        string tmp = Path.Combine(_dir, $".{room.Code}.{Guid.NewGuid():N}.tmp");
        File.WriteAllText(tmp, JsonSerializer.Serialize(room, Json));
        try
        {
            // Windows では、続けて置き換えると一瞬拒否されることがある（ウイルス対策などが開いている間）。少し待ってやり直す。
            for (int attempt = 0; ; attempt++)
            {
                try
                {
                    File.Move(tmp, final, overwrite: true);
                    break;
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException && attempt < 20)
                {
                    Thread.Sleep(15);
                }
            }
        }
        finally
        {
            if (File.Exists(tmp)) File.Delete(tmp);
        }
    }

    private void Remove(string code)
    {
        _rooms.Remove(code);
        _votes.Remove(code);
        _strokes.Remove(code);
        string path = PathFor(code);
        if (File.Exists(path)) File.Delete(path);
    }

    internal static Room? DeserializeRoom(string json) => JsonSerializer.Deserialize<Room>(json, Json);

    private void LoadAll()
    {
        if (!Directory.Exists(_dir)) return;
        foreach (string path in Directory.EnumerateFiles(_dir, "*.json"))
        {
            try
            {
                var room = DeserializeRoom(File.ReadAllText(path));
                if (room is null || room.Phase == RoomPhase.Closed || room.Seats.IsDefaultOrEmpty) continue;
                _rooms[room.Code] = room;
            }
            catch (Exception ex) when (ex is JsonException or IOException or NotSupportedException)
            {
                // 壊れたルームのファイルは読まない（そのルームは無かった事になる）。
            }
        }
    }
}
