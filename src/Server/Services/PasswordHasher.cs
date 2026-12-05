using System;
using System.Security.Cryptography;

namespace RoguelikeCardGame.Server.Services;

/// <summary>
/// アカウントのパスワードを保存用の文字列にする・照合する。
/// 保存するのは <c>pbkdf2-sha256$反復回数$ソルト$ハッシュ</c>（Base64）で、パスワードそのものは残さない。
/// </summary>
public static class PasswordHasher
{
    public const int MinLength = 4;
    public const int MaxLength = 64;

    private const string Scheme = "pbkdf2-sha256";
    private const int Iterations = 210_000;
    private const int SaltBytes = 16;
    private const int HashBytes = 32;

    /// <summary>パスワードとして受け付けられない場合は理由（日本語）、問題なければ <c>null</c>。</summary>
    public static string? ValidationError(string? password)
    {
        if (string.IsNullOrEmpty(password)) return "パスワードを入力してください。";
        if (password.Length < MinLength) return $"パスワードは {MinLength} 文字以上で入力してください。";
        if (password.Length > MaxLength) return $"パスワードは {MaxLength} 文字以内で入力してください。";
        return null;
    }

    public static string Hash(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(SaltBytes);
        var hash = Rfc2898DeriveBytes.Pbkdf2(
            password, salt, Iterations, HashAlgorithmName.SHA256, HashBytes);
        return $"{Scheme}${Iterations}${Convert.ToBase64String(salt)}${Convert.ToBase64String(hash)}";
    }

    public static bool Verify(string password, string stored)
    {
        if (string.IsNullOrEmpty(password) || string.IsNullOrEmpty(stored)) return false;

        var parts = stored.Split('$');
        if (parts.Length != 4 || parts[0] != Scheme) return false;
        if (!int.TryParse(parts[1], out var iterations) || iterations <= 0) return false;

        byte[] salt;
        byte[] expected;
        try
        {
            salt = Convert.FromBase64String(parts[2]);
            expected = Convert.FromBase64String(parts[3]);
        }
        catch (FormatException)
        {
            return false;
        }

        var actual = Rfc2898DeriveBytes.Pbkdf2(
            password, salt, iterations, HashAlgorithmName.SHA256, expected.Length);
        return CryptographicOperations.FixedTimeEquals(actual, expected);
    }
}
