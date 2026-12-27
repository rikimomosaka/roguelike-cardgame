using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Controllers;

public sealed record ImportDefinition(WorkItem[] Items, WorkItem Target, string FileName, string Text);

[ApiController, Route("api/v1/admin")]
public sealed class AdminController(AdminWorkspace workspace, DataCatalogProvider provider) : ControllerBase
{
    [HttpGet("work")]
    public IActionResult Work() => Run(() => new { work = workspace.Work(), meta = DevContentController.Metadata(false) });

    [HttpPost("draft"), HttpPost("review"), HttpPost("apply")]
    public IActionResult Save(EditBatch input) => Run(() => workspace.Change(Request.Path.Value!.TrimEnd('/').Split('/').Last(), input));

    [HttpPost("import")]
    public IActionResult Import(ImportDefinition input) => Run(() =>
    {
        var target = input.Target;
        if (!AuthoringCandidate.IsActorDocument(target.Kind) && !AuthoringCandidate.IsInventory(target.Kind) && target.Kind is not ("events" or "cards") || input.FileName != target.Id + ".json" || input.Text.Length > 1_000_000)
            throw new InvalidDataException("選んだ文書と同じ ID の JSON ファイルを指定してください。");
        var document = JsonNode.Parse(input.Text, documentOptions: new JsonDocumentOptions
            { MaxDepth = 40, AllowDuplicateProperties = false })?.AsObject()
            ?? throw new InvalidDataException("文書が空です。");
        var candidate = target with { Document = document, Successor = null, Publish = false };
        workspace.Preview([..input.Items.Where(i => i.Key != target.Key), candidate]);
        return candidate;
    });

    [HttpPost("preview")]
    public IActionResult Preview(EditBatch input) => Run(() =>
    {
        var data = workspace.Preview(input.Items);
        return Display(data, provider.Current, workspace);
    });

    internal static object Display(AdminCandidate data, DataCatalog basis, AdminWorkspace workspace)
    {
        var catalog = new CatalogController(data.Catalog);
        object? Value(IActionResult result) => ((OkObjectResult)result).Value;
        return new { cards = Value(catalog.GetCards()), data.Art,
            inventory = data.Documents.Where(i => AuthoringCandidate.IsInventory(i.Kind)).Select(i => i.Key),
            reserved = RoguelikeCardGame.Core.Relics.RelicPoolHelper.GetActStartReservedIds(data.Catalog),
            startingPools = data.Catalog.ActStartRelicPools,
            ordinaryRelics = RoguelikeCardGame.Core.Relics.RelicPoolHelper.GetNormalAcquisitionRelics(data.Catalog).Select(r => r.Id),
            bestiary = BestiaryController.Describe(data.Catalog, RoguelikeCardGame.Core.Bestiary.BestiaryState.Empty,
                new CharacterAvailability([]), preview: true),
            selectable = data.Catalog.Characters.Values.Where(workspace.Playable).Select(h => h.Id).ToArray(),
            catalogs = new Dictionary<string,object?> {
                ["summon-cards"] = Value(catalog.GetSummonCards()), ["characters"] = Value(catalog.GetCharacters()),
                ["units"] = Value(catalog.GetUnits()), ["enemies"] = Value(catalog.GetEnemies()),
                ["relics"] = Value(catalog.GetRelics()), ["potions"] = Value(catalog.GetPotions()),
                ["events"] = Value(catalog.GetEvents())
            },
            before = AuthoringCandidate.Counts(basis), after = AuthoringCandidate.Counts(data.Catalog) };
    }

    [HttpPost("trial")]
    public async Task<IActionResult> Trial(TrialRequest input, [FromServices] AdminTrial trial, CancellationToken ct)
    {
        try { return Ok(await trial.Replay(input, ct)); }
        catch (Exception e) when (e is not OperationCanceledException and not OutOfMemoryException)
        { return BadRequest(new { error = e.Message }); }
    }

    private IActionResult Run(Func<object> action)
    {
        try { return Ok(action()); }
        catch (WorkspaceConflict e) { return Conflict(new { error = e.Message }); }
        catch (IOException) { return BadRequest(new { error = "管理ファイルを確認してください。保存先または画像が不正です。" }); }
        catch (Exception e) when (e is not OutOfMemoryException and not OperationCanceledException)
        { return BadRequest(new { error = e.Message }); }
    }
}
