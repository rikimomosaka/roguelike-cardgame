using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Server.Services;

public sealed record WorkItem(string Kind, string Id, JsonObject Document, bool New = true,
    bool Publish = false, string? Successor = null, string? Art = null, string? Owner = null, string? Group = null, Dictionary<string,string>? Variants = null)
{
    public string Key => $"{Kind}/{Id}";
}
public sealed record EditBatch(string Revision, WorkItem[] Items, string Reason = "", string? Review = null,
    int? Restore = null);
public sealed record Publication(int Number, string Reason, DateTimeOffset At, WorkItem[] Items);
internal sealed record Journal(WorkItem[] Draft, Publication[] History)
{
    public static Journal Empty => new([], []);
    public WorkItem[] Current => History.LastOrDefault()?.Items ?? [];
}
public sealed class WorkspaceConflict(string error) : Exception(error);
public sealed record AdminCandidate(DataCatalog Catalog, WorkItem[] Documents, Dictionary<string,string> Art);

// 管理用の原本は固定名の台帳だけ。下書き・適用版・履歴を同時に交換する。
public sealed class AdminWorkspace(AdminAccess access, DataCatalogProvider provider, IWebHostEnvironment env, IConfiguration configuration)
{
    private readonly CharacterAvailability availability = CharacterAvailability.FromConfiguration(configuration);
    public bool Playable(CharacterDefinition hero) => !hero.Hidden && availability.IsPlayable(hero);
    private readonly object gate = new();
    private readonly Dictionary<int, AdminCandidate> loaded = [];
    private readonly AsyncLocal<AdminCandidate?> request = new();
    private volatile Publication[]? versions;
    private string Ledger => Path.Combine(access.Root, "workspace.json");
    private string CoreRoot => Path.GetFullPath(Path.Combine(env.ContentRootPath, "../Core"));
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        AllowDuplicateProperties = false, MaxDepth = 48, IgnoreReadOnlyProperties = true
    };
    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
    private static string Pin(string runId) => "run-" + Hash(runId);
    public bool Enabled => access.Supported;
    private Journal Read() => File.Exists(Ledger) ? JsonSerializer.Deserialize<Journal>(File.ReadAllText(Ledger), Json)
        ?? throw new InvalidDataException("履歴を復元してください。") : Journal.Empty;

    private Publication[] Versions
    {
        get
        {
            if (versions != null) return versions;
            lock (gate) return versions ??= Enabled ? Read().History : [];
        }
    }

    public DataCatalog Current => request.Value?.Catalog ?? Latest?.Catalog ?? provider.Current;
    public Dictionary<string,string> Art => (request.Value ?? Latest)?.Art ?? [];
    private AdminCandidate? Latest => Versions.LastOrDefault() is { } v ? Version(v.Number) : null;
    private AdminCandidate Version(int number)
    {
        lock (gate)
        {
            if (loaded.TryGetValue(number, out var cached)) return cached;
            var v = Versions.SingleOrDefault(v => v.Number == number)
                ?? throw new InvalidDataException("開始時の開発版がありません。管理履歴を復元してください。");
            // 反映時に検証済みの版を再構成する。現在の選択許可で開始済みランを拒否しない。
            return loaded[number] = Build(v.Items, false);
        }
    }

    public void SelectRun(RunState? state)
    {
        if (!Enabled) return;
        if (state == null) { request.Value = Latest; return; }
        var path = Path.Combine(access.Root, Pin(state.RunId));
        request.Value = File.Exists(path) ? Version(int.Parse(File.ReadAllText(path))) : new(provider.Current, [], []);
    }
    public bool HasPublished => Versions.Length != 0;

    public void PinRun(RunState run, DataCatalog data)
    {
        if (!Enabled || ReferenceEquals(data, provider.Current)) return;
        lock (gate)
        {
            var number = loaded.Single(x => ReferenceEquals(x.Value.Catalog, data)).Key;
            var path = Path.Combine(access.Root, Pin(run.RunId));
            using var stream = new FileStream(path, FileMode.CreateNew, FileAccess.Write);
            stream.Write(Encoding.ASCII.GetBytes(number.ToString()));
            stream.Flush(true);
        }
    }

    private IEnumerable<string> SourceFiles()
    {
        foreach (var path in new[] { Path.Combine(CoreRoot, "Data"), Path.Combine(CoreRoot, "Map/Config"), provider.OverrideRoot })
        {
            if (!Directory.Exists(path) || !env.IsDevelopment() && path == provider.OverrideRoot) continue;
            foreach (var f in Directory.EnumerateFiles(path, "*.json", new EnumerationOptions
                     { RecurseSubdirectories = true, AttributesToSkip = FileAttributes.ReparsePoint }).Order(StringComparer.Ordinal))
                yield return f;
        }
    }
    private string Sources() => Hash(string.Join('\n', SourceFiles().Select(f => f + Hash(File.ReadAllText(f)))));
    private string? basisHash;
    private string Revision(Journal j, string? sources = null)
    {
        var hash = sources ?? Sources();
        basisHash ??= hash;
        return Hash(hash + JsonSerializer.Serialize(j, Json));
    }

    private bool embeddedDiffers;
    private WorkItem[]? cached;
    private WorkItem[] Originals() => cached ??= LoadOriginals();
    private WorkItem[] LoadOriginals()
    {
        var asm = typeof(DataCatalog).Assembly;
        var entries = new Dictionary<string, WorkItem>(StringComparer.OrdinalIgnoreCase);
        foreach (var kind in new[] { "Cards", "Events", "Characters", "Enemies", "Units", "Encounters", "Relics", "Potions", "RelicsActStart" })
        {
            var lower = kind == "RelicsActStart" ? AuthoringCandidate.StartingPools : kind.ToLowerInvariant();
            var prefix = $"RoguelikeCardGame.Core.Data.{kind}.";
            foreach (var resource in asm.GetManifestResourceNames().Where(n => n.StartsWith(prefix, StringComparison.Ordinal)))
            {
                using var reader = new StreamReader(asm.GetManifestResourceStream(resource)!);
                var raw = reader.ReadToEnd();
                var doc = JsonNode.Parse(raw)!.AsObject();
                var id = kind == "RelicsActStart" ? $"act{doc["act"]}" : doc["id"]!.GetValue<string>();
                if (env.IsDevelopment())
                {
                    var file = Path.Combine(CoreRoot, "Data", kind, id + ".json");
                    if (!File.Exists(file) || !JsonNode.DeepEquals(doc, JsonNode.Parse(File.ReadAllText(file))))
                        embeddedDiffers = true;
                }
                entries.Add(lower + "/" + id, new(lower, id, doc, false));
            }
            if (!env.IsDevelopment()) continue;
            foreach (var (id, raw) in DevOverrideLoader.Load(provider.OverrideRoot,
                         kind == "RelicsActStart" ? "act-start-relic-pools" : lower))
            {
                var key = lower + "/" + id;
                var effective = entries.TryGetValue(key, out var old) ? lower switch
                {
                    "cards" => CardOverrideMerger.Merge(old.Document.ToJsonString(), raw),
                    "relics" => RoguelikeCardGame.Core.Relics.RelicOverrideMerger.Merge(old.Document.ToJsonString(), raw),
                    _ => raw
                } : raw;
                entries[key] = new(lower, id, JsonNode.Parse(effective)!.AsObject(), false);
            }
        }
        foreach (var (kind, id, document) in AuthoringCandidate.InventoryOriginals())
                entries.Add(kind + "/" + id, new(kind, id, document, false));
        return entries.Values.OrderBy(i => i.Kind == "characters" ? CharacterDefinition.DisplayRank(i.Id) : int.MaxValue)
            .ThenBy(i => i.Kind == "characters" ? i.Document["releaseWave"]?.GetValue<int>() ?? 1 : int.MaxValue)
            .ThenBy(i => i.Kind == "characters" ? provider.Current.Characters[i.Id].CharacterClass : default)
            .ThenBy(i => i.Kind == "characters" ? i.Id : "", StringComparer.Ordinal).ToArray();
    }

    public object Work()
    {
        lock (gate)
        {
            var j = Read();
            var originals = Originals();
            var sources = Sources();
            var revision = Revision(j, sources);
            return new { revision, sourceChanged = embeddedDiffers || sources != basisHash, environment = env.EnvironmentName, originals, j.Draft, j.History,
                overrides = env.IsDevelopment() ? SourceFiles().Count(f => f.StartsWith(provider.OverrideRoot)) : 0 };
        }
    }
    private static void CheckId(WorkItem item)
    {
        if (!AuthoringCandidate.IsActorDocument(item.Kind) && !AuthoringCandidate.IsInventory(item.Kind) && item.Kind is not ("cards" or "events" or "assets" or "presets") ||
            !Regex.IsMatch(item.Id ?? "", @"\A[a-z][a-z0-9_-]{0,79}\z") ||
            Regex.IsMatch(item.Id!, @"^(con|aux|nul|prn|com[0-9]|lpt[0-9])$") ||
            item.Document == null ||
            (item.Kind == AuthoringCandidate.StartingPools
                ? item.Id is not ("act1" or "act2" or "act3") || item.Successor != null ||
                  item.Id != $"act{item.Document["act"]}" || item.Document["id"] != null
                : item.Document["id"]?.GetValue<string>() != item.Id) ||
            (item.Kind == "cards" && (RetiredCards.IsRetired(item.Id!) || RetiredCards.Renamed.ContainsKey(item.Id!)
                || RetiredCards.ArchivedPoolIds.Contains(item.Id!))))
            throw new InvalidDataException($"分類・ID が不正または予約済みです。{item.Key}");
        if (item.Document!["name"] != null) _ = item.Document["name"]!.GetValue<string>();
        foreach (var key in new[] { "versions", "choices", "tiers", "poolKinds", "eligibleCharacterIds", "deck", "hand", "openingActions", "enemyIds", "skills", "moves", "ownedRelicIds", "potions", "relicIds", "effects", "upgradedEffects" })
            if (item.Document[key] is { } v && v is not JsonArray) throw new InvalidDataException($"{item.Key} の {key} は一覧です。");
        if (item.Kind == "assets" && item.Document["png"] is { } png) AdminPng.Validate(png.GetValue<string>());
        if (item.Kind == "presets" && item.Publish) throw new InvalidDataException("試遊条件は公開できません。");
    }

    public AdminCandidate Preview(WorkItem[] items, bool normal = false)
    {
        lock (gate)
        {
            var all = Combine(Read(), items, normal);
            return Build(all, normal);
        }
    }
    private WorkItem[] Combine(Journal j, WorkItem[] items, bool normal)
    {
        var original = Originals().ToDictionary(x => x.Key, StringComparer.OrdinalIgnoreCase);
        var effective = j.Current.ToDictionary(x => x.Key);
        var used = j.History.SelectMany(v => v.Items).Select(i => i.Key).ToHashSet();
        var seen = new HashSet<string>();
        foreach (var item in items)
        {
            CheckId(item);
            if (!seen.Add(item.Key) || item.New == (original.ContainsKey(item.Key) || used.Contains(item.Key)))
                throw new WorkspaceConflict($"新規と更新の衝突 {item.Key}。再読込または別 ID で複製してください。");
            if (normal && !item.Publish) continue;
            effective[item.Key] = item with { New = false };
        }
        return effective.Values.ToArray();
    }

    public object Change(string operation, EditBatch batch)
    {
        lock (gate)
        {
            access.CheckStorage();
            var j = Read();
            var revision = Revision(j);
            if (revision != batch.Revision) throw new WorkspaceConflict("別タブまたは原本に変更があります。差分を確認し再読込してください。");
            var applied = Combine(j, batch.Items, true);
            var next = j with { Draft = batch.Items };
            AdminCandidate? validated = null;
            if (operation is "review" or "apply")
            {
                if (batch.Restore is int n)
                {
                    if (n < 0 || n > j.History.Length) throw new InvalidDataException("復元する版が不正です。");
                    applied = n == 0 ? [] : j.History[n - 1].Items;
                }
                else if (!batch.Items.Any(i => i.Publish)) throw new InvalidDataException("通常登場を指定してください。");
                validated = Build(applied, true);
                var review = Hash(revision + JsonSerializer.Serialize(applied, Json) + batch.Restore + batch.Reason);
                if (operation == "review") return new { review, applied };
                if (batch.Review != review) throw new WorkspaceConflict("反映する差分をもう一度確認してください。");
                var v = new Publication(j.History.Length + 1, batch.Reason, DateTimeOffset.UtcNow, applied);
                next = new(batch.Items.Where(i => !i.Publish || batch.Restore != null)
                    .Select(i => applied.Any(a => a.Key == i.Key) ? i with { New = false } : i).ToArray(), [..j.History, v]);
            }
            else if (operation != "draft") throw new InvalidDataException("不明な操作です。");

            var temp = Path.Combine(access.Root, Guid.NewGuid().ToString("N"));
            try
            {
                using (var f = new FileStream(temp, FileMode.CreateNew, FileAccess.Write))
                {
                    JsonSerializer.Serialize(f, next, Json);
                    f.Flush(true);
                }
                var check = JsonSerializer.Deserialize<Journal>(File.ReadAllText(temp), Json)!;
                if (JsonSerializer.Serialize(check, Json) != JsonSerializer.Serialize(next, Json))
                    throw new IOException("履歴を保存できませんでした。");
                if (Revision(Read()) != revision) throw new WorkspaceConflict("保存中に基準が変わりました。");
                File.Move(temp, Ledger, true);
                if (validated != null) loaded[next.History.Length] = validated;
                versions = next.History;
            }
            finally { File.Delete(temp); }
            return new { revision = Revision(next), next.Draft, next.History };
        }
    }

    private AdminCandidate Build(WorkItem[] items, bool normal)
    {
        var originals = Originals();
        var docs = originals.ToDictionary(x => x.Key);
        foreach (var item in items)
        {
            CheckId(item);
            if (item.Successor != null) docs.Remove(item.Key);
            else docs[item.Key] = item;
        }
        var art = new Dictionary<string,string>();
        foreach (var item in items)
        {
            if (item.Successor != null)
            {
                if (!docs.ContainsKey(item.Kind + "/" + item.Successor))
                    throw new InvalidDataException($"{item.Key} の後継が見つかりません。");
                continue;
            }
            if (normal && item.Kind == "assets" && item.Document["png"] == null)
                throw new InvalidDataException($"{item.Key} に素材ファイルがありません。");
            if (item.Kind is "assets" or "presets" or "encounters" or AuthoringCandidate.StartingPools) continue;
            if (string.IsNullOrWhiteSpace(item.Document["name"]?.GetValue<string>()))
                throw new InvalidDataException($"{item.Key} の名前を入力してください。");
            if (item.Kind == "enemies" && item.Document["summonDropPercent"] is { } drop
                && (drop.GetValueKind() != JsonValueKind.Number || drop.Deserialize<double>() is < 0 or > 100))
                throw new InvalidDataException($"{item.Key} のサモン率は 0〜100% です。");
            if (item.Kind is "recipes" or "backpacks") continue;
            if (item.Variants != null)
            {
                foreach (var (hero, variant) in item.Variants)
                {
                    if (item.Kind != "cards" || !docs.ContainsKey("characters/" + hero) ||
                        !docs.TryGetValue("assets/" + variant, out var image) || image.Document["png"] == null)
                        throw new InvalidDataException($"{item.Key} の {hero} 用絵違いが解決できません。");
                    art[item.Key + "/" + hero] = image.Document["png"]!.GetValue<string>();
                }
            }
            if (item.Art != null)
            {
                if (!docs.TryGetValue("assets/" + item.Art, out var asset) || asset.Document["png"] == null)
                    throw new InvalidDataException($"{item.Key} の画像がありません。素材も通常登場にしてください。");
                art[item.Key] = asset.Document["png"]!.GetValue<string>();
            }
            else
            {
                var hasImage = item.Kind switch
                {
                    "enemies" or "units" => originals.Any(i => i.Kind == item.Kind &&
                        i.Document["imageId"]?.GetValue<string>() == item.Document["imageId"]?.GetValue<string>()),
                    "cards" when item.Id.StartsWith("enemy_") => true,
                    _ => originals.Any(i => i.Key == item.Key)
                };
                if (!hasImage && normal)
                    throw new InvalidDataException($"{item.Key} に絵または専用背景を登録してください。");
                if (!hasImage && (AuthoringCandidate.IsActorDocument(item.Kind) || AuthoringCandidate.IsInventory(item.Kind))) art[item.Key] = "";
            }
        }
        DefinitionEdit Effective(WorkItem i)
        {
            if (i.Successor != null) return new(i.Kind, i.Id, null);
            var doc = i.Document;
            // 共用の画像 ID を書き換えず、登録絵・仮表示だけに専用の参照を割り当てる。
            if (i.Kind is "enemies" or "units" && art.Remove(i.Key, out var image))
            {
                doc = doc.DeepClone().AsObject();
                doc["imageId"] = "admin_" + i.Id;
                art[i.Kind + "/admin_" + i.Id] = image;
            }
            return new(i.Kind, i.Id, doc.ToJsonString(), i.Owner, i.Group);
        }
        var catalog = AuthoringCandidate.Create(provider.Current,
            items.Where(i => i.Kind is not ("assets" or "presets")).Select(Effective).ToArray(), normal,
            availability.IsPlayable);
        return new(catalog, docs.Values.ToArray(), art);
    }
}
