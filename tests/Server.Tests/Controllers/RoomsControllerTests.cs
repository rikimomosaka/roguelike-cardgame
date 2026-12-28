using System;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>ロビーの API: 作る・番号で入る・キャラを選ぶ・準備・開始。設定 Rooms:Enabled が false なら無い。</summary>
public sealed class RoomsControllerTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _factory;
    public RoomsControllerTests(TempDataFactory factory) => _factory = factory;

    private WebApplicationFactory<Program> WithRooms() =>
        _factory.WithWebHostBuilder(builder => builder.UseSetting("Rooms:Enabled", "true"));

    private static async Task<HttpClient> ClientAsync(WebApplicationFactory<Program> app, string accountId)
    {
        var client = app.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, accountId);
        return BattleTestHelpers.WithAccount(client, accountId);
    }

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response)
    {
        Assert.True(response.IsSuccessStatusCode, $"{(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
    }

    private static Task<HttpResponseMessage> Post(HttpClient client, string path, object? body = null) =>
        client.PostAsJsonAsync("/api/v1/rooms" + path, body ?? new { });

    [Fact]
    public async Task Two_accounts_create_join_pick_ready_and_start()
    {
        using var app = WithRooms();
        var host = await ClientAsync(app, "room-host-a");
        var guest = await ClientAsync(app, "room-guest-a");

        var created = await JsonAsync(await Post(host, ""));
        string code = created.GetProperty("code").GetString()!;
        Assert.Equal("Lobby", created.GetProperty("phase").GetString());
        Assert.Equal("player:0", created.GetProperty("myMemberId").GetString());

        var joined = await JsonAsync(await Post(guest, "/join", new { code }));
        Assert.Equal("player:1", joined.GetProperty("myMemberId").GetString());
        Assert.Equal(2, joined.GetProperty("seats").GetArrayLength());

        await JsonAsync(await Post(host, "/current/character", new { characterId = "default" }));
        Assert.Equal(HttpStatusCode.Conflict,
            (await Post(guest, "/current/character", new { characterId = "default" })).StatusCode);
        await JsonAsync(await Post(guest, "/current/character", new { characterId = "striker_shion" }));
        await JsonAsync(await Post(host, "/current/ready", new { ready = true }));
        await JsonAsync(await Post(guest, "/current/ready", new { ready = true }));

        var started = await JsonAsync(await Post(host, "/current/start"));
        Assert.Equal("InRun", started.GetProperty("phase").GetString());

        var seen = await JsonAsync(await guest.GetAsync("/api/v1/rooms/current"));
        Assert.Equal("InRun", seen.GetProperty("phase").GetString());
        var seats = seen.GetProperty("seats").EnumerateArray().ToArray();
        Assert.Equal(new[] { "default", "striker_shion" }, seats.Select(s => s.GetProperty("characterId").GetString()));
        Assert.Equal(new[] { "room-host-a", "room-guest-a" }, seats.Select(s => s.GetProperty("accountId").GetString()));
    }

    [Fact]
    public async Task Only_the_host_can_start_and_everyone_must_be_ready()
    {
        using var app = WithRooms();
        var host = await ClientAsync(app, "room-host-b");
        var guest = await ClientAsync(app, "room-guest-b");
        string code = (await JsonAsync(await Post(host, ""))).GetProperty("code").GetString()!;
        await JsonAsync(await Post(guest, "/join", new { code }));
        await JsonAsync(await Post(host, "/current/character", new { characterId = "default" }));
        await JsonAsync(await Post(guest, "/current/character", new { characterId = "striker_shion" }));
        await JsonAsync(await Post(host, "/current/ready", new { ready = true }));

        Assert.Equal(HttpStatusCode.Conflict, (await Post(host, "/current/start")).StatusCode);
        await JsonAsync(await Post(guest, "/current/ready", new { ready = true }));
        Assert.Equal(HttpStatusCode.Forbidden, (await Post(guest, "/current/start")).StatusCode);
    }

    [Fact]
    public async Task Room_endpoints_are_hidden_when_rooms_are_disabled()
    {
        var client = _factory.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, "room-off");
        BattleTestHelpers.WithAccount(client, "room-off");

        Assert.Equal(HttpStatusCode.NotFound, (await Post(client, "")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/v1/rooms/current")).StatusCode);
    }

    [Fact]
    public async Task An_account_without_a_room_gets_no_content_and_a_wrong_code_is_not_found()
    {
        using var app = WithRooms();
        var client = await ClientAsync(app, "room-none");

        Assert.Equal(HttpStatusCode.NoContent, (await client.GetAsync("/api/v1/rooms/current")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Post(client, "/join", new { code = "000000" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Post(client, "/current/ready", new { ready = true })).StatusCode);
    }

    [Fact]
    public async Task Leaving_the_lobby_frees_the_seat()
    {
        using var app = WithRooms();
        var host = await ClientAsync(app, "room-host-c");
        var guest = await ClientAsync(app, "room-guest-c");
        string code = (await JsonAsync(await Post(host, ""))).GetProperty("code").GetString()!;
        await JsonAsync(await Post(guest, "/join", new { code }));

        Assert.Equal(HttpStatusCode.NoContent, (await Post(guest, "/current/leave")).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await guest.GetAsync("/api/v1/rooms/current")).StatusCode);
        Assert.Equal(1, (await JsonAsync(await host.GetAsync("/api/v1/rooms/current"))).GetProperty("seats").GetArrayLength());
    }

    [Fact]
    public async Task The_party_catalog_reports_rooms_and_independent_features()
    {
        using var app = WithRooms();
        var on = await JsonAsync(await app.CreateClient().GetAsync("/api/v1/catalog/party"));
        var off = await JsonAsync(await _factory.CreateClient().GetAsync("/api/v1/catalog/party"));

        Assert.True(on.GetProperty("roomsEnabled").GetBoolean());
        Assert.Equal(4, on.GetProperty("roomMaxMembers").GetInt32());
        Assert.False(off.GetProperty("roomsEnabled").GetBoolean());
        Assert.Equal(1, off.GetProperty("maxMembers").GetInt32());
        foreach (var party in new[] { on, off })
        {
            Assert.True(party.GetProperty("summonCarryEnabled").GetBoolean());
            Assert.True(party.GetProperty("feedbackEnabled").GetBoolean());
        }
    }
}
