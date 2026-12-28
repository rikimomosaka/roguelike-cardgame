using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public sealed class FeedbackApiTests
{
    private const string Url = "/api/v1/feedback";

    private static string LogPath(IServiceProvider services) =>
        Path.Combine(services.GetRequiredService<IOptions<DataStorageOptions>>().Value.RootDirectory, "feedback.jsonl");

    private static Task<HttpResponseMessage> Send(HttpClient client, string text = "感想", bool room = false) =>
        client.PostAsJsonAsync(Url, new { text, build = "12-28 abcdef0", screen = "battle", room });

    private static async Task CheckProblem(HttpResponseMessage response, HttpStatusCode expected)
    {
        Assert.Equal(expected, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(string.IsNullOrWhiteSpace(problem.GetProperty("title").GetString()));
    }

    [Fact]
    public async Task Share_saves_one_line_with_the_solo_run_and_keeps_admin_and_debug_closed()
    {
        using var factory = new TempDataFactory();
        using var app = factory.WithWebHostBuilder(b => b.UseEnvironment("Share"));
        using var client = app.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, "Solo");
        BattleTestHelpers.WithAccount(client, "solo");
        (await client.PostAsJsonAsync("/api/v1/runs/new", new { })).EnsureSuccessStatusCode();
        var run = await app.Services.GetRequiredService<ISaveRepository>().TryLoadAsync("Solo", default);
        var response = await Send(client, "　よい\n\"一撃\"  ");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True((await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("ok").GetBoolean());
        var line = JsonSerializer.Deserialize<JsonElement>(Assert.Single(File.ReadAllLines(LogPath(app.Services))));
        Assert.Equal(7, line.EnumerateObject().Count());
        Assert.Equal(DateTimeKind.Utc, line.GetProperty("at").GetDateTime().Kind);
        Assert.Equal("Solo", line.GetProperty("accountId").GetString());
        Assert.Equal("よい\n\"一撃\"", line.GetProperty("text").GetString());
        Assert.Equal("12-28 abcdef0", line.GetProperty("build").GetString());
        Assert.Equal("battle", line.GetProperty("screen").GetString());
        Assert.False(line.GetProperty("room").GetBoolean());
        Assert.Equal(run!.RunId, line.GetProperty("runId").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/v1/admin/access")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsJsonAsync("/api/v1/debug/damage", new { amount = 1 })).StatusCode);
    }

    [Fact]
    public async Task Guest_is_recorded_with_the_room_run()
    {
        using var factory = new TempDataFactory();
        using var app = RoomRun.WithRooms(factory);
        var room = await RoomRun.StartAsync(app, "feedback-host", "feedback-guest");
        (await Send(room.Guest, room: true)).EnsureSuccessStatusCode();
        var line = JsonSerializer.Deserialize<JsonElement>(Assert.Single(File.ReadAllLines(LogPath(app.Services))));
        Assert.Equal("feedback-guest", line.GetProperty("accountId").GetString());
        Assert.True(line.GetProperty("room").GetBoolean());
        Assert.Equal((await room.LoadAsync()).RunId, line.GetProperty("runId").GetString());
    }

    [Fact]
    public async Task Checks_trimmed_text_build_and_screen_before_writing()
    {
        using var app = new TempDataFactory();
        using var client = app.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, "bounds");
        BattleTestHelpers.WithAccount(client, "bounds");
        foreach (var (text, build, screen) in new[]
        {
            (" \t　", "", "map"), (new string('文', 1001), "", "rest"),
            ("文", new string('v', 65), "event"), ("文", "", "Battle")
        })
            await CheckProblem(await client.PostAsJsonAsync(Url, new { text, build, screen, room = false }),
                HttpStatusCode.BadRequest);
        Assert.False(File.Exists(LogPath(app.Services)));

        foreach (var screen in new[] { "map", "battle", "event", "reward", "merchant", "rest", "relic" })
            (await client.PostAsJsonAsync(Url, new
            {
                text = " " + new string('文', 1000), build = new string('v', 64), screen, room = false
            })).EnsureSuccessStatusCode();
        Assert.Equal(7, File.ReadAllLines(LogPath(app.Services)).Length);
    }

    [Fact]
    public async Task Uses_existing_account_and_password_checks()
    {
        using var app = new TempDataFactory();
        using var client = app.CreateClient();
        await CheckProblem(await Send(client), HttpStatusCode.BadRequest);
        await CheckProblem(await Send(BattleTestHelpers.WithAccount(client, "bad/id")), HttpStatusCode.BadRequest);
        await CheckProblem(await Send(BattleTestHelpers.WithAccount(client, "missing")), HttpStatusCode.NotFound);
        client.DefaultRequestHeaders.Clear();
        var created = await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = "locked", password = "sample" });
        var token = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString();
        BattleTestHelpers.WithAccount(client, "locked");
        await CheckProblem(await Send(client), HttpStatusCode.Unauthorized);
        client.DefaultRequestHeaders.Add("X-Account-Token", "invalid");
        await CheckProblem(await Send(client), HttpStatusCode.Unauthorized);
        Assert.False(File.Exists(LogPath(app.Services)));
        client.DefaultRequestHeaders.Remove("X-Account-Token");
        client.DefaultRequestHeaders.Add("X-Account-Token", token);
        (await Send(client)).EnsureSuccessStatusCode();
        var line = JsonSerializer.Deserialize<JsonElement>(Assert.Single(File.ReadAllLines(LogPath(app.Services))));
        Assert.Equal(JsonValueKind.Null, line.GetProperty("runId").ValueKind);
    }

    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = DateTimeOffset.UtcNow;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    [Fact]
    public async Task Concurrent_writers_have_separate_rolling_hour_limits_even_after_restart()
    {
        using var factory = new TempDataFactory();
        var clock = new Clock();
        void Configure(IWebHostBuilder builder) =>
            builder.ConfigureServices(s => s.AddSingleton<TimeProvider>(clock));
        using (var app = factory.WithWebHostBuilder(Configure))
        {
            using var a = app.CreateClient();
            using var b = app.CreateClient();
            await BattleTestHelpers.EnsureAccountAsync(a, "one");
            await BattleTestHelpers.EnsureAccountAsync(b, "two");
            BattleTestHelpers.WithAccount(a, "one");
            BattleTestHelpers.WithAccount(b, "two");
            var responses = await Task.WhenAll(Enumerable.Range(0, 22).Select(i => Send(i % 2 == 0 ? a : b, $"文{i}")));
            Assert.Equal(20, responses.Count(r => r.StatusCode == HttpStatusCode.OK));
            foreach (var failure in responses.Where(r => !r.IsSuccessStatusCode))
                await CheckProblem(failure, HttpStatusCode.TooManyRequests);
            var lines = File.ReadAllLines(LogPath(app.Services)).Select(s => JsonSerializer.Deserialize<JsonElement>(s)).ToArray();
            Assert.Equal(20, lines.Length);
            Assert.Equal(20, lines.Select(l => l.GetProperty("text").GetString()).Distinct().Count());
            Assert.Equal(10, lines.Count(l => l.GetProperty("accountId").GetString() == "one"));
        }
        using var next = factory.WithWebHostBuilder(Configure);
        using var client = BattleTestHelpers.WithAccount(next.CreateClient(), "ONE");
        clock.Now = clock.Now.AddMinutes(59);
        await CheckProblem(await Send(client), HttpStatusCode.TooManyRequests);
        clock.Now = clock.Now.AddMinutes(1);
        (await Send(client)).EnsureSuccessStatusCode();
    }
}
