using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Tutorial;

namespace RoguelikeCardGame.Core.Data;

public static partial class AuthoringCandidate
{
    /// <summary>層開始の 3 択の候補（第 1〜3 層に 1 つずつ。文書の ID は act1〜act3、原本は Data/RelicsActStart）。</summary>
    public const string StartingPools = "actStartRelicPools";

    /// <summary>所持品の文書すべて（レリック・消耗品・専用薬・調合・盤面・層開始の候補）。</summary>
    public static bool IsInventory(string kind) =>
        kind is "relics" or "potions" or "medicines" or "recipes" or "backpacks" or StartingPools;

    /// <summary>原本が Data/ の JSON ファイルにある所持品（レリック・消耗品・層開始の候補）。専用薬・調合・盤面の原本は Core の定義から作る。</summary>
    public static bool IsInventoryDocument(string kind) => kind is "relics" or "potions" or StartingPools;

    // 組込の調合表も同じ編集経路に載せる。* は通常の瓶（強化版を含む）。
    private static IEnumerable<MixRule> DefaultRecipes()
    {
        foreach (var a in Alchemy.Medicines.Keys.Order(StringComparer.Ordinal))
        foreach (var b in Alchemy.Medicines.Keys.Order(StringComparer.Ordinal).Append("*"))
        {
            var recipe = Alchemy.Resolve(a, b);
            var kind = recipe.Draw ? "draw" : !recipe.Copy ? "mix" : a == Alchemy.Dawn ? "copySecond" : "copyFirst";
            yield return new($"mix_{a}_{(b == "*" ? "normal" : b)}", a, b, kind,
                kind == "mix" ? recipe.ResultId : null, 0);
        }
    }

    public static MixRule RecipeById(DataCatalog data, string id) =>
        (data.Recipes ?? DefaultRecipes().ToArray()).Single(r => r.Id == id);

    public static IEnumerable<(string Kind, string Id, JsonObject Document)> InventoryOriginals()
    {
        yield return ("backpacks", "standard", new()
        {
            ["id"]="standard", ["name"]="標準のバックパック", ["width"]=3, ["height"]=3,
            ["alchemist"]=Alchemy.Character, ["drawName"]="ポーション"
        });
        foreach (var (id, def) in Alchemy.Medicines.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            var effects = new JsonArray();
            foreach (var e in def.Effects)
                effects.Add(new JsonObject { ["action"]=e.Action, ["scope"]="single",
                    ["side"]=e.Side.ToString()!.ToLowerInvariant(), ["name"]=e.Name, ["amount"]=e.Amount, ["battleOnly"]=true });
            yield return ("medicines", id, new()
            {
                ["id"]=id, ["name"]=def.Name, ["rarity"]=(int)def.Rarity, ["shape"]=PackShape.Bottle,
                ["isPotion"]=true, ["effects"]=effects, ["reagentWeight"]=def.ReagentWeight,
                ["randomChance"]=def.RandomChance ?? -1
            });
        }
        foreach (var r in DefaultRecipes())
        {
            string Name(string id) => id == "*" ? "通常薬" : Alchemy.Medicines[id].Name;
            yield return ("recipes", r.Id, new()
            {
                ["id"]=r.Id, ["name"]=Name(r.First)+" ＋ "+Name(r.Second), ["first"]=r.First,
                ["second"]=r.Second, ["result"]=r.Result ?? "", ["method"]=r.Kind, ["priority"]=r.Priority
            });
        }
    }

