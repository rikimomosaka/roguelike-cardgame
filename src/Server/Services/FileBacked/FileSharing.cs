using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace RoguelikeCardGame.Server.Services.FileBacked;

/// <summary>
/// ファイルに保存するリポジトリが、読み込みと書き込みの重なりで失敗しないための共通の道具（2026-12-06）。
/// Windows では、同じファイルを誰かが開いている間は置き換え（<see cref="File.Replace(string, string, string?)"/>）が失敗する。
/// 画面の読み直しと保存が同時に来た時や、ウイルス対策・索引作成がファイルを一瞬開いた時に起き、
/// やり直さないとそのまま 500 になっていた。
/// </summary>
internal static class FileSharing
{
    /// <summary>やり直しの待ち時間（ミリ秒）。合わせて 0.6 秒ほど。</summary>
    private static readonly int[] RetryDelaysMs = { 10, 20, 40, 80, 150, 300 };

    /// <summary>ファイルの置き換え・移動・削除を、ほかの処理とぶつかった時だけ少し待ってやり直す。</summary>
    public static async Task RetryOnConflictAsync(Action action, CancellationToken ct)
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
    /// 置き換えの最中で一瞬開けない時は、少し待ってやり直す。ファイルが無ければ null。
    /// </summary>
    public static async Task<string?> ReadAllTextOrNullAsync(string path, CancellationToken ct)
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
            catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException)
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
}
