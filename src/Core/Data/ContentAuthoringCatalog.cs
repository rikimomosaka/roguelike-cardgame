using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;

namespace RoguelikeCardGame.Core.Data;

/// <summary>
/// Stable vocabulary exposed to browser authoring tools. Keeping these values in Core prevents
/// the legacy editors, the unified workbench, and executable rules from maintaining separate
/// lists. Adding a brand-new action still requires an engine implementation; this catalog only
/// describes values that the current engine understands.
/// </summary>
public static class ContentAuthoringCatalog
{
    /// <summary>Authoring UI display names keyed as "category:value".</summary>
    public static IReadOnlyDictionary<string, string> DisplayNames { get; } =
        new ReadOnlyDictionary<string, string>(new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["rarities:0"] = "基本", ["rarities:1"] = "コモン", ["rarities:2"] = "レア",
            ["rarities:3"] = "エピック", ["rarities:4"] = "レジェンダリー", ["rarities:5"] = "特殊",
            ["acts:1"] = "第1層", ["acts:2"] = "第2層", ["acts:3"] = "第3層",
            ["cardTypes:Attack"] = "攻撃", ["cardTypes:Skill"] = "スキル",
            ["cardTypes:Power"] = "アーツ", ["cardTypes:Curse"] = "カース",
            ["cardTypes:Status"] = "状態異常", ["cardTypes:Unit"] = "召喚",
            ["characterClasses:Striker"] = "ストライカー",
            ["characterClasses:Guardian"] = "ガーディアン",
            ["characterClasses:Tactician"] = "タクティシャン",
            ["characterClasses:Enhancer"] = "エンハンサー",
            ["cardPoolClasses:Universal"] = "ユニバーサル",
            ["cardPoolClasses:Striker"] = "ストライカー",
            ["cardPoolClasses:Guardian"] = "ガーディアン",
            ["cardPoolClasses:Tactician"] = "タクティシャン",
            ["cardPoolClasses:Enhancer"] = "エンハンサー",
            ["cardPoolClasses:Enemy"] = "敵専用",
            ["cardPoolKinds:Basic"] = "基本カード",
            ["cardPoolKinds:Reward"] = "報酬カード",
            ["cardPoolKinds:Legend"] = "レジェンダリー（ボス報酬）",
            ["scopes:self"] = "自身", ["scopes:single"] = "単体",
            ["scopes:random"] = "ランダム", ["scopes:all"] = "全体",
            ["sides:enemy"] = "敵", ["sides:ally"] = "味方",
            ["selects:random"] = "ランダム", ["selects:choose"] = "選択", ["selects:all"] = "全て",
            ["piles:hand"] = "手札", ["piles:draw"] = "山札", ["piles:discard"] = "捨札", ["piles:exhaust"] = "除外",
            ["tiers:Normal"] = "通常", ["tiers:Elite"] = "強敵", ["tiers:Boss"] = "ボス",
            ["moveKinds:Attack"] = "攻撃", ["moveKinds:Defend"] = "防御",
            ["moveKinds:Buff"] = "バフ", ["moveKinds:Debuff"] = "デバフ", ["moveKinds:Multi"] = "複合",
            ["tileKinds:Start"] = "開始地点", ["tileKinds:Enemy"] = "敵", ["tileKinds:Elite"] = "強敵",
            ["tileKinds:Rest"] = "休息所", ["tileKinds:Merchant"] = "商人", ["tileKinds:Treasure"] = "宝箱",
            ["tileKinds:Unknown"] = "不明", ["tileKinds:Boss"] = "ボス", ["tileKinds:Event"] = "イベント",
            ["eventRarities:common"] = "一般", ["eventRarities:uncommon"] = "珍しい", ["eventRarities:rare"] = "稀",
            ["costDurations:untilPlayed"] = "使用するまで", ["costDurations:untilTurnEnd"] = "ターン終了まで",
            ["cardAbilities:finisher"] = "終撃", ["cardAbilities:reprise"] = "再演",
            ["cardAbilities:contingency"] = "伏策",
            ["contingencyTriggers:TurnStart"] = "ターン開始時",
            ["contingencyTriggers:BeforeEnemyAttack"] = "相手のアタック時",
            ["contingencyTriggers:ComboReached"] = "コンボ達成時",
            ["characterTraitTriggers:OnTurnStart"] = "ターン開始時",
            ["characterTraitTriggers:OnComboReached"] = "最大コンボ達成時",
            ["characterTraitTriggers:OnContingencyTriggered"] = "伏策発動後",
            ["characterTraitTriggers:OnResonanceConsumed"] = "共鳴発動後",
            ["characterTraitTriggers:OnCalmTurnEnd"] = "静でターン終了時",
            ["characterTraitTriggers:OnMotionEntered"] = "動になった時",
            ["characterTraitTriggers:OnFinisherUsed"] = "終撃使用時",
            ["characterTraitTriggers:OnCardExiled"] = "カードが除外された時",
            ["characterTraitTriggers:BeforeBlockReset"] = "ターン終了時（ブロック処理前）",
            ["characterTraitTriggers:OnJustGuard"] = "自身がジャストガードした時",
            ["actions:preserveBlock"] = "その一撃からターン終了までブロックを消費しない",
            ["actions:blockReserve"] = "このターン、被アタック時に不足分を補充（累計上限）",
            ["characterTraitTriggers:OnFullBlock"] = "自身のブロックで敵のアタックを完全防御した時",
            ["characterTraitTriggers:OnEnemyAttackHpLoss"] = "敵のアタックで自身のHPが減った時",
            ["actions:temporaryBlock"] = "ターン終了までブロック",
            ["actions:nextAttackBlock"] = "次の被アタック時にブロック補充",
            ["characterTraitTriggers:OnWildActivated"] = "ワイルド系が有効な時",
            ["characterTraitTriggers:OnAttackHpLossDealt"] = "アタックで敵のHPを減らした時",
            ["actions:searchContingency"] = "山札から伏策を手札に加える",
            ["actions:copyContingencies"] = "発動待ちの伏策をコピー",
            ["actions:drawWithWild"] = "山札の先頭にワイルドを刻印して引く",
            ["actions:gatherMarks"] = "標的を集める", ["actions:inscribeCharge"] = "蓄電刻印",
            ["actions:clearCharge"] = "帯電を全て失う", ["actions:gainCharge"] = "帯電を得る",
            ["actions:electricalDamage"] = "放電ダメージ",
            ["effectConditionTypes:energyAtLeast"] = "自身のエナジーが◯以上",
            ["effectConditionTypes:gaugeAtLeast"] = "自身のゲージが◯以上",
            ["effectConditionTypes:chargeAtLeast"] = "自身の帯電が◯以上",
            ["effectConditionTypes:targetCrackAtLeast"] = "対象の亀裂が◯以上",
            ["actions:dispelBuff"] = "バフ全解除", ["actions:dispelDebuff"] = "デバフ全解除",
            ["actions:stealBuff"] = "敵のバフを奪う",
            ["actions:healAttackDamagePercent"] = "アタックによるHP減少量の割合で回復",
            ["actions:clearBlock"] = "自身のブロックを0にする",
            ["actions:attackPerStrength"] = "攻勢の数だけアタック",
            ["actions:spendAllBlock"] = "自身のブロックを全て消費",
            ["characterTraitTriggers:OnBrewedItemUsed"] = "自分が調合品を持つ消耗品を使用した時",
            ["characterTraitTriggers:OnCurseExiled"] = "カースが除外された時",
            ["traitPassiveActions:modifyCardCost"] = "手札のカードのコスト増減（負の数で軽減）",
            ["characterTraitTriggers:OnBattleStart"] = "戦闘開始時",
            ["characterTraitTriggers:OnTurnEnd"] = "ターン終了時",
            ["characterTraitTriggers:OnPlayCard"] = "カード使用時",
            ["characterTraitTriggers:OnDamageReceived"] = "被ダメージ時",
            ["characterTraitTriggers:OnEnemyDeath"] = "敵撃破時",
            ["characterTraitTriggers:OnCardDiscarded"] = "カードを効果で捨てた時",

            ["actions:attack"] = "攻撃", ["actions:block"] = "ブロック", ["actions:buff"] = "バフ",
            ["actions:debuff"] = "デバフ", ["actions:heal"] = "回復", ["actions:draw"] = "ドロー",
            ["actions:discard"] = "捨てる", ["actions:gainEnergy"] = "エナジー獲得",
            ["actions:expandBattleBackpackUp"] = "戦闘中だけバックパックを上に拡張",
            ["actions:brewReagent"] = "試薬を1本調合", ["actions:fillReagents"] = "試薬を入るだけ調合",
            ["actions:brewItem"] = "指定した薬を調合",
            ["actions:gainComboGauge"] = "ゲージ獲得",
            ["actions:gainMaxEnergy"] = "ターン開始エナジー増加", ["actions:exhaustCard"] = "カード除外",
            ["actions:upgrade"] = "カード強化", ["actions:summon"] = "召喚", ["actions:selfDamage"] = "自傷",
            ["actions:addCard"] = "カード追加", ["actions:recoverFromDiscard"] = "捨札回収",
            ["actions:recoverFromExhaust"] = "除外回収",
            ["actions:expandBackpackRight"] = "バックパックを右に拡張", ["actions:expandBackpackUp"] = "バックパックを上に拡張",
            ["actions:modifyCardCost"] = "カードコスト変更", ["actions:setPhase"] = "位相変更", ["actions:invertPhase"] = "位相反転", ["actions:augmentCards"] = "カードに能力付与", ["actions:saveComboAttacks"] = "残光で再実行するカードをコンボから保存", ["actions:resetCombo"] = "現在コンボを0にする", ["actions:gainMaxHp"] = "最大HP増加",
            ["actions:gainGold"] = "ゴールド獲得", ["actions:healHp"] = "HP回復",
            ["actions:energyPerTurnBonus"] = "ターン開始エナジー補正",
            ["actions:attackPowerBonus"] = "攻撃力補正", ["actions:defensePowerBonus"] = "守備力補正",
            ["actions:cardsDrawnPerTurnBonus"] = "ターンドロー枚数補正",
            ["actions:goldRewardMultiplier"] = "ゴールド報酬倍率", ["actions:shopPriceMultiplier"] = "商店価格倍率",
            ["actions:rewardCardChoicesBonus"] = "報酬カード候補数補正",
            ["actions:rewardRerollAvailable"] = "報酬リロール有効化",
            ["actions:unknownTileWeightDelta"] = "不明マス重み補正", ["actions:restHealBonus"] = "休息回復量補正",

            ["triggers:OnPickup"] = "取得時", ["triggers:OnBattleStart"] = "戦闘開始時",
            ["triggers:OnBattleEnd"] = "戦闘終了時", ["triggers:OnTurnStart"] = "ターン開始時",
            ["triggers:OnTurnEnd"] = "ターン終了時", ["triggers:OnPlayCard"] = "カード使用時",
            ["triggers:OnEnemyDeath"] = "敵撃破時", ["triggers:OnDamageReceived"] = "被ダメージ時",
            ["triggers:OnHit"] = "攻撃命中時", ["triggers:OnCombo"] = "コンボ時",
            ["triggers:OnMapTileResolved"] = "マス解決時", ["triggers:OnCardDiscarded"] = "カード破棄時",
            ["triggers:OnCardExhausted"] = "カード除外時", ["triggers:OnSelfExiled"] = "このカードが除外された時（カード専用）",
            ["triggers:OnSelfDrawn"] = "このカードを引いた時（カード専用）",
            ["triggers:OnSelfDiscarded"] = "このカードが効果で捨てられた時（カード専用）",
            ["triggers:OnSelfTurnEndInHand"] = "ターン終了時にこのカードが手札にある時（カード専用）",
            ["effectConditionTypes:targetHasStatus"] = "対象が状態異常を持つ",
            ["effectConditionTypes:selfHasStatus"] = "自身が状態異常を持つ",
            ["effectConditionTypes:targetHpAtMost"] = "対象のHPが◯%以下",
            ["effectConditionTypes:selfHpAtMost"] = "自身のHPが◯%以下",
            ["effectConditionTypes:handAtMost"] = "ほかの手札が◯枚以下",
            ["effectConditionTypes:selfBlockAtLeast"] = "自身のブロックが◯以上",
            ["effectConditionTypes:handAtLeast"] = "ほかの手札が◯枚以上",
            ["effectConditionTypes:exileAtLeast"] = "除外が◯枚以上",
            ["effectConditionTypes:discardAtLeast"] = "捨札が◯枚以上",
            ["effectConditionTypes:cardsPlayedAtLeast"] = "このターン◯枚目以降",
            ["effectConditionTypes:cardsPlayedAtMost"] = "このターン◯枚目まで",
            ["effectConditionTypes:comboAtMost"] = "現在コンボが◯以下（0 = コンボ0の時）",
            ["effectConditionTypes:comboAtLeast"] = "現在コンボが◯以上",
            ["triggers:OnEnterShop"] = "商店入場時",
            ["triggers:OnEnterRestSite"] = "休息所入場時", ["triggers:OnRest"] = "休息時",
            ["triggers:OnRewardGenerated"] = "報酬生成時", ["triggers:OnCardAddedToDeck"] = "デッキ追加時",
            ["triggers:Passive"] = "常時",

            ["amountSources:handCount"] = "手札枚数", ["amountSources:drawPileCount"] = "山札枚数",
            ["amountSources:backpackPotionCount"] = "バックパックの薬の本数",
            ["amountSources:backpackFreeCells"] = "バックパックの空きマス数", ["amountSources:backpackOccupiedCells"] = "バックパックの占有マス数",
            ["amountSources:discardPileCount"] = "捨札枚数", ["amountSources:exhaustPileCount"] = "除外枚数",
            ["amountSources:selfHp"] = "自身の現在HP", ["amountSources:selfHpLost"] = "自身の減少HP",
            ["amountSources:selfBlock"] = "自身のブロック", ["amountSources:comboCount"] = "現在コンボ",
            ["amountSources:maxComboThisTurn"] = "このターンの最大コンボ",
            ["amountSources:energy"] = "現在エナジー", ["amountSources:powerCardCount"] = "アーツカード枚数",
            ["amountSources:currentCost"] = "対象カードの現在コスト",
            ["amountSources:selfAttack"] = "自身の攻撃力", ["amountSources:selfDefense"] = "自身の守備力",
            ["amountSources:selfAttackTimesExhaustCount"] = "自身の攻撃力×除外枚数",

            ["eventEffectTypes:gainGold"] = "ゴールド獲得", ["eventEffectTypes:payGold"] = "ゴールド支払い",
            ["eventEffectTypes:payGoldPercent"] = "ゴールドを割合で失う",
            ["eventEffectTypes:heal"] = "HP回復", ["eventEffectTypes:healPercent"] = "HPを割合で回復",
            ["eventEffectTypes:fullHeal"] = "HP全回復",
            ["eventEffectTypes:takeDamage"] = "ダメージを受ける",
            ["eventEffectTypes:takeDamagePercent"] = "最大HPの割合のダメージ",
            ["eventEffectTypes:gainMaxHp"] = "最大HP増加", ["eventEffectTypes:loseMaxHp"] = "最大HP減少",
            ["eventEffectTypes:modifyStat"] = "能力値の増減（攻撃力・守備力・エナジー・ドロー）",
            ["eventEffectTypes:gainRelicRandom"] = "ランダムレリック獲得（旧形式）",
            ["eventEffectTypes:gainRelic"] = "レリック入手",
            ["eventEffectTypes:loseRelic"] = "レリックを失う",
            ["eventEffectTypes:grantCardReward"] = "カード報酬獲得",
            ["eventEffectTypes:gainCard"] = "指定カード獲得",
            ["eventEffectTypes:gainLegendaryConsumable"] = "レジェンダリー消耗カード入手",
            ["eventEffectTypes:removeCard"] = "カード削除", ["eventEffectTypes:upgradeCard"] = "カード強化",
            ["eventEffectTypes:duplicateCard"] = "カード複製", ["eventEffectTypes:transformCard"] = "カード変化", ["eventEffectTypes:engraveCard"] = "カードに刻印",
            ["eventEffectTypes:gainPotion"] = "ポーション入手", ["eventEffectTypes:losePotion"] = "ポーションを失う",
            ["eventEffectTypes:upgradePotion"] = "ポーション強化",
            ["eventEffectTypes:expandBackpack"] = "バックパックを上に拡張",
            ["eventEffectTypes:nextBattle"] = "次の戦闘への持ち越し効果",
            ["eventEffectTypes:chance"] = "確率で分岐",
            ["eventEffectTypes:continue"] = "次の場面へ続く（多段イベント）",
            ["eventEffectTypes:startBattle"] = "戦闘開始",
            ["eventEffectTypes:revealMap"] = "「？」マスの中身を見えるようにする",
            ["eventEffectTypes:setUnknownRooms"] = "「？」マスの中身を変える",
            ["eventConditionTypes:minGold"] = "必要ゴールド", ["eventConditionTypes:minHp"] = "必要HP",
            ["eventConditionTypes:minMaxHp"] = "必要な最大HP",
            ["eventConditionTypes:hpPercentAtLeast"] = "HPの割合が以上", ["eventConditionTypes:hpPercentAtMost"] = "HPの割合が以下",
            ["eventConditionTypes:hasRelic"] = "レリックを所持", ["eventConditionTypes:lacksRelic"] = "レリックを持っていない",
            ["eventConditionTypes:minRelicCount"] = "レリックの所持数",
            ["eventConditionTypes:deckCount"] = "デッキの条件に合うカードの枚数",
            ["eventConditionTypes:minDeckSize"] = "デッキの枚数",
            ["eventConditionTypes:character"] = "キャラクター", ["eventConditionTypes:characterClass"] = "クラス",
            ["eventConditionTypes:act"] = "層",
            ["eventConditionTypes:hasPotion"] = "ポーションを所持", ["eventConditionTypes:canExpandBackpack"] = "バックパックを上に拡張可能",
            ["eventConditionTypes:all"] = "全て満たす", ["eventConditionTypes:any"] = "どれかを満たす",
            ["eventConditionTypes:not"] = "満たさない",
            ["eventStats:attack"] = "攻撃力", ["eventStats:defense"] = "守備力",
            ["eventStats:energy"] = "エナジー（毎ターン）", ["eventStats:draw"] = "ドロー（毎ターン）",
            ["eventPickModes:random"] = "ランダム", ["eventPickModes:choose"] = "プレイヤーが選ぶ",
            ["eventPickModes:specific"] = "指定したもの", ["eventPickModes:all"] = "全て",
            ["eventCardPools:universal"] = "共通カード", ["eventCardPools:class"] = "自クラスのカード",
            ["eventCardPools:any"] = "共通・自クラスの両方",

            ["statuses:sparkRecoil"] = "攻勢減少", ["statuses:frostRecoil"] = "守勢減少",
            ["statuses:strength"] = "攻勢", ["statuses:dexterity"] = "守勢", ["statuses:omnistrike"] = "拡散",
            ["statuses:marked"] = "標的", ["statuses:crack"] = "亀裂", ["statuses:vulnerable"] = "手薄", ["statuses:weak"] = "萎縮", ["statuses:poison"] = "毒",
            ["statuses:barrier"] = "バリア", ["statuses:lifesteal"] = "吸血", ["statuses:reflect"] = "反射",
            ["statuses:handCostReduction"] = "節制", ["statuses:handCostIncrease"] = "浪費",
            ["statuses:vigor"] = "元気", ["statuses:execution"] = "執行", ["statuses:pursuit"] = "追撃", ["statuses:regeneration"] = "再生",
            ["statuses:healingLight"] = "癒光",
            ["statuses:buffLock"] = "強化封じ", ["statuses:debuffWard"] = "弱体無効",
            ["statuses:fortify"] = "堅牢", ["statuses:resistance"] = "耐性", ["statuses:revive"] = "復活",
            ["statuses:growth"] = "成長", ["statuses:insight"] = "洞察", ["statuses:haste"] = "加速",
            ["statuses:continuity"] = "継続", ["statuses:mastery"] = "熟練",
            ["statuses:afterimage"] = "残光", ["statuses:steadfast"] = "堅持",
            ["statuses:cover"] = "護衛", ["statuses:defensiveStance"] = "堅陣",
            ["statuses:comboCarryover"] = "連環", ["statuses:afterglow"] = "余韻",
            ["statuses:resonance"] = "共鳴",
            ["statuses:virulentPoison"] = "猛毒", ["statuses:stagnation"] = "停滞", ["statuses:burn"] = "火傷",
            ["statuses:scorch"] = "灼痕",
            ["statuses:confusion"] = "混乱", ["statuses:curse"] = "呪縛", ["statuses:bind"] = "束縛",
            ["statuses:silence"] = "沈黙", ["statuses:seal"] = "封印", ["statuses:exhaustion"] = "疲労",
            ["statuses:distress"] = "動揺", ["statuses:disruption"] = "攪乱", ["statuses:sleep"] = "休眠",
        });

    public static IReadOnlyList<string> EffectActions { get; } = Array.AsReadOnly(new[]
    {
        "attack", "block", "buff", "debuff", "heal", "draw", "discard",
        "searchContingency", "copyContingencies", "drawWithWild", "stealBuff", "dispelBuff", "dispelDebuff", "gatherMarks", "inscribeCharge", "clearCharge", "gainCharge", "electricalDamage", "healAttackDamagePercent",
        "temporaryBlock", "nextAttackBlock", "blockReserve", "preserveBlock", "spendAllBlock", "clearBlock", "attackPerStrength",
        "expandBattleBackpackUp", "brewReagent", "fillReagents", "brewItem", "gainEnergy", "gainComboGauge", "gainMaxEnergy", "exhaustCard", "upgrade", "summon",
        "selfDamage", "addCard", "recoverFromDiscard", "recoverFromExhaust", "modifyCardCost", "setPhase", "invertPhase", "augmentCards", "saveComboAttacks", "resetCombo",
        "expandBackpackRight", "expandBackpackUp", "gainMaxHp", "gainGold", "healHp", "energyPerTurnBonus",
        "cardsDrawnPerTurnBonus", "goldRewardMultiplier", "shopPriceMultiplier",
        "rewardCardChoicesBonus", "rewardRerollAvailable", "unknownTileWeightDelta",
        "restHealBonus", "attackPowerBonus", "defensePowerBonus",
    });

    public static IReadOnlyList<string> Triggers { get; } = Array.AsReadOnly(new[]
    {
        "OnPickup", "OnBattleStart", "OnBattleEnd", "OnTurnStart", "OnTurnEnd",
        "OnPlayCard", "OnEnemyDeath", "OnDamageReceived", "OnHit", "OnCombo",
        "OnMapTileResolved", "OnCardDiscarded", "OnCardExhausted", "OnSelfExiled", "OnSelfDrawn", "OnSelfDiscarded", "OnSelfTurnEndInHand", "OnEnterShop",
        "OnEnterRestSite", "OnRest", "OnRewardGenerated", "OnCardAddedToDeck", "Passive",
    });

    /// <summary>カードの効果の条件（effects[n].condition.type）。2026-12-08〜。</summary>
    public static IReadOnlyList<string> EffectConditionTypes { get; } = Array.AsReadOnly(
        System.Linq.Enumerable.ToArray(System.Linq.Enumerable.Concat(
            RoguelikeCardGame.Core.Cards.EffectConditions.StatusTypes,
            RoguelikeCardGame.Core.Cards.EffectConditions.ValueTypes)));

    public static IReadOnlyList<string> AmountSources { get; } = Array.AsReadOnly(new[]
    {
        "handCount", "drawPileCount", "discardPileCount", "exhaustPileCount", "backpackFreeCells", "backpackOccupiedCells", "backpackPotionCount",
        "selfHp", "selfHpLost", "selfBlock", "comboCount", "maxComboThisTurn", "energy", "powerCardCount",
        "selfAttack", "selfDefense", "selfAttackTimesExhaustCount",
        // modifyCardCost only: resolve once per selected card so "set cost to zero"
        // remains correct even when the selected cards currently have different costs.
        "currentCost",
    });

    public static IReadOnlyList<string> EventEffectTypes { get; } = Array.AsReadOnly(new[]
    {
        "gainGold", "payGold", "payGoldPercent", "heal", "healPercent", "fullHeal",
        "takeDamage", "takeDamagePercent", "gainMaxHp", "loseMaxHp", "modifyStat",
        "gainRelic", "loseRelic", "gainRelicRandom",
        "grantCardReward", "gainCard", "gainLegendaryConsumable",
        "removeCard", "upgradeCard", "duplicateCard", "transformCard", "engraveCard",
        "gainPotion", "losePotion", "upgradePotion", "expandBackpack",
        "nextBattle", "chance", "continue", "startBattle", "revealMap", "setUnknownRooms",
    });

    public static IReadOnlyList<string> EventConditionTypes { get; } = Array.AsReadOnly(new[]
    {
        "minGold", "minHp", "minMaxHp", "hpPercentAtLeast", "hpPercentAtMost",
        "hasRelic", "lacksRelic", "minRelicCount", "deckCount", "minDeckSize",
        "character", "characterClass", "act", "hasPotion", "canExpandBackpack",
        "all", "any", "not",
    });

    public static IReadOnlyList<string> CharacterClasses { get; } =
        Array.AsReadOnly(Enum.GetNames<CharacterClass>());

    public static IReadOnlyList<string> CardPoolClasses { get; } =
        Array.AsReadOnly(Enum.GetNames<CardPoolClass>());

    public static IReadOnlyList<string> CardPoolKinds { get; } =
        Array.AsReadOnly(Enum.GetNames<CardPoolKind>());

    public static IReadOnlyList<string> CardAbilityTypes { get; } =
        Array.AsReadOnly(new[] { "finisher", "reprise", "contingency" });

    public static IReadOnlyList<string> ContingencyTriggerTimings { get; } =
        Array.AsReadOnly(Enum.GetNames<RoguelikeCardGame.Core.Cards.ContingencyTriggerTiming>());

    /// <summary>特性の常時の効果（trait.passives）として書ける action。</summary>
    public static IReadOnlyList<string> TraitPassiveActions => TraitPassives.SupportedActions;

    public static IReadOnlyList<string> CharacterTraitTriggers { get; } =
        Array.AsReadOnly(Enum.GetNames<CharacterTraitTrigger>());
}
