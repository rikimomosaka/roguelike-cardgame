using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Events;

/// <summary>イベントの条件などを、選択肢に添える日本語の短い文にする。</summary>
public static class EventText
{
    public static string DescribeCondition(EventCondition condition, DataCatalog? catalog) => condition switch
    {
        EventCondition.MinGold c => $"{c.Amount}ゴールド以上",
        EventCondition.MinHp c => $"HP{c.Amount}以上",
        EventCondition.MinMaxHp c => $"最大HP{c.Amount}以上",
        EventCondition.HpPercentAtLeast c => $"HPが最大の{c.Percent}%以上",
        EventCondition.HpPercentAtMost c => $"HPが最大の{c.Percent}%以下",
        EventCondition.HasRelic c => $"「{RelicName(c.RelicId, catalog)}」を所持",
        EventCondition.LacksRelic c => $"「{RelicName(c.RelicId, catalog)}」を持っていない",
        EventCondition.MinRelicCount c => $"レリック{c.Amount}個以上",
        EventCondition.DeckCount c => DescribeDeckCount(c, catalog),
        EventCondition.MinDeckSize c => $"デッキ{c.Amount}枚以上",
        EventCondition.Character c => $"{string.Join("・", c.CharacterIds.Select(id => CharacterName(id, catalog)))}のみ",
        EventCondition.CharacterClassIs c => $"{Label("characterClasses", c.Class.ToString())}のみ",
        EventCondition.ActRange c => c.Min == c.Max ? $"第{c.Min}層" : $"第{c.Min}〜{c.Max}層",
        EventCondition.HasPotion c => c.PotionId is null ? "ポーションを所持" : $"「{PotionName(c.PotionId, catalog)}」を所持",
        EventCondition.CanExpandBackpack => "バックパックを上に拡張可能",
        EventCondition.All c => string.Join("、", c.Conditions.Select(inner => DescribeCondition(inner, catalog))),
        EventCondition.Any c => string.Join(" または ", c.Conditions.Select(inner => DescribeCondition(inner, catalog))),
        EventCondition.Not c => $"「{DescribeCondition(c.Condition, catalog)}」ではない",
        _ => "条件あり",
    };

    /// <summary>効果 1 つを短い日本語にする（図鑑・管理画面のプレビュー用）。</summary>
    public static string DescribeEffect(EventEffect effect, DataCatalog? catalog) => effect switch
    {
        EventEffect.GainGold e => $"ゴールド+{e.Amount}",
        EventEffect.PayGold e => $"ゴールド-{e.Amount}",
        EventEffect.PayGoldPercent e => $"所持ゴールドの{e.Percent}%を失う",
        EventEffect.Heal e => $"HP+{e.Amount}",
        EventEffect.HealPercent e => $"最大HPの{e.Percent}%回復",
        EventEffect.FullHeal => "HP全回復",
        EventEffect.TakeDamage e => $"HP-{e.Amount}",
        EventEffect.TakeDamagePercent e => $"最大HPの{e.Percent}%のダメージ",
        EventEffect.GainMaxHp e => $"最大HP+{e.Amount}",
        EventEffect.LoseMaxHp e => $"最大HP-{e.Amount}",
        EventEffect.ModifyStat e => $"{StatName(e.Stat)}{Signed(e.Amount)}",
        EventEffect.GainRelicRandom e => $"{Label("rarities", ((int)e.Rarity).ToString())}のレリックをランダムに入手",
        EventEffect.GainRelic e => e.Mode switch
        {
            EventPickMode.Specific => $"「{RelicName(e.RelicId ?? "", catalog)}」を入手",
            EventPickMode.Choose => $"{RarityPrefix(e.Rarity)}レリックを{e.Count}つから選んで入手",
            _ => $"{RarityPrefix(e.Rarity)}レリックをランダムに入手",
        },
        EventEffect.LoseRelic e => e.Mode switch
        {
            EventPickMode.Specific => $"「{RelicName(e.RelicId ?? "", catalog)}」を失う",
            EventPickMode.Choose => "選んだレリックを失う",
            EventPickMode.All => "レリックを全て失う",
            _ => "ランダムなレリックを失う",
        },
        EventEffect.GrantCardReward e => $"{CardRewardWhat(e)}カード報酬（3枚から1枚）",
        EventEffect.GainCard e => $"「{CardName(e.CardId, catalog)}」{(e.Upgraded ? "+" : "")}を{(e.Count > 1 ? $"{e.Count}枚" : "")}得る",
        EventEffect.GainLegendaryConsumable => "全レジェンダリーからランダムに1枚を消耗カードとしてバックパックに加える",
        EventEffect.ModifyDeck e => DescribeDeck(e, catalog),
        EventEffect.GainPotion e => e.Mode == EventPickMode.Specific
            ? $"「{PotionName(e.PotionId ?? "", catalog)}」を入手"
            : $"ランダムなポーションを{(e.Count > 1 ? $"{e.Count}つ" : "")}入手",
        EventEffect.LosePotion e => e.Mode == EventPickMode.All ? "ポーションを全て失う" : "ランダムなポーションを1つ失う",
        EventEffect.UpgradePotion e => e.Mode == EventPickMode.All
            ? "ポーションを全て強化"
            : $"ランダムなポーションを{(e.Count > 1 ? $"{e.Count}つ" : "1つ")}強化",
        EventEffect.ExpandBackpack e => $"バックパック上に{e.Amount}行追加",
        EventEffect.NextBattle e => DescribeNextBattle(e.Effect),
        EventEffect.Chance e => $"確率で分岐（{e.Outcomes.Length}通り）",
        EventEffect.Continue => "次の場面へ",
        EventEffect.StartBattle e => $"戦闘（{e.EncounterId}）",
        EventEffect.RevealMap => "この層の「？」マスの中身が見える",
        EventEffect.SetUnknownRooms e => $"この層の「？」マスが全て{Label("tileKinds", e.Kind.ToString())}になる",
        _ => "（効果）",
    };

