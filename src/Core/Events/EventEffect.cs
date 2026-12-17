using System.Collections.Generic;
using System.Collections.Immutable;
using System.Text.Json.Serialization;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Events;

/// <summary>イベント選択肢が適用する効果。タグ付き union（record hierarchy）。</summary>
/// <remarks>
/// 解決中のイベント（<see cref="EventInstance"/>）はセーブに含まれるため、ここに足した型は
/// JsonDerivedType にも必ず登録する。JSON 定義の読み込みは <see cref="EventJsonLoader"/>。
/// </remarks>
[JsonPolymorphic(TypeDiscriminatorPropertyName = "$type")]
[JsonDerivedType(typeof(GainGold), typeDiscriminator: "gainGold")]
[JsonDerivedType(typeof(PayGold), typeDiscriminator: "payGold")]
[JsonDerivedType(typeof(PayGoldPercent), typeDiscriminator: "payGoldPercent")]
[JsonDerivedType(typeof(Heal), typeDiscriminator: "heal")]
[JsonDerivedType(typeof(HealPercent), typeDiscriminator: "healPercent")]
[JsonDerivedType(typeof(FullHeal), typeDiscriminator: "fullHeal")]
[JsonDerivedType(typeof(TakeDamage), typeDiscriminator: "takeDamage")]
[JsonDerivedType(typeof(TakeDamagePercent), typeDiscriminator: "takeDamagePercent")]
[JsonDerivedType(typeof(GainMaxHp), typeDiscriminator: "gainMaxHp")]
[JsonDerivedType(typeof(LoseMaxHp), typeDiscriminator: "loseMaxHp")]
[JsonDerivedType(typeof(ModifyStat), typeDiscriminator: "modifyStat")]
[JsonDerivedType(typeof(GainRelicRandom), typeDiscriminator: "gainRelicRandom")]
[JsonDerivedType(typeof(GainRelic), typeDiscriminator: "gainRelic")]
[JsonDerivedType(typeof(LoseRelic), typeDiscriminator: "loseRelic")]
[JsonDerivedType(typeof(GrantCardReward), typeDiscriminator: "grantCardReward")]
[JsonDerivedType(typeof(GainCard), typeDiscriminator: "gainCard")]
[JsonDerivedType(typeof(GainLegendaryConsumable), typeDiscriminator: "gainLegendaryConsumable")]
[JsonDerivedType(typeof(ModifyDeck), typeDiscriminator: "modifyDeck")]
[JsonDerivedType(typeof(GainPotion), typeDiscriminator: "gainPotion")]
[JsonDerivedType(typeof(LosePotion), typeDiscriminator: "losePotion")]
[JsonDerivedType(typeof(UpgradePotion), typeDiscriminator: "upgradePotion")]
[JsonDerivedType(typeof(ExpandBackpack), typeDiscriminator: "expandBackpack")]
[JsonDerivedType(typeof(NextBattle), typeDiscriminator: "nextBattle")]
[JsonDerivedType(typeof(Chance), typeDiscriminator: "chance")]
[JsonDerivedType(typeof(Continue), typeDiscriminator: "continue")]
[JsonDerivedType(typeof(StartBattle), typeDiscriminator: "startBattle")]
[JsonDerivedType(typeof(RevealMap), typeDiscriminator: "revealMap")]
[JsonDerivedType(typeof(SetUnknownRooms), typeDiscriminator: "setUnknownRooms")]
public abstract record EventEffect
{
    public sealed record GainGold(int Amount) : EventEffect;
    public sealed record PayGold(int Amount) : EventEffect;
    /// <summary>所持ゴールドの Percent% を失う（端数切り上げ）。</summary>
    public sealed record PayGoldPercent(int Percent) : EventEffect;
    public sealed record Heal(int Amount) : EventEffect;
    /// <summary>最大HP の Percent% 回復（端数切り上げ）。</summary>
    public sealed record HealPercent(int Percent) : EventEffect;
    public sealed record FullHeal() : EventEffect;
    public sealed record TakeDamage(int Amount) : EventEffect;
    /// <summary>最大HP の Percent% のダメージ（端数切り上げ）。</summary>
    public sealed record TakeDamagePercent(int Percent) : EventEffect;
    public sealed record GainMaxHp(int Amount) : EventEffect;
    public sealed record LoseMaxHp(int Amount) : EventEffect;

    /// <summary>ラン中ずっと続く能力値の増減（攻撃力・守備力・エナジー・ドロー）。</summary>
    public sealed record ModifyStat(RunStat Stat, int Amount) : EventEffect;

    /// <summary>旧形式（ランダムなレリック・レア度指定）。新しい定義は <see cref="GainRelic"/> を使う。</summary>
    public sealed record GainRelicRandom(CardRarity Rarity) : EventEffect;

