using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Merchant;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Merchant;

public class MerchantPricesJsonLoaderTests
{
    private const string SampleJson = """
    {
      "cards":   { "Common": 500, "Rare": 800, "Epic": 1500 },
      "relics":  { "Common": 1000, "Rare": 1400, "Epic": 1800 },
      "potions": { "Common": 500, "Rare": 750, "Epic": 1000 },
      "discardSlotPrice": 500
    }
    """;

    [Fact]
    public void Parse_Valid_ReturnsPrices()
    {
        var p = MerchantPricesJsonLoader.Parse(SampleJson);
        Assert.Equal(500, p.Cards[CardRarity.Common]);
        Assert.Equal(800, p.Cards[CardRarity.Rare]);
        Assert.Equal(1500, p.Cards[CardRarity.Epic]);
        Assert.Equal(1000, p.Relics[CardRarity.Common]);
        Assert.Equal(500, p.DiscardSlotPrice);
    }

    [Fact]
    public void Parse_InvalidJson_Throws()
    {
        Assert.Throws<MerchantPricesJsonException>(() => MerchantPricesJsonLoader.Parse("{"));
    }

    [Fact]
    public void Parse_MissingRarity_Throws()
    {
        var bad = """{"cards":{"Common":500},"relics":{"Common":1000,"Rare":1400,"Epic":1800},"potions":{"Common":500,"Rare":750,"Epic":1000},"discardSlotPrice":500}""";
        Assert.Throws<MerchantPricesJsonException>(() => MerchantPricesJsonLoader.Parse(bad));
    }
}
