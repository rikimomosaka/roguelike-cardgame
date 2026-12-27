using System;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>ルームのランのテスト用: 2 つのアカウントでルームを作り、開始した所まで進める。</summary>
internal sealed class RoomRun
{
    public required WebApplicationFactory<Program> App { get; init; }
    public required HttpClient Host { get; init; }
    public required HttpClient Guest { get; init; }
    public required string HostId { get; init; }
    public required string GuestId { get; init; }
    public required string Code { get; init; }

    public string RunKey => RunSlots.RoomKey(HostId);
    public ISaveRepository Saves => App.Services.GetRequiredService<ISaveRepository>();

    public async Task<RunState> LoadAsync() =>
        (await Saves.TryLoadAsync(RunKey, CancellationToken.None))!;

    public async Task<RunState?> TryLoadAsync() => await Saves.TryLoadAsync(RunKey, CancellationToken.None);

    public async Task ChangeAsync(Func<RunState, RunState> change) =>
        await Saves.SaveAsync(RunKey, change(RunPartyAccess.EnsureInitialized(await LoadAsync())), CancellationToken.None);

    public static RunPartyMemberState Member(RunState run, string memberId) =>
        run.PartyMembers.Single(m => m.MemberId == memberId);

    /// <summary>全員のメンバーを書き換え、直下（ホストの写し）もそろえる。</summary>
    public static RunState ForAll(RunState run, Func<RunPartyMemberState, RunPartyMemberState> change)
    {
        var members = run.PartyMembers.Select(change).ToImmutableArrayCompat();
        return RunPartyAccess.ProjectMemberToRoot(run with { PartyMembers = members }, members[0].MemberId);
    }

    public static WebApplicationFactory<Program> WithRooms(
        TempDataFactory factory, Action<IWebHostBuilder>? more = null) =>
        factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Rooms:Enabled", "true");
            // 見張り（切断・放置の判定）が、ほかのテストの途中で動かないように待ち時間を長くする。
            builder.UseSetting("Rooms:DisconnectGraceSeconds", "600");
            builder.UseSetting("Rooms:HostGraceSeconds", "3600");
            builder.UseSetting("Rooms:IdleSeconds", "3600");
            more?.Invoke(builder);
        });

    /// <summary>ルームのランの API を叩く人（ヘッダ X-Run-Slot: room 付き）。</summary>
    public static async Task<HttpClient> ClientAsync(WebApplicationFactory<Program> app, string accountId, bool roomSlot)
    {
        var client = app.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, accountId);
        BattleTestHelpers.WithAccount(client, accountId);
        if (roomSlot) client.DefaultRequestHeaders.Add(RunSlots.Header, RunSlots.Room);
        return client;
    }

    public static async Task<RoomRun> StartAsync(
        WebApplicationFactory<Program> app, string hostId, string guestId, bool resolveActStart = true,
        string guestCharacter = "striker_shion")
    {
        var host = await ClientAsync(app, hostId, roomSlot: true);
        var guest = await ClientAsync(app, guestId, roomSlot: true);
        var created = await host.PostAsJsonAsync("/api/v1/rooms", new { });
        created.EnsureSuccessStatusCode();
        string code = JsonDocument.Parse(await created.Content.ReadAsStringAsync()).RootElement.GetProperty("code").GetString()!;
        (await guest.PostAsJsonAsync("/api/v1/rooms/join", new { code })).EnsureSuccessStatusCode();
        (await host.PostAsJsonAsync("/api/v1/rooms/current/character", new { characterId = "default" })).EnsureSuccessStatusCode();
        (await guest.PostAsJsonAsync("/api/v1/rooms/current/character", new { characterId = guestCharacter })).EnsureSuccessStatusCode();
        (await host.PostAsJsonAsync("/api/v1/rooms/current/ready", new { ready = true })).EnsureSuccessStatusCode();
        (await guest.PostAsJsonAsync("/api/v1/rooms/current/ready", new { ready = true })).EnsureSuccessStatusCode();
        (await host.PostAsJsonAsync("/api/v1/rooms/current/start", new { })).EnsureSuccessStatusCode();

        var run = new RoomRun { App = app, Host = host, Guest = guest, HostId = hostId, GuestId = guestId, Code = code };
        if (resolveActStart)
        {
            // 層の最初のレリック選択は、このテストの関心の外なので済ませた事にする。
            await run.ChangeAsync(state => ForAll(state, m => m with { ActiveActStartRelicChoice = null }));
            await BattleTestHelpers.MarkActStartResolvedForTestAsync(app.Services, run.RunKey);
        }
        return run;
    }

    public static async Task<JsonElement> JsonAsync(HttpResponseMessage response)
    {
        Assert.True(response.IsSuccessStatusCode, $"{(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
    }
}

internal static class RoomTestExtensions
{
    public static System.Collections.Immutable.ImmutableArray<T> ToImmutableArrayCompat<T>(
        this System.Collections.Generic.IEnumerable<T> source) =>
        System.Collections.Immutable.ImmutableArray.CreateRange(source);
}
