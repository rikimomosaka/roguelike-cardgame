using System;
using System.Collections.Concurrent;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Options;
using RoguelikeCardGame.Core.Json;
using RoguelikeCardGame.Server.Abstractions;

namespace RoguelikeCardGame.Server.Services.FileBacked;

/// <summary><c>{rootDir}/tutorial/{accountId}.json</c> にチュートリアルの進み具合を永続化する。</summary>
public sealed class FileTutorialProgressRepository : ITutorialProgressRepository
{
    private readonly string _dir;
    private readonly ConcurrentDictionary<string, SemaphoreSlim> _accountWriteLocks =
        new(StringComparer.Ordinal);

    public FileTutorialProgressRepository(IOptions<DataStorageOptions> options)
    {
        var root = options.Value.RootDirectory;
        if (string.IsNullOrWhiteSpace(root))
            throw new ArgumentException("DataStorage:RootDirectory が未設定です。", nameof(options));
        _dir = Path.Combine(root, "tutorial");
        Directory.CreateDirectory(_dir);
    }

    public async Task<TutorialProgress> GetOrDefaultAsync(string accountId, CancellationToken ct)
    {
        AccountIdValidator.Validate(accountId);
        var path = PathFor(accountId);
        if (!File.Exists(path)) return TutorialProgress.None;
        try
        {
            // 読み込みは、同じ時に走る保存を失敗させない開き方にする。
            var json = await FileSharing.ReadAllTextOrNullAsync(path, ct);
            return json is null
                ? TutorialProgress.None
                : JsonSerializer.Deserialize<TutorialProgress>(json, JsonOptions.Default) ?? TutorialProgress.None;
        }
        catch (JsonException)
        {
            // 壊れたファイルは「まだ何もしていない」として扱う（もう一度聞くだけで害はない）。
            return TutorialProgress.None;
        }
    }

    public async Task UpsertAsync(string accountId, TutorialProgress progress, CancellationToken ct)
    {
        AccountIdValidator.Validate(accountId);
        ArgumentNullException.ThrowIfNull(progress);
        Directory.CreateDirectory(_dir);
        var json = JsonSerializer.Serialize(progress, JsonOptions.Default);
        var gate = _accountWriteLocks.GetOrAdd(accountId, static _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        var final = PathFor(accountId);
        var tmp = final + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            await File.WriteAllTextAsync(tmp, json, new UTF8Encoding(encoderShouldEmitUTF8Identifier: false), ct);
            await FileSharing.RetryOnConflictAsync(() => File.Move(tmp, final, overwrite: true), ct);
        }
        finally
        {
            if (File.Exists(tmp))
            {
                try { File.Delete(tmp); } catch (IOException) { } catch (UnauthorizedAccessException) { }
            }
            gate.Release();
        }
    }

    private string PathFor(string accountId) => Path.Combine(_dir, accountId + ".json");
}
