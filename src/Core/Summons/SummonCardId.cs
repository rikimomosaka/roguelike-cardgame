using System;
using System.Collections.Immutable;
using System.Globalization;
using System.Linq;
using RoguelikeCardGame.Core.Cards;

namespace RoguelikeCardGame.Core.Summons;

/// <summary>
/// サモンカード 1 枚の中身。誰を呼ぶか（敵または召喚キャラの ID）・レアリティ・コスト・残り HP（null は満タン）・追加効果。
/// </summary>
public sealed record SummonCardSpec(
    string SourceId,
    CardRarity Rarity,
    int Cost,
    int? CurrentHp,
    ImmutableArray<string> BonusIds);

/// <summary>
/// サモンカードは、中身をカードの ID そのものに持つ（デッキ・報酬・戦闘のどこでも、ID だけで同じカードになる）。
/// 形: <c>summon.{誰}.r{レアリティ}.c{コスト}.h{残りHP または f}[.{追加効果+追加効果}]</c>
/// 例: <c>summon.jaw_worm.r2.c1.hf.own_strength_1</c>
/// </summary>
public static class SummonCardId
{
    public const string Prefix = "summon.";

    public static bool IsSummonCardId(string? id) =>
        id is not null && id.StartsWith(Prefix, StringComparison.Ordinal);

    public static string Encode(SummonCardSpec spec)
    {
        string hp = spec.CurrentHp is { } current
            ? "h" + current.ToString(CultureInfo.InvariantCulture)
            : "hf";
        string head = string.Create(CultureInfo.InvariantCulture,
            $"{Prefix}{spec.SourceId}.r{(int)spec.Rarity}.c{spec.Cost}.{hp}");
        return spec.BonusIds.IsDefaultOrEmpty ? head : head + "." + string.Join("+", spec.BonusIds);
    }

    public static bool TryParse(string? id, out SummonCardSpec spec)
    {
        spec = null!;
        if (!IsSummonCardId(id)) return false;
        var parts = id!.Split('.');
        if (parts.Length is < 5 or > 6) return false;
        string source = parts[1];
        if (source.Length == 0) return false;
        if (!TryNumber(parts[2], 'r', out int rarity) || !Enum.IsDefined(typeof(CardRarity), rarity)) return false;
        if (!TryNumber(parts[3], 'c', out int cost)) return false;
        int? hp;
        if (parts[4] == "hf") hp = null;
        else if (TryNumber(parts[4], 'h', out int current)) hp = current;
        else return false;
        var bonuses = parts.Length == 6
            ? parts[5].Split('+', StringSplitOptions.RemoveEmptyEntries).ToImmutableArray()
            : ImmutableArray<string>.Empty;
        spec = new SummonCardSpec(source, (CardRarity)rarity, cost, hp, bonuses);
        return true;
    }

    /// <summary>残り HP だけを書き換えた ID（null は満タン）。サモンカードでなければそのまま返す。</summary>
    public static string WithCurrentHp(string id, int? currentHp) =>
        TryParse(id, out var spec) ? Encode(spec with { CurrentHp = currentHp }) : id;

    private static bool TryNumber(string part, char head, out int value)
    {
        value = 0;
        return part.Length >= 2
            && part[0] == head
            && part.AsSpan(1).IndexOfAnyExceptInRange('0', '9') < 0
            && int.TryParse(part.AsSpan(1), NumberStyles.None, CultureInfo.InvariantCulture, out value);
    }
}
