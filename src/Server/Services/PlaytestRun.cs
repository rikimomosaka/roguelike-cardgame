using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Extensions.Configuration;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Server.Services;

/// <summary>
/// カードのテストプレイ（開発用、2026-12-05〜）。設定 <c>Playtest</c> で決めたキャラクターと初期デッキで通常のランを始める。
/// 開発サーバーだけで有効にする（appsettings.Development.json）。友達に遊んでもらう共有用のサーバーでは無効。
/// 使えるのは <c>AccountIds</c> に書いたアカウントだけ（<c>*</c> は全員。何も書かなければ誰も使えない）。
/// <para>Deck には、カード ID のほかに次の印を書ける。</para>
/// <list type="bullet">
/// <item><c>@character</c>: そのキャラクターの初期デッキ。</item>
/// <item><c>@legendary</c>: プレイヤーのレジェンダリーカード全部（敵のカードは除く。ID 順に 1 枚ずつ）。</item>
/// </list>
/// </summary>
public sealed record PlaytestRun(bool Enabled, string CharacterId, IReadOnlyList<string> Deck, IReadOnlyList<string> AccountIds)
{
    /// <summary>
    /// テストプレイのランでサモンカードが落ちる確率（%）。設定 <c>Playtest:SummonDropPercent</c>。null（書かない）ならデータの確率のまま。
    /// ふつうに始めたランには効かない。
    /// </summary>
    public double? SummonDropPercent { get; init; }

    public const string AnyAccount = "*";

    /// <summary>このアカウントがテストプレイを使えるか。</summary>
    public bool IsAvailableTo(string accountId) =>
        Enabled && AccountIds.Any(id => id == AnyAccount || string.Equals(id, accountId, StringComparison.OrdinalIgnoreCase));

    public const string CharacterToken = "@character";
    public const string LegendaryToken = "@legendary";

    public static PlaytestRun FromConfiguration(IConfiguration configuration)
    {
        var section = configuration.GetSection("Playtest");
        var deck = section.GetSection("Deck").Get<string[]>() ?? Array.Empty<string>();
        return new PlaytestRun(
            Enabled: section.GetValue("Enabled", false),
            CharacterId: section.GetValue<string>("CharacterId") ?? "tutorial_tsukasa",
            Deck: deck.Length > 0 ? deck : new[] { CharacterToken, LegendaryToken },
            AccountIds: section.GetSection("AccountIds").Get<string[]>() ?? Array.Empty<string>())
        {
            SummonDropPercent = section.GetValue<double?>("SummonDropPercent"),
        };
    }

    /// <summary>印を実際のカード ID に開く。知らないカード ID は飛ばす（古い設定で始められなくならないように）。</summary>
    public IReadOnlyList<string> ResolveDeck(DataCatalog catalog)
    {
        var result = new List<string>();
        foreach (var entry in Deck)
        {
            if (entry == CharacterToken)
            {
                if (catalog.TryGetCharacter(CharacterId, out var character)) result.AddRange(character.Deck);
            }
            else if (entry == LegendaryToken)
            {
                result.AddRange(catalog.Cards.Values
                    .Where(card => card.Rarity == CardRarity.Legendary && !card.IsEnemyCard)
                    .Select(card => card.Id)
                    .OrderBy(id => id, StringComparer.Ordinal));
            }
            else if (catalog.TryGetCard(entry, out _))
            {
                result.Add(entry);
            }
        }
        return result;
    }
}

/// <summary>テストプレイの案内（メインメニューが入口を出すかどうかに使う）。</summary>
public sealed record PlaytestInfoDto(bool Enabled, string? CharacterId, IReadOnlyList<string> Deck);
