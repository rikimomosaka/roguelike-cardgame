using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Hosting;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Server.Controllers;

/// <summary>
/// 開発用: カードイラスト（106×80）の参照元の確認と、追加・差し替え・流用・削除。
/// 元画像は art/source/cards/art/&lt;名前&gt;.png、表示用は src/Client/public/assets/cards/art/&lt;名前&gt;.png。
/// 名前はカード ID、キャラ別の絵違いは「カード ID__キャラ ID」。表示用への変換は
/// tools/art-pipeline/build-assets.mjs（減色・縮小）で行い、イラストのある ID の一覧も更新される。
/// </summary>
[ApiController]
[Route("api/dev/card-art")]
public sealed class DevCardArtController : ControllerBase
{
    private static readonly Regex SafeId = new("^[a-z][a-z0-9_-]*$", RegexOptions.Compiled);
    private const string SourceDir = "art/source/cards/art";
    private const string PublicDir = "src/Client/public/assets/cards/art";
    private const int MaxUploadBytes = 8 * 1024 * 1024;

    private readonly IWebHostEnvironment _env;
    private readonly DataCatalog _data;
    private readonly string _repoRoot;

    public DevCardArtController(IWebHostEnvironment env, DataCatalog data)
    {
        _env = env;
        _data = data;
        _repoRoot = Path.GetFullPath(Path.Combine(env.ContentRootPath, "..", ".."));
    }

    public sealed record CardArtEntryDto(
        string Name,
        string? Variant,
        string? VariantName,
        string PublicUrl,
        string PublicPath,
        string SourcePath,
        bool HasPublic,
        bool HasSource,
        string? Note);

    public sealed record CardArtInfoDto(
        string CardId,
        IReadOnlyList<CardArtEntryDto> Entries,
        IReadOnlyList<VariantOptionDto> VariantOptions,
        string Spec,
        string? BuildLog = null);

    public sealed record VariantOptionDto(string Id, string Name);

    public sealed record CardArtUploadDto(string? Variant, string PngBase64);

    public sealed record CardArtCopyDto(string FromName, string? Variant);

    [HttpGet("{cardId}")]
    public IActionResult Get(string cardId)
    {
        if (!_env.IsDevelopment()) return NotFound();
        if (!SafeId.IsMatch(cardId)) return BadRequest();
        return Ok(Describe(cardId));
    }

    /// <summary>画像（PNG）を元画像として保存し、表示用を作り直す。同じ名前があれば差し替え。</summary>
    [HttpPut("{cardId}")]
    public async Task<IActionResult> Upload(string cardId, [FromBody] CardArtUploadDto body, CancellationToken ct)
    {
        if (!_env.IsDevelopment()) return NotFound();
        if (!SafeId.IsMatch(cardId) || body is null) return BadRequest();
        if (body.Variant is { Length: > 0 } v && !SafeId.IsMatch(v)) return BadRequest();
        byte[] bytes;
        try { bytes = Convert.FromBase64String(body.PngBase64 ?? ""); }
        catch (FormatException) { return Problem(statusCode: 400, title: "画像のデータが読めませんでした。"); }
        if (bytes.Length == 0 || bytes.Length > MaxUploadBytes)
            return Problem(statusCode: 400, title: "画像は 8MB 以下の PNG にしてください。");
        if (!IsPng(bytes)) return Problem(statusCode: 400, title: "PNG 画像を選んでください。");

        var name = ArtName(cardId, body.Variant);
        Directory.CreateDirectory(Path.Combine(_repoRoot, SourceDir));
        await System.IO.File.WriteAllBytesAsync(SourcePng(name), bytes, ct);
        // 生成ツールの記録（.json）は、手で差し替えた絵とは合わなくなるので消す。
        DeleteIfExists(Path.Combine(_repoRoot, SourceDir, name + ".json"));
        var log = await BuildAsync(name, ct);
        return Ok(Describe(cardId) with { BuildLog = log });
    }

    /// <summary>別のカード（または絵違い）のイラストを、このカードの絵として複製する。</summary>
    [HttpPost("{cardId}/copy")]
    public async Task<IActionResult> Copy(string cardId, [FromBody] CardArtCopyDto body, CancellationToken ct)
    {
        if (!_env.IsDevelopment()) return NotFound();
        if (!SafeId.IsMatch(cardId) || body is null || !SafeId.IsMatch(body.FromName)) return BadRequest();
        if (body.Variant is { Length: > 0 } v && !SafeId.IsMatch(v)) return BadRequest();
        var from = SourcePng(body.FromName);
        if (!System.IO.File.Exists(from))
            return Problem(statusCode: 404, title: $"元画像がありません: {body.FromName}");
        var name = ArtName(cardId, body.Variant);
        if (string.Equals(name, body.FromName, StringComparison.Ordinal)) return BadRequest();
        System.IO.File.Copy(from, SourcePng(name), overwrite: true);
        var fromMeta = Path.Combine(_repoRoot, SourceDir, body.FromName + ".json");
        var toMeta = Path.Combine(_repoRoot, SourceDir, name + ".json");
        if (System.IO.File.Exists(fromMeta)) System.IO.File.Copy(fromMeta, toMeta, overwrite: true);
        else DeleteIfExists(toMeta);
        var log = await BuildAsync(name, ct);
        return Ok(Describe(cardId) with { BuildLog = log });
    }

