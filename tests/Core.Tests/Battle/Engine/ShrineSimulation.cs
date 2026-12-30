using System.Text.Json;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public sealed partial class StrikerBattleSimulationTests
{
    // 戦闘の乱数と報酬の乱数を分け、同じ初手条件で初期・育成を比べる。
    private static RunState ShrineBossDeck(string character, ulong seed)
    {
        var run = NewRun(character, seed);
        var rng = new SequentialRng(seed);
        foreach (var encounter in new[] { "enc_w_beat", "enc_w_dew", "enc_s_tithe", "enc_s_wind", "enc_e_harp" })
        {
            run = PartyNodeFlow.GenerateBattleRewards(run, Catalog.Encounters[encounter].Pool,
                Catalog.RewardTables["act1"], Catalog, rng);
            var pick = run.ActiveReward!.CardChoices.OrderByDescending(id => Catalog.Cards[id].Rarity).First();
            run = RewardApplier.Proceed(RewardApplier.PickCard(run, pick, Catalog));
        }
        var deck = run.Deck.ToBuilder();
        foreach (int i in Enumerable.Range(0, deck.Count).Reverse()
                     .Where(i => !deck[i].Upgraded && Catalog.Cards[deck[i].Id].IsUpgradable).Take(2))
            deck[i] = deck[i] with { Upgraded = true };
        return RunPartyAccess.CaptureRootIntoHost(run with { Deck = deck.ToImmutable() });
    }

    [Fact]
    public void Shrine_battle_rows()
    {
        if (Environment.GetEnvironmentVariable("RCG_SHRINE_OUT") is not { Length: > 0 } path) return;
        bool all = Environment.GetEnvironmentVariable("RCG_SHRINE_ALL") == "1";
        var roster = all ? Catalog.Characters.Values.Where(c => !c.Hidden).Select(c => c.Id).Order().ToArray() : Strikers;
        var jobs = (from encounter in FirstActEncounters()
                    from character in roster
                    from i in Enumerable.Range(0, RunsOr(8))
                    from grown in new[] { false, true }
                    where !grown || Strikers.Contains(character) && encounter.StartsWith("enc_b_", StringComparison.Ordinal)
                    select (encounter, character, seed: 7919UL + (ulong)i * 104729, grown)).ToArray();
        var rows = new string[jobs.Length];
        Parallel.For(0, rows.Length, new ParallelOptions { MaxDegreeOfParallelism = all ? 6 : 4 }, i =>
        {
            var (encounter, character, seed, grown) = jobs[i];
            var run = grown ? ShrineBossDeck(character, seed) : NewRun(character, seed);
            var result = Simulate(character, encounter, seed, prepared: run);
            rows[i] = JsonSerializer.Serialize(new { encounter, character, seed, grown, run.Deck, result });
        });
        File.WriteAllLines(path, rows);
    }
}
