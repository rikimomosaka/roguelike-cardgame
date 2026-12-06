using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Options;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Services.FileBacked;
using RoguelikeCardGame.Server.Services.Rooms;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Services;

/// <summary>ルーム: 作る・番号で入る・キャラを選ぶ・準備・開始。席の順がパーティのスロット順。</summary>
public sealed class RoomServiceTests : IDisposable
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();
    private readonly string _root = Path.Combine(Path.GetTempPath(), "rcg-rooms-" + Guid.NewGuid().ToString("N"));
    private readonly FileSaveRepository _saves;

    public RoomServiceTests()
    {
        _saves = new FileSaveRepository(Options.Create(new DataStorageOptions { RootDirectory = _root }));
    }

    public void Dispose()
    {
        if (Directory.Exists(_root)) Directory.Delete(_root, recursive: true);
    }

    private RoomService NewService(int maxMembers = 4) => new(
        new RoomOptions { Enabled = true, MaxMembers = maxMembers },
        _root,
        () => Catalog,
        new CharacterAvailability(new[] { "Striker" }),
        new RunStartService(new DungeonMapGenerator(), MapGenerationConfigLoader.LoadAct1(), _saves, seedSource: () => 58));

    private static (RoomService Rooms, Room Room) Lobby(RoomService rooms, params string[] guests)
    {
        var room = rooms.Create("host");
        foreach (var guest in guests) room = rooms.Join(guest, room.Code);
        return (rooms, room);
    }

    private static int StatusOf(Action action) => Assert.Throws<RoomException>(action).StatusCode;

    [Fact]
    public void A_new_room_has_a_six_digit_code_and_the_creator_as_host()
    {
        var room = NewService().Create("host");

        Assert.Matches("^[0-9]{6}$", room.Code);
        Assert.Equal(RoomPhase.Lobby, room.Phase);
        Assert.Equal("host", room.HostAccountId);
        var seat = Assert.Single(room.Seats);
        Assert.Equal(("player:0", "host", (string?)null, false), (seat.MemberId, seat.AccountId, seat.CharacterId, seat.Ready));
    }

    [Fact]
    public void Joining_takes_the_lowest_free_slot()
    {
        var (_, room) = Lobby(NewService(), "ann", "bob");

        Assert.Equal(new[] { "player:0", "player:1", "player:2" }, room.Seats.Select(s => s.MemberId));
        Assert.Equal(new[] { "host", "ann", "bob" }, room.Seats.Select(s => s.AccountId));
    }

    [Fact]
    public void A_full_room_and_an_unknown_code_are_refused()
    {
        var (rooms, room) = Lobby(NewService(maxMembers: 2), "ann");

        Assert.Equal(409, StatusOf(() => rooms.Join("bob", room.Code)));
        Assert.Equal(404, StatusOf(() => rooms.Join("bob", "000000")));
    }

    [Fact]
    public void A_character_can_only_be_taken_by_one_seat()
    {
        var (rooms, _) = Lobby(NewService(), "ann");

        rooms.SetCharacter("host", "default");

        Assert.Equal(409, StatusOf(() => rooms.SetCharacter("ann", "default")));
        // 外せば、ほかの人が選べる。
        rooms.SetCharacter("host", null);
        var room = rooms.SetCharacter("ann", "default");
        Assert.Equal("default", room.Seats[1].CharacterId);
    }

    [Fact]
    public void A_character_that_cannot_be_played_is_refused()
    {
        var rooms = NewService();
        rooms.Create("host");

        Assert.Equal(400, StatusOf(() => rooms.SetCharacter("host", "no_such_character")));
        Assert.Equal(400, StatusOf(() => rooms.SetCharacter("host", "tutorial_tsukasa")));    // 非表示
        Assert.Equal(400, StatusOf(() => rooms.SetCharacter("host", "guardian_mireille")));   // 準備中のクラス
    }

    [Fact]
    public void Ready_needs_a_character_and_changing_character_clears_it()
    {
        var rooms = NewService();
        rooms.Create("host");
        Assert.Equal(409, StatusOf(() => rooms.SetReady("host", true)));

        rooms.SetCharacter("host", "default");
        Assert.True(rooms.SetReady("host", true).Seats[0].Ready);

        Assert.False(rooms.SetCharacter("host", "striker_shion").Seats[0].Ready);
    }

    [Fact]
    public void A_guest_leaving_the_lobby_closes_the_gap()
    {
        var (rooms, _) = Lobby(NewService(), "ann", "bob");

        rooms.Leave("ann");

        var room = rooms.FindByAccount("bob")!;
        Assert.Equal(new[] { "host", "bob" }, room.Seats.Select(s => s.AccountId));
        Assert.Equal(new[] { "player:0", "player:1" }, room.Seats.Select(s => s.MemberId));
        Assert.Null(rooms.FindByAccount("ann"));
    }

    [Fact]
    public void The_host_leaving_the_lobby_closes_the_room()
    {
        var (rooms, room) = Lobby(NewService(), "ann");

        rooms.Leave("host");

        Assert.Null(rooms.FindByCode(room.Code));
        Assert.Null(rooms.FindByAccount("ann"));
        Assert.Equal(404, StatusOf(() => rooms.Join("bob", room.Code)));
    }

    [Fact]
    public void An_account_sits_in_at_most_one_room()
    {
        var (rooms, room) = Lobby(NewService(), "ann");

        Assert.Equal(409, StatusOf(() => rooms.Create("ann")));
        Assert.Equal(409, StatusOf(() => rooms.Create("host")));
        var other = rooms.Create("bob");
        Assert.Equal(409, StatusOf(() => rooms.Join("ann", other.Code)));
        // 同じルームへ入り直すのは、そのまま（席は増えない）。
        Assert.Equal(2, rooms.Join("ann", room.Code).Seats.Length);
    }

    [Fact]
    public async Task Only_the_host_starts_and_everyone_must_be_ready()
    {
        var (rooms, _) = Lobby(NewService(), "ann");
        rooms.SetCharacter("host", "default");
        rooms.SetCharacter("ann", "striker_shion");
        rooms.SetReady("host", true);

        Assert.Equal(409, (await Assert.ThrowsAsync<RoomException>(() => rooms.StartAsync("host", CancellationToken.None))).StatusCode);
        rooms.SetReady("ann", true);
        Assert.Equal(403, (await Assert.ThrowsAsync<RoomException>(() => rooms.StartAsync("ann", CancellationToken.None))).StatusCode);
    }

    [Fact]
    public async Task A_room_of_one_cannot_start()
    {
        var rooms = NewService();
        rooms.Create("host");
        rooms.SetCharacter("host", "default");
        rooms.SetReady("host", true);

        Assert.Equal(409, (await Assert.ThrowsAsync<RoomException>(() => rooms.StartAsync("host", CancellationToken.None))).StatusCode);
    }

    private static async Task<Room> StartDuoAsync(RoomService rooms)
    {
        Lobby(rooms, "ann");
        rooms.SetCharacter("host", "striker_shion");
        rooms.SetCharacter("ann", "default");
        rooms.SetReady("host", true);
        rooms.SetReady("ann", true);
        return await rooms.StartAsync("host", CancellationToken.None);
    }

    [Fact]
    public async Task Starting_saves_the_run_under_the_hosts_room_slot_in_seat_order()
    {
        var room = await StartDuoAsync(NewService());

        Assert.Equal(RoomPhase.InRun, room.Phase);
        var run = await _saves.TryLoadAsync(RunSlots.RoomKey("host"), CancellationToken.None);
        Assert.NotNull(run);
        Assert.Equal(new[] { "striker_shion", "default" }, run!.PartyMembers.Select(m => m.CharacterId));
        Assert.All(run.PartyMembers, m => Assert.Equal(RunMemberControlMode.Human, m.ControlMode));
    }

    [Fact]
    public async Task Starting_leaves_everyones_solo_save_untouched()
    {
        var rooms = NewService();
        var solo = new RunStartService(new DungeonMapGenerator(), MapGenerationConfigLoader.LoadAct1(), _saves, seedSource: () => 58);
        await solo.StartAsync("host", CancellationToken.None);
        var before = await _saves.TryLoadAsync("host", CancellationToken.None);

        await StartDuoAsync(rooms);

        var after = await _saves.TryLoadAsync("host", CancellationToken.None);
        Assert.Equal(before!.RunId, after!.RunId);
        Assert.Null(await _saves.TryLoadAsync("ann", CancellationToken.None));
    }

    [Fact]
    public async Task A_started_room_takes_no_new_members_and_nobody_leaves_their_seat()
    {
        var rooms = NewService();
        var room = await StartDuoAsync(rooms);

        Assert.Equal(409, StatusOf(() => rooms.Join("bob", room.Code)));
        Assert.Equal(409, StatusOf(() => rooms.Leave("ann")));
        Assert.Equal(409, StatusOf(() => rooms.SetCharacter("ann", "striker_cain")));
        var seat = rooms.SeatOf("ann");
        Assert.Equal("player:1", seat!.Value.Seat.MemberId);
    }

    [Fact]
    public async Task Rooms_survive_a_restart()
    {
        var room = await StartDuoAsync(NewService());

        var restarted = NewService();

        var found = restarted.FindByAccount("ann");
        Assert.NotNull(found);
        Assert.Equal(room.Code, found!.Code);
        Assert.Equal(RoomPhase.InRun, found.Phase);
        Assert.Equal(new[] { "host", "ann" }, found.Seats.Select(s => s.AccountId));
    }

    [Fact]
    public async Task A_closed_room_code_cannot_be_joined_and_frees_its_seats()
    {
        var rooms = NewService();
        var room = await StartDuoAsync(rooms);

        rooms.Close(room.Code);

        Assert.Null(rooms.FindByAccount("host"));
        Assert.Equal(404, StatusOf(() => rooms.Join("bob", room.Code)));
        Assert.Null(NewService().FindByCode(room.Code));
        // 席が空いたので、新しいルームを作れる。
        Assert.Equal(RoomPhase.Lobby, rooms.Create("ann").Phase);
    }
}
