using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Data;

/// <summary>カードの管理番号（docs/current-card-code-spec.md）。</summary>
public class CardCodeTests
{
    [Fact]
    public void Every_embedded_card_has_a_code_that_matches_its_pool_rarity_and_type()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();

        CardCodeValidator.Validate(catalog.Cards, catalog.Characters);
    }

    [Theory]
    [InlineData("SXWCA01", 'S', 'X', 'W', 'C', 'A', 1)]
    [InlineData("S1KRS12", 'S', '1', 'K', 'R', 'S', 12)]
    [InlineData("UXVCU01", 'U', 'X', 'V', 'C', 'U', 1)]
    [InlineData("XXHXH03", 'X', 'X', 'H', 'X', 'H', 3)]
    public void Parses_the_seven_letter_form(string text, char group, char who, char scope, char rarity, char type, int serial)
    {
        Assert.True(CardCode.TryParse(text, out var code));
        Assert.Equal(new CardCode(group, who, scope, rarity, type, serial), code);
        Assert.Equal(text, code.ToString());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("SXWC001")]  // 旧案（連番 3 桁）
    [InlineData("SXWCA00")]  // 連番は 01 から
    [InlineData("QXWCA01")]  // 知らない大分類
    [InlineData("SXWZA01")]  // 知らないレアリティ
    [InlineData("sxwca01")]
    public void Rejects_anything_else(string? text)
    {
        Assert.False(CardCode.TryParse(text, out _));
    }

    [Fact]
    public void A_code_that_disagrees_with_the_card_is_an_error()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        var cards = new Dictionary<string, CardDefinition>(catalog.Cards);
        var card = cards["striker_common_step_in"];
        // コモンのアタックなのに、レアの番号が付いている。
        cards[card.Id] = card with { Code = "SXWRA09" };

        var error = Assert.Throws<DataCatalogException>(() => CardCodeValidator.Validate(cards, catalog.Characters));
        Assert.Contains("striker_common_step_in", error.Message);
    }

    [Fact]
    public void A_gap_in_the_serial_numbers_is_an_error()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        var cards = new Dictionary<string, CardDefinition>(catalog.Cards);
        var last = cards.Values
            .Where(c => c.Code!.StartsWith("SXWCA"))
            .OrderBy(c => c.Code)
            .Last();
        cards[last.Id] = last with { Code = "SXWCA77" };

        Assert.Throws<DataCatalogException>(() => CardCodeValidator.Validate(cards, catalog.Characters));
    }

    [Fact]
    public void Shared_pool_cards_name_a_real_character_of_the_same_class()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        var shared = catalog.Cards.Values
            .Where(c => CardCode.TryParse(c.Code, out var code) && code.IsShared)
            .ToList();

        Assert.NotEmpty(shared);
        // 共有は今のところ汎用と同じ出方（キャラの解放の仕組みができたら、番号のキャラが選べる時だけ出す）。
        Assert.All(shared, c => Assert.Empty(c.EffectiveEligibleCharacterIds));
        Assert.Contains(shared, c => c.Code!.StartsWith("S1K"));
        Assert.Contains(shared, c => c.Code!.StartsWith("S2K"));
    }
}

/// <summary>カードの説明文は、全て効果のデータから自動で作る（手書きの説明に頼らない。2026-12-05〜）。</summary>
public class CardTextIsGeneratedTests
{
    [Fact]
    public void No_embedded_card_uses_a_hand_written_description()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();

        var handWritten = catalog.Cards.Values
            .Where(card => !string.IsNullOrWhiteSpace(card.Description)
                || !string.IsNullOrWhiteSpace(card.UpgradedDescription))
            .Select(card => card.Id)
            .OrderBy(id => id)
            .ToList();

        Assert.Empty(handWritten);
    }

    [Fact]
    public void Every_embedded_card_gets_a_non_empty_generated_text()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();

        var empty = catalog.Cards.Values
            .Where(card => string.IsNullOrWhiteSpace(CardTextFormatter.Format(card, upgraded: false, CardActorContext.Empty)))
            .Select(card => card.Id)
            .OrderBy(id => id)
            .ToList();

        Assert.Empty(empty);
    }

    [Theory]
    [InlineData("curse_brand")]
    [InlineData("curse_regret")]
    public void A_card_without_a_cost_says_it_cannot_be_played(string cardId)
    {
        var card = EmbeddedDataLoader.LoadCatalog().Cards[cardId];

        var text = CardTextFormatter.Format(card, upgraded: false, CardActorContext.Empty);

        Assert.Contains(CardTextFormatter.UnplayableText, text);
    }
}

/// <summary>強化の決まり（2026-12-05〜）: 強化すると必ず何かが変わる。終撃は強化しても消えない。</summary>
public class CardUpgradeRulesTests
{
    private static IEnumerable<CardDefinition> PlayerCards() =>
        EmbeddedDataLoader.LoadCatalog().Cards.Values
            .Where(card => !card.IsEnemyCard && card.CardType != CardType.Curse);

    [Fact]
    public void Every_player_card_can_be_upgraded()
    {
        var notUpgradable = PlayerCards().Where(card => !card.IsUpgradable).Select(card => card.Id).OrderBy(id => id).ToList();

        Assert.Empty(notUpgradable);
    }

    [Fact]
    public void An_upgrade_always_changes_the_text()
    {
        var unchanged = PlayerCards()
            .Where(card => card.IsUpgradable)
            .Where(card =>
                CardTextFormatter.Format(card, upgraded: false, CardActorContext.Empty)
                    == CardTextFormatter.Format(card, upgraded: true, CardActorContext.Empty))
            .Select(card => card.Id)
            .OrderBy(id => id)
            .ToList();

        Assert.Empty(unchanged);
    }

    // コストが変わると、コスト順で続けるコンボの組み方が変わってしまう。軽くしたい時は強化後にエナジー +1 を付ける。
    [Fact]
    public void An_upgrade_never_changes_the_cost()
    {
        var changed = PlayerCards()
            .Where(card => card.UpgradedCost is not null && card.UpgradedCost != card.Cost)
            .Select(card => card.Id)
            .OrderBy(id => id)
            .ToList();

        Assert.Empty(changed);
    }

    [Fact]
    public void An_upgrade_never_removes_the_finisher_ability()
    {
        const string finisher = "[K:finisher]";
        var lost = PlayerCards()
            .Where(card => card.IsUpgradable)
            .Where(card =>
                CardTextFormatter.Format(card, upgraded: false, CardActorContext.Empty).Contains(finisher)
                && !CardTextFormatter.Format(card, upgraded: true, CardActorContext.Empty).Contains(finisher))
            .Select(card => card.Id)
            .OrderBy(id => id)
            .ToList();

        Assert.Empty(lost);
    }
}
