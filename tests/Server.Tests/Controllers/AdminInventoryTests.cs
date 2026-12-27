using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public class AdminInventoryTests
{
    private static WorkItem Item(string kind, string id, string fields)
    {
        var doc = JsonNode.Parse(fields)!.AsObject();
        doc["id"] = id;
        doc["name"] = id;
        return new(kind, id, doc);
    }

    private static async Task<JsonElement> Post(HttpClient client, object input, string path="trial")
    {
        var response = await client.PostAsJsonAsync("/api/v1/admin/"+path, input);
        var body = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, body[..Math.Min(500,body.Length)]);
        return JsonDocument.Parse(body).RootElement;
    }

    private static JsonElement State(JsonElement response) => response.GetProperty("battle").GetProperty("state");
    private static JsonElement Run(JsonElement response) => response.GetProperty("snapshot").GetProperty("run");

    [Fact]
    public async Task BrewItemExampleImportsAsDraftAndPlaysBothFormsWithoutChangingNormalPools()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        const string id = "tactician_trial_regeneration";
        var env = host.Services.GetRequiredService<Microsoft.AspNetCore.Hosting.IWebHostEnvironment>();
        var file = Path.Combine(env.ContentRootPath, "../../docs/examples", id + ".json");
        var target = new WorkItem("cards", id, new JsonObject(), Publish: true);
        var imported = await Post(client, new { items = Array.Empty<WorkItem>(), target,
            fileName = id + ".json", text = File.ReadAllText(file) }, "import");
        var item = imported.Deserialize<WorkItem>(JsonSerializerOptions.Web)!;
        Assert.False(item.Publish);
        var workspace = host.Services.GetRequiredService<AdminWorkspace>();
        Assert.False(workspace.Current.Cards.ContainsKey(id));
        Assert.False(workspace.Preview([item], normal: true).Catalog.Cards.ContainsKey(id));
        var preview = await Post(client, new EditBatch("", [item]), "preview");
        Assert.True(JsonElement.DeepEquals(preview.GetProperty("before"), preview.GetProperty("after")));
        var card = preview.GetProperty("cards").GetProperty(id);
        Assert.Equal(1, card.GetProperty("cost").GetInt32());
        Assert.Equal("Skill", card.GetProperty("cardType").GetString());
        Assert.Equal("Tactician", card.GetProperty("poolClass").GetString());
        Assert.Empty(card.GetProperty("poolKinds").EnumerateArray());
        Assert.Equal("「再生ポーション」を1つ調合する。", card.GetProperty("description").GetString());
        Assert.Equal("「再生ポーション」を2つ調合する。", card.GetProperty("upgradedDescription").GetString());
        var trial = new TrialRequest([item], new(Hero: Alchemy.Character, Potions: [Alchemy.Spark]),
            [new("play-card")], Card: id);
        var bag = State(await Post(client, trial)).GetProperty("backpack");
        Assert.Equal(2, bag.GetProperty("items").GetArrayLength());
        var recipes = bag.GetProperty("recipes");
        Assert.Equal(Alchemy.Star, recipes.GetProperty("1").GetProperty("2").GetProperty("resultId").GetString());
        Assert.Equal(Alchemy.Star, recipes.GetProperty("2").GetProperty("1").GetProperty("resultId").GetString());
        var mixed = State(await Post(client, trial with { Steps = [..trial.Steps,
            new("backpack", PackAction: "mix", ItemId: 2, SecondItemId: 1)] }));
        var product = Assert.Single(mixed.GetProperty("backpack").GetProperty("items").EnumerateArray());
        Assert.True(product.GetProperty("brewed").GetBoolean());
        Assert.Equal(Alchemy.Star, product.GetProperty("definitionId").GetString());
        var upgraded = State(await Post(client, trial with { Upgraded = true, Setup = new(Hero: "tactician_yuno") }));
        var items = upgraded.GetProperty("backpack").GetProperty("items").EnumerateArray().ToArray();
        Assert.Equal(2, items.Length);
        Assert.All(items, i =>
        {
            Assert.Equal("regeneration_potion", i.GetProperty("definitionId").GetString());
            Assert.True(i.GetProperty("brewed").GetBoolean());
        });
        Assert.False(workspace.Current.Cards.ContainsKey(id));
    }

    [Fact]
    public async Task BrewItemUsesTheCandidatePotionNameInPreviewAndInTheTrialHand()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var potion = Item("potions", "trial_tonic", """
            {"rarity":1,"shape":"#","isPotion":true,
             "effects":[{"action":"heal","scope":"single","side":"ally","amount":1}]}
            """);
        potion.Document["name"] = "試遊の薬";
        var card = Item("cards", "trial_brew", """
            {"activeVersion":"v1","poolClass":"Tactician","poolKinds":[],
             "versions":[{"version":"v1","spec":{"rarity":1,"cardType":"Skill","cost":1,
             "effects":[{"action":"brewItem","scope":"self","amount":1,"cardRefId":"trial_tonic"}]}}]}
            """);
        const string translated = "「試遊の薬」を1つ調合する。";
        var preview = await Post(client, new EditBatch("", [card, potion]), "preview");
        Assert.Equal(translated, preview.GetProperty("cards").GetProperty(card.Id).GetProperty("description").GetString());
        var trial = new TrialRequest([card, potion], new(), [], Card: card.Id);
        var hand = State(await Post(client, trial)).GetProperty("hand");
        Assert.Equal(translated, hand[0].GetProperty("adjustedDescription").GetString());
        var result = State(await Post(client, trial with { Steps = [new("play-card")] }));
        var made = Assert.Single(result.GetProperty("backpack").GetProperty("items").EnumerateArray());
        Assert.Equal("#", made.GetProperty("shape").GetString());
        Assert.True(made.GetProperty("brewed").GetBoolean());
        var invalid = await client.PostAsJsonAsync("/api/v1/admin/preview", new EditBatch("", [card]));
        Assert.Equal(System.Net.HttpStatusCode.BadRequest, invalid.StatusCode);
    }

    [Fact]
    public async Task SourceChangeAllowsReentryAndRejectsOnlyStaleSave()
    {
        using var host = new AdminHost("E2E");
        using var client = await host.Login();
        var env = host.Services.GetRequiredService<Microsoft.AspNetCore.Hosting.IWebHostEnvironment>();
        env.ContentRootPath = Path.Combine(host.DataRoot, "Server");
        var folder = Directory.CreateDirectory(Path.Combine(host.DataRoot, "Core", "Data"));
        var path = Path.Combine(folder.FullName, "sample.json");
        File.WriteAllText(path, "{}");
        async Task<JsonElement> Work() =>
            (await client.GetFromJsonAsync<JsonElement>("/api/v1/admin/work")).GetProperty("work");
        var initial = await Work();
        var batch = new EditBatch(initial.GetProperty("revision").GetString()!, []);
        Assert.False(initial.GetProperty("sourceChanged").GetBoolean());
        File.WriteAllText(path, "{\"new\":true}");
        var fresh = await Work();
        Assert.True(fresh.GetProperty("sourceChanged").GetBoolean());
        Assert.Equal(System.Net.HttpStatusCode.Conflict, (await client.PostAsJsonAsync("/api/v1/admin/draft", batch)).StatusCode);
        await Post(client, batch with { Revision = fresh.GetProperty("revision").GetString()! }, "draft");
    }

    [Fact]
    public async Task PotionOutsideBattlePurchaseUndoUpgradeAndRelicPickup()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var potion = Item("potions","herb","""
            {"rarity":1,"shape":"##/#.","effects":[{"action":"heal","scope":"single","side":"ally","amount":4}]}
            """);
        var relic = Item("relics","pocket","""
            {"activeVersion":"v1","versions":[{"version":"v1","spec":{"rarity":1,"implemented":true,
            "effects":[{"action":"expandBackpackRight","scope":"self","amount":1,"trigger":"OnPickup"}]}}]}
            """);
        var board = Item("backpacks","square","""
            {"width":4,"height":4,"alchemist":"tactician_arle","drawName":"ポーション"}
            """);
        var request = new TrialRequest([potion, relic, board],new(Hp:25,Relics:["pocket"]),[],
            InventoryKind:"potions", InventoryId:"herb", Shopping:true);
        var start = await Post(client,request);
        var price = start.GetProperty("price").GetInt32();
        Assert.Equal(5, Run(start).GetProperty("backpack").GetProperty("width").GetInt32());
        var cancelled = Run(await Post(client,request with { Steps=[new("cancel")] }));
        Assert.Equal(1000, cancelled.GetProperty("gold").GetInt32());
        Assert.Empty(cancelled.GetProperty("backpack").GetProperty("items").EnumerateArray());
        var bought = Run(await Post(client, request with { Steps=[new("buy"),new("upgrade")] }));
        Assert.Equal(1000-price, bought.GetProperty("gold").GetInt32());
        Assert.Equal("herb+",bought.GetProperty("backpack").GetProperty("items")[0].GetProperty("definitionId").GetString());
        var healed = Run(await Post(client, request with { Steps=[new("buy"),new("upgrade"),new("backpack",PackAction:"use",ItemId:1)] }));
        Assert.Equal(33,healed.GetProperty("currentHp").GetInt32());
        Assert.False(host.Services.GetRequiredService<AdminWorkspace>().Current.Potions.ContainsKey("herb"));
    }

    [Fact]
    public async Task RecipeCreatesBrewedItemAndStoredRewardEntersHand()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var medicine = Item("medicines","elixir","""
            {"shape":"#/#","rarity":5,"reagentWeight":1,"randomChance":100,
            "effects":[{"action":"block","amount":6,"scope":"single","side":"ally","battleOnly":true}]}
            """);
        var recipe = Item("recipes","fuse","""
            {"first":"elixir","second":"arle_frost","method":"mix","result":"elixir","priority":5}
            """);
        var request = new TrialRequest([medicine,recipe],new(),[new("backpack",ItemId:1,SecondItemId:2,PackAction:"mix")],
            InventoryKind:"recipes", InventoryId:"fuse");
        var bag = State(await Post(client,request)).GetProperty("backpack");
        var made = Assert.Single(bag.GetProperty("items").EnumerateArray());
        Assert.Equal("elixir",made.GetProperty("definitionId").GetString());
        Assert.True(made.GetProperty("brewed").GetBoolean());
        var used = State(await Post(client,request with {Steps=[..request.Steps,new("use-potion",ItemId:1,TargetAllyIndex:0)]}));
        Assert.True(used.GetProperty("allies")[0].GetProperty("blockDisplay").GetInt32() >= 6);
        var reward = new TrialRequest([],new(),[
            new("store"), new("backpack",ItemId:1,PackAction:"move",Position:new(0,0)),
            new("backpack",PackAction:"close",RewardCardId:1),new("battle"),
            new("backpack",ItemId:1,PackAction:"addToHand")],Card:"universal_basic_attack",StoreCard:true);
        var deck = Run(await Post(client,reward with { Steps=[new("reward",RewardId:reward.Card)] }));
        var pending = Run(await Post(client,reward with { Steps=[] }));
        Assert.Equal(pending.GetProperty("deck").GetArrayLength()+1, deck.GetProperty("deck").GetArrayLength());
        var hand = State(await Post(client,reward)).GetProperty("hand");
        Assert.Contains(hand.EnumerateArray(),c=>c.TryGetProperty("consumable",out var b)&&b.GetBoolean());
    }

    [Fact]
    public async Task SylvieActualTrialResolvesTwoTacticalsUltimateAndExactGuard()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var foe = Item("enemies","trainer","""
            {"imageId":"jaw_worm","hp":70,"act":1,"tier":"Weak","attack":9,"defense":2,
             "aiProfileId":"low_cost_combo","drawPerTurn":1,"energyPerTurn":1,"deck":[{"cardId":"enemy_common_attack","count":2}]}
            """);
        var relic = Item("relics","gauge","""
            {"activeVersion":"v1","versions":[{"version":"v1","spec":{"rarity":1,"implemented":true,
            "effects":[{"action":"gainComboGauge","scope":"self","amount":9,"trigger":"OnBattleStart"}]}}]}
            """);
        var trial = new TrialRequest([foe,relic],new(Hero:"guardian_sylvie",Relics:["gauge"]),[],Enemy:"trainer");
        var results = new List<JsonElement> { await Post(client,trial) };
        foreach (var step in new[]{"use-tactical-skill","use-tactical-skill","use-ultimate-skill","end-turn"})
        {
            trial = trial with { Steps=[..trial.Steps,new(step)] };
            results.Add(await Post(client,trial));
        }
        Assert.Equal(2,State(results[2]).GetProperty("allies")[0].GetProperty("blockDisplay").GetInt32());
        Assert.Equal(10,State(results[3]).GetProperty("allies")[0].GetProperty("blockReserve").GetInt32());
        var events = results[4].GetProperty("battle").GetProperty("steps").EnumerateArray().Select(s=>s.GetProperty("event")).ToList();
        Assert.Contains(events,e=>e.TryGetProperty("blockImpact",out var hit)&&hit.ValueKind==JsonValueKind.Object
            &&hit.GetProperty("kind").GetString()=="JustGuard"&&hit.GetProperty("consumed").GetInt32()==0);
        Assert.Equal(1,State(results[4]).GetProperty("comboGauge").GetInt32());
        Assert.Contains(results[4].GetProperty("timeline").EnumerateArray(),e=>e.GetProperty("label").GetString()=="返しの構え");
    }

    [Fact]
    public async Task RoundTripAllBuiltinRecipesAndMedicines()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var workspace = host.Services.GetRequiredService<AdminWorkspace>();
        var original = workspace.Current;
        var items = AuthoringCandidate.InventoryOriginals().Select(x=>new WorkItem(x.Kind,x.Id,x.Document,false)).ToArray();
        var edited = workspace.Preview(items).Catalog;
        Assert.Equal(110,edited.Recipes!.Count);
        foreach (var r in edited.Recipes)
        {
            var second = r.Second=="*" ? "health_potion" : r.Second;
            var bag = original.InitialBackpack.Receive(original.Medicines[r.First],Receipt.Stored).Move(1,new(0,0));
            Assert.True(original.TryGetPotion(second,out var other));
            bag = bag.Receive(other,Receipt.Stored).Move(2,new(1,0));
            var before = Alchemy.Preview(bag.Get(1),bag.Get(2),original)!;
            var after = Alchemy.Preview(bag.Get(1),bag.Get(2),edited)!;
            Assert.Equal((before.ResultId,before.Copy,before.Draw),(after.ResultId,after.Copy,after.Draw));
        }
    }
}
