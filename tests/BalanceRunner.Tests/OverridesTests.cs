using System.Text.Json.Nodes;
using RoguelikeCardGame.Core.Data;

namespace BalanceRunner.Tests;

public sealed class OverridesTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "rcg-overrides-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_root)) Directory.Delete(_root, recursive: true);
    }

    private void Write(string kind, string file, string json)
    {
        Directory.CreateDirectory(Path.Combine(_root, kind));
        File.WriteAllText(Path.Combine(_root, kind, file), json);
    }

    private static JsonNode Brute()
    {
        using var input = typeof(DataCatalog).Assembly
            .GetManifestResourceStream("RoguelikeCardGame.Core.Data.Enemies.act3_brute.json")!;
        return JsonNode.Parse(input)!;
    }

    [Fact]
    public void Only_the_overridden_definition_changes()
    {
        var brute = Brute();
        brute["drawPerTurn"] = 2;
        Write("enemies", "act3_brute.json", brute.ToJsonString());

        var loaded = Overrides.Load(_root);

        Assert.Equal(2, loaded.Data.Enemies["act3_brute"].DrawPerTurn);
        Assert.Equal(1, RunnerTests.Data.Enemies["act3_brute"].DrawPerTurn);
        Assert.Equal(RunnerTests.Data.Enemies.Count, loaded.Data.Enemies.Count);
        Assert.Equal("enemies/act3_brute.json", Assert.Single(loaded.Files));

        brute["drawPerTurn"] = 3;
        Write("enemies", "act3_brute.json", brute.ToJsonString());
        Assert.NotEqual(loaded.Sha256, Overrides.Load(_root).Sha256);
    }

    [Fact]
    public void An_override_that_would_be_ignored_stops_the_run()
    {
        Assert.Throws<ArgumentException>(() => Overrides.Load(_root)); // フォルダーが無い

        Write("cards", "typo.json", """{ "id": "no_such_card", "versions": [] }""");
        Assert.ThrowsAny<Exception>(() => Overrides.Load(_root)); // 知らない ID

        File.WriteAllText(Path.Combine(_root, "cards", "typo.json"), "{ broken");
        Assert.Throws<ArgumentException>(() => Overrides.Load(_root)); // 壊れた JSON

        File.Delete(Path.Combine(_root, "cards", "typo.json"));
        Assert.Throws<ArgumentException>(() => Overrides.Load(_root)); // 1 つも無い

        Write("enemy", "act3_brute.json", Brute().ToJsonString());
        Assert.Throws<ArgumentException>(() => Overrides.Load(_root)); // フォルダー名の誤り
    }
}