    /// <summary>イラストを削除する（元画像・生成記録・表示用）。カードは仮の絵の表示に戻る。</summary>
    [HttpDelete("{cardId}")]
    public async Task<IActionResult> Delete(string cardId, [FromQuery] string? variant, CancellationToken ct)
    {
        if (!_env.IsDevelopment()) return NotFound();
        if (!SafeId.IsMatch(cardId)) return BadRequest();
        if (variant is { Length: > 0 } && !SafeId.IsMatch(variant)) return BadRequest();
        var name = ArtName(cardId, variant);
        DeleteIfExists(SourcePng(name));
        DeleteIfExists(Path.Combine(_repoRoot, SourceDir, name + ".json"));
        DeleteIfExists(Path.Combine(_repoRoot, PublicDir, name + ".png"));
        // 一覧（イラストのある ID）を作り直すだけ。該当しない ID を指定して何も変換させない。
        var log = await BuildAsync("__list_only__", ct);
        return Ok(Describe(cardId) with { BuildLog = log });
    }

    private CardArtInfoDto Describe(string cardId)
    {
        var names = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var dir in new[] { SourceDir, PublicDir })
        {
            var full = Path.Combine(_repoRoot, dir);
            if (!Directory.Exists(full)) continue;
            foreach (var file in Directory.EnumerateFiles(full, "*.png"))
            {
                var stem = Path.GetFileNameWithoutExtension(file);
                if (stem == cardId || stem.StartsWith(cardId + "__", StringComparison.Ordinal)) names.Add(stem);
            }
        }
        var entries = names.Select(name =>
        {
            string? variant = name.Contains("__", StringComparison.Ordinal) ? name[(name.IndexOf("__", StringComparison.Ordinal) + 2)..] : null;
            string? variantName = variant is not null && _data.TryGetCharacter(variant, out var character) ? character.Name : variant;
            var metaPath = Path.Combine(_repoRoot, SourceDir, name + ".json");
            string? note = System.IO.File.Exists(metaPath) ? System.IO.File.ReadAllText(metaPath) : null;
            return new CardArtEntryDto(
                name, variant, variantName,
                $"/assets/cards/art/{name}.png",
                $"{PublicDir}/{name}.png",
                $"{SourceDir}/{name}.png",
                System.IO.File.Exists(Path.Combine(_repoRoot, PublicDir, name + ".png")),
                System.IO.File.Exists(SourcePng(name)),
                note);
        }).OrderBy(entry => entry.Variant is null ? -1 : CharacterDefinition.DisplayRank(entry.Variant)).ToList();
        var variants = CharacterDefinition.InDisplayOrder(_data.Characters.Values)
            .Select(c => new VariantOptionDto(c.Id, c.Name))
            .ToList();
        return new CardArtInfoDto(cardId, entries, variants,
            "106×80 ドット・64 色（元画像はどの大きさでも可。縦横比が違うと上下か左右を切って合わせる）");
    }

    private async Task<string> BuildAsync(string name, CancellationToken ct)
    {
        var psi = new ProcessStartInfo("node", $"tools/art-pipeline/build-assets.mjs cards/art --only {name}")
        {
            WorkingDirectory = _repoRoot,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
        };
        try
        {
            using var process = Process.Start(psi);
            if (process is null) return "変換ツールを起動できませんでした。";
            var stdout = process.StandardOutput.ReadToEndAsync(ct);
            var stderr = process.StandardError.ReadToEndAsync(ct);
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(60));
            await process.WaitForExitAsync(timeout.Token);
            return ((await stdout) + (await stderr)).Trim();
        }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or OperationCanceledException)
        {
            return $"変換に失敗しました: {ex.Message}";
        }
    }

    private string SourcePng(string name) => Path.Combine(_repoRoot, SourceDir, name + ".png");

    private static string ArtName(string cardId, string? variant) =>
        variant is { Length: > 0 } ? $"{cardId}__{variant}" : cardId;

    private static bool IsPng(byte[] bytes) =>
        bytes.Length > 8 && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47;

    private static void DeleteIfExists(string path)
    {
        if (System.IO.File.Exists(path)) System.IO.File.Delete(path);
    }
}
