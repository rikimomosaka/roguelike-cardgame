using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public class AdminActorsTests
{
    private static WorkItem Item(string kind, string json)
    {
        var doc = JsonNode.Parse(json)!.AsObject();
        return new(kind, doc["id"]!.GetValue<string>(), doc);
    }

    private static WorkItem Hero() => Item("characters", """
        {"id":"hero_0001","name":"試作剣士","characterClass":"Striker","cardCodeNumber":4,
         "maxHp":75,"attack":8,"defense":4,"startingGold":1200,"potionSlotCount":3,"deck":["universal_basic_attack"],
         "openingActions":["universal_basic_defense"],
         "trait":{"id":"grant","name":"先払い","trigger":"OnBattleStart","effects":[{"action":"gainComboGauge","scope":"self","amount":2}],
           "passives":[{"action":"modifyCardCost","scope":"self","amount":-1,"condition":{"type":"comboAtMost","value":0}}],
           "clauses":[{"trigger":"OnPlayCard","usesPerTurn":1,"effects":[{"action":"block","scope":"self","amount":3}]}]},
         "skills":[{"id":"tactical","name":"構え","usesPerTurn":1,"comboGaugeCost":1,
           "effects":[{"action":"block","scope":"self","amount":2}],
           "phaseEffects":{"none":[{"action":"block","scope":"self","amount":4}]}},
           {"id":"ultimate","name":"突破","usesPerTurn":1,"effects":[{"action":"attack","scope":"all","side":"enemy","amount":200}]}]}
        """);

    private static WorkItem Foe() => Item("enemies", """
        {"id":"foe_0001","name":"試作獣","imageId":"foe_0001","hp":50,"act":1,"tier":"Weak","attack":9,"defense":2,
         "aiProfileId":"low_cost_combo","drawPerTurn":1,"energyPerTurn":1,"deck":[{"cardId":"enemy_common_attack","count":2}],
         "openingActions":["enemy_common_defend"]}
        """);

    private static WorkItem Pair() => Item("encounters", """
        {"id":"enc_0001","act":1,"firstActPool":"wa-forest-shrine","tier":"Weak","enemyIds":["foe_0001","foe_0001"]}
        """);

    private static WorkItem Unit() => Item("units", """
        {"id":"unit_0001","name":"試作精霊","imageId":"unit_0001","hp":1,"attack":4,"defense":2,
         "deck":[{"cardId":"wisp_spark","priority":1,"upgraded":true}],"openingActions":["wisp_spark"],
         "skills":[{"id":"tactical","name":"閃光","usesPerTurn":1,"effects":[{"action":"attack","scope":"all","side":"enemy","amount":5}]}],
         "ownedRelicIds":["scholar_lens"],"potions":["health_potion"],"aiProfileId":"low_cost_combo"}
        """);

    private static async Task<JsonElement> Post(HttpClient client, string route, object request)
    {
        var response = await client.PostAsJsonAsync("/api/v1/admin/"+route, request);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, text[..Math.Min(500,text.Length)]);
        return JsonDocument.Parse(text).RootElement;
    }

    private static JsonElement Battle(JsonElement trial) => trial.GetProperty("battle").GetProperty("state");

    [Fact]
    public async Task NewHeroTraitOpeningSkillTargetsAndMapRewardsUseRealBattle()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var trial = new TrialRequest([Hero(), Pair(), Foe()], new(), [], Character:"hero_0001", Encounter:"enc_0001");
        var preview = await Post(client,"preview",new EditBatch("",trial.Items));
        var hero = preview.GetProperty("catalogs").GetProperty("characters").GetProperty("hero_0001");
        Assert.Equal("先払い", hero.GetProperty("traitName").GetString());
        Assert.Contains("ブロック", hero.GetProperty("skills")[0].GetProperty("description").GetString());
        var initial = await Post(client,"trial",trial);
        var start = Battle(initial);
        Assert.Contains(initial.GetProperty("activations").EnumerateArray(),e=>
            e.GetProperty("note").GetString()=="grant" && e.GetProperty("scope").GetString()=="OnBattleStart");
        Assert.Equal(2,start.GetProperty("comboGauge").GetInt32());
        Assert.Equal("universal_basic_attack",start.GetProperty("hand")[0].GetProperty("cardDefinitionId").GetString());
        Assert.Equal(3,initial.GetProperty("openings").GetArrayLength());
        var foes = start.GetProperty("enemies");
        Assert.NotEqual(foes[0].GetProperty("instanceId").GetString(),foes[1].GetProperty("instanceId").GetString());
        Assert.All(foes.EnumerateArray(), foe=>Assert.Equal(2,foe.GetProperty("blockDisplay").GetInt32()));
        var used = Battle(await Post(client,"trial",trial with { Steps=[
            new("use-tactical-skill"),new("play-card"),new("set-target",Side:"Enemy",SlotIndex:1)] }));
        Assert.Equal(13,used.GetProperty("allies")[0].GetProperty("blockDisplay").GetInt32());
        Assert.Equal(1,used.GetProperty("targetEnemyIndex").GetInt32());
        Assert.Equal(3,used.GetProperty("energy").GetInt32());
        var hit = Battle(await Post(client,"trial",trial with { Steps=[
            new("play-card"),new("set-target",Side:"Enemy",SlotIndex:1),new("end-turn")] }));
        Assert.Equal(50,hit.GetProperty("enemies")[0].GetProperty("currentHp").GetInt32());
        Assert.True(hit.GetProperty("enemies")[1].GetProperty("currentHp").GetInt32()<50);

        var map = await Post(client,"trial",trial with {FromMap=true});
        Assert.True(map.GetProperty("mapTarget").GetInt32()>0);
        var win = await Post(client,"trial",trial with {FromMap=true, Steps=[
            new("battle"),new("use-ultimate-skill"),new("end-turn")]});
        Assert.Equal("Victory",Battle(win).GetProperty("outcome").GetString());
        Assert.Equal("enc_0001",win.GetProperty("actualEncounter").GetString());
        Assert.True(win.GetProperty("snapshot").GetProperty("run").GetProperty("activeReward").GetProperty("gold").GetInt32()>0);
        Assert.Equal(HttpStatusCode.NoContent, (await client.GetAsync("/api/v1/runs/current")).StatusCode);
    }

    [Fact]
    public async Task DraftRoundTripSummonActsOnArrivalThenDiesAndNeverLeaks()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var work = (await client.GetFromJsonAsync<JsonElement>("/api/v1/admin/work")).GetProperty("work");
        var batch = new EditBatch(work.GetProperty("revision").GetString()!,[Unit(),Foe()]);
        await Post(client,"draft",batch);
        var saved = (await client.GetFromJsonAsync<JsonElement>("/api/v1/admin/work")).GetProperty("work").GetProperty("draft");
        var items = saved.Deserialize<WorkItem[]>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        var preview = await Post(client,"preview",batch with {Items=items});
        var unit = preview.GetProperty("catalogs").GetProperty("units").GetProperty("unit_0001");
        Assert.Equal("wisp_spark",unit.GetProperty("openingActions")[0].GetString());
        var trial = new TrialRequest(items,new(),[new("play-card")],Enemy:"foe_0001",Unit:"unit_0001");
        var played = await Post(client,"trial",trial);
        Assert.Contains(played.GetProperty("openings").EnumerateArray(),o=>o.GetProperty("cardId").GetString()=="wisp_spark");
        var ally = Battle(played).GetProperty("allies")[1];
        var id = ally.GetProperty("instanceId").GetString();
        Assert.Contains(played.GetProperty("firstHands").EnumerateArray(),p=>p.GetProperty("actor").GetString()==id
            && p.GetProperty("cards")[0].GetString()=="wisp_spark");
        var actions = played.GetProperty("replay").GetProperty("entries").EnumerateArray()
            .Where(a=>a.GetProperty("actorInstanceId").GetString()==id).ToArray();
        Assert.Contains(actions,a=>a.TryGetProperty("ability",out var skill) && skill.ValueKind==JsonValueKind.Object);
        Assert.Contains(actions,a=>a.TryGetProperty("card",out var card) && card.ValueKind==JsonValueKind.Object);
        var ended = await Post(client,"trial",trial with { Steps=[new("play-card"),new("end-turn")] });
        Assert.Contains(ended.GetProperty("departed").EnumerateArray(),e=>e.GetProperty("definition").GetString()=="unit_0001");
        var after = Battle(ended);
        Assert.Single(after.GetProperty("allies").EnumerateArray());
        Assert.True(after.GetProperty("enemies")[0].GetProperty("currentHp").GetInt32()<50);
        Assert.False((await client.GetFromJsonAsync<JsonElement>("/api/v1/catalog/units")).TryGetProperty("unit_0001",out _));
        Assert.False((await client.GetFromJsonAsync<JsonElement>("/api/v1/catalog/enemies")).TryGetProperty("foe_0001",out _));
        Assert.Equal(HttpStatusCode.NoContent, (await client.GetAsync("/api/v1/runs/current")).StatusCode);
    }

    [Fact]
    public async Task SylviePreviewAndTrialUseTheSameGuardEffects()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var work = (await client.GetFromJsonAsync<JsonElement>("/api/v1/admin/work")).GetProperty("work");
        var hero = work.GetProperty("originals").Deserialize<WorkItem[]>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!
            .Single(item => item.Kind == "characters" && item.Id == "guardian_sylvie");
        var preview = await Post(client, "preview", new EditBatch("", [hero]));
        var entry = preview.GetProperty("catalogs").GetProperty("characters").GetProperty(hero.Id);
        Assert.Contains("ジャストガード", entry.GetProperty("traitEffects").GetString());
        Assert.Contains("自身に[S:mikiri][N:6]を付与。", entry.GetProperty("skills")[1].GetProperty("description").GetString());

        // 試遊用に開始ゲージだけを追加。奥義の後、試作獣の6アタックを見切でちょうど受ける。
        hero.Document["trait"]!["clauses"] = JsonNode.Parse("""
            [{"trigger":"OnBattleStart","effects":[{"action":"gainComboGauge","scope":"self","amount":6}]}]
            """);
        var foe = Foe();
        foe.Document["attack"] = 6;
        var trial = new TrialRequest([hero, foe], new(),
            [new("use-ultimate-skill")],
            Character: hero.Id, Enemy: "foe_0001");
        var start = Battle(await Post(client, "trial", trial));
        Assert.Equal(0, start.GetProperty("comboGauge").GetInt32());
        Assert.Equal(0, start.GetProperty("allies")[0].GetProperty("blockDisplay").GetInt32());
        Assert.Equal(6, start.GetProperty("allies")[0].GetProperty("statuses").GetProperty("mikiri").GetInt32());
        var result = await Post(client, "trial", trial with { Steps = [..trial.Steps, new("end-turn")] });
        var after = Battle(result);
        Assert.Equal(1, after.GetProperty("comboGauge").GetInt32());
        Assert.Equal(1, after.GetProperty("allies")[0].GetProperty("statuses").GetProperty("strength").GetInt32());
        var hit = result.GetProperty("battle").GetProperty("steps").EnumerateArray()
            .Select(s => s.GetProperty("event")).Single(e => e.GetProperty("kind").GetString() == "DealDamage");
        var impact = hit.GetProperty("blockImpact");
        Assert.Equal("JustGuard", impact.GetProperty("kind").GetString());
        Assert.Equal(6, impact.GetProperty("block").GetInt32());
        Assert.Equal(0, impact.GetProperty("consumed").GetInt32());
    }

    [Fact]
    public async Task ExistingActorsRoundTripAndTrialOnlyGuideCanUseAuto()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var work = (await client.GetFromJsonAsync<JsonElement>("/api/v1/admin/work")).GetProperty("work");
        var actors = work.GetProperty("originals").Deserialize<WorkItem[]>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!
            .Where(item=>AuthoringCandidate.IsActorDocument(item.Kind)).ToArray();
        var workspace = host.Services.GetRequiredService<AdminWorkspace>();
        var candidate = workspace.Preview(actors);
        Assert.Equal(actors.Length, candidate.Catalog.Characters.Count + candidate.Catalog.Enemies.Count +
            candidate.Catalog.Units!.Count + candidate.Catalog.Encounters.Count);
        var hero = Hero();
        hero.Document["hidden"]=true;
        var trial = new TrialRequest([hero,Foe()],new(Party:4),[new("auto-play")],Character:hero.Id,Enemy:Foe().Id);
        var result = await Post(client,"trial",trial);
        Assert.Equal(4,result.GetProperty("snapshot").GetProperty("run").GetProperty("partyMembers").GetArrayLength());
        Assert.True(Battle(result).GetProperty("turn").GetInt32()>=1);
        var options = await Post(client,"preview",new EditBatch("",trial.Items));
        Assert.DoesNotContain(options.GetProperty("selectable").EnumerateArray(),x=>x.GetString()==hero.Id);
        var art = AdminWorkspaceTests.Art();
        var problem = Assert.Throws<DataCatalogException>(()=>workspace.Preview([art,hero with {Publish=true,Art=art.Id}],true));
        Assert.Contains("教材",problem.Message);
    }

    [Fact]
    public async Task LegacyMovesChangeOnTurnEndAndEnemyCanBeSummoned()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var foe = Foe();
        foe.Document.Remove("deck");
        foe.Document.Remove("aiProfileId");
        foe.Document["initialMoveId"]="slash";
        foe.Document["moves"]=JsonNode.Parse("""
            [{"id":"slash","kind":"Attack","nextMoveId":"cover","effects":[{"action":"attack","scope":"single","amount":3}]},
             {"id":"cover","kind":"Defend","nextMoveId":"slash","effects":[{"action":"block","scope":"self","amount":2}]}]
            """);
        var trial = new TrialRequest([foe],new(),[],Enemy:foe.Id);
        var start = Battle(await Post(client,"trial",trial));
        // 初手の行動を計画した時点で、次に使う行動へ進んでいる。
        Assert.Equal("cover",start.GetProperty("enemies")[0].GetProperty("currentMoveId").GetString());
        var next = Battle(await Post(client,"trial",trial with {Steps=[new("end-turn")]}));
        Assert.Equal("slash",next.GetProperty("enemies")[0].GetProperty("currentMoveId").GetString());
        var summoned = Battle(await Post(client,"trial",new TrialRequest([Foe()],new(),[new("play-card")],Unit:foe.Id)));
        Assert.Equal(foe.Id,summoned.GetProperty("allies")[1].GetProperty("definitionId").GetString());
    }

    [Fact]
    public async Task InvalidActorReferencesAndCollisionsAreRejectedBeforeBattle()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var workspace = host.Services.GetRequiredService<AdminWorkspace>();
        var unit = Unit();
        unit.Document["id"]=Foe().Id;
        Assert.Contains("重複",Assert.Throws<DataCatalogException>(()=>workspace.Preview([Foe(),unit with {Id=Foe().Id}])).Message);
        var hero = Hero();
        hero.Document["trait"]!["clauses"]![0]!["effects"]=JsonNode.Parse("""[{"action":"addCard","scope":"self","cardRefId":"gone","amount":1,"pile":"hand"}]""");
        Assert.Contains("gone",Assert.Throws<DataCatalogException>(()=>workspace.Preview([hero])).Message);
        Assert.Contains("foe_0001",Assert.Throws<DataCatalogException>(()=>workspace.Preview([Pair()])).Message);
        hero = Hero();
        hero.Document["characterClass"]="Missing";
        Assert.Throws<DataCatalogException>(()=>workspace.Preview([hero]));
    }

    [Fact]
    public async Task PublicationChecksSelectedDependenciesAndEncounterRegistration()
    {
        using var host = new AdminHost();
        using var client = await host.Login();
        var workspace = host.Services.GetRequiredService<AdminWorkspace>();
        var art = AdminWorkspaceTests.Art();
        var foe = Foe() with {Publish=true,Art=art.Id};
        foe.Document["tacticalSkill"] = JsonNode.Parse("""
            {"name":"身構え","periodTurns":3,"effects":[{"action":"block","scope":"self","amount":2}]}
            """);
        foe.Document["ultimateSkill"] = JsonNode.Parse("""
            {"name":"突進","gaugeCost":6,"effects":[{"action":"attack","scope":"all","side":"enemy","amount":7}]}
            """);
        var pair = Pair() with {Publish=true};
        var unit = Unit() with {Publish=true,Art=art.Id};
        var hero = Hero() with {Publish=true,Art=art.Id};
        Assert.Contains("取得枠", Assert.Throws<DataCatalogException>(()=>workspace.Preview([art,hero],true)).Message);
        hero.Document["preparing"]=true;
        Assert.Throws<DataCatalogException>(()=>workspace.Preview([art,foe,Pair()],true));
        Assert.Throws<DataCatalogException>(()=>workspace.Preview([art,unit],true));
        pair.Document["eventOnly"]=true;
        Assert.Throws<DataCatalogException>(()=>workspace.Preview([art,foe,pair],true));
        var evt=AdminWorkspaceTests.Event();
        evt.Document["choices"]![0]!["effects"]=JsonNode.Parse("""[{"type":"startBattle","encounterId":"enc_0001"}]""");
        var card=AdminWorkspaceTests.Card("call_unit");
        var spec=card.Document["versions"]![0]!["spec"]!;
        spec["cardType"]="Unit";
        spec["effects"]=JsonNode.Parse("""[{"action":"summon","scope":"self","unitId":"unit_0001","amount":0}]""");
        evt.Document["choices"]![0]!["effects"]!.AsArray().Insert(0,JsonNode.Parse("""{"type":"gainCard","cardId":"call_unit"}"""));
        var items = new[] {art,evt,pair,foe,hero,unit,card};
        var data=workspace.Preview(items,true).Catalog;
        Assert.True(data.Characters[hero.Id].Preparing);
        Assert.True(data.Encounters[pair.Id].EventOnly);
        var queue=Core.Battle.EncounterQueue.Initialize(data.Encounters[pair.Id].Pool,data,new Core.Random.SystemRng(1));
        Assert.DoesNotContain(pair.Id,queue);
        pair.Document["eventOnly"]=false;
        data=workspace.Preview(items,true).Catalog;
        Assert.Contains(pair.Id,Core.Battle.EncounterQueue.Initialize(data.Encounters[pair.Id].Pool,data,new Core.Random.SystemRng(1)));
        var normal = await Post(client,"trial",new TrialRequest(items,new(),[],Normal:true,Encounter:pair.Id));
        Assert.Contains(normal.GetProperty("actualEncounter").GetString()!,queue.Append(pair.Id));
        var work = (await client.GetFromJsonAsync<JsonElement>("/api/v1/admin/work")).GetProperty("work");
        var batch = new EditBatch(work.GetProperty("revision").GetString()!,items,"登場人物を追加");
        var review = await Post(client,"review",batch);
        var applied = await Post(client,"apply",batch with {Review=review.GetProperty("review").GetString()});
        Assert.True(workspace.Current.Units!.ContainsKey(unit.Id));
        Assert.Equal(3, workspace.Current.Enemies[foe.Id].TacticalSkill!.PeriodTurns);
        Assert.Equal("突進", workspace.Current.Enemies[foe.Id].UltimateSkill!.Name);
        Assert.Contains("enemies/admin_foe_0001",workspace.Art.Keys);
        var heroes=await client.GetFromJsonAsync<JsonElement>("/api/v1/catalog/characters");
        Assert.False(heroes.GetProperty(hero.Id).GetProperty("playable").GetBoolean());
        var restore = new EditBatch(applied.GetProperty("revision").GetString()!,[],Restore:0);
        var revert = await Post(client,"review",restore);
        await Post(client,"apply",restore with {Review=revert.GetProperty("review").GetString()});
        Assert.False(workspace.Current.Units!.ContainsKey(unit.Id));
        Assert.False(workspace.Current.Encounters.ContainsKey(pair.Id));
        unit = unit with {New=false,Art=null};
        unit.Document["openingActions"]=JsonNode.Parse("""["gone"]""");
        Assert.Contains("gone",Assert.Throws<DataCatalogException>(()=>workspace.Preview([unit])).Message);
    }
}
