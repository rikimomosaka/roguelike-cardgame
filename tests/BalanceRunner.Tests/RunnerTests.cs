using System.Text.Json;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Run.Cpu;

namespace BalanceRunner.Tests;

public class RunnerTests
{
    internal static readonly DataCatalog Data = EmbeddedDataLoader.LoadCatalog();

    [Fact]
    public void Departure_is_fixed_before_walking_and_duplicate_seeds_are_rejected()
    {
        var jobs = Batch.Prepare(Data, ["default"], ["Skip", "Random", "Highest"], 2, 7919);
        Assert.Equal(6, jobs.Count);
        Assert.Equal(6, jobs.Select(j => j.Info.JobId).Distinct().Count());
        foreach (var j in jobs)
        {
            Assert.Null(j.Info.Error);
            Assert.Equal(j.Walker!.State.RngSeed, j.Info.ActualSeed);
            Assert.Equal((ulong)(j.Info.RequestedSeed + j.Info.Attempts - 1), j.Info.ActualSeed);
        }
        Assert.Throws<ArgumentException>(() => Batch.Prepare(Data, ["default"], ["Skip", "Skip"], 1, 7919));
    }

    [Fact]
    public void Avoids_a_later_elite_using_only_the_visible_map()
    {
        VisibleNode[] nodes = [new(1, 1, TileKind.Enemy, [3]), new(2, 1, TileKind.Enemy, [4]),
            new(3, 2, TileKind.Elite, []), new(4, 2, TileKind.Unknown, [])];
        var view = new VisibleRun("default", 1, 0, 50, 50, 0, [], [], [], JsonSerializer.Serialize(nodes, Batch.Json));
        var result = new Baseline("Skip", Data).Choose(view, new("route", 1, 1, "0"),
            [new("1", "route", ""), new("2", "route", "")], new ChoiceRandom(0));
        Assert.Equal("2", result.MoveId);
    }

    [Fact]
    public void All_baselines_reach_a_terminal_result_with_short_battle_search()
    {
        using var scope = CpuSearchLimits.Use(CpuSearchLimits.GreedyOnly with { ThrowOnSearchError = true });
        var jobs = Batch.Prepare(Data, ["default"], ["Skip", "Random", "Highest"], 1, 7919);
        foreach (var job in jobs)
            Assert.Contains(job.Walker!.Walk(), new[] { "victory", "defeat", "capped" });
    }
}
