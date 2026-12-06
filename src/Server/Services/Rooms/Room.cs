using System;
using System.Collections.Immutable;

namespace RoguelikeCardGame.Server.Services.Rooms;

/// <summary>ルームの段階。ロビー（集まっている）→ ラン中 → 閉じた（番号は無効）。</summary>
public enum RoomPhase { Lobby, InRun, Closed }

/// <summary>
/// ルームの席。1 アカウント = 1 席 = パーティの 1 メンバー（<c>player:0</c>〜<c>player:3</c>）。
/// </summary>
public sealed record RoomSeat(string MemberId, string AccountId, string? CharacterId, bool Ready);

/// <summary>
/// 一緒に遊ぶ人の集まり（2026-12-07〜）。席の順がパーティのスロット順で、先頭（<c>player:0</c>）がホスト。
/// ランはホストのアカウントの別枠（<see cref="RunSlots.RoomKey"/>）に保存する。
/// </summary>
public sealed record Room(string Code, string HostAccountId, RoomPhase Phase, ImmutableArray<RoomSeat> Seats);

/// <summary>ルームの操作を断る時の例外。<see cref="StatusCode"/> をそのまま HTTP の応答にする。</summary>
public sealed class RoomException(int statusCode, string message) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
}
