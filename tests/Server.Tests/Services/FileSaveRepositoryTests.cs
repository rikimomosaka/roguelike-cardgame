using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Options;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Services.FileBacked;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Services;

public class FileSaveRepositoryTests : IDisposable
{
    private readonly string _tempRoot;
    private readonly DataCatalog _catalog = EmbeddedDataLoader.LoadCatalog();
    private readonly FileSaveRepository _repo;
    private static readonly DateTimeOffset FixedNow = new(2026, 4, 20, 12, 0, 0, TimeSpan.Zero);

    public FileSaveRepositoryTests()
    {
        _tempRoot = Path.Combine(Path.GetTempPath(), "rcg-save-tests-" + Guid.NewGuid().ToString("N"));
        var options = Options.Create(new DataStorageOptions { RootDirectory = _tempRoot });
        _repo = new FileSaveRepository(options);
    }

    public void Dispose()
    {
        if (Directory.Exists(_tempRoot)) Directory.Delete(_tempRoot, recursive: true);
    }

    private RunState FreshRun(ulong seed = 42UL) =>
        RunState.NewSoloRun(
            _catalog,
            rngSeed: seed,
            startNodeId: 0,
            unknownResolutions: System.Collections.Immutable.ImmutableDictionary<int, RoguelikeCardGame.Core.Map.TileKind>.Empty,
            encounterQueueWeak: System.Collections.Immutable.ImmutableArray<string>.Empty,
            encounterQueueStrong: System.Collections.Immutable.ImmutableArray<string>.Empty,
            encounterQueueElite: System.Collections.Immutable.ImmutableArray<string>.Empty,
            encounterQueueBoss: System.Collections.Immutable.ImmutableArray<string>.Empty,
            nowUtc: FixedNow);

    [Fact]
    public async Task ShareCheck_ReadsOldSoloAndRoomWithoutRestoringOrMigratingFiles()
    {
        await _repo.SaveAsync("solo", FreshRun(), CancellationToken.None);
        var path = Path.Combine(_tempRoot, "saves", "solo.json");
        var old = System.Text.Json.Nodes.JsonNode.Parse(await File.ReadAllTextAsync(path))!;
        old["schemaVersion"] = 11;
        var json = old.ToJsonString();
        await File.WriteAllTextAsync(path, json);
        File.Copy(path, path + ".bak");
        File.Copy(path, Path.Combine(_tempRoot, "saves", "host~room.json"));
        var output = new StringWriter();

        Assert.Equal(0, ShareSaveCheck.Run(_tempRoot, output));
        Assert.Contains("saves: 2", output.ToString());
        Assert.Contains("saves.bak: 1", output.ToString());
        Assert.Equal(json, await File.ReadAllTextAsync(path));
        Assert.Equal(json, await File.ReadAllTextAsync(path + ".bak"));

        await File.WriteAllTextAsync(path + ".bak", "null");
        output = new StringWriter();
        Assert.NotEqual(0, ShareSaveCheck.Run(_tempRoot, output));
        Assert.Contains("saves.bak: 1 (failed: 1)", output.ToString());
        Assert.Equal(json, await File.ReadAllTextAsync(path));
    }

    [Fact]
    public async Task ShareCheck_ReportsAllFailuresByKindWithoutLeakingNamesOrHealingFromBackup()
    {
        await _repo.SaveAsync("private-name", FreshRun(), CancellationToken.None);
        var path = Path.Combine(_tempRoot, "saves", "private-name.json");
        File.Copy(path, path + ".bak");
        await File.WriteAllTextAsync(path, "private-contents");
        foreach (var kind in new[] { "accounts", "bestiary", "history/private-name", "rooms", "audio_settings", "tutorial" })
        {
            var directory = Directory.CreateDirectory(Path.Combine(_tempRoot, kind));
            await File.WriteAllTextAsync(Path.Combine(directory.FullName, "private-name.json"), "null");
        }
        var output = new StringWriter();
        Assert.NotEqual(0, ShareSaveCheck.Run(_tempRoot, output));
        foreach (var kind in new[] { "saves", "accounts", "bestiary", "history", "rooms", "audio_settings", "tutorial" })
            Assert.Contains($"{kind}: 1 (failed: 1)", output.ToString());
        Assert.DoesNotContain("private", output.ToString());
        Assert.Equal("private-contents", await File.ReadAllTextAsync(path));
    }

    [Fact]
    public void ShareCheck_ReadsLegacyHistoryAndRejectsUnsupportedRecordsInsteadOfSkippingThem()
    {
        var history = Directory.CreateDirectory(Path.Combine(_tempRoot, "history", "owner"));
        var path = Path.Combine(history.FullName, "old.json");
        const string legacy = """{"schemaVersion":1,"runId":"old"}""";
        File.WriteAllText(path, legacy);
        Assert.Equal(0, ShareSaveCheck.Run(_tempRoot, TextWriter.Null));
        Assert.Equal(legacy, File.ReadAllText(path));

        File.WriteAllText(Path.Combine(history.FullName, "new.json"), """{"schemaVersion":999}""");
        var output = new StringWriter();
        Assert.NotEqual(0, ShareSaveCheck.Run(_tempRoot, output));
        Assert.Contains("history: 2 (failed: 1)", output.ToString());
    }

