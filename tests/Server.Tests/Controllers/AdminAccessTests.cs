using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Tests.Controllers;

internal sealed class AdminHost(string environment = "Development") : WebApplicationFactory<Program>, IStartupFilter
{
    private readonly string folder = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"));
    internal string DataRoot => Path.Combine(folder, ".e2e-data");
    internal sealed class ManualClock : TimeProvider
    {
        public DateTimeOffset Now = DateTimeOffset.UtcNow;
        public override DateTimeOffset GetUtcNow() => Now;
    }
    public readonly ManualClock Clock = new();
    public IPAddress Remote = IPAddress.Loopback;
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment(environment);
        builder.ConfigureServices(s => s.AddSingleton<IStartupFilter>(this).AddSingleton<TimeProvider>(Clock));
        builder.ConfigureAppConfiguration((_, c) => c.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["DataStorage:RootDirectory"] = DataRoot,
            ["Admin:Origin"] = "http://127.0.0.1:5174"
        }));
    }

    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
    {
        app.Use(async (ctx, proceed) => { ctx.Connection.RemoteIpAddress = Remote; await proceed(); });
        next(app);
    };

    public async Task<HttpClient> Login()
    {
        var client = CreateClient();
        var password = Guid.NewGuid().ToString("N");
        var created = await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = "test", password });
        var token = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString();
        client.DefaultRequestHeaders.Add("Origin", "http://127.0.0.1:5174");
        client.DefaultRequestHeaders.Add("X-Account-Id", "test");
        client.DefaultRequestHeaders.Add("X-Account-Token", token);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/v1/admin/access")).StatusCode);
        await Services.GetRequiredService<AdminAccess>().Register(password);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/admin/access")).StatusCode);
        var opened = await client.PostAsJsonAsync("/api/v1/admin/open", new { password });
        client.DefaultRequestHeaders.Add("X-Admin-Session",
            (await opened.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("session").GetString());
        return client;
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing && Directory.Exists(folder)) Directory.Delete(folder, true);
    }
}

