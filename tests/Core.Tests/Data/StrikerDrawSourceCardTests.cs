using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Data;

/// <summary>
/// 専用カードのドロー源（2026-12-12）: セラ・シオンの専用カード 2 枚ずつに「1枚引く」を足した。
/// カードは増やさない（専用の枠は 6 枚のまま）。カインには足さない。
/// </summary>
public class StrikerDrawSourceCardTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    [Theory]
    [InlineData("striker_common_offensive_breath")] // 攻めの呼吸（セラ）
    [InlineData("striker_sera_afterglow_bloom")] // 乱れ咲き（セラ）
    [InlineData("striker_shion_breath_shift")] // 転息（シオン）
    [InlineData("striker_shion_twin_qi_palm")] // 双気掌（シオン）
    public void Card_draws_one_once_per_turn_in_both_versions(string cardId)
    {
        var card = Catalog.Cards[cardId];

        Assert.Equal(1, DrawAmount(card.Effects));
        Assert.Equal(1, DrawAmount(card.UpgradedEffects!));
        // ドローの付くアタック・スキルは 1 ターン 1 回（強さの歯止め）。
        Assert.Equal(1, card.EffectiveUsesPerTurn(upgraded: false));
        Assert.Equal(1, card.EffectiveUsesPerTurn(upgraded: true));
    }

    [Fact]
    public void Offensive_breath_rewards_seras_combo_with_afterimage()
    {
        var card = Catalog.Cards["striker_common_offensive_breath"];

        Assert.Equal((1, CardType.Skill, CardRarity.Common), (card.Cost, card.CardType, card.Rarity));
        Assert.Equal(["default"], card.EffectiveEligibleCharacterIds);
        foreach (bool upgraded in new[] { false, true })
        {
            var effects = upgraded ? card.UpgradedEffects! : card.Effects;
            Assert.Equal(["draw", "buff"], effects.Select(e => e.Action));
            Assert.Null(effects[0].MaxComboMin);
            var buff = effects[1];
            Assert.Equal(("afterimage", EffectScope.Self, 1), (buff.Name, buff.Scope, buff.Amount));
            Assert.Equal(upgraded ? 2 : 3, buff.MaxComboMin);
        }
    }

    [Fact]
    public void Afterglow_bloom_keeps_its_attack_and_energy()
    {
        var card = Catalog.Cards["striker_sera_afterglow_bloom"];

        Assert.Equal(3, card.Cost);
        Assert.Equal(10, card.Effects.Single(effect => effect.Action == "attack").Amount);
        Assert.Equal(13, card.UpgradedEffects!.Single(effect => effect.Action == "attack").Amount);
        var energy = card.Effects.Single(effect => effect.Action == "gainEnergy");
        Assert.Equal((3, 3), (energy.Amount, energy.MaxComboMin));
        // ドローは乗勢の条件なしで引く。
        Assert.Null(card.Effects.Single(effect => effect.Action == "draw").MaxComboMin);
    }

    [Fact]
    public void Breath_shift_blocks_five_inverts_and_draws()
    {
        var card = Catalog.Cards["striker_shion_breath_shift"];

        Assert.Equal(1, card.Cost);
        Assert.Equal(["block", "invertPhase", "draw"], card.Effects.Select(effect => effect.Action));
        Assert.Equal(5, card.Effects[0].Amount);
        Assert.Equal(7, card.UpgradedEffects![0].Amount);
    }

    [Fact]
    public void Twin_qi_palm_hits_twice_inverts_and_draws()
    {
        var card = Catalog.Cards["striker_shion_twin_qi_palm"];

        Assert.Equal(1, card.Cost);
        Assert.Equal(["attack", "attack", "invertPhase", "draw"], card.Effects.Select(effect => effect.Action));
        Assert.Equal([3, 3], card.Effects.Take(2).Select(effect => effect.Amount));
        Assert.Equal([4, 4], card.UpgradedEffects!.Take(2).Select(effect => effect.Amount));
    }

    [Fact]
    public void Gravestone_draws_with_sacrifice_and_exhaust_while_netherworld_draws_without_refunding_energy()
    {
        var gravestone = Catalog.Cards["striker_cain_ext_gravestone"];
        var netherworld = Catalog.Cards["striker_cain_netherworld"];
        foreach (bool upgraded in new[] { false, true })
        {
            var graveEffects = upgraded ? gravestone.UpgradedEffects! : gravestone.Effects;
            Assert.Equal(upgraded ? 3 : 2, DrawAmount(graveEffects));
            Assert.Equal(["sacrifice", "exhaust"], gravestone.EffectiveKeywords(upgraded));
            Assert.Equal(1, gravestone.EffectiveUsesPerTurn(upgraded));

            var effects = upgraded ? netherworld.UpgradedEffects! : netherworld.Effects;
            Assert.Equal(["exhaustCard", "draw"], effects.Select(e => e.Action));
            Assert.Equal("all", effects[0].Select);
            Assert.Equal(upgraded ? 4 : 3, DrawAmount(effects));
        }
    }

    [Fact]
    public void Cain_exclusive_cards_gain_no_draw()
    {
        // カインにはドロー源を足さない（2026-12-12 の調整の前から引く札は対象外）。
        string[] alreadyDrawing = Catalog.Cards.Values
            .Where(card => card.EffectiveEligibleCharacterIds.SequenceEqual(["striker_cain"]))
            .Where(card => DrawAmount(card.Effects) > 0 || DrawAmount(card.UpgradedEffects) > 0)
            .Select(card => card.Id)
            .OrderBy(id => id, System.StringComparer.Ordinal)
            .ToArray();

        Assert.Equal(CainCardsThatAlreadyDrew, alreadyDrawing);
    }

    // 2026-12-12 の調整の前から「引く」を持つカインの専用カード。
    private static readonly string[] CainCardsThatAlreadyDrew =
    [
        "striker_basic_deathly_stance", // 死出の構え（初期デッキ）
        "striker_cain_netherworld", // 冥府送り
    ];

    private static int DrawAmount(IReadOnlyList<CardEffect>? effects) =>
        effects?.Where(effect => effect.Action == "draw").Sum(effect => effect.Amount) ?? 0;
}