    private static DataCatalog LoadInventory(DataCatalog data, DefinitionEdit[] edits, bool normal)
    {
        // 専用薬・調合・盤面の検査は、所持品を変えた時だけ（カードやイベントだけの変更では、組込の調合表を作り直さない）。
        var touched = edits.Any(e => IsInventory(e.Kind));
        var potions = data.Potions.ToDictionary();
        var relics = data.Relics.ToDictionary();
        var medicines = data.Medicines.ToDictionary();
        var recipes = touched ? (data.Recipes ?? DefaultRecipes().ToArray()).ToDictionary(r => r.Id) : new Dictionary<string, MixRule>();
        var pools = data.ActStartRelicPools?.ToDictionary() ?? [];
        var versions = new List<RelicDefinition>();
        var board = false;
        foreach (var (kind, id, json, _, _) in edits.Where(e => IsInventory(e.Kind)))
        {
            try
            {
                if (kind == StartingPools)
                {
                    if (json == null) throw new DataCatalogException("必須の層は削除できません。");
                    var pool = JsonNode.Parse(json)!.AsObject();
                    var act = pool["act"]!.GetValue<int>();
                    if (act is < 1 or > RunConstants.MaxAct || id != $"act{act}")
                        throw new DataCatalogException("ファイルと対象の層（1〜3）を合わせてください。");
                    pools[act] = [..pool["relicIds"]!.AsArray().Select(n => n!.GetValue<string>())];
                    continue;
                }
                if (json == null)
                {
                    switch (kind)
                    {
                        case "potions": potions.Remove(id); break;
                        case "relics": relics.Remove(id); break;
                        case "medicines": medicines.Remove(id); break;
                        case "recipes": recipes.Remove(id); break;
                    }
                    continue;
                }
                var doc = JsonNode.Parse(json)!.AsObject();
                string Text(string key) => doc[key]?.GetValue<string>() ?? "";
                int Number(string key) => doc[key]!.GetValue<int>();
                if (Text("id") != id || string.IsNullOrWhiteSpace(Text("name")))
                    throw new DataCatalogException("ID と名前を確認してください。");
                switch (kind)
                {
                    case "relics":
                        var relic = RelicJsonLoader.Parse(json);
                        if (normal && !relic.Implemented)
                            throw new DataCatalogException("未実装の版は試遊のみです。");
                        var names = new HashSet<string>();
                        foreach (var v in doc["versions"]?.AsArray() ?? [])
                        {
                            var name = v?["version"]?.GetValue<string>() ?? "";
                            if (!Regex.IsMatch(name, @"\Av[1-9]\d*\z") || !names.Add(name))
                                throw new DataCatalogException("版名を v1 から重複なしで指定してください。");
                            // 使っていない版も、切り替えた時に動くかを 1 つずつ確かめる。
                            doc["activeVersion"] = name;
                            var raw = doc.ToJsonString();
                            var version = RelicJsonLoader.Parse(raw);
                            if (version.Implemented && version.Effects.Count == 0)
                                throw new DataCatalogException($"{name} の「効果」を追加してください。");
                            EmbeddedDataCatalogValidator.ValidateRelics([raw]);
                            foreach (var e in version.Effects)
                            {
                                if (e.Action == "gainGold" && (e.Amount < 0 || e.Amount % 10 != 0))
                                    throw new DataCatalogException($"{name} の金額は0以上の10G単位です。");
                                if (e.Action is "expandBackpackRight" or "expandBackpackUp" && e.Amount is < 1 or > 6)
                                    throw new DataCatalogException("拡張量は1〜6で指定してください。");
                                if (e.Select == "choose") throw new DataCatalogException("自動発動には選択待ちを指定できません。");
                            }
                            if (version.UsesPerTurn > 0 && !version.Effects.Any(e => EmbeddedDataCatalogValidator.IsBattleTrigger(e.Trigger)))
                                throw new DataCatalogException("発動回数は戦闘中の効果に指定してください。");
                            versions.Add(version);
                        }
                        if (names.Count == 0) throw new DataCatalogException("版を追加してください。");
                        relics[id] = relic;
                        break;
                    case "potions":
                    case "medicines":
                        var p = PotionJsonLoader.Parse(json);
                        if (kind == "potions" && PotionDefinition.IsUpgradedId(id))
                            throw new DataCatalogException("末尾が + の ID は、強化後の品に予約されています。");
                        if (p.Effects.Concat(p.UpgradedEffects ?? []).Any(e => !e.BattleOnly && (e.Action != "heal" || e.Side != EffectSide.Ally)))
                            throw new DataCatalogException("戦闘外では味方のHP回復だけ使用できます。ほかの効果には戦闘限定を指定してください。");
                        if (p.Effects.Count == 0) throw new DataCatalogException("効果を追加してください。");
                        foreach (var form in new[] { p, p.AsUpgraded() })
                        {
                            if (form.TargetSide == null || form.Effects.Any(e => e.Scope == EffectScope.Single && e.Side != form.TargetSide))
                                throw new DataCatalogException("対象を味方単体か敵単体のどちらかに指定してください。");
                        }
                        if (kind == "potions")
                        {
                            // 使用時に発動できる効果か（選択待ち・発動条件つき・戦闘外で使えない書き方を弾く）。
                            ValidateConsumable(p);
                            if (p.UpgradedEffects is { Count: > 0 }) ValidateConsumable(p.AsUpgraded());
                            potions[id] = p;
                            break;
                        }
                        var weight = Number("reagentWeight");
                        var chance = Number("randomChance");
                        if (weight is < 0 or > 1000 || chance is < -1 or > 100 || !p.IsPotion ||
                            p.Shape != PackShape.Bottle || p.IsUsableOutsideBattle || p.UpgradedEffects != null)
                            throw new DataCatalogException("専用薬は縦2マス・戦闘限定・強化なし。試薬の重みは0〜1000、抽選率は−1〜100です。");
                        medicines[id] = p with { ReagentWeight=weight, RandomChance=chance < 0 ? null : chance };
                        break;
                    case "backpacks":
                        if (board) throw new DataCatalogException("使用する盤面は1つです。旧盤面を後継へ交代してください。");
                        board = true;
                        var w = Number("width");
                        var h = Number("height");
                        if (w is < 1 or > 9 || h is < 1 or > 9 || !data.Characters.ContainsKey(Text("alchemist")))
                            throw new DataCatalogException("各辺1〜9マスと調合するキャラを指定してください。");
                        data = data with { InitialBackpack=new(w,h,1,[]), Alchemist=Text("alchemist"), DrawName=Text("drawName") };
                        break;
                    case "recipes":
                        var method = Text("method");
                        if (method is not ("mix" or "copyFirst" or "copySecond" or "draw"))
                            throw new DataCatalogException("調合方法を選んでください。");
                        recipes[id] = new(id, Text("first"), Text("second"), method,
                            method == "mix" ? Text("result") : null, Number("priority"));
                        break;
                }
            }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                throw new DataCatalogException($"{kind}/{id}　{ex.Message}");
            }
        }
        var candidate = data with
        {
            Relics = relics, Potions = potions, Medicines = medicines,
            ActStartRelicPools = data.ActStartRelicPools == null && pools.Count == 0 ? null : pools
        };
        // 使っていない版の効果も、参照先（呼び出すユニット・加えるカードなど）が候補にあるかを確かめる。
        foreach (var v in versions) DataCatalogIntegrityValidator.ValidateEffects(candidate, $"relics/{v.Id}", v.Effects);
        foreach (var (act, ids) in pools)
        {
            var key = $"{StartingPools}/act{act}";
            if (ids.Length < 3 || ids.Distinct().Count() != ids.Length)
                throw new DataCatalogException($"{key} の候補は重複なしで3種以上必要です。");
            foreach (var id in ids)
            {
                if (!relics.TryGetValue(id, out var relic))
                    throw new DataCatalogException($"{key} で使用する relics/{id} がありません。層開始専用のレリックは開始枠で使用中です。");
                if (!relic.Implemented)
                    throw new DataCatalogException($"{key} で使用する relics/{id} の実装を確認してください。");
            }
        }
        if (touched)
        {
            if (potions.Keys.Intersect(medicines.Keys).Any()) throw new DataCatalogException("通常品と専用薬の ID が重複しています。");
            if (!medicines.Values.Any(d => d.ReagentWeight > 0)) throw new DataCatalogException("試薬候補を1つ以上指定してください。");
            foreach (var r in recipes.Values)
            {
                if (!medicines.ContainsKey(r.First) || r.Second != "*" && !medicines.ContainsKey(r.Second)
                    && !(potions.TryGetValue(r.Second, out var p) && p.IsPotion && p.Shape == PackShape.Bottle) ||
                    r.Result != null && !medicines.ContainsKey(r.Result))
                    throw new DataCatalogException($"recipes/{r.Id} の材料または完成品を選び直してください。");
            }
            var sorted = recipes.Values.OrderByDescending(r => r.Priority).ThenBy(r => r.Second == "*")
                .ThenBy(r => r.Id, StringComparer.Ordinal).ToArray();
            if (normal)
            {
                var reachable = medicines.Values.Where(d => d.ReagentWeight > 0).Select(d => d.Id).ToHashSet();
                var effective = sorted.DistinctBy(r => (r.First, r.Second)).ToArray();
                int count;
                do
                {
                    count = reachable.Count;
                    foreach (var r in effective)
                        if (r.Result != null && reachable.Contains(r.First) &&
                            (r.Second == "*" || potions.ContainsKey(r.Second) || reachable.Contains(r.Second)))
                            reachable.Add(r.Result);
                } while (count != reachable.Count);
                foreach (var e in edits.Where(e => e.Json != null))
                {
                    if (e.Kind == "medicines" && !reachable.Contains(e.Id))
                        throw new DataCatalogException($"medicines/{e.Id} を試薬か調合結果に指定してください。");
                    if (e.Kind == "recipes" && !effective.Any(r => r.Id == e.Id))
                        throw new DataCatalogException($"recipes/{e.Id} より優先される同じ組合せがあります。");
                }
            }
            if (edits.Any(e => e.Kind is "medicines" or "recipes")) candidate = candidate with { Recipes = sorted };
        }
        if (normal)
        {
            for (var act = 1; act <= RunConstants.MaxAct; act++)
                if (!pools.ContainsKey(act)) throw new DataCatalogException($"{StartingPools}/act{act} がありません。");
            if (!relics.ContainsKey(TutorialBattle.RelicId) || !potions.ContainsKey(TutorialBattle.PotionId))
                throw new DataCatalogException("教材で使用中の所持品は廃止できません。");
            var reserved = RelicPoolHelper.GetActStartReservedIds(candidate);
            foreach (var evt in candidate.Events.Values)
            foreach (var (_, effect) in EventEffectWalker.Effects(evt))
                if (effect is EventEffect.GainRelic gain &&
                    (gain.RelicId is { } id && reserved.Contains(id) ||
                     !gain.RelicIds.IsDefaultOrEmpty && gain.RelicIds.Any(reserved.Contains)))
                    throw new DataCatalogException($"events/{evt.Id} の入手候補に層開始限定のレリックがあります。");
            if (!RelicPoolHelper.GetNormalAcquisitionRelics(candidate).Any() || potions.Count == 0)
                throw new DataCatalogException("通常入手の候補を残してください。");
        }
        return candidate;
    }

    private static void ValidateConsumable(PotionDefinition item)
    {
        if (item.Effects.Count == 0) throw new DataCatalogException("「効果」を追加してください。");
        if (item.TargetSide == null || item.Effects.Any(e => e.Scope == EffectScope.Single && e.Side != item.TargetSide))
            throw new DataCatalogException($"{item.Name} の単体対象を味方か敵の一方に指定してください。");
        foreach (var effect in item.Effects)
        {
            if (effect.Select == "choose") throw new DataCatalogException("消耗品には選択待ちを指定できません。");
            EmbeddedDataCatalogValidator.ValidatePotionEffect(item.Name, effect);
        }
    }
}
