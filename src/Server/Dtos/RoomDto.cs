using System;
using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Server.Services.Rooms;

namespace RoguelikeCardGame.Server.Dtos;

public sealed record RoomSeatDto(string MemberId, string AccountId, string? CharacterId, bool Ready, bool Connected, string? SummonCardId = null);

/// <summary>ルームの状態。<c>MyMemberId</c> は、問い合わせた人の席。</summary>
public sealed record RoomDto(
    string Code, string Phase, string HostAccountId, string MyMemberId, IReadOnlyList<RoomSeatDto> Seats)
{
    public static RoomDto From(Room room, string accountId, Func<string, bool>? isConnected = null) => new(
        room.Code,
        room.Phase.ToString(),
        room.HostAccountId,
        room.Seats.First(seat => string.Equals(seat.AccountId, accountId, StringComparison.OrdinalIgnoreCase)).MemberId,
        room.Seats
            .Select(seat => new RoomSeatDto(
                seat.MemberId, seat.AccountId, seat.CharacterId, seat.Ready, isConnected?.Invoke(seat.AccountId) ?? true, seat.SummonCardId))
            .ToList());
}
