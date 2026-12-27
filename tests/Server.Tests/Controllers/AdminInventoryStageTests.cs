using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Tests.Controllers;

// 所持品を実画面（幕開けの 3 択・商人・工房・休憩所）で試す入口の確認（段階5の受け渡し分。分類を指定して試す入口は AdminInventoryTests）。
public class AdminInventoryStageTests
{
    private static WorkItem Relic() => new("relics","trial_ring",JsonNode.Parse("""
        {"id":"trial_ring","name":"試作指輪","activeVersion":"v1","versions":[
          {"version":"v1","label":"試作","spec":{"rarity":1,"description":"試作品","implemented":true,"usesPerTurn":1,
           "effects":[{"action":"gainGold","scope":"self","amount":120,"trigger":"OnPickup"},
            {"action":"shopPriceMultiplier","scope":"self","amount":-20,"trigger":"Passive"},
            {"action":"block","scope":"self","amount":17,"trigger":"OnBattleStart","condition":{"type":"selfHpAtMost","value":50}},
            {"action":"block","scope":"self","amount":7,"trigger":"OnPlayCard"}]}}]}
        """)!.AsObject());

    private static WorkItem Potion() => new("potions","trial_elixir",JsonNode.Parse("""
        {"id":"trial_elixir","name":"試作薬","rarity":1,"isPotion":true,"shape":"##/#.","usesPerTurn":1,
         "effects":[{"action":"heal","scope":"single","side":"ally","amount":9},
          {"action":"block","scope":"single","side":"ally","amount":11,"battleOnly":true}]}
        """)!.AsObject());

    private static WorkItem Pool() => new("actStartRelicPools","act1",JsonNode.Parse("""
        {"act":1,"relicIds":["trial_ring","act1_start_08","act1_start_09"]}
        """)!.AsObject(),false);

