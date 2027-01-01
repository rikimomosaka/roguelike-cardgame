using System.Security.Cryptography;
using System.Text;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Server.Services;

namespace BalanceRunner;

/// <summary>
/// 対照実験用の差し替えデータ。組込データを作り直さずに、カード・敵・キャラの一部だけを変えて同じ種で走らせる。
/// 形は data-local/dev-overrides と同じ（cards は版を合成、ほかは定義全体を置き換え）。
/// 差し替えのつもりが効いていない比較を作らないよう、読めない・知らない物は飛ばさずに止める。
/// </summary>
internal sealed record Overrides(DataCatalog Data, string Sha256, string[] Files)
{
    private static readonly string[] Kinds =
        ["cards", "relics", "potions", "enemies", "units", "encounters", "characters"];

    internal static Overrides Load(string root)
    {
        if (!Directory.Exists(root))
            throw new ArgumentException($"Override folder not found: {root}");
        foreach (var folder in Directory.EnumerateDirectories(root).Select(p => Path.GetFileName(p)!))
            if (!Kinds.Contains(folder))
                throw new ArgumentException($"Unsupported override folder: {folder}");

        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var files = new List<string>();
        var loaded = new Dictionary<string, IReadOnlyDictionary<string, string>>();
        foreach (var kind in Kinds)
        {
            var folder = Path.Combine(root, kind);
            var paths = Directory.Exists(folder)
                ? Directory.GetFiles(folder, "*.json").Order(StringComparer.Ordinal).ToArray() : [];
            loaded[kind] = DevOverrideLoader.Load(root, kind);
            if (loaded[kind].Count != paths.Length)
                throw new ArgumentException($"Unreadable file or duplicate id in {folder}");
            foreach (var path in paths)
            {
                var name = $"{kind}/{Path.GetFileName(path)}";
                files.Add(name);
                hash.AppendData(Encoding.UTF8.GetBytes(name));
                hash.AppendData(SHA256.HashData(File.ReadAllBytes(path)));
            }
        }
        if (files.Count == 0)
            throw new ArgumentException($"No override files in {root}");

        var data = EmbeddedDataLoader.LoadCatalogWithOverrides(loaded["cards"], loaded["relics"], loaded["potions"],
            loaded["enemies"], loaded["units"], loaded["encounters"], characterOverrides: loaded["characters"]);
        DataCatalogIntegrityValidator.Validate(data);
        Known("cards", data.Cards.ContainsKey);
        Known("relics", data.Relics.ContainsKey);
        Known("potions", data.Potions.ContainsKey);
        Known("enemies", data.Enemies.ContainsKey);
        Known("units", id => data.Units?.ContainsKey(id) == true);
        Known("encounters", data.Encounters.ContainsKey);
        Known("characters", data.Characters.ContainsKey);
        return new(data, Convert.ToHexString(hash.GetHashAndReset()), [.. files]);

        // 一部だけを書いたカードの ID が違うと、読み込みは黙って捨てる。
        void Known(string kind, Func<string, bool> exists)
        {
            foreach (var id in loaded[kind].Keys)
                if (!exists(id)) throw new ArgumentException($"Unknown id in {kind}: {id}");
        }
    }
}
