using System.Collections.Immutable;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Run.Cpu;

/// <summary>査定 JSON が、今のデータと合わない。計測を始めずに作り直す。</summary>
public sealed class StaleRunValuesException : InvalidOperationException
{
    public StaleRunValuesException(string reason)
        : base($"{reason}。`node tools/card-value-audit.mjs --json <出力先>` で作り直してください。") { }
}

/// <summary>乗勢の効果 1 つ。点は、満たした時の値（満たしにくさの率を掛ける前）。</summary>
public sealed record RunMomentumValue(int Min, double Points, double Attack, int Afterimage, double AfterimagePoints);

/// <summary>カードの通常版か強化版の、点の内訳。</summary>
/// <param name="Fixed">能力値を参照しない分の点（残光の点も含む）。</param>
/// <param name="FixedAttack">Fixed のうちアタックの点。</param>
/// <param name="AttackUnits">攻撃力を何倍で使うか（対象範囲と連続攻撃の率を入れた値）。</param>
/// <param name="BlockUnits">守備力を何倍で使うか。</param>
/// <param name="Triggered">アーツが後のターンに出す効果の、1 回分の点。</param>
/// <param name="PartyExtra">Fixed のうち、ほかの味方がいる前提で乗せた分（味方全体へのバフ・回復）。セラの方針は使わない。</param>
public sealed record RunCardSide(
    double Fixed,
    double FixedAttack,
    double AttackUnits,
    double BlockUnits,
    int Afterimage,
    double AfterimagePoints,
    double Triggered,
    ImmutableArray<RunMomentumValue> Momentum,
    double PartyExtra = 0);

public sealed record RunCardValue(int? Cost, int? UpgradedCost, RunCardSide Normal, RunCardSide? Upgraded);

/// <summary>レリックの効果 1 つと、1 回起きた時の点（能力値や経済の効果は 0 点）。</summary>
public sealed record RunRelicEffectValue(string Action, string Trigger, int Amount, double Points);

/// <summary>
/// カード・ポーション・レリックの素点。査定（cardValue.ts）の結果を JSON で受け取る。点数の表は C# に持たない。
/// </summary>
public sealed class RunValueTable
{
    private const int Schema = 1;
    private const string ResourceRoot = "RoguelikeCardGame.Core.Data.";

    private sealed record ValueFile(
        int Schema,
        string? DataFingerprint,
        string? RulesFingerprint,
        double BlockPoint,
        Dictionary<string, RunCardValue>? Cards,
        Dictionary<string, double>? Potions,
        Dictionary<string, ImmutableArray<RunRelicEffectValue>>? Relics,
        // ここから下は、セラだけの頃の JSON には無い（セラの方針は読まない）。
        Dictionary<string, CharacterEntry>? Characters = null,
        Dictionary<string, double>? StatusPoints = null);

    private sealed record CharacterEntry(string? Fingerprint, RunCalibration? Calibration = null);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly Lazy<string> Embedded = new(() => ComputeFingerprint("Cards", "Potions", "Relics"));
    private static readonly Lazy<string> EmbeddedEnemies = new(() => ComputeFingerprint("Encounters", "Enemies"));

    private readonly Dictionary<string, RunCardValue> _cards;
    private readonly Dictionary<string, double> _potions;
    private readonly Dictionary<string, ImmutableArray<RunRelicEffectValue>> _relics;
    private readonly Dictionary<string, CharacterEntry> _characters;
    private readonly Dictionary<string, double> _status;

    private RunValueTable(ValueFile file)
    {
        _characters = file.Characters ?? [];
        _status = file.StatusPoints ?? [];
        _cards = file.Cards!;
        _potions = file.Potions!;
        _relics = file.Relics!;
        RulesFingerprint = file.RulesFingerprint ?? "";
        BlockPoint = file.BlockPoint;
    }

    /// <summary>査定の計算（cardValue.ts）の指紋。manifest に残す。</summary>
    public string RulesFingerprint { get; }

    /// <summary>ブロック 1 の点。</summary>
    public double BlockPoint { get; }

    /// <summary>組み込まれたカード・ポーション・レリックのデータの指紋。作り方は tools/balance-report/card-values.mjs と同じ。</summary>
    public static string DataFingerprint => Embedded.Value;

    /// <summary>
    /// 較正の土台の指紋: カードなどのデータ・査定の計算・敵と遭遇。1 つでも変わると、失う HP もデッキの働きも変わるので採り直す。
    /// （敵を強くした後に古い較正を使い続けると、見込みだけが甘いままになる。）
    /// </summary>
    public string CalibrationBasis => Basis(RulesFingerprint);

    /// <summary>査定の計算の指紋を渡して作る、較正の土台の指紋。作り方は card-values.mjs の calibrationBasis と同じ。</summary>
    public static string Basis(string rulesFingerprint) =>
        Sha256(string.Join('\n', DataFingerprint, rulesFingerprint, EmbeddedEnemies.Value));