    private static async Task<JsonElement> Post(HttpClient client, string route, object body)
    {
        var response=await client.PostAsJsonAsync("/api/v1/admin/"+route,body);
        var json=await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode,json[..Math.Min(350,json.Length)]);
        return JsonDocument.Parse(json).RootElement;
    }

    private static JsonElement Run(JsonElement root) => root.GetProperty("snapshot").GetProperty("run");
    private static JsonElement Battle(JsonElement root) => root.GetProperty("battle").GetProperty("state");
    private static JsonElement Bag(JsonElement s) => s.GetProperty("backpack").GetProperty("items");
    private static int Block(JsonElement root) => Battle(root).GetProperty("allies")[0].GetProperty("blockDisplay").GetInt32();

    [Fact]
    public async Task StartChoicesPickupPassiveConditionAndTurnLimitAreIsolated()
    {
        using var host=new AdminHost();
        using var client=await host.Login();
        var ring=Relic();
        var trial=new TrialRequest([Pool(),ring],new(Hp:25,Hand:["universal_basic_attack","universal_basic_attack"]),[],StartAct:1);
        var preview=await Post(client,"preview",new EditBatch("",trial.Items));
        Assert.DoesNotContain(preview.GetProperty("ordinaryRelics").EnumerateArray(), x=>x.GetString()==ring.Id);
        Assert.Contains(preview.GetProperty("catalogs").GetProperty("relics").EnumerateArray(),r=>
            r.GetProperty("id").GetString()==ring.Id&&r.GetProperty("effectText").GetString()!.Contains("1ターン"));
        var initial=Run(await Post(client,"trial",trial));
        var choices=initial.GetProperty("activeActStartRelicChoice").GetProperty("relicIds");
        Assert.Equal(3,choices.GetArrayLength());
        Assert.Contains(choices.EnumerateArray(),c=>c.GetString()==ring.Id);
        var take=new TrialStep("act-choice",RelicId:ring.Id);
        var got=await Post(client,"trial",trial with { Steps=[take] });
        Assert.Equal(1120,Run(got).GetProperty("gold").GetInt32());
        Assert.Equal(800,got.GetProperty("shopPrices")[0].GetInt32());
        var start=await Post(client,"trial",trial with { Steps=[take,new("battle")] });
        Assert.Equal(17,Block(start));
        var play=await Post(client,"trial",trial with { Steps=[take,new("battle"),new("play-card"),new("play-card")] });
        Assert.Equal(24,Block(play));
        Assert.Contains(play.GetProperty("inventoryLog").EnumerateArray(),x=>x.GetProperty("definitionId").GetString()==ring.Id);
        var full=await Post(client,"trial",new TrialRequest([ring],new(),[new("battle")],Relic:ring.Id));
        Assert.Equal(0,Block(full));
        Assert.Equal(HttpStatusCode.NoContent,(await client.GetAsync("/api/v1/runs/current")).StatusCode);
        Assert.DoesNotContain(ring.Id,await client.GetStringAsync("/api/v1/catalog/relics"));
    }

    [Fact]
    public async Task ShapeMovesAndUpgradedEffectsRunOnTheSelectedOwner()
    {
        using var host=new AdminHost();
        using var client=await host.Login();
        var potion=Potion();
        var request=new TrialRequest([potion],new(Hp:10,Potions:["ward_token"]),[],Potion:potion.Id,Upgraded:true);
        var preview=await Post(client,"preview",new EditBatch("",request.Items));
        var entry=preview.GetProperty("catalogs").GetProperty("potions").GetProperty("trial_elixir+");
        Assert.Equal("##/#.",entry.GetProperty("shape").GetString());
        Assert.Equal("Ally",entry.GetProperty("targetSide").GetString());
        var packed=Bag(Run(await Post(client,"trial",request)));
        Assert.Equal(1,packed[1].GetProperty("position").GetProperty("x").GetInt32());
        var outside=new TrialStep("backpack",ItemId:2,PackAction:"move");
        var moved=new TrialStep("backpack",ItemId:2,PackAction:"move",Position:new PackPosition(0,1));
        var use=new TrialStep("backpack",ItemId:2,PackAction:"use");
        var invalid=request with { Steps=[moved with {Position=new(0,0)}] };
        Assert.Equal(HttpStatusCode.BadRequest,(await client.PostAsJsonAsync("/api/v1/admin/trial",invalid)).StatusCode);
        var used=Run(await Post(client,"trial",request with {Steps=[outside,moved,use]}));
        Assert.Equal(28,used.GetProperty("currentHp").GetInt32());
        Assert.Single(Bag(used).EnumerateArray());
        var drink=new TrialStep("use-potion",ItemId:2,PotionId:"trial_elixir+",TargetAllyIndex:0);
        var fought=await Post(client,"trial",request with {Steps=[new("battle"),outside,moved,drink]});
        Assert.Equal(22,Block(fought));
        Assert.Equal(28,Battle(fought).GetProperty("allies")[0].GetProperty("currentHp").GetInt32());
        Assert.Single(Bag(Battle(fought)).EnumerateArray());
        Assert.DoesNotContain(potion.Id,await client.GetStringAsync("/api/v1/catalog/potions"));
        Assert.Equal(HttpStatusCode.NoContent,(await client.GetAsync("/api/v1/runs/current")).StatusCode);
    }

    [Fact]
    public async Task WorkshopUpgradeAndFullPackPurchaseDoNotRefundOnDiscard()
    {
        using var host=new AdminHost();
        using var client=await host.Login();
        var potion=Potion();
        potion.Document["upgradedEffects"]=JsonNode.Parse("""[{"action":"heal","scope":"single","side":"ally","amount":31}]""");
        var trial=new TrialRequest([potion],new(Hp:5),[],Potion:potion.Id);
        var upgrade=await Post(client,"trial",trial with {Steps=[new("workshop"),new("choose",ChoiceIndex:2)]});
        Assert.Equal("trial_elixir+",Bag(Run(upgrade))[0].GetProperty("definitionId").GetString());
        var use=await Post(client,"trial",trial with {Steps=[new("workshop"),new("choose",ChoiceIndex:2),
            new("backpack",ItemId:1,PackAction:"use")]});
        Assert.Equal(36,Run(use).GetProperty("currentHp").GetInt32());
        var shop=trial with {Setup=new(Potions:["health_potion","fire_potion","block_potion"]),
            Steps=[new("backpack",PackAction:"close",Confirmed:[4]),new("shop")]};
        var stock=Run(await Post(client,"trial",shop)).GetProperty("activeMerchant").GetProperty("potions");
        var price=stock.EnumerateArray().Single(p=>p.GetProperty("id").GetString()==potion.Id).GetProperty("price").GetInt32();
        var buy=new TrialStep("buy",Kind:"potion",Id:potion.Id);
        Assert.Equal(HttpStatusCode.BadRequest,(await client.PostAsJsonAsync("/api/v1/admin/trial",
            shop with {Steps=[..shop.Steps,buy]})).StatusCode);
        var discarded=Run(await Post(client,"trial",shop with {Steps=[..shop.Steps,buy with {ConfirmFull=true},
            new("backpack",PackAction:"close",Confirmed:[5])]}));
        Assert.Equal(1000-price,discarded.GetProperty("gold").GetInt32());
        Assert.True(discarded.GetProperty("activeMerchant").GetProperty("potions").EnumerateArray()
            .Single(p=>p.GetProperty("id").GetString()==potion.Id).GetProperty("sold").GetBoolean());
    }

    [Fact]
    public async Task BlankOneCellItemTargetsEnemyAndFreesSpaceBeforeResolving()
    {
        using var host=new AdminHost();
        using var client=await host.Login();
        var item=new WorkItem("potions","needle",JsonNode.Parse("""
            {"id":"needle","name":"試作の針","rarity":1,"shape":"#","isPotion":false,
             "effects":[{"action":"attack","scope":"single","side":"enemy","amount":0,
               "amountSource":"backpackFreeCells","battleOnly":true}]}
            """)!.AsObject());
        var preview=await Post(client,"preview",new EditBatch("",[item]));
        var entry=preview.GetProperty("catalogs").GetProperty("potions").GetProperty(item.Id);
        Assert.False(entry.GetProperty("isPotion").GetBoolean());
        Assert.Equal("Enemy",entry.GetProperty("targetSide").GetString());
        var use=new TrialStep("use-potion",ItemId:2,PotionId:item.Id,TargetEnemyIndex:0);
        var request=new TrialRequest([item],new(PackWidth:4,PackedCards:["universal_basic_attack"]),
            [new("battle"),use],Potion:item.Id);
        var result=await Post(client,"trial",request);
        Assert.Contains(result.GetProperty("inventoryLog").EnumerateArray(),e=>
            e.GetProperty("kind").GetString()=="GainAttack" && e.GetProperty("amount").GetInt32()==6);
        Assert.Single(Bag(Battle(result)).EnumerateArray());
        foreach (var invalid in new[] {use with {PotionId="fire_potion"},use with {TargetEnemyIndex=99}})
            Assert.Equal(HttpStatusCode.BadRequest,(await client.PostAsJsonAsync("/api/v1/admin/trial",
                request with {Steps=[new("battle"),invalid]})).StatusCode);
    }

    [Fact]
    public async Task ImportedPoolBelongsToOneActAndNormalModeIgnoresTrialOnlyItems()
    {
        using var host=new AdminHost();
        using var client=await host.Login();
        var pool=Pool() with {Publish=true};
        var ring=Relic();
        var imported=await Post(client,"import",new { items=new[]{ring},target=pool,fileName="act1.json",
            text=pool.Document.ToJsonString() });
        Assert.False(imported.GetProperty("publish").GetBoolean());
        Assert.Equal(HttpStatusCode.BadRequest,(await client.PostAsJsonAsync("/api/v1/admin/import",
            new {items=new[]{ring},target=pool,fileName="act1.json",text="""{"act":2,"relicIds":[]}"""})).StatusCode);
        var request=new TrialRequest([ring],new(),[],Relic:ring.Id,Normal:true);
        Assert.Equal(HttpStatusCode.BadRequest,(await client.PostAsJsonAsync("/api/v1/admin/trial",request)).StatusCode);
        var act3=Run(await Post(client,"trial",new TrialRequest([],new(),[],StartAct:3)));
        Assert.Equal(3,act3.GetProperty("currentAct").GetInt32());
        Assert.Equal(3,act3.GetProperty("activeActStartRelicChoice").GetProperty("relicIds").GetArrayLength());
    }

    [Fact]
    public async Task WholeCatalogAndPublicationUseOnlySelectedReferencesAndArt()
    {
        using var host=new AdminHost();
        using var client=await host.Login();
        var ws=host.Services.GetRequiredService<AdminWorkspace>();
        var work=(await client.GetFromJsonAsync<JsonElement>("/api/v1/admin/work")).GetProperty("work");
        var items=work.GetProperty("originals").Deserialize<WorkItem[]>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!
            .Where(x=>AuthoringCandidate.IsInventoryDocument(x.Kind)).ToArray();
        Assert.Equal(65+26+3,items.Length);
        ws.Preview(items.Select(i=>i with {Publish=true}).ToArray(),true);
        var art=AdminWorkspaceTests.Art();
        var ring=Relic() with {Art=art.Id,Publish=true};
        var item=Potion() with {Art=art.Id,Publish=true};
        var pool=Pool() with {Publish=true};
        Assert.Throws<InvalidDataException>(()=>ws.Preview([ring],true));
        Assert.Throws<DataCatalogException>(()=>ws.Preview([pool,ring with {Publish=false}],true));
        var batch=new EditBatch(work.GetProperty("revision").GetString()!,[pool,ring,item,art],"所持品の試験");
        var reviewed=await Post(client,"review",batch);
        var applied=await Post(client,"apply",batch with {Review=reviewed.GetProperty("review").GetString()});
        Assert.Contains(ring.Id,ws.Current.ActStartRelicPools![1]);
        Assert.Contains("potions/trial_elixir",ws.Art.Keys);
        Assert.Contains(item.Id,await client.GetStringAsync("/api/v1/catalog/potions"));
        var restore=new EditBatch(applied.GetProperty("revision").GetString()!,[],Restore:0);
        var undo=await Post(client,"review",restore);
        await Post(client,"apply",restore with {Review=undo.GetProperty("review").GetString()});
        Assert.False(ws.Current.Relics.ContainsKey(ring.Id));
        Assert.False(ws.Current.Potions.ContainsKey(item.Id));
    }
}
