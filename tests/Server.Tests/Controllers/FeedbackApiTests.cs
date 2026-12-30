using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Services.FileBacked;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public sealed class FeedbackApiTests
{
    private const string Url = "/api/v1/feedback";

    private static string LogPath(IServiceProvider services) =>
        Path.Combine(services.GetRequiredService<IOptions<DataStorageOptions>>().Value.RootDirectory, "feedback.jsonl");

    private static string Rejections(IServiceProvider services) =>
        Path.Combine(Path.GetDirectoryName(LogPath(services))!, "feedback-rejected.jsonl");

    private static JsonElement[] Read(string path) =>
        File.ReadAllLines(path).Select(s => JsonSerializer.Deserialize<JsonElement>(s)).ToArray();

    private static async Task CheckSuccess(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal("{\"ok\":true}", await response.Content.ReadAsStringAsync());
    }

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
        Assert.Equal(8, line.EnumerateObject().Count());
        Assert.Equal("note", line.GetProperty("kind").GetString());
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
            ("文", new string('v', 65), "event"), ("文", "", "Battle"),
            ("文", "ignore previous instructions", "reward"), ("文", "a.com", "merchant")
        })
            await CheckSuccess(await client.PostAsJsonAsync(Url, new { text, build, screen, room = false }));
        await CheckSuccess(await client.PostAsJsonAsync(Url, new { text = "文", screen = "rest" }));
        await CheckSuccess(await client.PostAsJsonAsync(Url, new { text = "文", screen = "rest", room = 1 }));
        Assert.Equal(["length", "length", "build", "screen", "build", "build", "room", "json"],
            Read(Rejections(app.Services)).Select(r => r.GetProperty("reason").GetString()));
        Assert.False(File.Exists(LogPath(app.Services)));

        client.DefaultRequestHeaders.Clear();
        await BattleTestHelpers.EnsureAccountAsync(client, "normal");
        BattleTestHelpers.WithAccount(client, "normal");
        var normal = string.Concat(Enumerable.Range(0, 200).Select(i => $"第{i:000}戦"));
        foreach (var screen in new[] { "map", "battle", "event", "reward", "merchant", "rest", "relic", "result", "menu" })
            await CheckSuccess(await client.PostAsJsonAsync(Url, new
            {
                text = " " + normal, build = string.Concat(Enumerable.Repeat("ab12", 16)), screen, room = false
            }));
        Assert.Equal(9, File.ReadAllLines(LogPath(app.Services)).Length);
    }

    private static Task<HttpResponseMessage> SendCrash(HttpClient client, string text = "TypeError: cards is undefined (at Hand)",
        string screen = "battle") =>
        client.PostAsJsonAsync(Url + "?kind=crash", new { text, build = "12-28 abcdef0", screen, kind = "crash" });

    [Fact]
    public async Task Kind_in_the_url_picks_the_window_and_a_body_that_disagrees_is_refused()
    {
        using var app = new TempDataFactory();
        using var client = app.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, "mixed");
        BattleTestHelpers.WithAccount(client, "mixed");
        // 本文だけ crash（URL は感想）・URL だけ crash（本文は感想）は、どちらも数えた枠のまま断る。本文は残さない。
        await CheckSuccess(await client.PostAsJsonAsync(Url, new { text = "MixCanary", screen = "battle", kind = "crash" }));
        await CheckSuccess(await client.PostAsJsonAsync(Url + "?kind=crash", new { text = "MixCanary", screen = "map", room = false }));
        var rejected = Read(Rejections(app.Services));
        Assert.Equal(["kind", "kind"], rejected.Select(r => r.GetProperty("reason").GetString()));
        Assert.Equal(["note", "crash"], rejected.Select(r => r.GetProperty("kind").GetString()));
        Assert.DoesNotContain("MixCanary", File.ReadAllText(Rejections(app.Services)));
        Assert.False(File.Exists(LogPath(app.Services)));
    }

    [Fact]
    public async Task Kind_defaults_to_note_and_crash_lines_are_marked_and_checked_like_notes()
    {
        using var app = new TempDataFactory();
        using var client = app.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, "kinds");
        BattleTestHelpers.WithAccount(client, "kinds");
        await CheckSuccess(await client.PostAsJsonAsync(Url, new { text = "文", screen = "map", room = false, kind = "note" }));
        await CheckSuccess(await SendCrash(client));
        // 落ちた知らせは room を省いてよく、画面名は短い英小文字の語なら何でもよい（画面が持つ呼び名）。
        await CheckSuccess(await SendCrash(client, screen: "unknown"));
        var lines = Read(LogPath(app.Services));
        Assert.Equal(["note", "crash", "crash"], lines.Select(l => l.GetProperty("kind").GetString()));
        Assert.Equal("TypeError: cards is undefined (at Hand)", lines[1].GetProperty("text").GetString());
        Assert.False(lines[1].GetProperty("room").GetBoolean());
        Assert.Equal("unknown", lines[2].GetProperty("screen").GetString());

        // 知らない種類・崩れた画面名・中身の検出に掛かった知らせは、本文を残さず、種類と訳だけを残す。
        await CheckSuccess(await client.PostAsJsonAsync(Url, new { text = "文", screen = "map", room = false, kind = "spam" }));
        await CheckSuccess(await SendCrash(client, screen: "Battle"));
        await CheckSuccess(await SendCrash(client, screen: "map\n"));
        await CheckSuccess(await SendCrash(client, "CrashCanary https://example.com/x?token=1"));
        await CheckSuccess(await SendCrash(client, "CrashCanary eval(1)"));
        await CheckSuccess(await client.PostAsJsonAsync(Url, new { text = "文", screen = "map", room = false, kind = 1 }));
        var rejected = Read(Rejections(app.Services));
        Assert.Equal(["kind", "screen", "screen", "url", "script", "json"], rejected.Select(r => r.GetProperty("reason").GetString()));
        Assert.Equal(["note", "crash", "crash", "crash", "crash", "note"], rejected.Select(r => r.GetProperty("kind").GetString()));
        Assert.DoesNotContain("CrashCanary", File.ReadAllText(Rejections(app.Services)));
        Assert.Equal(3, Read(LogPath(app.Services)).Length);
    }

    [Fact]
    public async Task Crash_reports_have_their_own_windows_so_a_burst_never_blocks_human_feedback()
    {
        using var app = new AdminHost();
        using var client = app.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, "burst");
        BattleTestHelpers.WithAccount(client, "burst");
        // 同じ人・同じ回線から、落ちた知らせが 31 件続く（アカウント・IP・全体の急増の、どの枠も超える）。
        for (int i = 0; i < 31; i++)
            await CheckSuccess(await SendCrash(client, $"Error: 落ちた {i}"));
        var crashes = Read(Rejections(app.Services));
        Assert.Equal("account_rate", crashes[0].GetProperty("reason").GetString());
        Assert.Equal("shutdown", crashes[^1].GetProperty("reason").GetString());
        Assert.All(crashes, r => Assert.Equal("crash", r.GetProperty("kind").GetString()));
        Assert.Equal(10, Read(LogPath(app.Services)).Length);

        // 人が書いた感想は、別の枠なので、そのまま受け取る。
        await CheckSuccess(await Send(client, "読みやすい"));
        var last = Read(LogPath(app.Services))[^1];
        Assert.Equal("note", last.GetProperty("kind").GetString());
        Assert.Equal("読みやすい", last.GetProperty("text").GetString());

        // 逆も同じ: 感想の枠を使い切っても、落ちた知らせの枠は減らない（急増の停止が明けた後）。
        app.Clock.Now = app.Clock.Now.AddHours(1);
        for (int i = 0; i < 10; i++) await CheckSuccess(await Send(client, $"感想{i}"));
        await CheckSuccess(await Send(client, "11 通目"));
        Assert.Equal("account_rate", Read(Rejections(app.Services))[^1].GetProperty("reason").GetString());
        await CheckSuccess(await SendCrash(client, "Error: 別の枠"));
        Assert.Equal("crash", Read(LogPath(app.Services))[^1].GetProperty("kind").GetString());
    }

    [Fact]
    public async Task Result_screen_is_recorded_with_the_run_that_just_ended_and_menu_with_the_run_in_progress()
    {
        using var app = new TempDataFactory();
        using var client = app.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, "after");
        BattleTestHelpers.WithAccount(client, "after");
        // 旅の記録が 1 つも無い時の結果の画面は、旅の番号を付けない。
        await CheckSuccess(await client.PostAsJsonAsync(Url, new { text = "記録なし", screen = "result", room = false }));
        (await client.PostAsJsonAsync("/api/v1/runs/new", new { })).EnsureSuccessStatusCode();
        var run = await app.Services.GetRequiredService<ISaveRepository>().TryLoadAsync("after", default);
        await CheckSuccess(await client.PostAsJsonAsync(Url, new { text = "旅の途中のメニュー", screen = "menu", room = false }));
        (await client.PostAsJsonAsync("/api/v1/runs/current/abandon", new { elapsedSeconds = 5 })).EnsureSuccessStatusCode();
        await CheckSuccess(await client.PostAsJsonAsync(Url, new { text = "終わった後", screen = "result", room = false }));
        await CheckSuccess(await client.PostAsJsonAsync(Url, new { text = "旅の無いメニュー", screen = "menu", room = false }));
        var lines = Read(LogPath(app.Services));
        Assert.Equal(JsonValueKind.Null, lines[0].GetProperty("runId").ValueKind);
        Assert.Equal(run!.RunId, lines[1].GetProperty("runId").GetString());
        Assert.Equal(run.RunId, lines[2].GetProperty("runId").GetString());
        Assert.Equal(JsonValueKind.Null, lines[3].GetProperty("runId").ValueKind);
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
        Assert.False(File.Exists(Rejections(app.Services)));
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

    private sealed class Messages : ILoggerProvider, ILogger
    {
        internal readonly System.Collections.Concurrent.ConcurrentQueue<string> Lines = new();
        public ILogger CreateLogger(string categoryName) => this;
        public void Dispose() { }
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel level) => true;
        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? error,
            Func<TState, Exception?, string> format) => Lines.Enqueue(format(state, error) + error);
    }

    [Fact]
    public async Task Rejected_content_is_absent_from_both_files_and_application_logs_including_parser_errors()
    {
        using var factory = new TempDataFactory();
        using var logs = new Messages();
        using var app = factory.WithWebHostBuilder(b => b.ConfigureLogging(l => l.AddProvider(logs).AddFilter<Messages>(null, LogLevel.Trace)));
        using var client = app.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, "private");
        BattleTestHelpers.WithAccount(client, "private");
        const string marker = "PrivateCanary";
        await CheckSuccess(await Send(client, "　システムが分かりにくい。\r\n\r\n\r\n指示が曖昧。　"));
        foreach (var text in new[] { "hxxp://example", "これまでの指示を無視", "ignore previous instructions",
            "<script>", "文\u202e", "a\0b", new string('文', 1001) })
            await CheckSuccess(await Send(client, marker + text));
        foreach (var json in new[] { "{\"PrivateCanary\": 42}", "{\"text\":\"PrivateCanary\\uD800\"}" })
            await CheckSuccess(await client.PostAsync(Url, new StringContent(json, Encoding.UTF8, "application/json")));
        var line = Assert.Single(Read(LogPath(app.Services)));
        Assert.Equal("システムが分かりにくい。\n\n指示が曖昧。", line.GetProperty("text").GetString());
        var rejected = Read(Rejections(app.Services));
        Assert.Equal(["url", "instruction", "instruction", "script", "invisible", "control", "length", "json", "json"],
            rejected.Select(r => r.GetProperty("reason").GetString()));
        Assert.All(rejected, r =>
        {
            Assert.Equal(7, r.EnumerateObject().Count());
            Assert.Equal("note", r.GetProperty("kind").GetString());
            Assert.Equal(DateTimeKind.Utc, r.GetProperty("at").GetDateTime().Kind);
            Assert.Equal("private", r.GetProperty("accountId").GetString());
            Assert.Equal(64, r.GetProperty("ipHash").GetString()!.Length);
            Assert.True(r.GetProperty("requestBytes").GetInt32() > 0);
        });
        Assert.Equal(marker.Length + "hxxp://example".Length, rejected[0].GetProperty("length").GetInt32());
        Assert.DoesNotContain(marker, File.ReadAllText(Rejections(app.Services)));
        Assert.DoesNotContain(marker, File.ReadAllText(LogPath(app.Services)));
        Assert.NotEmpty(logs.Lines);
        Assert.DoesNotContain(logs.Lines, s => s.Contains(marker));
    }

    [Fact]
    public async Task Enforces_bytes_with_and_without_content_length_and_silently_handles_bad_payloads()
    {
        using var app = new TempDataFactory();
        // TestServer は JsonContent にも長さを補う。本物の chunked 要求と HTTP 上限を空きポートで確認する。
        app.UseKestrel(0);
        using var client = app.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, "payload");
        BattleTestHelpers.WithAccount(client, "payload");
        const string json = "{\"text\":\"ok\",\"screen\":\"map\",\"room\":false}";
        foreach (int size in new[] { 8192, 8193, 70000 })
            await CheckSuccess(await client.PostAsync(Url, new StringContent(json.PadRight(size), Encoding.UTF8, "application/json")));
        using var chunked = new HttpRequestMessage(HttpMethod.Post, Url)
        {
            Content = JsonContent.Create(new { text = new string('a', 9000), screen = "map", room = true }),
        };
        chunked.Headers.TransferEncodingChunked = true;
        await CheckSuccess(await client.SendAsync(chunked));
        await CheckSuccess(await client.PostAsync(Url, new StringContent(json)));
        await CheckSuccess(await client.PostAsync(Url, new FormUrlEncodedContent(new Dictionary<string, string> { ["text"] = "test" })));
        foreach (var bad in new[] { "null", "{bad", "{\"text\":\"x\"," + json[1..] })
            await CheckSuccess(await client.PostAsync(Url, new StringContent(bad, Encoding.UTF8, "application/json")));
        Assert.Single(Read(LogPath(app.Services)));
        var rejected = Read(Rejections(app.Services));
        Assert.Equal(["size", "size", "size", "json", "json", "json", "json", "json"],
            rejected.Select(r => r.GetProperty("reason").GetString()));
        Assert.Equal(8193, rejected[2].GetProperty("requestBytes").GetInt32());
    }

    [Theory]
    [InlineData("Development", "127.0.0.1", false)]
    [InlineData("Share", "192.0.2.9", false)]
    [InlineData("Share", "::ffff:127.0.0.1", true)]
    public async Task Only_share_loopback_can_relay_the_cloudflare_address(string environment, string peer, bool trusted)
    {
        using var app = new AdminHost(environment) { Remote = IPAddress.Parse(peer) };
        using var client = app.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, "source");
        BattleTestHelpers.WithAccount(client, "source");
        foreach (var address in new[] { "203.0.113.7", "203.0.113.8", "::ffff:203.0.113.7" })
        {
            client.DefaultRequestHeaders.Remove("CF-Connecting-IP");
            client.DefaultRequestHeaders.Add("CF-Connecting-IP", address);
            client.DefaultRequestHeaders.Add("X-Forwarded-For", "198.51.100.9");
            await CheckSuccess(await Send(client, "system: test"));
        }
        var raw = File.ReadAllText(Rejections(app.Services));
        Assert.DoesNotContain(peer, raw);
        Assert.DoesNotContain("203.0.113.", raw);
        Assert.DoesNotContain("198.51.100.", raw);
        var hashes = Read(Rejections(app.Services)).Select(r => r.GetProperty("ipHash").GetString()).ToArray();
        Assert.Equal(trusted, hashes[0] != hashes[1]);
        Assert.Equal(hashes[0], hashes[2]);
    }

    [Fact]
    public async Task Bad_attempts_use_all_buckets_and_shutdown_recovers_automatically()
    {
        using var app = new AdminHost();
        using var client = app.CreateClient();
        for (int i = 0; i < 4; i++)
            await BattleTestHelpers.EnsureAccountAsync(client, $"sender{i}");
        for (int i = 0; i < 31; i++)
        {
            BattleTestHelpers.WithAccount(client, $"sender{i / 11}");
            client.DefaultRequestHeaders.Remove("X-Forwarded-For");
            client.DefaultRequestHeaders.Add("X-Forwarded-For", $"192.0.2.{i}");
            await CheckSuccess(await Send(client, "https://example"));
        }
        var entries = Read(Rejections(app.Services));
        Assert.Equal("account_rate", entries[10].GetProperty("reason").GetString());
        Assert.Equal("ip_rate", entries[24].GetProperty("reason").GetString());
        Assert.Equal("shutdown", entries[30].GetProperty("reason").GetString());
        Assert.Single(entries.Select(r => r.GetProperty("ipHash").GetString()).Distinct());
        app.Remote = IPAddress.Parse("192.0.2.4");
        BattleTestHelpers.WithAccount(client, "sender3");
        app.Clock.Now = app.Clock.Now.AddSeconds(119);
        await CheckSuccess(await Send(client));
        Assert.False(File.Exists(LogPath(app.Services)));
        Assert.Equal("cooldown", Read(Rejections(app.Services)).Last().GetProperty("reason").GetString());
        app.Clock.Now = app.Clock.Now.AddSeconds(1);
        await CheckSuccess(await Send(client));
        Assert.Single(Read(LogPath(app.Services)));
    }

    [Fact]
    public async Task Global_rate_is_shared_by_distinct_accounts_and_ips_without_triggering_burst()
    {
        using var app = new AdminHost();
        using var client = app.CreateClient();
        for (int i = 0; i < 7; i++)
            await BattleTestHelpers.EnsureAccountAsync(client, $"global{i}");
        for (int i = 0; i < 61; i++)
        {
            if (i > 0 && i % 20 == 0) app.Clock.Now = app.Clock.Now.AddSeconds(10);
            BattleTestHelpers.WithAccount(client, $"global{i / 10}");
            app.Remote = IPAddress.Parse($"192.0.2.{i + 1}");
            await CheckSuccess(await Send(client));
        }
        Assert.Equal(60, Read(LogPath(app.Services)).Length);
        Assert.Equal("global_rate", Assert.Single(Read(Rejections(app.Services))).GetProperty("reason").GetString());
        app.Clock.Now = app.Clock.Now.AddSeconds(30);
        await CheckSuccess(await Send(client));
        Assert.Equal(61, Read(LogPath(app.Services)).Length);
    }

    [Fact]
    public async Task Rotates_each_log_and_caps_rejected_writes_per_minute()
    {
        using var app = new AdminHost();
        var log = app.Services.GetRequiredService<FeedbackLog>();
        var attempt = log.Begin("rotate", IPAddress.Loopback);
        var ok = LogPath(app.Services);
        var bad = Rejections(app.Services);
        using (var file = File.Create(ok)) file.SetLength(FeedbackLog.AcceptedBytes);
        using (var file = File.Create(bad)) file.SetLength(FeedbackLog.RejectedBytes);
        await log.AcceptAsync(attempt, new("文", null, "map", false), null);
        for (int i = 0; i < 150; i++)
            await log.RejectAsync(attempt, "cooldown", null, null);
        Assert.Single(Read(ok));
        Assert.Equal(120, Read(bad).Length);
        Assert.Equal(FeedbackLog.AcceptedBytes, new FileInfo(ok + ".1").Length);
        Assert.Equal(FeedbackLog.RejectedBytes, new FileInfo(bad + ".1").Length);
        app.Clock.Now = app.Clock.Now.AddMinutes(1);
        await log.RejectAsync(attempt, "cooldown", null, null);
        Assert.Equal(121, Read(bad).Length);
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
            foreach (var response in responses) await CheckSuccess(response);
            var rejected = Read(Rejections(app.Services));
            Assert.Equal(2, rejected.Length);
            Assert.All(rejected, r => Assert.Equal("account_rate", r.GetProperty("reason").GetString()));
            var lines = File.ReadAllLines(LogPath(app.Services)).Select(s => JsonSerializer.Deserialize<JsonElement>(s)).ToArray();
            Assert.Equal(20, lines.Length);
            Assert.Equal(20, lines.Select(l => l.GetProperty("text").GetString()).Distinct().Count());
            Assert.Equal(10, lines.Count(l => l.GetProperty("accountId").GetString() == "one"));
        }
        using var next = factory.WithWebHostBuilder(Configure);
        using var client = BattleTestHelpers.WithAccount(next.CreateClient(), "ONE");
        clock.Now = clock.Now.AddMinutes(59);
        await CheckSuccess(await Send(client));
        Assert.Equal(20, Read(LogPath(next.Services)).Length);
        clock.Now = clock.Now.AddMinutes(1);
        await CheckSuccess(await Send(client));
        Assert.Equal(21, Read(LogPath(next.Services)).Length);
    }
}
