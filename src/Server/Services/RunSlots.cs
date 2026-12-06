using System;

namespace RoguelikeCardGame.Server.Services;

/// <summary>
/// ランの保存先の切り替え（2026-12-01）。チュートリアルの戦闘は、通常のランとは別の保存先
/// （アカウント ID + "~tutorial"）で、既存の戦闘 API をそのまま使う。
/// クライアントはチュートリアル中だけ戦闘 API にヘッダ <see cref="Header"/>: tutorial を付ける。
/// </summary>
public static class RunSlots
{
    public const string Header = "X-Run-Slot";
    public const string Tutorial = "tutorial";

    public static string TutorialKey(string accountId) => accountId + "~" + Tutorial;

    /// <summary>
    /// ルームのラン（2026-12-07〜）。ヘッダの値が <see cref="Room"/> の時は、要求した人の席からホストを調べ、
    /// ホストのアカウントの別枠（<see cref="RoomKey"/>）のランを使う（Services.Rooms.RunAccess）。
    /// </summary>
    public const string Room = "room";

    /// <summary>ルームのランの保存先。ホストの 1 人用のランとは別。</summary>
    public static string RoomKey(string hostAccountId) => hostAccountId + "~" + Room;

    /// <summary>ヘッダの値から保存先のキーを決める。未知の値は通常のラン（null は通常）。</summary>
    public static bool TryResolve(string accountId, string? slot, out string key)
    {
        key = accountId;
        if (string.IsNullOrEmpty(slot)) return true;
        // ルームのラン: accountId は、もう席から決めた保存先になっている（Services.Rooms.RunAccess）。
        if (string.Equals(slot, Room, StringComparison.Ordinal)) return true;
        if (string.Equals(slot, Tutorial, StringComparison.Ordinal))
        {
            key = TutorialKey(accountId);
            return true;
        }
        return false;
    }
}