    [Fact]
    public void ShareCheck_RejectsMissingDirectoryButAcceptsNewEmptyStorage()
    {
        Assert.NotEqual(0, ShareSaveCheck.Run(Path.Combine(_tempRoot, "missing"), TextWriter.Null));
        Assert.Equal(0, ShareSaveCheck.Run(_tempRoot, TextWriter.Null));
    }

    [Fact]
    public async Task Save_CreatesFileUnderSavesSubdir()
    {
        await _repo.SaveAsync("player-001", FreshRun(), CancellationToken.None);
        var expected = Path.Combine(_tempRoot, "saves", "player-001.json");
        Assert.True(File.Exists(expected));
    }

    [Fact]
    public async Task TryLoad_AfterSave_ReturnsEquivalentState()
    {
        var original = FreshRun(seed: 777UL);
        await _repo.SaveAsync("player-002", original, CancellationToken.None);

        var restored = await _repo.TryLoadAsync("player-002", CancellationToken.None);
        Assert.NotNull(restored);
        Assert.Equal(original.RngSeed, restored!.RngSeed);
        Assert.Equal(original.MaxHp, restored.MaxHp);
        Assert.Equal(original.Deck.AsEnumerable(), restored.Deck.AsEnumerable());
    }

    [Fact]
    public async Task TryLoad_MissingAccount_ReturnsNull()
    {
        Assert.Null(await _repo.TryLoadAsync("never-saved", CancellationToken.None));
    }

    [Fact]
    public async Task Save_OverwritesExistingFile()
    {
        await _repo.SaveAsync("p", FreshRun(seed: 1UL), CancellationToken.None);
        await _repo.SaveAsync("p", FreshRun(seed: 2UL), CancellationToken.None);

        var state = await _repo.TryLoadAsync("p", CancellationToken.None);
        Assert.NotNull(state);
        Assert.Equal(2UL, state!.RngSeed);
    }

    [Fact]
    public async Task Delete_ExistingAccount_RemovesFile()
    {
        await _repo.SaveAsync("to-delete", FreshRun(seed: 1), CancellationToken.None);
        await _repo.SaveAsync("to-delete", FreshRun(seed: 2), CancellationToken.None);
        var path = Path.Combine(_tempRoot, "saves", "to-delete.json");
        var backup = path + ".bak";
        Assert.True(File.Exists(path));
        Assert.True(File.Exists(backup));

        await _repo.DeleteAsync("to-delete", CancellationToken.None);

        Assert.False(File.Exists(path));
        Assert.False(File.Exists(backup));
        Assert.Null(await _repo.TryLoadAsync("to-delete", CancellationToken.None));
    }

    [Fact]
    public async Task Delete_MissingAccount_IsNoOp()
    {
        await _repo.DeleteAsync("never-existed", CancellationToken.None);
    }

    [Fact]
    public async Task Save_DoesNotLeaveTmpFile()
    {
        await _repo.SaveAsync("tidy", FreshRun(), CancellationToken.None);
        var saves = Path.Combine(_tempRoot, "saves");
        Assert.Empty(Directory.GetFiles(saves, "tidy.json.tmp.*"));
    }

    [Fact]
    public async Task Save_InvalidState_ThrowsAndPreservesExistingSave()
    {
        await _repo.SaveAsync("valid", FreshRun(seed: 10), CancellationToken.None);
        var invalid = FreshRun(seed: 20) with { Backpack = Core.BackpackState.Empty with { Width = 2 } };

        await Assert.ThrowsAsync<RunStateSerializerException>(() =>
            _repo.SaveAsync("valid", invalid, CancellationToken.None));

        var loaded = await _repo.TryLoadAsync("valid", CancellationToken.None);
        Assert.NotNull(loaded);
        Assert.Equal(10UL, loaded!.RngSeed);
    }

    [Fact]
    public async Task TryLoad_CorruptPrimary_RecoversValidBackupAndHealsPrimary()
    {
        await _repo.SaveAsync("recover", FreshRun(seed: 100), CancellationToken.None);
        await _repo.SaveAsync("recover", FreshRun(seed: 200), CancellationToken.None);
        var primary = Path.Combine(_tempRoot, "saves", "recover.json");
        await File.WriteAllTextAsync(primary, "{ corrupt", CancellationToken.None);

        var recovered = await _repo.TryLoadAsync("recover", CancellationToken.None);

        Assert.NotNull(recovered);
        Assert.Equal(100UL, recovered!.RngSeed);
        var healedJson = await File.ReadAllTextAsync(primary, CancellationToken.None);
        Assert.Equal(100UL, RunStateSerializer.Deserialize(healedJson).RngSeed);
    }

