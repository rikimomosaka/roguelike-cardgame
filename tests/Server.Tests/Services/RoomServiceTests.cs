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

    private RoomService NewService(int maxMembers = 4, string[]? playableIds = null) => new(
        new RoomOptions { Enabled = true, MaxMembers = maxMembers },
        _root,
        () => Catalog,
        new CharacterAvailability(new[] { "Striker" }, playableIds: playableIds),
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
    public async Task A_restarted_lobby_must_replace_a_no_longer_playable_character_before_starting()
    {
        var (rooms, _) = Lobby(NewService(playableIds: ["guardian_sylvie"]), "ann");
        rooms.SetCharacter("host", "guardian_sylvie");
        rooms.SetCharacter("ann", "default");
        rooms.SetReady("host", true);
        rooms.SetReady("ann", true);

        var restarted = NewService();
        var error = await Assert.ThrowsAsync<RoomException>(() => restarted.StartAsync("host", CancellationToken.None));
        Assert.Equal(409, error.StatusCode);
        Assert.Null(await _saves.TryLoadAsync(RunSlots.RoomKey("host"), CancellationToken.None));
        restarted.SetCharacter("host", "striker_cain");
        restarted.SetReady("host", true);
        Assert.Equal(RoomPhase.InRun, (await restarted.StartAsync("host", CancellationToken.None)).Phase);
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

    // ---- マップに引く線 ----

    private static double[] Line(params double[] values) => values;

    [Fact]
    public void A_stroke_is_kept_per_room_and_redrawn_under_the_same_id()
    {
        var (rooms, room) = Lobby(NewService(), "guest");

        Assert.NotNull(rooms.UpsertStroke(room.Code, "player:0", "a", 1, Line(0.1, 0.1, 0.2, 0.2)));
        Assert.NotNull(rooms.UpsertStroke(room.Code, "player:1", "b", 1, Line(0.5, 0.5, 0.6, 0.6)));
        // 描いている途中の線は、同じ ID で伸ばして送り直す。
        var grown = rooms.UpsertStroke(room.Code, "player:0", "a", 1, Line(0.1, 0.1, 0.2, 0.2, 0.3, 0.3));

        Assert.Equal(6, grown!.Points.Length);
        var strokes = rooms.Strokes(room.Code);
        Assert.Equal(new[] { "a", "b" }, strokes.Select(s => s.Id).ToArray());
        Assert.Equal(6, strokes[0].Points.Length);
        Assert.Equal("player:0", strokes[0].MemberId);
    }

    [Fact]
    public void A_stroke_is_refused_when_malformed_or_when_it_reuses_another_members_id()
    {
        var (rooms, room) = Lobby(NewService(), "guest");
        rooms.UpsertStroke(room.Code, "player:0", "a", 1, Line(0.1, 0.1, 0.2, 0.2));

        Assert.Null(rooms.UpsertStroke(room.Code, "player:1", "a", 1, Line(0.5, 0.5, 0.6, 0.6)));
        Assert.Null(rooms.UpsertStroke(room.Code, "player:1", "odd", 1, Line(0.5, 0.5, 0.6)));
        Assert.Null(rooms.UpsertStroke(room.Code, "player:1", "one", 1, Line(0.5, 0.5)));
        Assert.Null(rooms.UpsertStroke(room.Code, "player:1", "nan", 1, Line(0.5, double.NaN, 0.6, 0.6)));
        Assert.Null(rooms.UpsertStroke(room.Code, "player:1", "", 1, Line(0.5, 0.5, 0.6, 0.6)));
        Assert.Null(rooms.UpsertStroke(room.Code, "player:1", "big", 1, new double[RoomService.MaxStrokeValues + 2]));
        Assert.Null(rooms.UpsertStroke("000000", "player:1", "x", 1, Line(0.5, 0.5, 0.6, 0.6)));

        // 範囲の外は端に寄せる。
        var clamped = rooms.UpsertStroke(room.Code, "player:1", "c", 1, Line(-5, 9, 0.5, 1.5));
        Assert.Equal(new[] { -1d, 2d, 0.5, 1.5 }, clamped!.Points.ToArray());
        Assert.Equal(2, rooms.Strokes(room.Code).Length);
    }

    [Fact]
    public void A_stroke_keeps_its_width_within_limits()
    {
        var (rooms, room) = Lobby(NewService(), "guest");

        Assert.Equal(6.5, rooms.UpsertStroke(room.Code, "player:0", "a", 1, Line(0.1, 0.1, 0.2, 0.2), width: 6.5)!.Width);
        Assert.Equal(RoomService.MaxStrokeWidth,
            rooms.UpsertStroke(room.Code, "player:0", "b", 1, Line(0.1, 0.1, 0.2, 0.2), width: 999)!.Width);
        Assert.Equal(RoomService.MinStrokeWidth,
            rooms.UpsertStroke(room.Code, "player:0", "c", 1, Line(0.1, 0.1, 0.2, 0.2), width: 0)!.Width);
        Assert.Null(rooms.UpsertStroke(room.Code, "player:0", "d", 1, Line(0.1, 0.1, 0.2, 0.2), width: double.NaN));
    }

    [Fact]
    public void Undo_removes_only_my_last_stroke_and_clear_removes_only_mine()
    {
        var (rooms, room) = Lobby(NewService(), "guest");
        rooms.UpsertStroke(room.Code, "player:0", "a1", 1, Line(0.1, 0.1, 0.2, 0.2));
        rooms.UpsertStroke(room.Code, "player:1", "b1", 1, Line(0.1, 0.1, 0.2, 0.2));
        rooms.UpsertStroke(room.Code, "player:0", "a2", 1, Line(0.1, 0.1, 0.2, 0.2));
        rooms.UpsertStroke(room.Code, "player:0", "a3", 1, Line(0.1, 0.1, 0.2, 0.2));

        Assert.Equal("a3", rooms.UndoStroke(room.Code, "player:0"));
        Assert.Equal(new[] { "a1", "b1", "a2" }, rooms.Strokes(room.Code).Select(s => s.Id).ToArray());

        Assert.Equal(new[] { "a1", "a2" }, rooms.ClearStrokes(room.Code, "player:0").ToArray());
        Assert.Equal(new[] { "b1" }, rooms.Strokes(room.Code).Select(s => s.Id).ToArray());
        Assert.Null(rooms.UndoStroke(room.Code, "player:0"));
    }

    [Fact]
    public void Strokes_of_an_earlier_act_are_dropped_and_each_member_keeps_a_limited_number()
    {
        var (rooms, room) = Lobby(NewService(), "guest");
        for (int i = 0; i < RoomService.MaxStrokesPerMember + 3; i++)
            rooms.UpsertStroke(room.Code, "player:0", "s" + i, 1, Line(0.1, 0.1, 0.2, 0.2));
        rooms.UpsertStroke(room.Code, "player:1", "g", 1, Line(0.1, 0.1, 0.2, 0.2));

        var kept = rooms.Strokes(room.Code).Where(s => s.MemberId == "player:0").ToArray();
        Assert.Equal(RoomService.MaxStrokesPerMember, kept.Length);
        Assert.Equal("s3", kept[0].Id);

        // 次の層で描くと、前の層の線は全員ぶん消える。
        rooms.UpsertStroke(room.Code, "player:1", "next", 2, Line(0.1, 0.1, 0.2, 0.2));
        Assert.Equal(new[] { "next" }, rooms.Strokes(room.Code).Select(s => s.Id).ToArray());
    }

    [Fact]
    public void Leaving_the_last_seat_forgets_the_rooms_strokes()
    {
        var rooms = NewService();
        var room = rooms.Create("host");
        rooms.UpsertStroke(room.Code, "player:0", "a", 1, Line(0.1, 0.1, 0.2, 0.2));

        rooms.Leave("host");

        Assert.Empty(rooms.Strokes(room.Code));
    }
}
