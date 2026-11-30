using RoguelikeCardGame.Core.Data;
using System.Linq;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Data;

/// <summary>
/// 可変カードの倍率は 整数倍 → 0.5 刻み → 小数第 1 位 の順で決め、×1.25 のような小数第 2 位の倍率は使わない
/// （docs/current-card-value-baseline.md §8.1、2026-11-30 決定）。
/// </summary>
public class CardScalePercentTests
{
    [Fact]
    public void All_card_scale_percents_are_multiples_of_ten()
    {
        var catalog = EmbeddedDataLoader.LoadCatalog();
        var bad = catalog.Cards.Values
            .SelectMany(card => card.Effects.Concat(card.UpgradedEffects ?? []).Select(effect => (card.Id, effect.AmountScalePercent)))
            .Where(x => x.AmountScalePercent is int p && p % 10 != 0)
            .Select(x => $"{x.Id}:{x.AmountScalePercent}")
            .ToArray();
        Assert.Empty(bad);
    }
}
