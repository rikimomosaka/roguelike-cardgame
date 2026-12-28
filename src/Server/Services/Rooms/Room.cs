using System;
using System.Collections.Immutable;

namespace RoguelikeCardGame.Server.Services.Rooms;

/// <summary>ルームの段階。ロビー（集まっている）→ ラン中 → 閉じた（番号は無効）。</summary>
public enum RoomPhase { Lobby, InRun, Closed }

/// <summary>
/// ルームの席。1 アカウント = 1 席 = パーティの 1 メンバー（<c>player:0</c>〜<c>player:3</c>）。
/// </summary>
public sealed record RoomSeat(string MemberId, string AccountId, string? CharacterId, bool Ready, string? SummonCardId = null);

/// <summary>
/// 一緒に遊ぶ人の集まり（2026-12-07〜）。席の順がパーティのスロット順で、先頭（<c>player:0</c>）がホスト。
/// ランはホストのアカウントの別枠（<see cref="RunSlots.RoomKey"/>）に保存する。
/// </summary>
public sealed record Room(string Code, string HostAccountId, RoomPhase Phase, ImmutableArray<RoomSeat> Seats);

/// <summary>
/// マップに引いた線 1 本（2026-12-08〜）。点は地図の層の左上からの割合（層の中は 0〜1、外は −1〜2 まで）を x, y, x, y… と並べた物。メモリだけに持つ。
/// </summary>
/// <param name="Width">線の太さ（地図を等倍で見た時の px）。縮小して引いた線ほど太い（描いた人の画面ではいつも同じ太さ）。</param>
public sealed record RoomStroke(string Id, string MemberId, int Act, ImmutableArray<double> Points, double Width = RoomStroke.DefaultWidth)
{
    public const double DefaultWidth = 4d;
}

/// <summary>ルームの操作を断る時の例外。<see cref="StatusCode"/> をそのまま HTTP の応答にする。</summary>
public sealed class RoomException(int statusCode, string message) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
}