    private static string DescribeDeck(EventEffect.ModifyDeck e, DataCatalog? catalog)
    {
        string verb = e.Operation switch
        {
            EventDeckOperation.Remove => "削除",
            EventDeckOperation.Upgrade => "強化",
            EventDeckOperation.Duplicate => "複製",
            EventDeckOperation.Engrave => $"刻印【{EngraveLabel(e.Engrave)}】",
            _ => "変化",
        };
        string what = DescribeFilter(e.Filter, catalog);
        string cards = what.Length == 0 ? "カード" : $"{what}{(what.EndsWith("の") || what.EndsWith("つ") ? "カード" : "")}";
        return e.Mode switch
        {
            EventPickMode.All => $"{cards}を全て{verb}",
            EventPickMode.Random => $"ランダムな{cards}{e.Count}枚を{verb}",
            _ => $"{cards}を{e.Count}枚選んで{verb}",
        };
    }

    private static string DescribeNextBattle(Run.PendingBattleEffect e)
    {
        var parts = new List<string>();
        if (e.Attack != 0) parts.Add($"攻撃力{Signed(e.Attack)}");
        if (e.Defense != 0) parts.Add($"守備力{Signed(e.Defense)}");
        if (e.Energy != 0) parts.Add($"エナジー{Signed(e.Energy)}");
        if (e.Draw != 0) parts.Add($"ドロー{Signed(e.Draw)}");
        if (e.SelfStatuses is not null)
            parts.AddRange(e.SelfStatuses.Select(p => $"自分に{Label("statuses", p.Key)}{p.Value}"));
        if (e.EnemyStatuses is not null)
            parts.AddRange(e.EnemyStatuses.Select(p => $"敵に{Label("statuses", p.Key)}{p.Value}"));
        if (e.EnemyHpPercent != 100) parts.Add($"敵のHP{e.EnemyHpPercent}%");
        string battles = e.Battles > 1 ? $"次の{e.Battles}回の戦闘" : "次の戦闘";
        return parts.Count == 0 ? battles : $"{battles}で{string.Join("、", parts)}";
    }

    public static string StatName(RunStat stat) => Label("eventStats", stat.ToString().ToLowerInvariant());

    private static string Signed(int value) => value >= 0 ? $"+{value}" : value.ToString();

    private static string RarityPrefix(CardRarity? rarity) =>
        rarity is CardRarity r ? $"{Label("rarities", ((int)r).ToString())}の" : "";

    private static string CardRewardWhat(EventEffect.GrantCardReward e)
    {
        var parts = new List<string>();
        if (e.Pool == EventCardPool.Class) parts.Add("自クラスの");
        if (e.Rarity is CardRarity r) parts.Add($"{Label("rarities", ((int)r).ToString())}の");
        if (e.CardType is CardType t) parts.Add($"{Label("cardTypes", t.ToString())}の");
        if (e.Keyword is { Length: > 0 } k) parts.Add($"「{CardKeywords.Get(k)?.Name ?? k}」の");
        return string.Concat(parts);
    }

