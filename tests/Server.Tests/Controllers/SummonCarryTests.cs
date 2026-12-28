using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Services.Rooms;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public class SummonCarryTests
{
    private const string Card = "summon.jaw_worm.r2.c1.hf.own_strength_1";
    private const string Costly = "summon.harp_hart.r2.c3.hf";
    private const string Epic = "summon.harp_hart.r3.c2.hf";
    private const string Host = "carry-host", Guest = "carry-guest";
    private const string New = "/api/v1/runs/new";
    private static Task Seed(IBestiaryRepository books, string id, params string[] cards) =>
        books.SaveAsync(id, BestiaryState.Empty with { SummonCollection = [.. cards] }, default);

    [Fact]
    public async Task Ownership_caps_party_target_and_repeated_start()
    {
        using var factory = new TempDataFactory();
        using var app = factory.WithWebHostBuilder(b => b.UseSetting("Party:MaxMembers", "4"));
        using var client = app.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, Host);
        BattleTestHelpers.WithAccount(client, Host);
        var books = app.Services.GetRequiredService<IBestiaryRepository>();
        var saves = app.Services.GetRequiredService<ISaveRepository>();
        await Seed(books, Host, Costly, Epic, Card);
        var book = await client.GetFromJsonAsync<JsonElement>("/api/v1/bestiary");
        Assert.Equal(new[] { false, false, true }, book.GetProperty("summonCarryOptions")
            .EnumerateArray().Select(e => e.GetProperty("canCarry").GetBoolean()));
        foreach (var id in new[] { Costly, Epic, "bad" })
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(New, new { summonCardId = id })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(New,
            new { summonCardId = Card, summonMemberId = "player:1" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(New,
            new { summonCardId = "summon.votive_hare.r1.c1.hf" })).StatusCode);
        Assert.Null(await saves.TryLoadAsync(Host, default));
        var request = new { characterIds = new[] { "default", "striker_shion" }, summonCardId = Card, summonMemberId = "player:1" };
        var pair = await Task.WhenAll(client.PostAsJsonAsync(New, request), client.PostAsJsonAsync(New, request));
        Assert.Single(pair, r => r.IsSuccessStatusCode);
        Assert.Single(pair, r => r.StatusCode == HttpStatusCode.Conflict);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(New + "?force=true", request)).StatusCode);
        for (int i = 0; i < 2; i++)
        {
            var run = (await saves.TryLoadAsync(Host, default))!;
            Assert.DoesNotContain(run.Deck, c => c.Carried);
            Assert.Equal(Card, Assert.Single(run.PartyMembers[1].Deck, c => c.Carried).Id);
            Assert.Equal(2, (await books.LoadAsync(Host, default)).SummonCollection.Length);
        }
    }

    [Fact]
    public async Task Lobby_checks_again_at_start_and_moves_both_or_neither()
    {
        using var factory = new TempDataFactory();
        using var app = factory.WithWebHostBuilder(b => b.UseSetting("Rooms:Enabled", "true"));
        var rooms = app.Services.GetRequiredService<RoomService>();
        var books = app.Services.GetRequiredService<IBestiaryRepository>();
        var saves = app.Services.GetRequiredService<ISaveRepository>();
        string code = rooms.Create(Host).Code;
        rooms.Join(Guest, code);
        await Seed(books, Host, Card);
        await Seed(books, Guest, Card);
        await rooms.SelectAsync(Host, "default", Card, default);
        await rooms.SelectAsync(Guest, "striker_shion", Card, default);
        rooms.SetReady(Host, true);
        rooms.SetReady(Guest, true);
        await Seed(books, Guest);
        Assert.Equal(409, (await Assert.ThrowsAsync<RoomException>(() => rooms.StartAsync(Host, default))).StatusCode);
        Assert.Single((await books.LoadAsync(Host, default)).SummonCollection);
        string key = RunSlots.RoomKey(Host);
        Assert.Null(await saves.TryLoadAsync(key, default));
        await Seed(books, Guest, Card);
        var room = await rooms.StartAsync(Host, default);
        var run = (await saves.TryLoadAsync(key, default))!;
        Assert.All(run.PartyMembers, m => Assert.Single(m.Deck, c => c.Carried));
        foreach (var id in new[] { Host, Guest }) Assert.Empty((await books.LoadAsync(id, default)).SummonCollection);
        var map = app.Services.GetRequiredService<RunStartService>().RehydrateMap(run.RngSeed);
        await app.Services.GetRequiredService<RunFinisher>().FinishAsync(key, room, Host, run, map, RunProgress.Returned, default);
        foreach (var id in new[] { Host, Guest }) Assert.Equal(Card, Assert.Single((await books.LoadAsync(id, default)).SummonCollection));
        Assert.Null(rooms.FindByCode(code));
    }

    [Fact]
    public async Task Replay_after_save_and_delete_failure_neither_loses_nor_duplicates()
    {
        using var app = new FaultingFinalizeFactory();
        var books = app.Services.GetRequiredService<IBestiaryRepository>();
        var transfer = app.Services.GetRequiredService<SummonTransfers>();
        var rooms = app.Services.GetRequiredService<RoomService>();
        var start = app.Services.GetRequiredService<RunStartService>();
        var data = app.Services.GetRequiredService<Core.Data.DataCatalog>();
        var (state, map) = await start.StartAsync(Host, default);
        await Seed(books, Host, Card);
        app.FaultingSaves.FailNextSave(SaveFailureMode.IoFailure);
        await Assert.ThrowsAsync<IOException>(() => transfer.StartAsync(Host, state, data,
            [new RoomSeat("player:0", Host, "default", true, Card)], null, null, default));
        Assert.True(transfer.Pending);
        await transfer.RecoverAsync(rooms);
        Assert.Empty((await books.LoadAsync(Host, default)).SummonCollection);
        var loaded = (await app.FaultingSaves.TryLoadAsync(Host, default))!;
        Assert.Single(loaded.Deck, c => c.Carried);
        app.FaultingSaves.FailNextDelete(SaveFailureMode.IoFailure);
        await Assert.ThrowsAsync<IOException>(() => app.Services.GetRequiredService<RunFinisher>()
            .FinishAsync(Host, null, Host, loaded, map, RunProgress.Cleared, default));
        Assert.True(transfer.Pending);
        await transfer.RecoverAsync(rooms);
        await transfer.RecoverAsync(rooms);
        Assert.False(transfer.Pending);
        Assert.Null(await app.FaultingSaves.TryLoadAsync(Host, default));
        Assert.Single((await books.LoadAsync(Host, default)).SummonCollection);
    }
}
