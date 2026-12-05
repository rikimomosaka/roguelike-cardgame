using System;
using System.Collections.Concurrent;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Options;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;

namespace RoguelikeCardGame.Server.Services.FileBacked;

public sealed class FileSaveRepositoryException : IOException
{
    public FileSaveRepositoryException(string message, Exception innerException)
        : base(message, innerException) { }
}

/// <summary><c>{rootDir}/saves/{accountId}.json</c> にソロランを永続化する。</summary>
public sealed class FileSaveRepository : ISaveRepository
{
    private readonly string _dir;

    /// <summary>
    /// アカウントごとの順番待ち。同じセーブの読み込み・書き込み・削除は 1 つずつ行う。
    /// 重なると、Windows では置き換えが失敗する。また、置き換えの途中（本体が一瞬無い時）に読み込みが来ると、
    /// 控えを本体へ書き戻す処理が、書いたばかりの新しいセーブを古い内容で上書きしてしまう（2026-12-06）。
    /// リポジトリを作り直しても同じファイルには同じ順番待ちを使うよう、ファイルのパスで持つ。
    /// </summary>
    private static readonly ConcurrentDictionary<string, SemaphoreSlim> Gates =
        new(StringComparer.OrdinalIgnoreCase);

    private async Task<IDisposable> EnterAsync(string accountId, CancellationToken ct)
    {
        var gate = Gates.GetOrAdd(Path.GetFullPath(PathFor(accountId)), _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        return new GateLease(gate);
    }

    private sealed class GateLease(SemaphoreSlim gate) : IDisposable
    {
        private int _released;
        public void Dispose()
        {
            if (Interlocked.Exchange(ref _released, 1) == 0) gate.Release();
        }
    }

    public FileSaveRepository(IOptions<DataStorageOptions> options)
    {
        var root = options.Value.RootDirectory;
        if (string.IsNullOrWhiteSpace(root))
            throw new ArgumentException("DataStorage:RootDirectory が未設定です。", nameof(options));
        _dir = Path.Combine(root, "saves");
        Directory.CreateDirectory(_dir);
    }

    public async Task SaveAsync(string accountId, RunState state, CancellationToken ct)
    {
        AccountIdValidator.Validate(accountId);
        ArgumentNullException.ThrowIfNull(state);

        // Serialize performs RunState.Validate before any file is touched.
        var json = RunStateSerializer.Serialize(state);
        var final = PathFor(accountId);
        var backup = BackupPathFor(accountId);
        using var lease = await EnterAsync(accountId, ct);
        try
        {
            Directory.CreateDirectory(_dir);
            await WriteAtomicAsync(final, backup, json, ct);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            throw new FileSaveRepositoryException(
                $"Failed to save run data for account '{accountId}'.", ex);
        }
    }

    public async Task<RunState?> TryLoadAsync(string accountId, CancellationToken ct)
    {
        AccountIdValidator.Validate(accountId);
        var primaryPath = PathFor(accountId);
        var backupPath = BackupPathFor(accountId);
        using var lease = await EnterAsync(accountId, ct);
        bool primaryExists = File.Exists(primaryPath);
        bool backupExists = File.Exists(backupPath);
        if (!primaryExists && !backupExists) return null;

        try
        {
            var primary = await TryReadValidAsync(primaryPath, ct);
            if (primary is not null) return primary;

            var backup = await TryReadValidAsync(backupPath, ct);
            if (backup is null)
            {
                throw new InvalidDataException(
                    $"Run save data for account '{accountId}' exists but neither primary nor backup is valid.");
            }

            // Heal the primary without replacing the known-good backup with the
            // corrupt primary which caused this recovery.
            await RestorePrimaryAsync(primaryPath, RunStateSerializer.Serialize(backup), ct);
            return backup;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            throw new FileSaveRepositoryException(
                $"Failed to load run data for account '{accountId}'.", ex);
        }
    }

    public async Task DeleteAsync(string accountId, CancellationToken ct)
    {
        AccountIdValidator.Validate(accountId);
        using var lease = await EnterAsync(accountId, ct);
        try
        {
            var path = PathFor(accountId);
            var backup = BackupPathFor(accountId);
            await RetryOnSharingConflictAsync(() =>
            {
                if (File.Exists(path)) File.Delete(path);
                if (File.Exists(backup)) File.Delete(backup);
            }, ct);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            throw new FileSaveRepositoryException(
                $"Failed to delete run data for account '{accountId}'.", ex);
        }
    }

    private string PathFor(string accountId) => Path.Combine(_dir, accountId + ".json");
    private string BackupPathFor(string accountId) => PathFor(accountId) + ".bak";

    private static async Task<RunState?> TryReadValidAsync(string path, CancellationToken ct)
    {
        if (!File.Exists(path)) return null;
        var json = await ReadSharedAsync(path, ct);
        if (json is null) return null;
        try
        {
            return RunStateSerializer.Deserialize(json);
        }
        catch (RunStateSerializerException)
        {
            return null;
        }
    }

    private static async Task WriteAtomicAsync(
        string finalPath,
        string backupPath,
        string json,
        CancellationToken ct)
    {
        var tempPath = UniqueTempPath(finalPath);
        try
        {
            await WriteDurableUtf8Async(tempPath, json, ct);
            await RetryOnSharingConflictAsync(() =>
            {
                if (File.Exists(finalPath))
                    File.Replace(tempPath, finalPath, backupPath, ignoreMetadataErrors: true);
                else
                    File.Move(tempPath, finalPath);
            }, ct);
        }
        finally
        {
            TryDeleteTemp(tempPath);
        }
    }

    private static async Task RestorePrimaryAsync(
        string finalPath,
        string json,
        CancellationToken ct)
    {
        var tempPath = UniqueTempPath(finalPath);
        try
        {
            await WriteDurableUtf8Async(tempPath, json, ct);
            await RetryOnSharingConflictAsync(() =>
            {
                if (File.Exists(finalPath))
                    File.Replace(tempPath, finalPath, destinationBackupFileName: null, ignoreMetadataErrors: true);
                else
                    File.Move(tempPath, finalPath);
            }, ct);
        }
        finally
        {
            TryDeleteTemp(tempPath);
        }
    }

    /// <summary>やり直しの待ち時間（ミリ秒）。合わせて 0.6 秒ほど。</summary>
    private static readonly int[] RetryDelaysMs = { 10, 20, 40, 80, 150, 300 };

    /// <summary>
    /// ファイルの置き換えを、ほかの処理とぶつかった時（共有違反）だけ少し待ってやり直す。
    /// Windows では、同じファイルを誰かが開いている間は置き換えが失敗する。画面の読み直しと戦闘終了の確定が
    /// 同時に来た時や、ウイルス対策・索引作成がファイルを一瞬開いた時に起き、やり直さないとそのまま 500 になっていた
    /// （戦闘終了の確定で起きると、戦闘画面から先へ進めなくなる。2026-12-06）。
    /// </summary>
    private static async Task RetryOnSharingConflictAsync(Action action, CancellationToken ct)
    {
        for (int attempt = 0; ; attempt++)
        {
            try
            {
                action();
                return;
            }
            catch (Exception ex) when (
                (ex is IOException or UnauthorizedAccessException) && attempt < RetryDelaysMs.Length)
            {
                await Task.Delay(RetryDelaysMs[attempt], ct);
            }
        }
    }

    /// <summary>
    /// 読み込み。開いている間もほかの処理が置き換え・削除できる開き方にする（読み込みが書き込みを失敗させない）。
    /// 置き換えの最中で一瞬開けない・見つからない時は、少し待ってやり直す。無くなっていたら null。
    /// </summary>
    private static async Task<string?> ReadSharedAsync(string path, CancellationToken ct)
    {
        for (int attempt = 0; ; attempt++)
        {
            try
            {
                await using var stream = new FileStream(
                    path,
                    FileMode.Open,
                    FileAccess.Read,
                    FileShare.ReadWrite | FileShare.Delete,
                    bufferSize: 4096,
                    options: FileOptions.Asynchronous | FileOptions.SequentialScan);
                using var reader = new StreamReader(stream, Encoding.UTF8);
                return await reader.ReadToEndAsync(ct);
            }
            catch (FileNotFoundException)
            {
                return null;
            }
            catch (Exception ex) when (
                (ex is IOException or UnauthorizedAccessException) && attempt < RetryDelaysMs.Length)
            {
                await Task.Delay(RetryDelaysMs[attempt], ct);
            }
        }
    }

    private static async Task WriteDurableUtf8Async(
        string path,
        string contents,
        CancellationToken ct)
    {
        await using var stream = new FileStream(
            path,
            FileMode.CreateNew,
            FileAccess.Write,
            FileShare.None,
            bufferSize: 4096,
            options: FileOptions.Asynchronous | FileOptions.WriteThrough);
        await using var writer = new StreamWriter(
            stream,
            new UTF8Encoding(encoderShouldEmitUTF8Identifier: false),
            bufferSize: 4096,
            leaveOpen: true);
        await writer.WriteAsync(contents.AsMemory(), ct);
        await writer.FlushAsync(ct);
        stream.Flush(flushToDisk: true);
    }

    private static string UniqueTempPath(string finalPath)
        => $"{finalPath}.tmp.{Guid.NewGuid():N}";

    private static void TryDeleteTemp(string tempPath)
    {
        try
        {
            if (File.Exists(tempPath)) File.Delete(tempPath);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
}