    /// <summary>
    /// レリック入手。Mode: random（候補から 1 つ）/ choose（候補から Count 個を提示して選ぶ）/ specific（RelicId）。
    /// 候補は通常入手プール（RelicIds 指定があればその中）から、未所持・Rarity 一致のもの。
    /// </summary>
    public sealed record GainRelic(
        EventPickMode Mode,
        string? RelicId = null,
        ImmutableArray<string> RelicIds = default,
        CardRarity? Rarity = null,
        int Count = 3) : EventEffect
    {
        // 未指定（default）のままだとセーブの JSON 化で落ちるので、空配列にそろえる。
        public ImmutableArray<string> RelicIds { get; init; } = RelicIds.IsDefault ? ImmutableArray<string>.Empty : RelicIds;
    }

    /// <summary>レリックを失う。Mode: random / choose（所持品から選ぶ）/ specific（RelicId）。</summary>
    public sealed record LoseRelic(EventPickMode Mode, string? RelicId = null) : EventEffect;

    /// <summary>
    /// カード報酬（3 枚から 1 枚選ぶ）。Pool: universal（共通）/ class（自クラス）/ any（両方）。
    /// Rarity・CardType・Keyword を指定すると、その条件のカードだけから抽選する。
    /// </summary>
    public sealed record GrantCardReward(
        EventCardPool Pool = EventCardPool.Universal,
        CardRarity? Rarity = null,
        CardType? CardType = null,
        string? Keyword = null) : EventEffect;

    public sealed record GainCard(string CardId, int Count = 1, bool Upgraded = false) : EventEffect;

    /// <summary>クラス・キャラクターを問わず、レジェンダリーを1枚抽選してバックパックで受け取る。</summary>
    public sealed record GainLegendaryConsumable() : EventEffect;

    /// <summary>
    /// デッキのカードへの操作（削除・強化・複製・変化・刻印）。
    /// Mode: choose（プレイヤーが Count 枚選ぶ）/ random（Count 枚）/ all（条件に合う全て）。
    /// Engrave は刻印するもの（キーワードか効果）。Operation = Engrave のときだけ使う。
    /// </summary>
    public sealed record ModifyDeck(
        EventDeckOperation Operation,
        EventPickMode Mode,
        int Count = 1,
        EventCardFilter? Filter = null,
        Cards.DeckCardAugment? Engrave = null) : EventEffect;

    /// <summary>ポーション入手。Mode: random / specific（PotionId）。空き枠がなければ入手しない。</summary>
    public sealed record GainPotion(EventPickMode Mode, string? PotionId = null, int Count = 1) : EventEffect;

    /// <summary>ポーションを失う。Mode: random（1 つ）/ all（全て）。</summary>
    public sealed record LosePotion(EventPickMode Mode) : EventEffect;

    /// <summary>
    /// 持っているポーションを強化する（強化形態は ID・名前の末尾に "+"、PotionDefinition 参照。2026-12-05〜）。
    /// Mode: random（まだ強化していないものから Count 個）/ all（全て）。強化できるものが無ければ何もしない。
    /// </summary>
    public sealed record UpgradePotion(EventPickMode Mode, int Count = 1) : EventEffect;

    public sealed record ExpandBackpack(int Amount) : EventEffect;

    /// <summary>次の Battles 回の戦闘に効果を持ち越す（戦闘開始時に適用）。</summary>
    public sealed record NextBattle(PendingBattleEffect Effect) : EventEffect;

    /// <summary>重み付きの確率分岐。選ばれた結果の効果を続けて適用し、結果文を差し替える。</summary>
    public sealed record Chance(ImmutableArray<EventOutcome> Outcomes) : EventEffect;

    /// <summary>多段イベント: 効果を全て適用した後、本文と選択肢を差し替えて続ける。</summary>
    public sealed record Continue(string Message, ImmutableArray<EventChoice> Choices) : EventEffect;

    /// <summary>戦闘を始める（イベントは終わる）。勝てば通常の戦闘報酬。</summary>
    public sealed record StartBattle(string EncounterId) : EventEffect;

    /// <summary>この層の「？」マスの中身を全て見えるようにする。</summary>
    public sealed record RevealMap() : EventEffect;

    /// <summary>この層のまだ入っていない「？」マスの中身を Kind に変える。</summary>
    public sealed record SetUnknownRooms(Map.TileKind Kind) : EventEffect;
}

/// <summary>ラン中の能力値補正の対象。</summary>
public enum RunStat
{
    Attack,
    Defense,
    Energy,
    Draw,
}

/// <summary>入手・喪失・カード操作の選び方。</summary>
public enum EventPickMode
{
    Random,
    Choose,
    Specific,
    All,
}

public enum EventDeckOperation
{
    Remove,
    Upgrade,
    Duplicate,
    Transform,
    /// <summary>刻印（2026-11-30〜）。刻印はデッキに残り、毎バトル最初から付いている。</summary>
    Engrave,
}

public enum EventCardPool
{
    Universal,
    Class,
    Any,
}

/// <summary>デッキ操作・デッキ条件で使うカードの絞り込み。未指定の項目は絞り込まない。</summary>
public sealed record EventCardFilter(
    CardType? CardType = null,
    string? Keyword = null,
    bool? Basic = null,
    string? CardId = null,
    CardRarity? Rarity = null,
    bool? Upgraded = null);

/// <summary>確率分岐の結果 1 つ分。</summary>
public sealed record EventOutcome(
    int Weight,
    ImmutableArray<EventEffect> Effects,
    string ResultMessage = "");
