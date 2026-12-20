using System.Linq;
using RoguelikeCardGame.Core.Data;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Data;

public sealed class CharacterFoundationJsonTests
{
    [Fact]
    public void Parse_reads_turn_resources_and_data_driven_trait()
    {
        var json = """
        {"id":"c","name":"c","maxHp":50,"startingGold":0,"potionSlotCount":3,
         "deck":["strike"],"energyPerTurn":4,"drawPerTurn":6,
         "trait":{"id":"combo_flash","name":"Combo Flash",
          "trigger":"OnComboReached","threshold":4,"usesPerTurn":1,
          "description":"Trigger once after reaching four combo.",
          "effects":[{"action":"buff","scope":"self","amount":1,"name":"afterimage"}]}}
        """;

        var def = CharacterJsonLoader.Parse(json);

        Assert.Equal(4, def.EnergyPerTurn);
        Assert.Equal(6, def.DrawPerTurn);
        var trait = Assert.IsType<CharacterTraitDefinition>(def.Trait);
        Assert.Equal("combo_flash", trait.Id);
        Assert.Equal(CharacterTraitTrigger.OnComboReached, trait.Trigger);
        Assert.Equal(4, trait.Threshold);
        Assert.Equal(1, trait.UsesPerTurn);
        Assert.True(trait.HasPerTurnLimit);
        Assert.Equal("afterimage", Assert.Single(trait.Effects).Name);
    }

    [Fact]
    public void Parse_missing_turn_resources_use_current_solo_defaults()
    {
        var json = """
        {"id":"c","name":"c","maxHp":50,"startingGold":0,"potionSlotCount":3,
         "deck":["strike"]}
        """;

        var def = CharacterJsonLoader.Parse(json);

        Assert.Equal(3, def.EnergyPerTurn);
        Assert.Equal(5, def.DrawPerTurn);
        Assert.Null(def.Trait);
    }

    [Theory]
    [InlineData("energyPerTurn")]
    [InlineData("drawPerTurn")]
    public void Parse_rejects_negative_turn_resource(string property)
    {
        var json = $$"""
        {"id":"c","name":"c","maxHp":50,"startingGold":0,"potionSlotCount":3,
         "deck":["strike"],"{{property}}":-1}
        """;

        Assert.Throws<CharacterJsonException>(() => CharacterJsonLoader.Parse(json));
    }

    [Theory]
    [InlineData("Unknown")]
    [InlineData("onTurnStart")]
    public void Parse_rejects_unknown_trait_trigger(string trigger)
    {
        var json = """
        {"id":"c","name":"c","maxHp":50,"startingGold":0,"potionSlotCount":3,
         "deck":["strike"],
         "trait":{"id":"t","name":"t","trigger":"$TRIGGER",
          "effects":[{"action":"block","scope":"self","amount":1}]}}
        """.Replace("$TRIGGER", trigger, System.StringComparison.Ordinal);

        Assert.Throws<CharacterJsonException>(() => CharacterJsonLoader.Parse(json));
    }

    [Fact]
    public void Parse_rejects_trait_without_effects()
    {
        var json = """
        {"id":"c","name":"c","maxHp":50,"startingGold":0,"potionSlotCount":3,
         "deck":["strike"],
         "trait":{"id":"t","name":"t","trigger":"OnTurnStart","effects":[]}}
        """;

        Assert.Throws<CharacterJsonException>(() => CharacterJsonLoader.Parse(json));
    }

    [Fact]
    public void Characters_are_listed_by_release_wave_then_class()
    {
        // 並び順（2026-12-04〜）: 実装の陣 → ストライカー・ガーディアン・タクティシャン・エンハンサー。
        // 初期の 4 人（セラ・ミレイユ・ユノ・リラ）の後に、第二陣のシオン・アルル。
        var catalog = EmbeddedDataLoader.LoadCatalog();
        var ids = CharacterDefinition.InDisplayOrder(catalog.Characters.Values)
            .Where(c => !c.Hidden).Select(c => c.Id).ToArray();
        // 第三陣は断絶鎌魔カイン（2026-12-06）。
        Assert.Equal(new[] { "default", "guardian_mireille", "tactician_yuno", "enhancer_lyra", "striker_shion", "tactician_arle", "striker_cain" }, ids);
        Assert.Equal(3, catalog.Characters["striker_cain"].ReleaseWave);
        Assert.Equal(2, catalog.Characters["striker_shion"].ReleaseWave);
        Assert.Equal(1, CharacterJsonLoader.Parse(
            """{"id":"c","name":"c","maxHp":50,"startingGold":0,"potionSlotCount":3,"deck":["strike"]}""").ReleaseWave);
    }
}
