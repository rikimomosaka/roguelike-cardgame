using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Options;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.History;
using RoguelikeCardGame.Core.Json;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Summons;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services.Rooms;

namespace RoguelikeCardGame.Server.Services;

// ランのロックはソロとルームで別。コレクションにまたがる開始・終了は同じ順番待ちにする。
// 確定後の全体像を先に永続化する。再実行は差分の再加算をせず同じ内容を書き直す。
public sealed class SummonTransfers(
    IOptions<DataStorageOptions> storage, ISaveRepository saves, IBestiaryRepository books,
    IHistoryRepository history, SummonCarryRules rules)
{
    private sealed record Transfer(string Key, string? Save, Room? Room,
        Dictionary<string, string> Books, RunHistoryRecord[] Records, string CloseReason = "finished");

    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly string _path = Path.Combine(storage.Value.RootDirectory, "summon-transfer.json");
    public bool Pending => File.Exists(_path);
    public bool NeedsRecovery { get; private set; }

    public async Task CheckAsync(string account, string cardId, DataCatalog data, CancellationToken ct)
    {
        if (rules.Rejection(cardId, data) is { } reason) throw new RoomException(400, reason);
        if (!(await books.LoadAsync(account, ct)).SummonCollection.Contains(cardId))
            throw new RoomException(409, "選んだ札がコレクションにありません。");
    }

    public async Task<RunState> StartAsync(string key, RunState run, DataCatalog data,
        IReadOnlyList<RoomSeat> selections, Room? room, RoomService? rooms, CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            var updated = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (var seat in selections)
            {
                if (seat.SummonCardId is not { } id) continue;
                if (updated.ContainsKey(seat.AccountId)) throw new RoomException(409, "持ち込みは1人1枚です。");
                var book = await books.LoadAsync(seat.AccountId, ct);
                try
                {
                    (run, book) = rules.Take(run, book, seat.MemberId, id, data, room != null);
                }
                catch (ArgumentException ex) { throw new RoomException(400, ex.Message); }
                catch (InvalidOperationException ex) { throw new RoomException(409, ex.Message); }
                updated.Add(seat.AccountId, BestiaryStateSerializer.Serialize(book));
            }

            await CommitAsync(new(key, RunStateSerializer.Serialize(run), room, updated, []), rooms, ct);
            return run;
        }
        finally { _gate.Release(); }
    }

    public async Task<RunHistoryRecord[]> FinishAsync(string key, Room? room, RoomService rooms, RunHistoryRecord[] records,
        bool hasCarry, string closeReason, CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            if (Pending) throw new IOException("サモンの移動を復旧してください。");
            if (!hasCarry && records.All(r => r.BroughtBackSummonCardIds.IsDefaultOrEmpty))
            {
                for (int i = 0; i < records.Length; i++)
                {
                    var record = records[i];
                    var actual = await history.AppendAsync(record.AccountId, record, ct);
                    records[i] = actual;
                    await books.MergeAsync(record.AccountId, actual, ct);
                }
                await saves.DeleteAsync(key, ct);
                if (room != null) rooms.Close(room.Code, closeReason);
                return records;
            }

            // 再送で一度終わったランの持ち帰りを再加算しない。
            if ((await saves.TryLoadAsync(key, ct))?.RunId != records[0].RunId)
                throw new InvalidOperationException("このランは既に終了しました。");
            var updated = new Dictionary<string, string>();
            foreach (var record in records)
            {
                var book = await books.LoadAsync(record.AccountId, ct);
                updated.Add(record.AccountId, BestiaryStateSerializer.Serialize(BestiaryUpdater.Merge(book, record)));
            }
            await CommitAsync(new(key, null, room, updated, records, closeReason), rooms, ct);
            return records;
        }
        finally { _gate.Release(); }
    }

    private async Task CommitAsync(Transfer transfer, RoomService? rooms, CancellationToken ct)
    {
        if (Pending) throw new IOException("サモンの移動を復旧してください。");
        Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
        string tmp = _path + ".tmp";
        using (var file = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            await JsonSerializer.SerializeAsync(file, transfer, JsonOptions.Default, ct);
            file.Flush(true);
        }
        File.Move(tmp, _path);
        // ここからは要求の切断にかかわらず完了させる。I/O障害なら起動時に同じ確定内容を適用。
        try { await ApplyAsync(transfer, rooms); }
        catch { NeedsRecovery = true; throw; }
    }

    public async Task RecoverAsync(RoomService rooms)
    {
        if (!Pending) return;
        var transfer = JsonSerializer.Deserialize<Transfer>(await File.ReadAllTextAsync(_path), JsonOptions.Default)
            ?? throw new InvalidDataException("サモンの復旧記録が空です。");
        await ApplyAsync(transfer, rooms);
        NeedsRecovery = false;
    }

    private async Task ApplyAsync(Transfer transfer, RoomService? rooms)
    {
        foreach (var record in transfer.Records)
            await history.AppendAsync(record.AccountId, record, CancellationToken.None);
        foreach (var (account, json) in transfer.Books)
            await books.SaveAsync(account, BestiaryStateSerializer.Deserialize(json), CancellationToken.None);
        if (transfer.Save != null)
        {
            await saves.SaveAsync(transfer.Key, RunStateSerializer.Deserialize(transfer.Save), CancellationToken.None);
            if (transfer.Room != null) rooms!.PublishStart(transfer.Room);
        }
        else
        {
            await saves.DeleteAsync(transfer.Key, CancellationToken.None);
            if (transfer.Room != null) rooms!.Close(transfer.Room.Code, transfer.CloseReason);
        }
        File.Delete(_path);
    }
}
