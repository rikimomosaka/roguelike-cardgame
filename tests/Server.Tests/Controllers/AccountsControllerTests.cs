using System;
using System.IO;
using System.Net;
using System.Net.Http.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Server.Services;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public class AccountsControllerTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _factory;

    public AccountsControllerTests(TempDataFactory factory) => _factory = factory;

    [Fact]
    public async Task Post_NewId_Returns201WithBody()
    {
        var client = _factory.CreateClient();
        var res = await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = "new-user" });

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var body = await res.Content.ReadFromJsonAsync<AccountResponse>();
        Assert.NotNull(body);
        Assert.Equal("new-user", body!.Id);
    }

    [Fact]
    public async Task A_Japanese_account_id_works_when_the_header_carries_it_percent_encoded()
    {
        // ヘッダーには日本語をそのまま入れられないので、画面は % の形で送る。サーバーが元に戻して同じアカウントとして扱う。
        var client = _factory.CreateClient();
        const string id = "たろう 100%";
        var created = await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = id });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);

        var request = new System.Net.Http.HttpRequestMessage(
            System.Net.Http.HttpMethod.Get, "/api/v1/audio-settings");
        request.Headers.Add("X-Account-Id", Uri.EscapeDataString(id));
        var res = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    [Fact]
    public async Task Post_WithUnknownHeader_CreatesAccountFromRequestBody()
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Account-Id", "unknown-create-header");

        var res = await client.PostAsJsonAsync(
            "/api/v1/accounts", new { accountId = "requested-body-account" });

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var body = await res.Content.ReadFromJsonAsync<AccountResponse>();
        Assert.NotNull(body);
        Assert.Equal("requested-body-account", body!.Id);

        var get = await client.GetAsync("/api/v1/accounts/requested-body-account");
        Assert.Equal(HttpStatusCode.OK, get.StatusCode);
    }

    [Fact]
    public async Task Post_DuplicateId_Returns409()
    {
        var client = _factory.CreateClient();
        await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = "dup" });
        var res = await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = "dup" });

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task Post_CaseVariantDuplicate_Returns409_OnEveryOs()
    {
        var client = _factory.CreateClient();
        await client.PostAsJsonAsync(
            "/api/v1/accounts", new { accountId = "HttpCaseOwner" });

        var res = await client.PostAsJsonAsync(
            "/api/v1/accounts", new { accountId = "httpcaseowner" });

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("has/slash")]
    public async Task Post_InvalidId_Returns400(string bad)
    {
        var client = _factory.CreateClient();
        var res = await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = bad });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Get_Existing_Returns200()
    {
        var client = _factory.CreateClient();
        await client.PostAsJsonAsync("/api/v1/accounts", new { accountId = "alice" });

        var res = await client.GetAsync("/api/v1/accounts/alice");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = await res.Content.ReadFromJsonAsync<AccountResponse>();
        Assert.Equal("alice", body!.Id);
    }

    [Fact]
    public async Task Get_CaseVariant_ReturnsStoredCanonicalId()
    {
        var client = _factory.CreateClient();
        await client.PostAsJsonAsync(
            "/api/v1/accounts", new { accountId = "CanonicalAlice" });

        var res = await client.GetAsync("/api/v1/accounts/canonicalalice");

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = await res.Content.ReadFromJsonAsync<AccountResponse>();
        Assert.Equal("CanonicalAlice", body!.Id);
    }

    [Fact]
    public async Task Get_Missing_Returns404()
    {
        var client = _factory.CreateClient();
        var res = await client.GetAsync("/api/v1/accounts/nope");
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
    }

    [Theory]
    [InlineData("has%2Fslash")] // URL-encoded '/'
    [InlineData("%20")]          // URL-encoded space
    public async Task Get_InvalidId_Returns400(string badEncoded)
    {
        var client = _factory.CreateClient();
        var res = await client.GetAsync($"/api/v1/accounts/{badEncoded}");
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    private sealed record AccountResponse(string Id, DateTimeOffset CreatedAt);
}

/// <summary>テスト間で独立した data ディレクトリを持つ Program 用 factory。</summary>
public sealed class TempDataFactory : WebApplicationFactory<Program>
{
    private readonly string _dataRoot = Path.Combine(Path.GetTempPath(), "rcg-integration-" + Guid.NewGuid().ToString("N"));

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        // 開発用の設定（複数キャラを選べる）に引きずられないよう、既定の 1 人に固定する。
        // 複数キャラのテストは WithWebHostBuilder で 4 に上書きする。
        builder.UseSetting("Party:MaxMembers", "1");
        // ルームも既定は閉じる。ルームのテストは WithWebHostBuilder で開ける。
        builder.UseSetting("Rooms:Enabled", "false");
        builder.ConfigureAppConfiguration((_, config) =>
        {
            config.AddInMemoryCollection(new[]
            {
                new System.Collections.Generic.KeyValuePair<string, string?>("DataStorage:RootDirectory", _dataRoot),
            });
        });

        // テストでは固定シードを使い、マップ生成が必ず成功するようにする。
        // seed 58 は act1 config で確実に成功することが確認済み（MapGenerationConfigLoaderTests 参照）。
        builder.ConfigureServices(services =>
        {
            // 既存の RunStartService を上書きして固定シード源を渡す。
            services.AddSingleton(sp =>
            {
                var gen = sp.GetRequiredService<RoguelikeCardGame.Core.Map.IDungeonMapGenerator>();
                var cfg = sp.GetRequiredService<RoguelikeCardGame.Core.Map.MapGenerationConfig>();
                var saves = sp.GetRequiredService<RoguelikeCardGame.Server.Abstractions.ISaveRepository>();
                return new RunStartService(gen, cfg, saves, seedSource: () => 58)
                    { Pattern = sp.GetRequiredService<RoguelikeCardGame.Core.Run.FirstActPattern>() };
            });
        });
    }

    public void ResetData()
    {
        if (Directory.Exists(_dataRoot)) Directory.Delete(_dataRoot, recursive: true);
        // BattleSessionStore は singleton で test 間共有のため、disk reset と一緒に in-memory も clear する。
        // Dispose 経路では Services が破棄済みのため、host が生きているときだけ実行する。
        if (!_disposed)
        {
            var store = Services.GetRequiredService<BattleSessionStore>();
            store.Clear();
            Services.GetRequiredService<RoguelikeCardGame.Server.Services.Rooms.RoomService>().Clear();
        }
    }

    private bool _disposed;

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            ResetData();
            _disposed = true;
        }
        base.Dispose(disposing);
    }
}