public class AdminAccessTests
{
    [Theory]
    [InlineData("TEST", "test")]
    [InlineData("TeSt", "TEST")]
    [InlineData("test", "tEsT")]
    public async Task RegistrationAndSessionUseLoginIdentityRegardlessOfCase(string storedId, string loginId)
    {
        using var host = new AdminHost();
        using var client = host.CreateClient();
        var password = Guid.NewGuid().ToString("N");
        var created = await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = storedId, password });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var access = host.Services.GetRequiredService<AdminAccess>();
        await access.Register(password);

        var login = await client.PostAsJsonAsync("/api/v1/accounts/login", new { accountId = loginId, password });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        var account = await login.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(storedId, account.GetProperty("id").GetString());
        client.DefaultRequestHeaders.Add("Origin", "http://127.0.0.1:5174");
        client.DefaultRequestHeaders.Add("X-Account-Id", storedId);
        client.DefaultRequestHeaders.Add("X-Account-Token", account.GetProperty("token").GetString());
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/admin/access")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/admin/work")).StatusCode);

        var refused = await client.PostAsJsonAsync("/api/v1/admin/open", new { password = "wrong" });
        Assert.Equal(HttpStatusCode.Unauthorized, refused.StatusCode);
        Assert.DoesNotContain("パスワード", await refused.Content.ReadAsStringAsync());
        var opened = await client.PostAsJsonAsync("/api/v1/admin/open", new { password });
        Assert.Equal(HttpStatusCode.OK, opened.StatusCode);
        client.DefaultRequestHeaders.Add("X-Admin-Session",
            (await opened.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("session").GetString());
        client.DefaultRequestHeaders.Remove("X-Account-Id");
        client.DefaultRequestHeaders.Add("X-Account-Id", loginId);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/admin/work")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync("/api/v1/admin/logout", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/admin/work")).StatusCode);
    }

    [Fact]
    public async Task OnlyLocalRegistrationExplainsWhyItFailed()
    {
        using var share = new AdminHost("Share");
        var unsupported = await Assert.ThrowsAsync<AdminRegistrationException>(
            () => share.Services.GetRequiredService<AdminAccess>().Register("wrong"));
        Assert.Contains("Development", unsupported.Message);

        using var host = new AdminHost();
        using var client = host.CreateClient();
        var access = host.Services.GetRequiredService<AdminAccess>();
        var missing = await Assert.ThrowsAsync<AdminRegistrationException>(() => access.Register("wrong"));
        Assert.Contains("見つかりません", missing.Message);
        var created = await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = "TEST" });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var unset = await Assert.ThrowsAsync<AdminRegistrationException>(() => access.Register("wrong"));
        Assert.Contains("未設定", unset.Message);
        var login = await client.PostAsJsonAsync("/api/v1/accounts/login",
            new { accountId = "test", password = Guid.NewGuid().ToString("N") });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        var mismatch = await Assert.ThrowsAsync<AdminRegistrationException>(() => access.Register("wrong"));
        Assert.Contains("パスワードが違います", mismatch.Message);
        Assert.DoesNotContain("wrong", mismatch.Message);
        Assert.False(File.Exists(Path.Combine(access.Root, "owner")));
    }

    [Fact]
    public async Task UnreadableOwnerAccountDoesNotExposeStorageErrorsOverHttp()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        File.WriteAllText(Path.Combine(host.DataRoot, "accounts", "test.json"), "{");
        var response = await client.GetAsync("/api/v1/admin/access");
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain("JsonException", body);
        Assert.DoesNotContain(host.DataRoot, body);
    }

    [Theory]
    [InlineData("Development")]
    [InlineData("Share")]
    [InlineData("Production")]
    [InlineData("E2E")]
    public async Task ClosedByDefaultAndLegacyRoutesNeverMapped(string environment)
    {
        using var host = new AdminHost(environment);
        using var client = host.CreateClient();
        foreach (var path in new[] { "dev/content/kinds", "dev/cards", "dev/meta", "dev/card-art", "dev/relics",
                     "v1/debug/event", "v1/debug/battle", "v1/admin/access", "v1/admin/work" })
        {
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/" + path)).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsync("/api/" + path, null)).StatusCode);
        }
    }

    [Fact]
    public async Task RequiresRegisteredOwnerLocalOriginTokenAndSecondLogin()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        const string path = "/api/v1/admin/access";
        Assert.Equal(HttpStatusCode.Unauthorized, (await host.CreateClient().GetAsync(path)).StatusCode);
        host.Remote = IPAddress.Parse("192.0.2.1");
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(path)).StatusCode);
        host.Remote = IPAddress.Loopback;
        client.DefaultRequestHeaders.Add("X-Run-Slot", "room");
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(path)).StatusCode);
        client.DefaultRequestHeaders.Remove("X-Run-Slot");
        client.DefaultRequestHeaders.Remove("Origin");
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsync("/api/v1/admin/logout", null)).StatusCode);
        client.DefaultRequestHeaders.Add("Origin", "http://127.0.0.1:5174");
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync("/api/v1/admin/logout", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/admin/work")).StatusCode);
        client.DefaultRequestHeaders.Remove("X-Account-Id");
        client.DefaultRequestHeaders.Add("X-Account-Id", "other");
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(path)).StatusCode);
        client.DefaultRequestHeaders.Remove("X-Account-Id");
        client.DefaultRequestHeaders.Add("X-Account-Id", "test");
        client.DefaultRequestHeaders.Remove("X-Account-Token");
        client.DefaultRequestHeaders.Add("X-Account-Token", "invalid");
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(path)).StatusCode);
    }

    [Fact]
    public async Task SessionExpiresAndDoesNotAllowForwardedOrRoomRequests()
    {
        using var host = new AdminHost("E2E");
        using var client = await host.Login();
        const string path = "/api/v1/admin/work";
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(path+"?memberId=player:0")).StatusCode);
        client.DefaultRequestHeaders.Add("X-Forwarded-Remote", "external");
        Assert.Equal(HttpStatusCode.NotFound,(await client.GetAsync(path)).StatusCode);
        client.DefaultRequestHeaders.Remove("X-Forwarded-Remote");
        host.Clock.Now += TimeSpan.FromMinutes(14);
        Assert.Equal(HttpStatusCode.OK,(await client.GetAsync(path)).StatusCode);
        host.Clock.Now += TimeSpan.FromMinutes(15);
        Assert.Equal(HttpStatusCode.Unauthorized,(await client.GetAsync(path)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized,(await client.PostAsJsonAsync("/api/v1/admin/draft", new {})).StatusCode);
    }
}
