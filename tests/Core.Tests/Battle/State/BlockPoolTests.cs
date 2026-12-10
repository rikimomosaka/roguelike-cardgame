using RoguelikeCardGame.Core.Battle.State;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.State;

public class BlockPoolTests
{
    [Fact] public void Empty_is_zero()
    {
        var p = BlockPool.Empty;
        Assert.Equal(0, p.Sum);
        Assert.Equal(0, p.AddCount);
    }

    [Fact] public void Add_increments_sum_and_addcount()
    {
        var p = BlockPool.Empty.Add(5).Add(3);
        Assert.Equal(8, p.Sum);
        Assert.Equal(2, p.AddCount);
    }

    [Fact] public void Display_no_dex_returns_sum()
    {
        var p = BlockPool.Empty.Add(5).Add(3);
        Assert.Equal(8, p.Display(dexterity: 0));
    }

    [Fact] public void Display_dex_adds_per_addcount()
    {
        // Sum=8, AddCount=2, dex=3 → 8 + 2*3 = 14
        var p = BlockPool.Empty.Add(5).Add(3);
        Assert.Equal(14, p.Display(dexterity: 3));
    }

    [Fact] public void Display_zero_when_empty()
    {
        Assert.Equal(0, BlockPool.Empty.Display(dexterity: 10));
    }

    [Fact] public void Consume_with_dex_uses_display()
    {
        // Sum=5, AddCount=2, dex=3 → Display=11、Consume(4) で残量 7
        var p = BlockPool.Empty.Add(2).Add(3);
        var after = p.Consume(incomingAttack: 4, dexterity: 3);
        // 残りは確定したブロック（守勢の遡及も位相の倍率も、もう掛からない）。
        Assert.Equal(7, after.Fixed);
        Assert.Equal(0, after.Sum);
        Assert.Equal(0, after.AddCount);
        Assert.Equal(7, after.Display(dexterity: 3));
    }

    [Fact] public void Phase_scales_gained_block_but_not_the_settled_part()
    {
        var gained = BlockPool.Empty.Add(13);
        Assert.Equal(19, gained.Display(0, ActorPhase.Calm));     // 13 × 1.5 = 19.5 → 19
        Assert.Equal(6, gained.Display(0, ActorPhase.Motion));    // 13 × 0.5 = 6.5 → 6
        Assert.Equal(13, gained.Display(0, ActorPhase.None));

        var settled = BlockPool.Settled(10).Add(4);
        Assert.Equal(16, settled.Display(0, ActorPhase.Calm));    // 10 + 4 × 1.5
        Assert.Equal(12, settled.Display(0, ActorPhase.Motion));  // 10 + 4 × 0.5
    }

    [Fact] public void Consume_in_a_phase_settles_what_is_left()
    {
        var after = BlockPool.Empty.Add(12).Consume(incomingAttack: 6, dexterity: 0, ActorPhase.Calm);
        Assert.Equal(12, after.Display(0, ActorPhase.Calm));
        Assert.Equal(12, after.Display(0, ActorPhase.None));
    }

    [Fact] public void Consume_dex_overflow_clamps_to_zero()
    {
        // Display=8, attack=20 → 0
        // Sum=5, AddCount=1, dex=3 → Display=5+3=8、attack=20 → 0
        var p2 = BlockPool.Empty.Add(5);
        var after = p2.Consume(incomingAttack: 20, dexterity: 3);
        Assert.Equal(0, after.Display(dexterity: 3));
        Assert.Equal(0, after.AddCount);
    }

    [Fact] public void Consume_with_zero_dex_matches_old_behavior()
    {
        // dex=0 で呼べば旧 Consume(int) と等価
        var p = BlockPool.Empty.Add(5).Add(5); // Sum=10, AddCount=2
        var after = p.Consume(incomingAttack: 3, dexterity: 0);
        Assert.Equal(7, after.Display(dexterity: 0));
        Assert.Equal(0, after.AddCount);
    }
}
