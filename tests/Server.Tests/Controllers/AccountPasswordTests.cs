using System;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Threading.Tasks;
using RoguelikeCardGame.Server.Services;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>パスワードの照合と、ログイン済みトークンによる API の保護。</summary>
public class AccountPasswordTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _factory;

    public AccountPasswordTests(TempDataFactory factory) => _factory = factory;

    private sealed record AccountBody(string Id, DateTimeOffset CreatedAt, bool HasPassword, string? Token);

    private static string NewId(string prefix) => prefix + "-" + Guid.NewGuid().ToString("N")[..8];

    private static async Task<AccountBody> CreateAsync(HttpClient client, string id, string? password)
    {
        var res = await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = id, password });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<AccountBody>())!;
    }

    private static HttpRequestMessage CurrentRunRequest(string accountId, string? token)
    {
        var req = new HttpRequestMessage(HttpMethod.Get, "/api/v1/runs/current");
        req.Headers.Add("X-Account-Id", accountId);
        if (token is not null) req.Headers.Add(AccountTokenService.HeaderName, token);
        return req;
    }

    [Fact]
    public async Task Create_with_password_returns_a_token_and_never_the_hash()
    {
        var client = _factory.CreateClient();
        var id = NewId("pw-create");

        var res = await client.PostAsJsonAsync(
            "/api/v1/accounts", new { accountId = id, password = "secret-1" });

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var raw = await res.Content.ReadAsStringAsync();
        Assert.DoesNotContain("pbkdf2", raw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("passwordHash", raw, StringComparison.OrdinalIgnoreCase);
        var body = System.Text.Json.JsonSerializer.Deserialize<AccountBody>(
            raw, new System.Text.Json.JsonSerializerOptions { PropertyNameCaseInsensitive = true })!;
        Assert.True(body.HasPassword);
        Assert.False(string.IsNullOrEmpty(body.Token));

        var get = await client.GetAsync($"/api/v1/accounts/{id}");
        var getRaw = await get.Content.ReadAsStringAsync();
        Assert.DoesNotContain("pbkdf2", getRaw, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("\"hasPassword\":true", getRaw);
        Assert.DoesNotContain(body.Token!, getRaw);
    }

    [Theory]
    [InlineData("abc")]
    [InlineData("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")] // 65 文字
    public async Task Create_rejects_passwords_outside_the_length_limits(string password)
    {
        var client = _factory.CreateClient();
        var res = await client.PostAsJsonAsync(
            "/api/v1/accounts", new { accountId = NewId("pw-bad"), password });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Login_checks_the_password()
    {
        var client = _factory.CreateClient();
        var id = NewId("pw-login");
        var created = await CreateAsync(client, id, "correct-horse");

        var wrong = await client.PostAsJsonAsync(
            "/api/v1/accounts/login", new { accountId = id, password = "wrong-horse" });
        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);

        var empty = await client.PostAsJsonAsync(
            "/api/v1/accounts/login", new { accountId = id });
        Assert.Equal(HttpStatusCode.Unauthorized, empty.StatusCode);

        // ID の大文字小文字が違っても同じアカウントとして照合する。
        var ok = await client.PostAsJsonAsync(
            "/api/v1/accounts/login", new { accountId = id.ToUpperInvariant(), password = "correct-horse" });
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        var body = (await ok.Content.ReadFromJsonAsync<AccountBody>())!;
        Assert.Equal(id, body.Id);
        Assert.Equal(created.Token, body.Token);

        var missing = await client.PostAsJsonAsync(
            "/api/v1/accounts/login", new { accountId = NewId("nobody"), password = "whatever" });
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
    }

    [Fact]
    public async Task Protected_account_needs_the_token_for_every_api_call()
    {
        var client = _factory.CreateClient();
        var id = NewId("pw-guard");
        var created = await CreateAsync(client, id, "open-sesame");

        var noToken = await client.SendAsync(CurrentRunRequest(id, token: null));
        Assert.Equal(HttpStatusCode.Unauthorized, noToken.StatusCode);

        var badToken = await client.SendAsync(CurrentRunRequest(id, token: "not-the-token"));
        Assert.Equal(HttpStatusCode.Unauthorized, badToken.StatusCode);

        var withToken = await client.SendAsync(CurrentRunRequest(id, created.Token));
        Assert.NotEqual(HttpStatusCode.Unauthorized, withToken.StatusCode);

        // 書き込み系も同じく止まる。
        var post = new HttpRequestMessage(HttpMethod.Post, "/api/v1/runs/current/abandon");
        post.Headers.Add("X-Account-Id", id);
        var mutation = await client.SendAsync(post);
        Assert.Equal(HttpStatusCode.Unauthorized, mutation.StatusCode);
    }

    [Fact]
    public async Task Another_accounts_token_does_not_open_this_account()
    {
        var client = _factory.CreateClient();
        var mine = NewId("pw-mine");
        var theirs = NewId("pw-theirs");
        await CreateAsync(client, mine, "same-password");
        var other = await CreateAsync(client, theirs, "same-password");

        var res = await client.SendAsync(CurrentRunRequest(mine, other.Token));
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Account_without_password_keeps_working_until_first_login_sets_one()
    {
        var client = _factory.CreateClient();
        var id = NewId("pw-legacy");
        var created = await CreateAsync(client, id, password: null);
        Assert.False(created.HasPassword);
        Assert.Null(created.Token);

        // パスワード未設定の間はトークンなしで通る（照合を入れる前に作られたアカウント）。
        var before = await client.SendAsync(CurrentRunRequest(id, token: null));
        Assert.NotEqual(HttpStatusCode.Unauthorized, before.StatusCode);

        // 最初のログインで入力したパスワードが設定される。短すぎるものは設定しない。
        var tooShort = await client.PostAsJsonAsync(
            "/api/v1/accounts/login", new { accountId = id, password = "abc" });
        Assert.Equal(HttpStatusCode.BadRequest, tooShort.StatusCode);

        var first = await client.PostAsJsonAsync(
            "/api/v1/accounts/login", new { accountId = id, password = "now-mine" });
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        var claimed = (await first.Content.ReadFromJsonAsync<AccountBody>())!;
        Assert.True(claimed.HasPassword);
        Assert.False(string.IsNullOrEmpty(claimed.Token));

        // 以後は別のパスワードでは入れず、トークンなしでは操作できない。
        var other = await client.PostAsJsonAsync(
            "/api/v1/accounts/login", new { accountId = id, password = "someone-else" });
        Assert.Equal(HttpStatusCode.Unauthorized, other.StatusCode);

        var after = await client.SendAsync(CurrentRunRequest(id, token: null));
        Assert.Equal(HttpStatusCode.Unauthorized, after.StatusCode);

        var withToken = await client.SendAsync(CurrentRunRequest(id, claimed.Token));
        Assert.NotEqual(HttpStatusCode.Unauthorized, withToken.StatusCode);
    }

    [Fact]
    public async Task Repeated_wrong_passwords_lock_login_for_a_while()
    {
        var client = _factory.CreateClient();
        var id = NewId("pw-lock");
        await CreateAsync(client, id, "right-one");

        for (var i = 0; i < LoginThrottle.MaxFailures; i++)
        {
            var wrong = await client.PostAsJsonAsync(
                "/api/v1/accounts/login", new { accountId = id, password = "wrong-" + i });
            Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);
        }

        // 正しいパスワードでも、待ち時間のあいだは受け付けない。
        var locked = await client.PostAsJsonAsync(
            "/api/v1/accounts/login", new { accountId = id, password = "right-one" });
        Assert.Equal(HttpStatusCode.TooManyRequests, locked.StatusCode);
        Assert.True(locked.Headers.Contains("Retry-After"));
    }
}
