using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using RoguelikeCardGame.Server.Abstractions;

namespace RoguelikeCardGame.Server.Services;

/// <summary>
/// ログイン済みの証明（トークン）を発行・照合する。
/// トークンは「サーバーの秘密鍵 × アカウント ID × 保存中のパスワードハッシュ」から作るので、
/// サーバーを再起動しても有効なままで、パスワードを変えると古いトークンは無効になる。
/// 秘密鍵は <c>{データ}/auth/token-secret.txt</c> に保存する（初回に自動生成）。
/// </summary>
public sealed class AccountTokenService
{
    public const string HeaderName = "X-Account-Token";

    private readonly byte[] _secret;

    public AccountTokenService(IOptions<DataStorageOptions> options)
    {
        var root = options.Value.RootDirectory;
        if (string.IsNullOrWhiteSpace(root))
            throw new ArgumentException("DataStorage:RootDirectory が未設定です。", nameof(options));
        _secret = LoadOrCreateSecret(Path.Combine(root, "auth"));
    }

    /// <summary>パスワード未設定のアカウントにはトークンが無い（<c>null</c>）。</summary>
    public string? Issue(Account account)
    {
        if (string.IsNullOrEmpty(account.PasswordHash)) return null;
        var payload = Encoding.UTF8.GetBytes(account.Id + "\n" + account.PasswordHash);
        var mac = HMACSHA256.HashData(_secret, payload);
        return Convert.ToBase64String(mac).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    }

    public bool IsValid(Account account, string? token)
    {
        var expected = Issue(account);
        if (expected is null || string.IsNullOrEmpty(token)) return false;
        return CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(expected), Encoding.UTF8.GetBytes(token));
    }

    private static byte[] LoadOrCreateSecret(string dir)
    {
        Directory.CreateDirectory(dir);
        var path = Path.Combine(dir, "token-secret.txt");
        if (File.Exists(path))
        {
            try
            {
                var stored = Convert.FromBase64String(File.ReadAllText(path).Trim());
                if (stored.Length >= 32) return stored;
            }
            catch (FormatException)
            {
                // 壊れていたら作り直す（全員が一度ログインし直しになるだけ）。
            }
        }

        var secret = RandomNumberGenerator.GetBytes(32);
        var tmp = Path.Combine(dir, $".token-secret.{Guid.NewGuid():N}.tmp");
        File.WriteAllText(tmp, Convert.ToBase64String(secret));
        try
        {
            File.Move(tmp, path, overwrite: true);
        }
        finally
        {
            if (File.Exists(tmp)) File.Delete(tmp);
        }
        return secret;
    }
}
