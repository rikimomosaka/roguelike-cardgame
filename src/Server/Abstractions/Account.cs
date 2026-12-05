using System;

namespace RoguelikeCardGame.Server.Abstractions;

/// <summary>アカウントメタデータ（ID・作成日時・パスワードのハッシュ）。</summary>
/// <remarks>
/// Server 専用。VR 移植時は PlayerData の読み出し結果に置き換える。
/// <see cref="PasswordHash"/> が <c>null</c> のアカウントはパスワード未設定（照合を入れる前に作られたもの）で、
/// 最初のログインで入力されたパスワードが設定される。
/// </remarks>
public sealed record Account(string Id, DateTimeOffset CreatedAt, string? PasswordHash = null);
