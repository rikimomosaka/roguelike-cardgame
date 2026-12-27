using System;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services.Rooms;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public sealed class MerchantTradeTests(TempDataFactory factory) : IClassFixture<TempDataFactory>
{
    private const string Card = "striker_sera_crimson_draw", Guest = "player:1";
    private const string Shop = "/api/v1/merchant/";
    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now = DateTimeOffset.UtcNow;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private static async Task<RoomRun> Start(WebApplicationFactory<Program> app)
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var room = await RoomRun.StartAsync(app, "h-" + suffix, "g-" + suffix, guestCharacter: "enhancer_ceres");
        var presence = app.Services.GetRequiredService<RoomPresence>();
        presence.Connected(room.HostId, "h");
        presence.Connected(room.GuestId, "g");
        await room.ChangeAsync(s => RoomRun.ForAll(s, m => m with
        {
            ActiveMerchant = new MerchantInventory(
                [new("card", m.MemberId == Guest ? "enhancer_ceres_white_breath" : Card, 600, false)],
                [new("relic", "extra_max_hp", 700, false)],
                [new("potion", "health_potion", 250, false)], false, 500)
        }));
        return room;
    }

    [Theory]
    [InlineData("gift", false)]
    [InlineData("gift", true)]
    [InlineData("ask", false)]
    public async Task Solo_four_members_reserve_then_resolve_once(string action, bool full)
    {
        factory.ResetData();
        var account = "pair-" + action;
        using var app = factory.WithWebHostBuilder(b => b.UseSetting("Party:MaxMembers", "4"));
        using var client = app.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, account);
        BattleTestHelpers.WithAccount(client, account);
        (await client.PostAsJsonAsync("/api/v1/runs/new", new { characterIds = new[] { "default", "enhancer_lyra", "striker_shion", "striker_cain" } }))
            .EnsureSuccessStatusCode();
        await BattleTestHelpers.MarkActStartResolvedForTestAsync(app.Services, account);
        var saves = app.Services.GetRequiredService<ISaveRepository>();
        var run = RoomRun.ForAll((await saves.TryLoadAsync(account, default))!, m => m with
        {
            ControlMode = m.SlotIndex == 1 ? RunMemberControlMode.Cpu : RunMemberControlMode.Human,
            Gold = m.SlotIndex == 2 ? 100 : 1000,
            ActiveMerchant = new MerchantInventory([new("card", Card, 600, false)], [],
                [new("potion", "health_potion", 250, false)], false, 500),
            Backpack = full && m.SlotIndex == 0
                ? BackpackState.FromItems(["health_potion", "health_potion", "health_potion"]) : m.Backpack
        });
        await saves.SaveAsync(account, run, default);
        var owner = RoomRun.Member(run, Guest);
        var remove = owner.Deck[0];
        string host = run.HostMemberId;
        var body = new MerchantReserveDto(run.CurrentAct, run.CurrentNodeId, "card", Card, 600);
        if (action == "gift") body = body with { Kind = "potion", Id = "health_potion", Price = 250, RecipientId = host };
        const string path = Shop + "reserve?memberId=player:1";
        foreach (var bad in new[] { host, Guest, "player:9" })
            Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(path, body with { ImmediateMemberId = bad })).StatusCode);
        foreach (var recipient in new string?[] { null, host })
            Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(path, body with
                { Kind = "discard", Id = remove.Id, Price = 500, DeckIndex = 0, Upgraded = remove.Upgraded, RecipientId = recipient })).StatusCode);

        async Task<Guid> Offer()
        {
            var snapshot = await RoomRun.JsonAsync(await client.PostAsJsonAsync(path, body));
            var members = snapshot.GetProperty("run").GetProperty("partyMembers");
            Assert.Equal(4, members.GetArrayLength());
            var source = members[1];
            Assert.Equal("enhancer_lyra", source.GetProperty("characterId").GetString());
            var item = source.GetProperty("activeMerchant").GetProperty("trades")[0];
            Assert.Equal(body.Id, item.GetProperty("id").GetString());
            Assert.Equal(owner.Gold, source.GetProperty("gold").GetInt32());
            return item.GetProperty("tradeId").GetGuid();
        }
        var first = await Offer();
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(path, body)).StatusCode);
        await RoomRun.JsonAsync(await client.PostAsJsonAsync(Shop + "resolve?memberId=player:1",
            new { tradeId = first, body.Price, action = "cancel" }));
        var id = await Offer();
        var command = action == "gift" ? "accept" : "pay";
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(Shop + "resolve?memberId=player:2",
            new { tradeId = id, body.Price, action = command })).StatusCode);
        if (full)
            Assert.Equal(HttpStatusCode.Conflict, (await Resolve(client, id, command, body.Price)).StatusCode);
        var results = await Task.WhenAll(Resolve(client, id, command, body.Price, full),
            Resolve(client, id, command, body.Price, full));
        Assert.Single(results, r => r.IsSuccessStatusCode);
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.Conflict);
        var after = (await saves.TryLoadAsync(account, default))!;
        var other = RoomRun.Member(after, Guest);
        Assert.All(after.PartyMembers, m => Assert.Empty(m.ActiveMerchant!.Trades));
        Assert.Equal(run.Gold - (action == "gift" ? 0 : body.Price), after.Gold);
        Assert.Equal(owner.Gold - (action == "gift" ? body.Price : 0), other.Gold);
        Assert.Equal(0, after.DiscardUsesSoFar);
        Assert.Equal(0, other.DiscardUsesSoFar);
        Assert.False(other.ActiveMerchant!.DiscardSlotUsed);
        Assert.Equal(action == "ask", other.ActiveMerchant.Cards[0].Sold);
        Assert.Equal(action == "gift", other.ActiveMerchant.Potions[0].Sold);
        if (action == "ask") Assert.Equal(Card, other.Deck.Last().Id);
        if (action == "gift")
        {
            Assert.Equal(full ? Receipt.Purchased : Receipt.Stored, after.Backpack.Items.Last().Origin);
            Assert.Equal(full, after.Backpack.NeedsSorting);
        }
        await saves.SaveAsync(account, run with { PartyMembers = [run.PartyMembers[0]] }, default);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync(Shop + "reserve",
            body with { ImmediateMemberId = Guest })).StatusCode);
    }

    [Fact]
    public async Task Only_a_cpu_partner_can_skip_approval_in_a_room()
    {
        using var app = RoomRun.WithRooms(factory);
        var room = await Start(app);
        var body = (await Request(room)) with { ImmediateMemberId = Guest };
        Assert.Equal(HttpStatusCode.Conflict, (await room.Host.PostAsJsonAsync(Shop + "reserve", body)).StatusCode);
        await room.ChangeAsync(s => RoomRun.ForAll(s, m => m.MemberId == Guest
            ? m with { ControlMode = RunMemberControlMode.Cpu } : m));
        await RoomRun.JsonAsync(await room.Host.PostAsJsonAsync(Shop + "reserve", body));
        var after = await room.LoadAsync();
        Assert.Equal(400, RoomRun.Member(after, Guest).Gold);
        Assert.Equal(Card, after.Deck.Last().Id);
        Assert.Empty(after.ActiveMerchant!.Trades);
    }

    private static async Task<MerchantReserveDto> Request(RoomRun room, string? recipient = null)
    {
        var s = await room.LoadAsync();
        return new(s.CurrentAct, s.CurrentNodeId, "card", Card, 600, recipient);
    }

    private static async Task<Guid> Reserve(HttpClient client, MerchantReserveDto body)
    {
        await RoomRun.JsonAsync(await client.PostAsJsonAsync(Shop + "reserve", body));
        var stock = await RoomRun.JsonAsync(await client.GetAsync(Shop + "inventory"));
        return stock.GetProperty("trades").EnumerateArray().Single(t => t.GetProperty("kind").GetString() == body.Kind)
            .GetProperty("tradeId").GetGuid();
    }

    private static Task<HttpResponseMessage> Resolve(HttpClient actor, Guid tradeId, string action, int price = 600, bool confirmFull = false) =>
        actor.PostAsJsonAsync(Shop + "resolve", new { tradeId, action, price, confirmFull });

    [Fact]
    public async Task Request_is_visible_and_only_one_concurrent_payment_can_win()
    {
        using var app = RoomRun.WithRooms(factory);
        var room = await Start(app);
        await room.ChangeAsync(s => s with { Gold = 0 });
        var request = await Request(room);
        var id = await Reserve(room.Host, request);
        var run = (await RoomRun.JsonAsync(await room.Guest.GetAsync("/api/v1/runs/current"))).GetProperty("run");
        var owner = run.GetProperty("partyMembers")[0];
        var item = owner.GetProperty("activeMerchant").GetProperty("trades")[0];
        Assert.Equal("default", owner.GetProperty("characterId").GetString());
        Assert.Equal(Card, item.GetProperty("id").GetString());
        Assert.Equal(600, item.GetProperty("price").GetInt32());
        Assert.Equal(HttpStatusCode.Conflict, (await Resolve(room.Host, id, "pay")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Resolve(room.Guest, id, "accept")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Resolve(room.Guest, id, "pay", 1)).StatusCode);
        var results = await Task.WhenAll(Resolve(room.Guest, id, "pay"), Resolve(room.Guest, id, "pay"));
        Assert.Single(results, r => r.IsSuccessStatusCode);
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.Conflict);
        var s = await room.LoadAsync();
        Assert.Equal(0, s.Gold);
        Assert.Equal(400, s.PartyMembers[1].Gold);
        Assert.Single(s.Deck, c => c.Id == Card);
        Assert.True(s.ActiveMerchant!.Cards.Single().Sold);
        Assert.Empty(s.ActiveMerchant.Trades);
        Assert.Equal(HttpStatusCode.Conflict, (await room.Host.PostAsJsonAsync(Shop + "reserve", request)).StatusCode);
    }

    [Fact]
    public async Task Gift_reserves_only_the_givers_stock_and_crosses_class_and_character_boundaries()
    {
        using var app = RoomRun.WithRooms(factory);
        var room = await Start(app);
        var request = await Request(room, Guest);
        var id = await Reserve(room.Host, request);
        Assert.Equal(HttpStatusCode.Conflict, (await room.Host.PostAsJsonAsync(Shop + "reserve", request with { RecipientId = null })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await room.Host.PostAsJsonAsync(Shop + "buy", new { kind = "card", id = Card })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Resolve(room.Host, id, "accept")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Resolve(room.Guest, id, "pay")).StatusCode);
        Assert.Equal(1000, (await room.LoadAsync()).Gold);
        await RoomRun.JsonAsync(await Resolve(room.Guest, id, "accept"));
        var s = await room.LoadAsync();
        Assert.Equal(400, s.Gold);
        Assert.DoesNotContain(s.Deck, c => c.Id == Card);
        Assert.True(s.ActiveMerchant!.Cards[0].Sold);
        var guest = RoomRun.Member(s, Guest);
        Assert.Equal(1000, guest.Gold);
        Assert.Single(guest.Deck, c => c.Id == Card);
        Assert.False(guest.ActiveMerchant!.Cards[0].Sold);
        Assert.Equal(HttpStatusCode.Conflict, (await Resolve(room.Guest, id, "accept")).StatusCode);
    }

    [Fact]
    public async Task Discard_is_self_paid_only_and_old_reservations_are_dropped()
    {
        using var app = RoomRun.WithRooms(factory);
        var room = await Start(app);
        var before = await room.LoadAsync();
        var guest = RoomRun.Member(before, Guest);
        var request = (await Request(room)) with { Kind = "discard", DeckIndex = 4, Id = guest.Deck[4].Id, Price = 500 };
        Assert.Equal(HttpStatusCode.Conflict, (await room.Guest.PostAsJsonAsync(Shop + "reserve", request with { RecipientId = "player:0" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await room.Guest.PostAsJsonAsync(Shop + "reserve", request)).StatusCode);
        var id = await Reserve(room.Host, await Request(room));
        // 旧v12の削除予約を直下・在庫の両方に再現。通常予約と違い読み戻した時点で消える。
        var legacy = System.Text.Json.Nodes.JsonNode.Parse(RunStateSerializer.Serialize(await room.LoadAsync()))!;
        legacy["activeMerchant"]!["trades"]![0]!["kind"] = "discard";
        legacy["partyMembers"]![0]!["activeMerchant"]!["trades"]![0]!["kind"] = "discard";
        var restored = RunStateSerializer.Deserialize(legacy.ToJsonString());
        Assert.Empty(restored.ActiveMerchant!.Trades);
        Assert.All(restored.PartyMembers, m => Assert.Empty(m.ActiveMerchant!.Trades));
        await room.ChangeAsync(_ => restored);
        Assert.Equal(HttpStatusCode.Conflict, (await Resolve(room.Guest, id, "pay")).StatusCode);
        await RoomRun.JsonAsync(await room.Guest.PostAsJsonAsync(Shop + "discard", new { deckIndex = 4 }));
        var s = await room.LoadAsync();
        Assert.Equal(before.Gold, s.Gold);
        Assert.Equal(before.Deck.ToArray(), s.Deck.ToArray());
        Assert.Equal(0, s.DiscardUsesSoFar);
        var after = RoomRun.Member(s, Guest);
        Assert.Equal(guest.Deck.RemoveAt(4).ToArray(), after.Deck.ToArray());
        Assert.Equal(1, after.DiscardUsesSoFar);
        Assert.True(after.ActiveMerchant!.DiscardSlotUsed);
        Assert.Equal(guest.Gold - 500, after.Gold);
    }

    [Fact]
    public async Task Wrong_seat_product_price_or_node_and_untrusted_fields_are_rejected()
    {
        using var app = RoomRun.WithRooms(factory);
        var room = await Start(app);
        var ask = await Request(room);
        var solo = await RoomRun.ClientAsync(app, room.HostId, roomSlot: false);
        Assert.Equal(HttpStatusCode.Forbidden, (await solo.PostAsJsonAsync(Shop + "reserve", ask)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await room.Guest.PostAsJsonAsync(Shop + "reserve?memberId=player:0", ask)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await room.Guest.PostAsJsonAsync(Shop + "reserve", ask)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await room.Host.PostAsJsonAsync(Shop + "buy", new { id = Card, kind = "card", price = 1 })).StatusCode);
        foreach (var bad in new[] { ask with { Price = 1 }, ask with { RecipientId = "player:0" },
                     ask with { NodeId = -1 }, ask with { RecipientId = "player:3" }, ask with { Kind = "bogus" } })
            Assert.Equal(HttpStatusCode.Conflict, (await room.Host.PostAsJsonAsync(Shop + "reserve", bad)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Resolve(room.Guest, Guid.NewGuid(), "pay")).StatusCode);
        Assert.Empty((await room.LoadAsync()).ActiveMerchant!.Trades);
    }

    [Fact]
    public async Task Cancelling_and_spending_below_price_both_release_the_reservation()
    {
        using var app = RoomRun.WithRooms(factory);
        var room = await Start(app);
        var gift = await Request(room, Guest);
        var first = await Reserve(room.Host, gift);
        await RoomRun.JsonAsync(await Resolve(room.Guest, first, "cancel"));
        var ask = await Reserve(room.Host, gift with { RecipientId = null });
        await RoomRun.JsonAsync(await Resolve(room.Host, ask, "cancel"));
        var last = await Reserve(room.Host, gift);
        await RoomRun.JsonAsync(await room.Host.PostAsJsonAsync(Shop + "buy", new { kind = "relic", id = "extra_max_hp" }));
        var s = await room.LoadAsync();
        Assert.Empty(s.ActiveMerchant!.Trades);
        Assert.False(s.ActiveMerchant.Cards[0].Sold);
        Assert.Equal(300, s.Gold);
        Assert.Equal(HttpStatusCode.Conflict, (await Resolve(room.Guest, last, "accept")).StatusCode);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Recipient_stores_potion_or_explicitly_confirms_overflow(bool full)
    {
        using var app = RoomRun.WithRooms(factory);
        var room = await Start(app);
        if (full) await room.ChangeAsync(s => RoomRun.ForAll(s, m => m.MemberId == Guest
            ? m with { Backpack = BackpackState.FromItems(["health_potion","health_potion","health_potion"]) } : m));
        var body = (await Request(room, Guest)) with { Id = "health_potion", Kind = "potion", Price = 250 };
        var id = await Reserve(room.Host, body);
        if (full)
        {
            Assert.Equal(HttpStatusCode.Conflict, (await Resolve(room.Guest, id, "accept", 250)).StatusCode);
            Assert.Equal(1000, (await room.LoadAsync()).Gold);
        }
        await RoomRun.JsonAsync(await Resolve(room.Guest, id, "accept", 250, full));
        var s = await room.LoadAsync();
        var guest = RoomRun.Member(s, Guest);
        Assert.Equal(750, s.Gold);
        Assert.True(s.ActiveMerchant!.Potions[0].Sold);
        Assert.Equal(full, guest.Backpack.NeedsSorting);
        Assert.Equal(full ? Receipt.Purchased : Receipt.Stored, guest.Backpack.Items.Last().Origin);
        if (!full) Assert.Contains("health_potion", guest.AcquiredPotionIds);
    }

    [Theory]
    [InlineData(null, "h")]
    [InlineData(null, null)]
    [InlineData(Guest, "h")]
    [InlineData(Guest, "g")]
    [InlineData(Guest, null)]
    public async Task Last_disconnect_or_timeout_cannot_be_undone_by_reconnecting(string? target, string? lost)
    {
        var clock = new Clock();
        using var app = RoomRun.WithRooms(factory, b => b.ConfigureTestServices(s => s.AddSingleton<TimeProvider>(clock)));
        var room = await Start(app);
        var id = await Reserve(room.Host, await Request(room, target));
        var presence = app.Services.GetRequiredService<RoomPresence>();
        if (lost != null)
        {
            presence.Connected(room.HostId, "tab");
            presence.Disconnected("tab");
            await app.Services.GetRequiredService<RoomWatchdog>().TickAsync(CancellationToken.None);
            Assert.Single((await room.LoadAsync()).ActiveMerchant!.Trades);
            var account = presence.Disconnected(lost);
            presence.Connected(account!, "new");
        }
        else clock.Now = clock.Now.AddMinutes(2);
        await app.Services.GetRequiredService<RoomWatchdog>().TickAsync(CancellationToken.None);
        var s = await room.LoadAsync();
        Assert.Empty(s.ActiveMerchant!.Trades);
        Assert.Equal(1000, s.Gold);
        Assert.Equal(HttpStatusCode.Conflict, (await Resolve(room.Guest, id, target == null ? "pay" : "accept")).StatusCode);
    }

    [Fact]
    public async Task Only_the_requester_can_consent_to_potion_overflow()
    {
        using var app = RoomRun.WithRooms(factory);
        var room = await Start(app);
        await room.ChangeAsync(s => RoomRun.ForAll(s, m => m.MemberId == Guest
            ? m with { Backpack = BackpackState.FromItems(["health_potion", "health_potion", "health_potion"]) } : m));
        var ask = (await Request(room)) with { Id = "health_potion", Kind = "potion", Price = 250 };
        Assert.Equal(HttpStatusCode.Conflict, (await room.Guest.PostAsJsonAsync(Shop + "reserve", ask)).StatusCode);
        var id = await Reserve(room.Guest, ask with { ConfirmFull = true });
        await RoomRun.JsonAsync(await Resolve(room.Host, id, "pay", 250));
        var s = await room.LoadAsync();
        Assert.Equal(750, s.Gold);
        var guest = RoomRun.Member(s, Guest);
        Assert.Equal(1000, guest.Gold);
        Assert.True(guest.Backpack.NeedsSorting);
        Assert.Equal(Receipt.Purchased, guest.Backpack.Items.Last().Origin);
    }

    [Fact]
    public async Task Moving_on_drops_requests_and_gifts_without_payment()
    {
        using var app = RoomRun.WithRooms(factory);
        var room = await Start(app);
        var before = await room.LoadAsync();
        var id = await Reserve(room.Host, await Request(room, Guest));
        await Reserve(room.Guest, (await Request(room)) with { Id = "enhancer_ceres_white_breath" });
        var snapshot = await RoomRun.JsonAsync(await room.Host.GetAsync("/api/v1/runs/current"));
        var nodeId = snapshot.GetProperty("map").GetProperty("nodes").EnumerateArray()
            .Single(n => n.GetProperty("id").GetInt32() == before.CurrentNodeId)
            .GetProperty("outgoingNodeIds")[0].GetInt32();
        foreach (var client in new[] { room.Host, room.Guest })
            await RoomRun.JsonAsync(await client.PostAsJsonAsync("/api/v1/runs/current/move", new { nodeId, elapsedSeconds = 0 }));
        var s = await room.LoadAsync();
        Assert.Equal(nodeId, s.CurrentNodeId);
        Assert.All(s.PartyMembers, m =>
        {
            Assert.Equal(1000, m.Gold);
            Assert.DoesNotContain(m.Deck, c => c.Id == Card);
            Assert.True(m.ActiveMerchant == null || m.ActiveMerchant.Trades.IsEmpty);
        });
        Assert.Equal(HttpStatusCode.Conflict, (await Resolve(room.Guest, id, "accept")).StatusCode);
    }
}
