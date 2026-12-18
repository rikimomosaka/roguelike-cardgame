using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Tests.Battle.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>使える呪い（2026-12-05 に足した 5 枚）を実際の戦闘で使った時の動き。組込データの定義をそのまま使う。</summary>
public class CurseCardBattleTests
{
    private static readonly DataCatalog Embedded = EmbeddedDataLoader.LoadCatalog();
    private static IRng Rng() => new FakeRng(new int[50], new double[0]);

    private static (BattleState before, BattleState after) Play(string curseId, params string[] otherHandCardIds)
    {
        var cards = new[] { curseId }.Concat(otherHandCardIds).Distinct().Select(id => Embedded.Cards[id]).ToArray();
        var catalog = BattleFixtures.MinimalCatalog(cards: cards);
        var hand = new[] { BattleFixtures.MakeBattleCard(curseId, "curse") }
            .Concat(otherHandCardIds.Select((id, index) => BattleFixtures.MakeBattleCard(id, $"other{index}")))
            .ToImmutableArray();
        var state = BattleFixtures.MinimalState(allies: ImmutableArray.Create(BattleFixtures.Hero()), hand: hand);
        var (after, _) = BattleEngine.PlayCard(state, 0, 0, null, Rng(), catalog);
        return (state, after);
    }

    private static void AssertSpentAndExhausted(BattleState before, BattleState after, int cost)
    {
        Assert.Equal(before.Energy - cost, after.Energy);
        // 喪失: 手札からも捨て札からも消え、除外に入る。
        Assert.DoesNotContain(after.Hand, card => card.InstanceId == "curse");
        Assert.DoesNotContain(after.DiscardPile, card => card.InstanceId == "curse");
        Assert.Contains(after.ExhaustPile, card => card.InstanceId == "curse");
    }

    [Fact]
    public void Ache_can_be_discarded_for_one_energy_to_avoid_ten_damage_at_turn_end()
    {
        var (before, after) = Play("curse_ache");
        Assert.Equal(before.Energy - 1, after.Energy);
        Assert.Contains(after.DiscardPile, card => card.InstanceId == "curse");
        Assert.Equal(before.Allies[0].CurrentHp, after.Allies[0].CurrentHp);

        var (held, _) = BattleEngine.EndTurn(before, Rng(), Embedded);
        var (played, _) = BattleEngine.EndTurn(after, Rng(), Embedded);
        Assert.Equal(played.Allies[0].CurrentHp - 10, held.Allies[0].CurrentHp);
    }

    [Theory]
    [InlineData("curse_vertigo", "weak", 2)]
    [InlineData("curse_dread", "vulnerable", 2)]
    [InlineData("curse_avarice", "handCostIncrease", 2)]
    public void Free_curses_put_a_debuff_on_the_player(string curseId, string status, int amount)
    {
        var (before, after) = Play(curseId);
        AssertSpentAndExhausted(before, after, 0);
        Assert.Equal(amount, after.Allies[0].GetStatus(status));
    }

    [Fact]
    public void Oblivion_costs_one_energy_and_discards_another_card_from_hand()
    {
        var (before, after) = Play("curse_oblivion", "curse_regret");
        AssertSpentAndExhausted(before, after, 1);
        Assert.Empty(after.Hand);
        Assert.Contains(after.DiscardPile, card => card.InstanceId == "other0");
    }
}