    [Fact]
    public async Task TryLoad_MissingPrimary_RecoversBackup()
    {
        await _repo.SaveAsync("recover-missing", FreshRun(seed: 1), CancellationToken.None);
        await _repo.SaveAsync("recover-missing", FreshRun(seed: 2), CancellationToken.None);
        var primary = Path.Combine(_tempRoot, "saves", "recover-missing.json");
        File.Delete(primary);

        var recovered = await _repo.TryLoadAsync("recover-missing", CancellationToken.None);

        Assert.NotNull(recovered);
        Assert.Equal(1UL, recovered!.RngSeed);
        Assert.True(File.Exists(primary));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("../escape")]
    [InlineData("has/slash")]
    [InlineData("has\\backslash")]
    public async Task InvalidAccountId_Throws(string bad)
    {
        await Assert.ThrowsAsync<ArgumentException>(() =>
            _repo.SaveAsync(bad, FreshRun(), CancellationToken.None));
        await Assert.ThrowsAsync<ArgumentException>(() =>
            _repo.TryLoadAsync(bad, CancellationToken.None));
        await Assert.ThrowsAsync<ArgumentException>(() =>
            _repo.DeleteAsync(bad, CancellationToken.None));
    }

    [Fact]
    public async Task TryLoad_UnsupportedSave_ThrowsInsteadOfLookingLikeNoSave()
    {
        Directory.CreateDirectory(Path.Combine(_tempRoot, "saves"));
        var v1 = "{\"schemaVersion\":1,\"currentAct\":1,\"currentTileIndex\":0,\"currentHp\":80,\"maxHp\":80,\"gold\":99,\"deck\":[],\"relics\":[],\"potions\":[],\"playSeconds\":0,\"rngSeed\":0,\"savedAtUtc\":\"2026-04-21T00:00:00+00:00\",\"progress\":\"InProgress\"}";
        await File.WriteAllTextAsync(Path.Combine(_tempRoot, "saves", "v1user.json"), v1);
        await Assert.ThrowsAsync<FileSaveRepositoryException>(() =>
            _repo.TryLoadAsync("v1user", CancellationToken.None));
    }

    [Fact]
    public async Task TryLoad_WhenPrimaryAndBackupAreCorrupt_Throws()
    {
        await _repo.SaveAsync("both-corrupt", FreshRun(seed: 1), CancellationToken.None);
        await _repo.SaveAsync("both-corrupt", FreshRun(seed: 2), CancellationToken.None);
        var primary = Path.Combine(_tempRoot, "saves", "both-corrupt.json");
        await File.WriteAllTextAsync(primary, "{ corrupt");
        await File.WriteAllTextAsync(primary + ".bak", "{ also-corrupt");

        await Assert.ThrowsAsync<FileSaveRepositoryException>(() =>
            _repo.TryLoadAsync("both-corrupt", CancellationToken.None));
    }

    // セーブの書き込み（ファイルの置き換え）は、同じ時に誰かがそのファイルを読んでいると Windows では失敗する。
    // 画面の読み直しと戦闘終了の確定が重なった時などに起きるので、少し待ってやり直す（2026-12-06）。
    [Fact]
    public async Task Save_RetriesWhileTheFileIsBrieflyOpenForReading()
    {
        await _repo.SaveAsync("busy-read", FreshRun(seed: 1UL), CancellationToken.None);
        var path = Path.Combine(_tempRoot, "saves", "busy-read.json");

        var reader = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
        var release = Task.Run(async () =>
        {
            await Task.Delay(60);
            reader.Dispose();
        });
        await _repo.SaveAsync("busy-read", FreshRun(seed: 2UL), CancellationToken.None);
        await release;

        var loaded = await _repo.TryLoadAsync("busy-read", CancellationToken.None);
        Assert.Equal(2UL, loaded!.RngSeed);
    }

    // 読み込み中でも、書き込み（置き換え）を邪魔しない: 読み込みと書き込みを同時に何度も走らせても、どちらも失敗しない。
    [Fact]
    public async Task ConcurrentLoadsAndSaves_NeverFail()
    {
        await _repo.SaveAsync("busy-both", FreshRun(seed: 1UL), CancellationToken.None);

        var writer = Task.Run(async () =>
        {
            for (ulong i = 2; i < 40; i++)
                await _repo.SaveAsync("busy-both", FreshRun(seed: i), CancellationToken.None);
        });
        var readers = Enumerable.Range(0, 4).Select(_ => Task.Run(async () =>
        {
            for (int i = 0; i < 60; i++)
                Assert.NotNull(await _repo.TryLoadAsync("busy-both", CancellationToken.None));
        })).ToArray();

        await Task.WhenAll(readers.Append(writer));
        var loaded = await _repo.TryLoadAsync("busy-both", CancellationToken.None);
        Assert.Equal(39UL, loaded!.RngSeed);
    }
}
