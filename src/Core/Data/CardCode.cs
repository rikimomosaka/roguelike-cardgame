using System;
using System.Collections.Generic;
using System.Diagnostics.CodeAnalysis;
using System.Linq;
using RoguelikeCardGame.Core.Cards;

namespace RoguelikeCardGame.Core.Data;

/// <summary>
/// カードの管理番号（例: SXWCA01）。所属 3 文字（大分類・誰・区分）＋レアリティ＋カードタイプ＋連番 2 桁。
/// 並べる・数えるための番号で、カードを指すのには使わない（docs/current-card-code-spec.md）。
/// </summary>
public sealed record CardCode(char Group, char Who, char Scope, char Rarity, char Type, int Serial)
{
    /// <summary>所属 3 文字（例: "S1K"）。</summary>
    public string Prefix => $"{Group}{Who}{Scope}";

    /// <summary>連番を除いた部分（例: "S1KRS"）。この中で連番を 01 から詰める。</summary>
    public string Bucket => $"{Prefix}{Rarity}{Type}";

    public override string ToString() => $"{Bucket}{Serial:00}";

    /// <summary>共有（K）のカードなら true。そのキャラが選べる状態の時だけプールに出す枠。</summary>
    public bool IsShared => Scope == 'K';

    public static bool TryParse(string? text, out CardCode code)
    {
        code = null!;
        if (text is null || text.Length != 7) return false;
        if ("SGTEUXM".IndexOf(text[0]) < 0) return false;
        if (text[1] != 'X' && !char.IsAsciiDigit(text[1])) return false;
        if (!char.IsAsciiLetterUpper(text[2])) return false;
        if ("CRELX".IndexOf(text[3]) < 0) return false;
        if ("ASPUJH".IndexOf(text[4]) < 0) return false;
        if (!char.IsAsciiDigit(text[5]) || !char.IsAsciiDigit(text[6])) return false;
        var serial = (text[5] - '0') * 10 + (text[6] - '0');
        if (serial == 0) return false;
        code = new CardCode(text[0], text[1], text[2], text[3], text[4], serial);
        return true;
    }

    public static char TypeLetter(CardType type) => type switch
    {
        CardType.Attack => 'A',
        CardType.Skill => 'S',
        CardType.Power => 'P',
        CardType.Unit => 'U',
        CardType.Status => 'J',
        CardType.Curse => 'H',
        _ => throw new ArgumentOutOfRangeException(nameof(type)),
    };

    public static char RarityLetter(CardRarity rarity) => rarity switch
    {
        CardRarity.Common => 'C',
        CardRarity.Rare => 'R',
        CardRarity.Epic => 'E',
        CardRarity.Legendary => 'L',
        _ => 'X',
    };

    public static char ClassLetter(CharacterClass characterClass) => characterClass switch
    {
        CharacterClass.Striker => 'S',
        CharacterClass.Guardian => 'G',
        CharacterClass.Tactician => 'T',
        CharacterClass.Enhancer => 'E',
        _ => throw new ArgumentOutOfRangeException(nameof(characterClass)),
    };
}

/// <summary>
/// 組込データの管理番号の検査。番号とカードの実際の所属・レアリティ・タイプが食い違っていないこと、
/// 重複・欠番が無いことを確かめる。開発用の上書きデータは番号を持たないことがあるので、
/// サーバーの起動時には呼ばない（テストから組込データに対して呼ぶ）。
/// </summary>
public static class CardCodeValidator
{
    public static void Validate(
        IReadOnlyDictionary<string, CardDefinition> cards,
        IReadOnlyDictionary<string, CharacterDefinition> characters)
    {
        ArgumentNullException.ThrowIfNull(cards);
        ArgumentNullException.ThrowIfNull(characters);

        var characterByPrefix = new Dictionary<string, CharacterDefinition>(StringComparer.Ordinal);
        foreach (var character in characters.Values)
        {
            var prefix = $"{CardCode.ClassLetter(character.CharacterClass)}{character.CardCodeNumber}";
            if (!characterByPrefix.TryAdd(prefix, character))
                throw new DataCatalogException(
                    $"characters '{characterByPrefix[prefix].Id}' and '{character.Id}' share the card code prefix '{prefix}'.");
        }

        var seen = new Dictionary<string, string>(StringComparer.Ordinal);
        var buckets = new Dictionary<string, List<int>>(StringComparer.Ordinal);
        foreach (var card in cards.Values.OrderBy(c => c.Id, StringComparer.Ordinal))
        {
            var location = $"card '{card.Id}'";
            if (card.Code is null)
                Fail(location, "has no management code. Run: node tools/card-codes.mjs");
            if (!CardCode.TryParse(card.Code, out var code))
                Fail(location, $"code '{card.Code}' is not a valid management code.");
            if (!seen.TryAdd(card.Code!, card.Id))
                Fail(location, $"code '{card.Code}' is already used by '{seen[card.Code!]}'.");

            ValidateAgainstCard(card, code, characterByPrefix, location);

            if (!buckets.TryGetValue(code.Bucket, out var serials))
                buckets[code.Bucket] = serials = new List<int>();
            serials.Add(code.Serial);
        }

        foreach (var (bucket, serials) in buckets)
        {
            serials.Sort();
            for (var index = 0; index < serials.Count; index++)
            {
                if (serials[index] != index + 1)
                    throw new DataCatalogException(
                        $"card codes '{bucket}NN' are not numbered 01..{serials.Count:00} without gaps. Run: node tools/card-codes.mjs");
            }
        }
    }

