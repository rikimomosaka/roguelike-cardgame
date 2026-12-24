using System.IO;
using System.IO.Compression;
using System.Net.Http;
using System.Threading.Tasks;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>大きな返事（戦闘の 1 ターンで数 MB になることがある）を、受け取れる相手には圧縮して送る（2026-12-24〜）。</summary>
public sealed class ResponseCompressionTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _factory;

    public ResponseCompressionTests(TempDataFactory factory) => _factory = factory;

    private async Task<HttpResponseMessage> CardsAsync(string? acceptEncoding)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/catalog/cards");
        if (acceptEncoding is not null) request.Headers.TryAddWithoutValidation("Accept-Encoding", acceptEncoding);
        return await _factory.CreateClient().SendAsync(request);
    }

    [Fact]
    public async Task Json_is_sent_as_gzip_to_a_browser_and_reads_back_the_same()
    {
        var plain = await (await CardsAsync(acceptEncoding: null)).Content.ReadAsByteArrayAsync();
        var response = await CardsAsync("gzip, deflate, br, zstd");

        Assert.Equal("gzip", Assert.Single(response.Content.Headers.ContentEncoding));
        var packed = await response.Content.ReadAsByteArrayAsync();
        Assert.True(packed.Length * 4 < plain.Length, $"{plain.Length} -> {packed.Length}");
        var unpacked = new MemoryStream();
        await using (var unpacking = new GZipStream(new MemoryStream(packed), CompressionMode.Decompress))
            await unpacking.CopyToAsync(unpacked);
        Assert.Equal(plain, unpacked.ToArray());
    }

    [Fact]
    public async Task Clients_that_do_not_ask_get_plain_json()
    {
        var response = await CardsAsync(acceptEncoding: null);

        Assert.Empty(response.Content.Headers.ContentEncoding);
        Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);
    }
}
