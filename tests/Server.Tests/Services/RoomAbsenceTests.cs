using RoguelikeCardGame.Server.Services.Rooms;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Services;

/// <summary>席を外した人の扱いの判断（切断・放置・ホスト不在）。時間は「何秒たったか」で渡す。</summary>
public sealed class RoomAbsenceTests
{
    private static readonly RoomOptions Options = new()
    {
        Enabled = true, IdleSeconds = 90, DisconnectGraceSeconds = 10, HostGraceSeconds = 180,
    };

    private static RoomSeatFacts Guest(
        bool connected = true, double away = 0, double idle = 0, bool waitedOn = false,
        bool handedOver = false, bool acted = false) =>
        new(IsHost: false, HandedOver: handedOver, Connected: connected, AwaySeconds: away,
            IdleSeconds: idle, WaitedOn: waitedOn, ActedSinceHandOver: acted);

    private static RoomSeatFacts Host(bool connected = true, double away = 0, double idle = 0, bool waitedOn = false) =>
        new(IsHost: true, HandedOver: false, Connected: connected, AwaySeconds: away,
            IdleSeconds: idle, WaitedOn: waitedOn, ActedSinceHandOver: false);

    [Fact]
    public void A_short_disconnect_keeps_the_seat() =>
        Assert.Equal(RoomSeatAction.Keep, RoomAbsence.Decide(Guest(connected: false, away: 9), Options));

    [Fact]
    public void A_guest_gone_past_the_grace_is_handed_over() =>
        Assert.Equal(RoomSeatAction.HandOver, RoomAbsence.Decide(Guest(connected: false, away: 11), Options));

    [Fact]
    public void An_idle_guest_is_handed_over_only_while_the_party_waits_on_them()
    {
        Assert.Equal(RoomSeatAction.Keep, RoomAbsence.Decide(Guest(idle: 500, waitedOn: false), Options));
        Assert.Equal(RoomSeatAction.Keep, RoomAbsence.Decide(Guest(idle: 89, waitedOn: true), Options));
        Assert.Equal(RoomSeatAction.HandOver, RoomAbsence.Decide(Guest(idle: 91, waitedOn: true), Options));
    }

    [Fact]
    public void A_returning_guest_gets_the_seat_back_once_they_act()
    {
        Assert.Equal(RoomSeatAction.Keep, RoomAbsence.Decide(Guest(handedOver: true, acted: false), Options));
        Assert.Equal(RoomSeatAction.Return, RoomAbsence.Decide(Guest(handedOver: true, acted: true), Options));
        // 渡してある間は、もう一度渡さない。
        Assert.Equal(RoomSeatAction.Keep,
            RoomAbsence.Decide(Guest(connected: false, away: 500, handedOver: true), Options));
    }

    [Fact]
    public void An_idle_host_is_never_handed_over() =>
        Assert.Equal(RoomSeatAction.Keep, RoomAbsence.Decide(Host(idle: 5000, waitedOn: true), Options));

    [Fact]
    public void A_host_gone_past_the_host_grace_ends_the_run()
    {
        Assert.Equal(RoomSeatAction.Keep, RoomAbsence.Decide(Host(connected: false, away: 179), Options));
        Assert.Equal(RoomSeatAction.EndRun, RoomAbsence.Decide(Host(connected: false, away: 181), Options));
    }

    [Fact]
    public void A_host_back_within_the_grace_keeps_the_run() =>
        Assert.Equal(RoomSeatAction.Keep, RoomAbsence.Decide(Host(connected: true, away: 0), Options));
}
