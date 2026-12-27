using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public class AdminWorkspaceTests
{
    internal static WorkItem Card(string id) => new("cards", id, WithId(id), true, true, Art:"art_0001");

    private static JsonObject WithId(string id)
    {
        var doc = JsonNode.Parse("""
        {"name":"試作","poolKinds":[],"poolClass":"Universal","activeVersion":"v1",
         "versions":[{"version":"v1","spec":{"cardType":"Attack","cost":1,"rarity":1,"effects":[
         {"action":"attack","scope":"single","side":"enemy","amount":0,"amountSource":"selfAttack","amountScalePercent":120}]}}]}
        """)!.AsObject();
        doc["id"] = id;
        return doc;
    }
    internal static WorkItem Event() => new("events", "event_0001", JsonNode.Parse("""
        {"id":"event_0001","name":"贈り物","tiers":[1],"rarity":"common","startMessage":"贈り物です。",
        "choices":[{"label":"もらう","effects":[{"type":"gainCard","cardId":"card_0001"}],"resultMessage":"入手した。"}]}
        """)!.AsObject(), true, true, Art:"art_0001");
    internal static WorkItem Art() => new("assets","art_0001", new JsonObject {
        ["id"]="art_0001", ["name"]="試験用", ["png"]="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII="
    }, true,true);

    [Fact]
    public async Task IsolatesCandidatesDetectsStaleReviewAndRestores()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var initial = (await client.GetFromJsonAsync<JsonElement>("/api/v1/admin/work")).GetProperty("work");
        var revision = initial.GetProperty("revision").GetString()!;
        var items = new[] { Card("card_0001") with {Variants=new() {["default"]="art_0001"}}, Event(), Art() };
        var batch = new EditBatch(revision, items);
        async Task<JsonElement> Post(string route, EditBatch value)
        {
            var reply = await client.PostAsJsonAsync("/api/v1/admin/" + route, value);
            var result = await reply.Content.ReadAsStringAsync();
            Assert.True(reply.IsSuccessStatusCode, result);
            return JsonDocument.Parse(result).RootElement;
        }
        var saved = await Post("draft", batch);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync("/api/v1/admin/draft", batch)).StatusCode);
        batch = batch with { Revision = saved.GetProperty("revision").GetString()! };
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/v1/admin/review",
            batch with { Items = [items[0] with { Publish = false }, items[1], items[2]] })).StatusCode);
        var preview = await Post("preview", batch);
        var cards = preview.GetProperty("cards");
        Assert.True(preview.GetProperty("art").TryGetProperty("cards/card_0001/default", out _));
        Assert.True(cards.TryGetProperty("card_0001", out _));
        var workspace = host.Services.GetRequiredService<AdminWorkspace>();
        Assert.False(workspace.Current.Cards.ContainsKey("card_0001"));
        var review = await Post("review", batch);
        var result = await Post("apply", batch with { Review = review.GetProperty("review").GetString() });
        Assert.True(workspace.Current.Cards.ContainsKey("card_0001"));
        Assert.True(workspace.Current.Events.ContainsKey("event_0001"));
        var normalArt = await client.GetFromJsonAsync<JsonElement>("/api/v1/catalog/art");
        Assert.True(normalArt.TryGetProperty("cards/card_0001/default", out _));
        var (started, _) = await host.Services.GetRequiredService<RunStartService>().StartAsync("test", default);
        var restore = new EditBatch(result.GetProperty("revision").GetString()!, [], Restore:0);
        var revert = await Post("review", restore);
        await Post("apply", restore with {Review = revert.GetProperty("review").GetString()});
        Assert.False(workspace.Current.Cards.ContainsKey("card_0001"));
        Assert.False(workspace.Current.Events.ContainsKey("event_0001"));
        workspace.SelectRun(started);
        Assert.True(workspace.Current.Events.ContainsKey("event_0001"));
        workspace.SelectRun(null);
        Assert.False(workspace.Current.Events.ContainsKey("event_0001"));
    }

    [Fact]
    public async Task TrialUsesNewCardAndLeavesNoSave()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var request = new TrialRequest([Card("card_0001") with { Art=null }], new(), [], "card_0001");
        var initial = await client.PostAsJsonAsync("/api/v1/admin/trial", request);
        Assert.True(initial.IsSuccessStatusCode, await initial.Content.ReadAsStringAsync());
        var hand = (await initial.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("battle").GetProperty("state").GetProperty("hand");
        Assert.Equal("card_0001", hand[0].GetProperty("cardDefinitionId").GetString());
        var used = await client.PostAsJsonAsync("/api/v1/admin/trial", request with { Steps = [new("play-card")] });
        Assert.True(used.IsSuccessStatusCode, await used.Content.ReadAsStringAsync());
        var battle = (await used.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("battle");
        Assert.NotEmpty(battle.GetProperty("steps").EnumerateArray());
        Assert.Equal(HttpStatusCode.NoContent, (await client.GetAsync("/api/v1/runs/current")).StatusCode);
    }

    private static async Task<JsonElement> Trial(HttpClient client, TrialRequest request)
    {
        var response = await client.PostAsJsonAsync("/api/v1/admin/trial", request);
        var json = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, json[..Math.Min(600,json.Length)]);
        return JsonDocument.Parse(json).RootElement;
    }
    private static JsonElement Run(JsonElement response) => response.GetProperty("snapshot").GetProperty("run");

    [Fact]
    public async Task WorkshopRollsOnceForEveryoneAndReplaysTheDisplayedPrice()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var request = new TrialRequest([], new(Party:2, Potions:["fire_potion"]), [], Event:"alchemist_workshop");
        static JsonElement Offer(JsonElement run) => run.GetProperty("activeEvent").GetProperty("choices")[0];
        var prices = new HashSet<int>();
        foreach (var seed in new[] { 1, 2, 3 })
        {
            var trial = request with { Setup = request.Setup with { Seed = seed } };
            var initial = Run(await Trial(client, trial));
            var offer = Offer(initial);
            int price = int.Parse(offer.GetProperty("conditionSummary").GetString()!.Split("ゴールド")[0]);
            prices.Add(price);
            Assert.InRange(price, 280, 420);
            Assert.Equal(0, price % 10);
            Assert.Contains($"{price} ゴールド", offer.GetProperty("label").GetString());
            foreach (var member in initial.GetProperty("partyMembers").EnumerateArray())
                Assert.Equal(offer.GetRawText(), Offer(member).GetRawText());
            Assert.Equal(offer.GetRawText(), Offer(Run(await Trial(client, trial))).GetRawText());
            var poor = trial with { Setup = trial.Setup with { Gold = price - 10 } };
            Assert.False(Offer(Run(await Trial(client, poor))).GetProperty("conditionMet").GetBoolean());
            var paid = Run(await Trial(client, trial with { Steps = [new("choose")] }));
            Assert.Equal(1000 - price, paid.GetProperty("gold").GetInt32());
            Assert.Equal(1000, paid.GetProperty("partyMembers")[1].GetProperty("gold").GetInt32());
            var items = paid.GetProperty("backpack").GetProperty("items");
            Assert.Equal(2, items.GetArrayLength());
            Assert.All(items.EnumerateArray(), i => Assert.Equal(JsonValueKind.Object, i.GetProperty("position").ValueKind));
        }
        Assert.True(prices.Count > 1);
        Assert.Equal(HttpStatusCode.NoContent, (await client.GetAsync("/api/v1/runs/current")).StatusCode);
    }

    [Theory]
    [InlineData("minGold")]
    [InlineData("payGold")]
    [InlineData("gainGold")]
    public async Task EventEditsUseTenGoldUnits(string type)
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var item = Event() with { Art = null };
        var choice = item.Document["choices"]![0]!;
        choice["effects"] = new JsonArray();
        var entry = new JsonObject { ["type"] = type, ["amount"] = 15 };
        if (type == "minGold") choice["condition"] = entry;
        else choice["effects"]!.AsArray().Add(entry);
        var response = await client.PostAsJsonAsync("/api/v1/admin/trial", new TrialRequest([item], new(), [], Event:item.Id));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("10G", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task EventGivesNewCardCarriedIntoNextFight()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var request = new TrialRequest([Card("card_0001"), Event(), Art()], new(), [], Event:"event_0001");
        int before = Run(await Trial(client,request)).GetProperty("deck").GetArrayLength();
        var battle = await Trial(client, request with { Steps = [new("choose"), new("battle")] });
        Assert.Equal(before + 1, Run(battle).GetProperty("deck").GetArrayLength());
        Assert.Equal("card_0001", battle.GetProperty("battle").GetProperty("state").GetProperty("hand")[0].GetProperty("cardDefinitionId").GetString());
        var result = await Trial(client,request with { Steps = [new("choose"),new("battle"),new("play-card")] });
        Assert.NotEmpty(result.GetProperty("battle").GetProperty("steps").EnumerateArray());
        Assert.Equal(HttpStatusCode.NoContent, (await client.GetAsync("/api/v1/runs/current")).StatusCode);
    }

    [Fact]
    public async Task PaymentPendingChoiceAndForcedOutcomes()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var doc = Event() with { Art=null };
        doc.Document["choices"] = JsonNode.Parse("""
        [{"label":"支払う","condition":{"type":"minGold","amount":50},"effects":[
        {"type":"payGold","amount":50},{"type":"duplicateCard","mode":"choose","count":1},
        {"type":"modifyStat","stat":"attack","amount":2},{"type":"nextBattle","battles":2,"energy":1},
        {"type":"chance","outcomes":[{"weight":1,"effects":[{"type":"gainGold","amount":30}]},
        {"weight":2,"effects":[{"type":"gainGold","amount":70}]}]}],"resultMessage":"払った。"}]
        """);
        var request = new TrialRequest([doc], new(Gold:50), [new("choose")], Event:doc.Id);
        var pending = Run(await Trial(client,request));
        Assert.Equal(0, pending.GetProperty("gold").GetInt32());
        Assert.Equal(JsonValueKind.Object, pending.GetProperty("activeEvent").GetProperty("pendingCardSelection").ValueKind);
        var endpoint = "/api/v1/admin/trial";
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(endpoint, request with { Setup=new(Gold:49) })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(endpoint, request with { Steps=[new("choose"),new("battle")] })).StatusCode);
        foreach (var branch in new[] {0,1})
        {
            var resolved = await Trial(client,request with { Branch=branch, Steps=[new("choose"),new("select-cards",DeckIndices:[0])] });
            Assert.Equal(branch==0?30:70, Run(resolved).GetProperty("gold").GetInt32());
            Assert.Equal(1, resolved.GetProperty("pendingBattleEffects").GetArrayLength());
            Assert.Equal(2, resolved.GetProperty("statBonuses").GetProperty("attack").GetInt32());
        }
    }

    [Fact]
    public async Task PartyVotesBeforeStartingBattle()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var request = new TrialRequest([], new(Party:2), [new("choose")], Event:"bandit_ambush");
        var first = await Trial(client,request);
        Assert.False(first.TryGetProperty("battle", out var before) && before.ValueKind==JsonValueKind.Object);
        var result = await Trial(client,request with { Steps = [new("choose"),new("choose",Member:1)] });
        Assert.Equal(JsonValueKind.Object,result.GetProperty("battle").ValueKind);
    }

    [Fact]
    public async Task RoundTripAllOriginalDefinitions()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var originals = (await client.GetFromJsonAsync<JsonElement>("/api/v1/admin/work"))
            .GetProperty("work").GetProperty("originals").Deserialize<WorkItem[]>(JsonSerializerOptions.Web)!;
        var workspace = host.Services.GetRequiredService<AdminWorkspace>();
        var edited = originals.Where(i => i.Kind is "cards" or "events").ToArray();
        var result = workspace.Preview(edited);
        Assert.Equal(workspace.Current.Events.Count + workspace.Current.Cards.Count, edited.Length);
        foreach (var (id, card) in workspace.Current.Cards)
            Assert.Equal(card.Code, result.Catalog.Cards[id].Code);
        foreach (var (id, evt) in workspace.Current.Events)
            Assert.Equal(evt.Choices.Length, result.Catalog.Events[id].Choices.Length);
    }

    [Fact]
    public async Task EventCardRewardCanBeAcceptedAndPlayed()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var evt = Event() with {Art=null};
        evt.Document["choices"]![0]!["effects"] = JsonNode.Parse("""[{"type":"grantCardReward","pool":"universal"}]""");
        var request = new TrialRequest([evt], new(), [new("choose")], Event:evt.Id);
        var run = Run(await Trial(client,request));
        var id = run.GetProperty("activeReward").GetProperty("cardChoices")[0].GetString();
        var reward = await Trial(client,request with {Steps=[new("choose"),new("reward",RewardId:id),new("battle")]});
        Assert.Equal(id, reward.GetProperty("battle").GetProperty("state").GetProperty("hand")[0].GetProperty("cardDefinitionId").GetString());
    }

    [Fact]
    public async Task ImportRequiresMatchingNameUniqueKeysAndValidDefinition()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var item = Card("card_0001") with {Art=null};
        var input = new RoguelikeCardGame.Server.Controllers.ImportDefinition([], item, item.Id+".json", item.Document.ToJsonString());
        const string endpoint="/api/v1/admin/import";
        var response = await client.PostAsJsonAsync(endpoint,input);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        Assert.False((await response.Content.ReadFromJsonAsync<WorkItem>())!.Publish);
        foreach (var bad in new[] {
            input with { Text="{\"id\":\"card_0001\"," + input.Text[1..] },
            input with { Text="[]" }, input with { Text="{bad" },
            input with { FileName="../card_0001.json" }, input with { Text=input.Text.Replace("card_0001","card_0002") }
        }) Assert.Equal(HttpStatusCode.BadRequest,(await client.PostAsJsonAsync(endpoint,bad)).StatusCode);
    }
}