    /// <summary>
    /// JSON を読む。データの指紋が違う・カタログのコストと合わない（上書きが入っている）時は例外にして、使わせない。
    /// </summary>
    public static RunValueTable Load(string json, DataCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(json);
        ArgumentNullException.ThrowIfNull(catalog);
        ValueFile? file;
        try { file = JsonSerializer.Deserialize<ValueFile>(json, Json); }
        catch (JsonException e) { throw new StaleRunValuesException($"査定 JSON を読めません（{e.Message}）"); }

        if (file is null || file.Schema != Schema || file.Cards is null || file.Potions is null || file.Relics is null)
            throw new StaleRunValuesException("査定 JSON の形式が違います");
        if (file.DataFingerprint != DataFingerprint)
            throw new StaleRunValuesException("査定 JSON を作った時のデータと、今のデータが違います");
        foreach (var card in catalog.Cards.Values)
        {
            if (card.IsEnemyCard) continue;
            if (!file.Cards.TryGetValue(card.Id, out var value)
                || value.Cost != card.Cost || value.UpgradedCost != card.UpgradedCost)
                throw new StaleRunValuesException($"カード「{card.Id}」が査定 JSON と合いません");
        }
        return new RunValueTable(file);
    }

    /// <summary>この JSON が、そのキャラの今の定義（数値・特性・初期デッキ）から作った物か確かめる。違えば例外。</summary>
    public void RequireCharacter(string id)
    {
        if (!_characters.TryGetValue(id, out var entry))
            throw new StaleRunValuesException($"査定 JSON に「{id}」の項目がありません");
        if (entry.Fingerprint is null || entry.Fingerprint != CharacterFingerprint(id))
            throw new StaleRunValuesException($"査定 JSON を作った時の「{id}」の定義と、今の定義が違います");
    }

    /// <summary>
    /// そのキャラの較正（実測の係数）。無い・較正用ではない種から作った・採った時とデータや戦術が違う、なら例外にして使わせない。
    /// </summary>
    /// <param name="policyId">記録を歩いたはずの方針の版（<see cref="RunTactics.PolicyId"/>。セラは sera-standard/2）。</param>
    /// <param name="version">動かそうとしている方針の版（<see cref="RunCalibration.Version"/>）。</param>
    public RunCalibration RequireCalibration(string id, string policyId, int version)
    {
        RequireCharacter(id);
        if (_characters[id].Calibration is not { } calibration)
            throw NotCalibrated(id, "の較正がありません");
        if (calibration.Version != version)
            throw NotCalibrated(id, $"の較正は版 /{calibration.Version} 用で、版 /{version} には使えません");
        if (calibration.Seed != RunCalibration.CalibrationSeed)
            throw NotCalibrated(id, $"の較正は、較正用ではない種（{calibration.Seed}）の記録から作られています");
        if (calibration.CharacterFingerprint != _characters[id].Fingerprint)
            throw NotCalibrated(id, "の較正を採った後に、キャラの定義が変わりました");
        if (calibration.Basis != CalibrationBasis)
            throw NotCalibrated(id, "の較正を採った後に、カード・査定・敵のどれかが変わりました");
        if (calibration.PolicyId != policyId)
            throw NotCalibrated(id, $"の較正は、別の方針（{calibration.PolicyId}）の記録から作られています");
        if (!calibration.IsUsable)
            throw NotCalibrated(id, "の較正の値が範囲の外です");
        return calibration;
    }

    private static StaleRunValuesException NotCalibrated(string id, string reason) =>
        new($"「{id}」{reason}。種の基準 {RunCalibration.CalibrationSeed} の記録を採って "
            + "`node tools/balance-report/roster-calibration.mjs` で較正してから、査定 JSON を作り直してください");

    /// <summary>組み込まれたキャラ定義の指紋。定義が無ければ null。</summary>
    public static string? CharacterFingerprint(string id)
    {
        using var stream = typeof(RunValueTable).Assembly.GetManifestResourceStream($"{ResourceRoot}Characters.{id}.json");
        if (stream is null) return null;
        using var reader = new StreamReader(stream, Encoding.UTF8);
        return Sha256(reader.ReadToEnd().Replace("\r\n", "\n"));
    }

    /// <summary>状態 1 つの査定の点。タグは "buff:steadfast" の形。査定に無い物は 0。</summary>
    public double Status(string tag) => _status.GetValueOrDefault(tag);

    /// <summary>カードの内訳。サモンカードのように査定に無い物は null。</summary>
    public RunCardSide? Card(string id, bool upgraded) =>
        _cards.TryGetValue(id, out var value) ? upgraded ? value.Upgraded ?? value.Normal : value.Normal : null;

    /// <summary>ポーションの点。査定に無い物（収納したカードなど）は null。</summary>
    public double? Potion(string id) => _potions.TryGetValue(id, out double points) ? points : null;

    public ImmutableArray<RunRelicEffectValue> Relic(string id) =>
        _relics.TryGetValue(id, out var effects) && !effects.IsDefault ? effects : [];

    private static string ComputeFingerprint(params string[] folders)
    {
        var assembly = typeof(RunValueTable).Assembly;
        var lines = new List<string>();
        foreach (string folder in folders)
        {
            string prefix = ResourceRoot + folder + ".";
            foreach (string name in assembly.GetManifestResourceNames())
            {
                if (!name.StartsWith(prefix, StringComparison.Ordinal) || !name.EndsWith(".json", StringComparison.Ordinal))
                    continue;
                using var stream = assembly.GetManifestResourceStream(name)!;
                using var reader = new StreamReader(stream, Encoding.UTF8);
                lines.Add($"{folder}/{name[prefix.Length..]} {Sha256(reader.ReadToEnd().Replace("\r\n", "\n"))}");
            }
        }
        lines.Sort(StringComparer.Ordinal);
        return Sha256(string.Join('\n', lines));
    }

    private static string Sha256(string text) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text))).ToLowerInvariant();
}