    private static string CardName(string id, DataCatalog? catalog) =>
        catalog is not null && catalog.TryGetCard(id, out var card) ? card.DisplayName ?? card.Name : id;

    /// <summary>カードの絞り込みを「強化済みのアタック」のような句にする（null なら空文字）。</summary>
    public static string DescribeFilter(EventCardFilter? filter, DataCatalog? catalog)
    {
        if (filter is null) return "";
        var parts = new List<string>();
        if (filter.Upgraded is bool upgraded) parts.Add(upgraded ? "強化済みの" : "未強化の");
        if (filter.Rarity is CardRarity rarity) parts.Add($"{Label("rarities", ((int)rarity).ToString())}の");
        if (filter.Basic is bool basic) parts.Add(basic ? "基本の" : "基本以外の");
        if (filter.Keyword is { Length: > 0 } keyword) parts.Add($"「{CardKeywords.Get(keyword)?.Name ?? keyword}」を持つ");
        if (filter.CardId is { Length: > 0 } cardId)
            parts.Add($"「{(catalog is not null && catalog.TryGetCard(cardId, out var card) ? card.DisplayName ?? card.Name : cardId)}」");
        else if (filter.CardType is CardType type) parts.Add(Label("cardTypes", type.ToString()));
        return string.Concat(parts);
    }

    private static string DescribeDeckCount(EventCondition.DeckCount c, DataCatalog? catalog)
    {
        string what = DescribeFilter(c.Filter, catalog);
        string subject = what.Length == 0 ? "デッキのカード" : $"デッキに{what}{(what.EndsWith("の") || what.EndsWith("つ") ? "カード" : "")}";
        if (c.Max is int max && max < c.Min) return $"{subject}が{max}枚以下";
        if (c.Max is int max2) return c.Min <= 0 ? $"{subject}が{max2}枚以下" : $"{subject}が{c.Min}〜{max2}枚";
        return $"{subject}が{c.Min}枚以上";
    }

    private static string Label(string category, string id) =>
        ContentAuthoringCatalog.DisplayNames.TryGetValue($"{category}:{id}", out var name) ? name : id;

    /// <summary>刻印するものの名前（【 】の中身）。キーワードは「双究」、効果は「1枚引く」のような文。</summary>
    public static string EngraveLabel(DeckCardAugment? engrave)
    {
        if (engrave is null) return "?";
        if (engrave.Kind == DeckCardAugment.KeywordKind)
            return CardKeywords.Get(engrave.KeywordId ?? "")?.Name ?? engrave.KeywordId ?? "?";
        if (engrave.EffectJson is not { } json) return "?";
        try
        {
            var effect = Battle.Engine.DeckCardAugments.ParseEffect(json);
            return PlainText(CardTextFormatter.FormatEffects(new[] { effect })).TrimEnd('。');
        }
        catch (System.Exception) { return "?"; }
    }

    /// <summary>カード文の印（[N:1]・[K:wild] など）を、画面に出る文字に置き換える。</summary>
    private static string PlainText(string marked) =>
        System.Text.RegularExpressions.Regex.Replace(
            marked.Replace("\n", ""),
            @"\[([A-Z]):([^\]|]+)(?:\|[^\]]*)?\]",
            m => m.Groups[1].Value switch
            {
                "K" => CardKeywords.Get(m.Groups[2].Value)?.Name ?? m.Groups[2].Value,
                "S" => Battle.Statuses.BattleStatusTextCatalog.All.TryGetValue(m.Groups[2].Value, out var status)
                    ? status.Name
                    : m.Groups[2].Value,
                "P" => m.Groups[2].Value == "calm" ? "静" : m.Groups[2].Value == "motion" ? "動" : m.Groups[2].Value,
                _ => m.Groups[2].Value,
            });

    private static string RelicName(string id, DataCatalog? catalog) =>
        catalog is not null && catalog.Relics.TryGetValue(id, out var relic) ? relic.Name : id;

    private static string PotionName(string id, DataCatalog? catalog) =>
        catalog is not null && catalog.TryGetPotion(id, out var potion) ? potion.Name : id;

    private static string CharacterName(string id, DataCatalog? catalog) =>
        catalog is not null && catalog.TryGetCharacter(id, out var character) ? character.Name : id;
}
