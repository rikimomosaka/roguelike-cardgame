using Xunit;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Core.Run;
using System.Text.Json.Nodes;

namespace RoguelikeCardGame.Core.Tests.Run;

public class BackpackTests
{
    [Fact]
    public void RealContentAndExpansionPreserveBottomLeftCoordinates()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        Assert.Equal(15, catalog.Potions.Values.Count(p => p.IsPotion));
        Assert.All(catalog.Potions.Values, p => Assert.Equal(p.IsPotion ? "#/#" : "#", p.Shape));
        Assert.Equal(3, catalog.Potions.Values.Count(p => !p.IsPotion));
        var run = TestRunStates.FreshDefault(catalog) with
        {
            Backpack = BackpackState.FromItems(["health_potion"]),
        };
        var right = global::RoguelikeCardGame.Core.Relics.NonBattleRelicEffects.ApplyOnPickup(run, "wide_backpack", catalog);
        var top = global::RoguelikeCardGame.Core.Relics.NonBattleRelicEffects.ApplyOnPickup(right, "tall_backpack", catalog);
        Assert.Equal((4, 3), (right.Backpack.Width, right.Backpack.Height));
        Assert.Equal((4, 4), (top.Backpack.Width, top.Backpack.Height));
        Assert.Equal(run.Backpack.Get(1), top.Backpack.Get(1));
        Assert.Throws<InvalidOperationException>(() => top.Backpack.Expand(false, 6));
    }

    [Fact]
    public void MovesCountRealCellsAndMarkCardOnlyOnce()
    {
        var b = BackpackState.Empty.ReceiveCard(new CardInstance("test", true));
        Assert.False(b.Get(1).Consumable);
        b = b.Move(1, new(0, 0)).Receive("p", "#/#", true, Receipt.Event).Move(2, new(2, 0));
        Assert.Equal(1, b.FreeCells);
        Assert.Throws<InvalidOperationException>(() => b.Move(2, new(1, 0)));
        Assert.Throws<InvalidOperationException>(() => b.Move(2, new(2, 2)));
        Assert.Throws<InvalidOperationException>(() => b.Move(2, new(2, 0, 1)));
        b = b.Move(1, null);
        Assert.True(b.Get(1).Consumable);
        Assert.True(b.Get(1).Card!.Upgraded);
        Assert.Equal(7, b.FreeCells);
        Assert.Throws<InvalidOperationException>(() => b.Close([]));
        Assert.Single(b.Close([1]).Items);
    }

    [Fact]
    public void NonRectangularShapeAndRotation()
    {
        Assert.False(PackShape.Valid("#./.#"));
        Assert.False(PackShape.Valid("#..#"));
        Assert.True(PackShape.Valid("##/#."));
        Assert.Equal(3, PackShape.Cells("##/#.", 1).Distinct().Count());
        var b = BackpackState.Empty.Receive("x", "##/#.", false, Receipt.Event).Move(1, new(0, 0));
        Assert.Equal(6, b.FreeCells);
        Assert.True(b.CanPlace("#", new(1, 0)));
    }

    [Fact]
    public void CpuRestoresLastCompleteLayoutWithoutResurrectingUsedItems()
    {
        var b = BackpackState.Empty.ReceiveCard(new("test")).Move(1, new(0, 0)).Close([])
            .Receive("p", "#/#", true, Receipt.Event).Move(2, new(2, 0)).Close([])
            .Move(1, null).Move(2, new(1, 0))
            .Receive("new", "#/#", true, Receipt.Event).Move(3, new(0, 0));
        var restored = b.SettleCpu();
        Assert.Equal(new PackPosition(0, 0), restored.Get(1).Position);
        Assert.Equal(new PackPosition(2, 0), restored.Get(2).Position);
        Assert.Equal(2, restored.Items.Length);
        Assert.DoesNotContain(b.Remove(2).SettleCpu().Items, i => i.Id == 2);
    }

    [Fact]
    public void OldPossessionsRemovedAndNewOutsideItemsSurviveReload()
    {
        var s = TestRunStates.FreshDefault(EmbeddedDataLoader.LoadCatalog());
        var json = JsonNode.Parse(RunStateSerializer.Serialize(s))!;
        json["schemaVersion"] = 10;
        foreach (var node in new[] { json, json["partyMembers"]![0]! })
        {
            node.AsObject().Remove("backpack");
            node["potions"] = new JsonArray("health_potion+", "", "", "");
            node["potionSlotCount"] = 4;
        }
        s = RunStateSerializer.Deserialize(json.ToJsonString());
        Assert.Equal(9, s.Backpack.FreeCells);
        Assert.Empty(s.PartyMembers[0].Backpack.Items);
        s = s with { Backpack = s.Backpack.Receive("health_potion", "#/#", true, Receipt.Merchant) };
        var resumed = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(s));
        Assert.True(resumed.Backpack.NeedsSorting);
        Assert.Null(Assert.Single(resumed.PartyMembers[0].Backpack.Items).Position);
    }
}