    private static void ValidateAgainstCard(
        CardDefinition card,
        CardCode code,
        IReadOnlyDictionary<string, CharacterDefinition> characterByPrefix,
        string location)
    {
        if (code.Type != CardCode.TypeLetter(card.CardType))
            Fail(location, $"code '{card.Code}' says type '{code.Type}' but the card is {card.CardType}. Run: node tools/card-codes.mjs");

        var kinds = card.EffectivePoolKinds;
        var eligible = card.EffectiveEligibleCharacterIds;
        var isReward = kinds.Contains(CardPoolKind.Reward);
        var isBasic = kinds.Contains(CardPoolKind.Basic);

        switch (code.Group)
        {
            case 'M':
                if (card.PoolClass is not (null or CardPoolClass.Enemy))
                    Fail(location, $"code '{card.Code}' is an enemy/unit code but poolClass is {card.PoolClass}.");
                if (kinds.Count > 0) Fail(location, $"code '{card.Code}' is an enemy/unit code but the card is in an acquisition pool.");
                if ("WZFB".IndexOf(code.Scope) < 0) Fail(location, $"code '{card.Code}' has unknown enemy scope '{code.Scope}'.");
                RequireRarity(card, code, 'X', location);
                return;
            case 'X':
                if (card.PoolClass is not null) Fail(location, $"code '{card.Code}' is a special code but poolClass is {card.PoolClass}.");
                if (code.Who != 'X' || "HJN".IndexOf(code.Scope) < 0) Fail(location, $"code '{card.Code}' has an unknown special prefix.");
                if (code.Scope == 'H' && card.CardType != CardType.Curse) Fail(location, $"code '{card.Code}' is a curse code but the card is {card.CardType}.");
                RequireRarity(card, code, 'X', location);
                return;
            case 'U':
                if (card.PoolClass != CardPoolClass.Universal) Fail(location, $"code '{card.Code}' is a universal code but poolClass is {card.PoolClass}.");
                if (code.Who != 'X') Fail(location, $"universal code '{card.Code}' must use 'X' as its second letter.");
                break;
            default:
                var expectedClass = code.Group switch
                {
                    'S' => CardPoolClass.Striker,
                    'G' => CardPoolClass.Guardian,
                    'T' => CardPoolClass.Tactician,
                    _ => CardPoolClass.Enhancer,
                };
                if (card.PoolClass != expectedClass)
                    Fail(location, $"code '{card.Code}' belongs to {expectedClass} but poolClass is {card.PoolClass}.");
                break;
        }

        RequireRarity(card, code, CardCode.RarityLetter(card.Rarity), location);

        CharacterDefinition? owner = null;
        if (code.Who != 'X' && !characterByPrefix.TryGetValue($"{code.Group}{code.Who}", out owner))
            Fail(location, $"code '{card.Code}' names character '{code.Group}{code.Who}', which does not exist.");

        switch (code.Scope)
        {
            case 'W':
                if (owner is not null || !isReward || eligible.Count > 0)
                    Fail(location, $"code '{card.Code}' is a class-wide pool code: the card must be a Reward card with no eligibleCharacterIds.");
                break;
            case 'K':
                if (owner is null || !isReward || eligible.Count > 0)
                    Fail(location, $"code '{card.Code}' is a shared pool code: it needs a character number, and the card must be a Reward card with no eligibleCharacterIds.");
                break;
            case 'P':
                if (owner is null || !isReward || eligible.Count != 1 || eligible[0] != owner.Id)
                    Fail(location, $"code '{card.Code}' is a personal pool code: the card must be a Reward card whose only eligible character is '{owner?.Id}'.");
                break;
            case 'D':
                if (!isBasic) Fail(location, $"code '{card.Code}' is a starting-deck code but the card is not Basic.");
                if (owner is not null && (eligible.Count != 1 || eligible[0] != owner.Id))
                    Fail(location, $"code '{card.Code}' is the starting-deck code of '{owner.Id}' but eligibleCharacterIds differs.");
                break;
            case 'V':
            case 'H':
            case 'N':
                if (isReward || isBasic)
                    Fail(location, $"code '{card.Code}' is outside the normal pools but the card has poolKinds.");
                break;
            default:
                Fail(location, $"code '{card.Code}' has unknown scope '{code.Scope}'.");
                break;
        }
    }

    private static void RequireRarity(CardDefinition card, CardCode code, char expected, string location)
    {
        if (code.Rarity != expected)
            Fail(location, $"code '{card.Code}' says rarity '{code.Rarity}' but it should be '{expected}'. Run: node tools/card-codes.mjs");
    }

    [DoesNotReturn]
    private static void Fail(string location, string message)
        => throw new DataCatalogException($"{location}: {message}");
}
