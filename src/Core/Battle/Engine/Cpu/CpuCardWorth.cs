using System;
using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// 状態異常 1 つあたりの価値（点。アタック 1 ダメージ = 1 点）。持っている本人から見た値で、
/// バフは得、デバフは損。数値はカードの査定（src/Client/src/cardValue/cardValue.ts）にそろえ、表に無い物は近い物から決めた。
/// </summary>
internal static class CpuStatusValues
{
    private static readonly Dictionary<string, double> BuffValues = new(StringComparer.Ordinal)
    {
        [BattleStatusIds.Strength] = 10,
        [BattleStatusIds.Dexterity] = 10,
        [BattleStatusIds.Omnistrike] = 5,
        [BattleStatusIds.Barrier] = 5,
        [BattleStatusIds.Lifesteal] = 6,
        [BattleStatusIds.Reflect] = 2,
        [BattleStatusIds.HandCostReduction] = 5,
        [BattleStatusIds.Vigor] = 4,
        [BattleStatusIds.Execution] = 6,
        [BattleStatusIds.Pursuit] = 3,
        [BattleStatusIds.HealingLight] = 17, // 4種の平均6.75点 × 実回復2.5回
        [BattleStatusIds.Regeneration] = 4,
        [BattleStatusIds.Fortify] = 7.0 / 6.0,
        [BattleStatusIds.DebuffWard] = 4,
        [BattleStatusIds.Resistance] = 3,
        [BattleStatusIds.Revive] = 30,
        [BattleStatusIds.Growth] = 6,
        [BattleStatusIds.Insight] = 2,
        [BattleStatusIds.Haste] = 5,
        [BattleStatusIds.Continuity] = 3,
        [BattleStatusIds.Mastery] = 4,
        [BattleStatusIds.Afterimage] = 8,
        [BattleStatusIds.Steadfast] = 3,
        [BattleStatusIds.Cover] = 2,
        [BattleStatusIds.DefensiveStance] = 2,
        [BattleStatusIds.ComboCarryover] = 3,
        [BattleStatusIds.Afterglow] = 3,
        [BattleStatusIds.Resonance] = 4,
    };

    private static readonly Dictionary<string, double> DebuffValues = new(StringComparer.Ordinal)
    {
        [BattleStatusIds.BuffLock] = 5,
        [BattleStatusIds.Weak] = 2,
        ["marked"] = 4,
        ["crack"] = 2,
        [BattleStatusIds.Vulnerable] = 2,
        [BattleStatusIds.Poison] = 1.5,
        [BattleStatusIds.HandCostIncrease] = 5,
        [BattleStatusIds.VirulentPoison] = 3,
        [BattleStatusIds.Stagnation] = 3,
        [BattleStatusIds.Burn] = 1.5,
        [BattleStatusIds.Scorch] = 2,
        [BattleStatusIds.Confusion] = 3,
        [BattleStatusIds.Curse] = 4,
        [BattleStatusIds.Bind] = 5,
        [BattleStatusIds.Silence] = 5,
        [BattleStatusIds.Seal] = 5,
        [BattleStatusIds.Exhaustion] = 3,
        [BattleStatusIds.Distress] = 4,
        [BattleStatusIds.Disruption] = 3,
        [BattleStatusIds.Sleep] = 8,
    };

    /// <summary>1 つの状態異常を数える上限（毒 99 のような値で、ほかの評価を押し流さないため）。</summary>
    public const int MaxCountedStacks = 20;

    /// <summary>持っている本人から見た、状態異常 1 つあたりの価値（バフは正、デバフは負。知らない物は 0）。</summary>
    public static double PerStackForHolder(string statusId)
    {
        if (BuffValues.TryGetValue(statusId, out double buff)) return buff;
        if (DebuffValues.TryGetValue(statusId, out double debuff)) return -debuff;
        return 0;
    }

    /// <summary>
    /// HP が減っているほど効くバフ（復活・再生）は、持っている本人の HP で価値を変える（表の値は HP が半分の時）。
    /// 復活: 満タンで 0.4 倍・残りわずかで 1.6 倍。再生: 満タンで 0.25 倍（回復する先が無い）・半分以下で 1 倍。
    /// 味方 1 体に付ける時に、倒れそうな味方を選ぶための差（誰が持っても同じ値だと、いつも自分に付ける）。
    /// </summary>
    private static double NeedRate(string statusId, CombatActor holder)
    {
        bool revive = statusId == BattleStatusIds.Revive;
        if (!revive && statusId != BattleStatusIds.Regeneration) return 1.0;
        double missing = 1.0 - Math.Clamp(holder.CurrentHp / (double)Math.Max(1, holder.MaxHp), 0.0, 1.0);
        return revive ? 0.4 + 1.2 * missing : Math.Min(1.0, 0.25 + 1.5 * missing);
    }

    /// <summary>
    /// 復活 X の価値。X は回復する HP で、発動は 1 度だけ（個数ではない）。1 度耐える分 + 2 点目からの HP 1 につき 1.5 点。
    /// X に比例させると、HP が減るほど上がる分が HP の重みを追い越し、傷つく方が得・傷つけると損という逆さまの点になる。
    /// </summary>
    public static double ReviveWorth(int hp) =>
        hp <= 0 ? 0 : BuffValues[BattleStatusIds.Revive] + 1.5 * (Math.Min(hp, MaxCountedStacks) - 1);

    /// <summary>そのキャラが今持っている状態異常の合計の価値（本人から見た値）。自分側に使う。</summary>
    public static double TotalForHolder(CombatActor actor) => Total(actor, opponent: false);

    /// <summary>
    /// 相手側の状態異常の合計の価値（持っている本人から見た値）。復活・再生を HP で変えない:
    /// 変えると、相手を傷つけるほど相手のバフが高くなり、「攻撃しない方が得」になってしまう。
    /// </summary>
    public static double TotalForOpponent(CombatActor actor) => Total(actor, opponent: true);

    private static double Total(CombatActor actor, bool opponent)
    {
        // 解決前の一撃分だけ。補充済み・ターン終了後は枠が消え、結果のHPとブロックだけを数える。
        double total = CpuCardWorth.NextAttackBlockWorth(actor.NextAttackBlockLimit);
        foreach (var status in actor.Statuses)
        {
            if (status.Value <= 0) continue;
            int count = Math.Min(status.Value, MaxCountedStacks);
            if (status.Key == "crack")
            {
                // 盾の獲得を 1 回見込み、1 個ずつ減る後続分は半分ずつ割り引く。
                int block = Math.Max(0, actor.DefensePower + actor.GetStatus(BattleStatusIds.Dexterity));
                double loss = 0;
                for (int stacks = 1; stacks <= Math.Min(5, count); stacks++)
                    loss = block - CombatActor.Cracked(block, stacks) + loss * 0.5;
                total -= loss;
            }
            else if (status.Key == BattleStatusIds.Reflect)
            {
                // 永続だが、残り耐久が少ないほど反射できるヒット数も少ない。
                double durability = actor.CurrentHp + (double)actor.EffectiveBlock();
                total += count * (1 + Math.Min(2, durability / (2 * CpuCardWorth.PerEnergy)));
            }
            else
            {
                double worth = status.Key == BattleStatusIds.Revive
                    ? ReviveWorth(count)
                    : PerStackForHolder(status.Key) * count;
                total += opponent ? worth : worth * NeedRate(status.Key, actor);
            }
        }
        // 執行で上がっている攻勢は「執行」の方で数えるので、二重に数えない。
        if (actor.ExecutionStrengthBonus > 0)
            total -= BuffValues[BattleStatusIds.Strength]
                * Math.Min(actor.ExecutionStrengthBonus, MaxCountedStacks) * 0.5;
        return total;
    }
}

/// <summary>
/// CPU がカード 1 枚の「おおよその価値」を見積もる（点。アタック 1 ダメージ = 1 点）。
/// 探索は実際に状態を進めて結果を比べるので、ここは結果に現れない物（まだ引いていないカード・手札に残るカード・
/// デッキの質・選ぶ対象の候補の順）を測る時にだけ使う。カードの査定（cardValue.ts）と同じ物差しに寄せてある。
/// </summary>
internal static class CpuCardWorth
{
    /// <summary>1 エナジー分の標準の価値（固定アタック 7）。デッキの質を測る基準にも使う。</summary>
    public const double PerEnergy = 7.0;

    internal static double NextAttackBlockWorth(int limit) => 0.75 * limit;

    /// <summary>使えないカード（コストなし）が手札・山札にある損。</summary>
    public const double DeadCardPenalty = 3.0;

    /// <summary>アーツ・発動タイミングつきの効果が、残りの戦闘で発動すると見込む回数。</summary>
    public const double ExpectedFutureTriggers = 2.5;

    /// <summary>そのカードを使えた時のおおよその価値。使えないカード・カースは 0 以下になる。</summary>
    public static double Of(
        BattleCardInstance card, CombatActor? owner, DataCatalog catalog)
    {
        return catalog.TryGetCard(card.CardDefinitionId, out var definition)
            ? Of(card, definition, owner, catalog, depth: 0)
            : 0;
    }

    public static double Of(
        BattleCardInstance card, CardDefinition definition, CombatActor? owner, DataCatalog catalog) =>
        Of(card, definition, owner, catalog, depth: 0);

    private static double Of(
        BattleCardInstance card, CardDefinition definition, CombatActor? owner, DataCatalog catalog, int depth)
    {
        var effects = card.IsUpgraded && definition.UpgradedEffects is not null
            ? definition.UpgradedEffects
            : definition.Effects;
        var keywords = definition.EffectiveKeywords(card.IsUpgraded);
        bool isPower = definition.CardType == CardType.Power;

        double worth = 0;
        double heldPenalty = 0;
        foreach (var effect in effects)
        {
            if (CardEffectTriggers.IsSelfTrigger(effect.Trigger))
            {
                // 「ターン終了時に手札にあると」の損は、持っているだけで掛かる。ほかの自身の発動タイミングは使った時の価値に入れない。
                if (effect.Trigger == CardEffectTriggers.OnSelfTurnEndInHand)
                    heldPenalty += Math.Min(0, EffectWorth(effect, owner, catalog, depth));
                continue;
            }
            double value = EffectWorth(effect, owner, catalog, depth);
            if (!string.IsNullOrEmpty(effect.Trigger) && (isPower || effect.Trigger != "OnPlay"))
                value *= ExpectedFutureTriggers;
            worth += value;
        }

        foreach (var augmented in card.AugmentedEffects())
            worth += EffectWorth(augmented, owner, catalog, depth) * 0.7;
        worth += 3 * card.KeywordCount(CardKeywords.Bipolar);
        if (card.HasKeyword(definition, CardKeywords.Keigyo)) worth += DrawPoints(1);
        worth += KeigyoCostWorth(card, definition, owner);

        if (keywords is not null)
        {
            foreach (string keyword in keywords)
            {
                worth += keyword switch
                {
                    "wild" => 2,
                    "superwild" => 3,
                    "exhaust" => -1,
                    "wait" => 3,
                    CardKeywords.Bipolar => 3,
                    CardKeywords.Sacrifice => -1,
                    CardKeywords.Ethereal => -1,
                    CardKeywords.Innate => 1,
                    _ => 0,
                };
            }
        }

        foreach (var ability in definition.EffectiveAbilities(card.IsUpgraded))
        {
            if (ability is RepriseAbilityDefinition) worth += 5;
        }

        if (BattleCardCostCalculator.GetOriginalCost(card, definition) is null)
            return Math.Min(worth, 0) - DeadCardPenalty + heldPenalty;
        // カース・状態異常カード: 持っているだけの損は「使い道の無い 1 枚」まで。使った時の害（自傷・自分への弱体）は、
        // 使わなければ受けないので、持っている損には数えない（数えると、使えないカースより「使えるカース」の方が悪いことになり、
        // HP を払ってでも除外したがる）。使った時の害は、探索が実際に使った先の状態で見る。
        if (definition.CardType is CardType.Curse or CardType.Status)
            return Math.Clamp(worth, 0, PerEnergy * 0.5) - DeadCardPenalty + heldPenalty;
        return worth + heldPenalty;
    }

    // 次に使う時まで残る分だけを見る。混乱・一時変更・コンボは実際の支払判定に任せる。
    internal static double KeigyoCostWorth(BattleCardInstance card, CardDefinition definition, CombatActor? owner)
    {
        if (card.KeigyoUses == 0 && owner is not { JustGuardCount: > 0 }) return 0;
        if (BattleCardCostCalculator.GetOriginalCost(card, definition) is not int original) return 0;
        int delta = BattleCardCostCalculator.KeigyoDelta(card, definition, owner);
        return Math.Min(original, -delta) * PerEnergy;
    }

    /// <summary>効果の並び（戦技・奥義など）のおおよその価値。</summary>
    public static double EffectsWorth(
        IEnumerable<CardEffect> effects, CombatActor? owner, DataCatalog catalog)
    {
        double total = 0;
        foreach (var effect in effects)
            total += EffectWorth(effect, owner, catalog, depth: 0);
        return total;
    }

    /// <summary>
    /// 場に出したアーツが、これから先のターンに発動タイミングで出す効果の見込み（使った時にすぐ出る効果は入れない）。
    /// </summary>
    public static double FutureTriggerWorth(
        BattleCardInstance card, CombatActor? owner, DataCatalog catalog)
    {
        if (!catalog.TryGetCard(card.CardDefinitionId, out var definition))
            return 0;
        var effects = card.IsUpgraded && definition.UpgradedEffects is not null
            ? definition.UpgradedEffects
            : definition.Effects;
        double total = 0;
        foreach (var effect in effects)
        {
            if (string.IsNullOrEmpty(effect.Trigger)
                || effect.Trigger == "OnPlay"
                || CardEffectTriggers.IsSelfTrigger(effect.Trigger))
                continue;
            total += EffectWorth(effect, owner, catalog, depth: 0) * ExpectedFutureTriggers;
        }
        return total;
    }

    /// <summary>そのカードを今の手札から使う時のコスト（個体のコスト変更を入れ、コンボの軽減は入れない）。使えないカードは null。</summary>
    public static int? CostOf(BattleCardInstance card, CardDefinition definition, CombatActor? owner) =>
        BattleCardCostCalculator.GetCostBeforeCombo(card, definition, owner, isInHand: true);

    /// <summary>ドローの価値（1 枚 3・2 枚 7・3 枚 12、以降 1 枚ごとに +5。カードの査定と同じ）。</summary>
    public static double DrawPoints(int count) =>
        count <= 0 ? 0 : count == 1 ? 3 : count == 2 ? 7 : 12 + 5 * (count - 3);

    private static double EffectWorth(CardEffect effect, CombatActor? owner, DataCatalog catalog, int depth)
    {
        const string prefix = Summons.SummonConfig.OwnSummonPrefix;
        if (effect.Action.StartsWith(prefix, StringComparison.Ordinal))
        {
            effect = effect with { Action = effect.Action[prefix.Length..], Scope = EffectScope.Self, Side = null };
            owner = null; // 召喚主の能力値は使わない。
        }
        double scopeRate = effect.Scope switch
        {
            EffectScope.All => 1.5,
            EffectScope.Random => 0.9,
            _ => 1.0,
        };
        double conditionRate = 1.0;
        if (effect.MaxComboMin is { } momentum)
            conditionRate *= momentum <= 2 ? 0.7 : momentum == 3 ? 0.5 : momentum == 4 ? 0.35 : 0.25;
        if (effect.ComboMin is { } comboMin && comboMin > 1)
            conditionRate *= comboMin <= 2 ? 0.7 : comboMin == 3 ? 0.5 : 0.35;
        if (effect.Condition is not null)
            conditionRate *= 0.6;
        if (effect.ChancePercent is { } chance)
            conditionRate *= Math.Clamp(chance, 0, 100) / 100.0;

        double value = effect.Action switch
        {
            "attack" => Math.Max(0, Amount(effect, owner, fallback: 5)
                + (owner?.GetStatus(BattleStatusIds.Strength) ?? 0)) * scopeRate * effect.Repeat,
            // 連撃が有効な時の攻勢を4と仮定。実際に使った手は現在の攻勢・実ヒット数で評価する。
            "attackPerStrength" => StrengthAttackWorth(effect, owner) * scopeRate,
            "electricalDamage" => effect.Amount * scopeRate,
            // 予備は不足分だけを補ってジャストガードを成立させるため、通常のブロックより高く見る。
            "blockReserve" => effect.Amount * 2.2,
            "nextAttackBlock" => NextAttackBlockWorth(effect.Amount),
            "preserveBlock" => 4,
            "clearBlock" or "spendAllBlock" => -2,
            "block" or "temporaryBlock" => Math.Max(0, Amount(effect, owner, fallback: 5)
                + (owner?.GetStatus(BattleStatusIds.Dexterity) ?? 0)) * scopeRate,
            "buff" => StatusWorth(effect, towardEnemy: effect.Side == EffectSide.Enemy) * scopeRate,
            "debuff" => StatusWorth(
                effect, towardEnemy: effect.Scope != EffectScope.Self && effect.Side != EffectSide.Ally) * scopeRate,
            "heal" => Math.Max(0, Amount(effect, owner, fallback: 4)) * scopeRate,
            "healAttackDamagePercent" => PerEnergy * effect.Amount / 100.0 * scopeRate,
            "draw" or "drawCards" => DrawPoints(Math.Max(0, Amount(effect, owner, fallback: 1))),
            "drawWithWild" => DrawPoints(1) + 2,
            "searchContingency" => DrawPoints(1) + 2,
            "copyContingencies" => 2 * PerEnergy,
            "resetCombo" => -1,
            "stealBuff" => 2 * PerEnergy,
            "dispelBuff" => (effect.Side == EffectSide.Enemy ? 5 : -5) * scopeRate,
            "dispelDebuff" => (effect.Side == EffectSide.Enemy ? -4 : 4) * scopeRate,
            "gatherMarks" => 2,
            "inscribeCharge" or "gainCharge" => effect.Amount * 0.5,
            "clearCharge" => 2 * scopeRate,
            "gainEnergy" => PerEnergy * Amount(effect, owner, fallback: 1),
            "gainComboGauge" => 2.5 * Amount(effect, owner, fallback: 1),
            "gainMaxEnergy" => 20.0 * Amount(effect, owner, fallback: 1),
            "discard" => effect.Select switch
            {
                "choose" => -0.5 * Math.Max(1, effect.Amount),
                "all" => -2,
                _ => -1.0 * Math.Max(1, effect.Amount),
            },
            "exhaustCard" => effect.Select switch
            {
                "choose" => 1.0 * Math.Max(1, effect.Amount),
                "all" => 2,
                _ => effect.Amount == 1 ? -1 : 0,
            },
            "exhaustSelf" => -1,
            "retainSelf" => 3,
            "upgrade" => 3,
            "summon" => 15,
            "selfDamage" => -2.5 * Math.Max(0, Amount(effect, owner, fallback: 2)),
            "addCard" => AddCardWorth(effect, owner, catalog, depth),
            // 補充は合成に使う4本、個数指定の生成は標準盤面の3本まで。実際の生成は空き枠に従う。
            "expandBattleBackpackUp" => 3 * effect.Amount,
            "brewReagent" => 3,
            "fillReagents" => 4 * 3,
            "brewItem" => 3.0 * Math.Clamp(effect.Amount, 0, 3),
            "recoverFromDiscard" => 4,
            "recoverFromExhaust" => 7,
            "modifyCardCost" => effect.Amount < 0 ? 5 : -3,
            "setPhase" => effect.Name switch { "calm" => 1, "motion" => 2, _ => 0 },
            "invertPhase" => 1,
            "saveComboAttacks" => 3,
            "augmentCards" => 3.0 * Math.Max(1, effect.CardCount ?? 1),
            _ => 0,
        };
        return value * conditionRate;
    }

    private static double StrengthAttackWorth(CardEffect effect, CombatActor? owner)
    {
        int hits = Math.Clamp(owner?.GetStatus(BattleStatusIds.Strength) ?? 0, 4, 6);
        return hits * (effect.Amount + (double)hits);
    }

    private static int Amount(CardEffect effect, CombatActor? owner, int fallback)
    {
        if (string.IsNullOrEmpty(effect.AmountSource))
            return effect.Amount;
        int baseValue = effect.AmountSource switch
        {
            "selfAttack" => owner?.AttackPower ?? fallback,
            "selfDefense" => owner?.DefensePower ?? fallback,
            _ => AmountSourceEvaluator.Estimate(effect.AmountSource) ?? (effect.Amount > 0 ? effect.Amount : fallback),
        };
        return AmountSourceEvaluator.Scale(baseValue, effect.AmountScalePercent);
    }

    /// <summary>buff / debuff の効果の、付けられた本人から見た合計の価値。towardEnemy なら相手に付くので、使う側の損得は逆になる。</summary>
    private static double StatusWorth(CardEffect effect, bool towardEnemy)
    {
        double total = 0;
        foreach (var change in effect.EffectiveStatusChanges())
        {
            if (change.Name == BattleStatusIds.Revive)
            {
                total += CpuStatusValues.ReviveWorth(change.Amount);
                continue;
            }
            // 使い所を選べる効果の概算。残っている状態そのものにはこの上乗せをしない。
            double unit = change.Name switch
            {
                BattleStatusIds.Afterimage => 16, // 強い1枚、または終撃で記録した複数枚
                BattleStatusIds.Execution => 12, // 除外4枚 × 3ヒット
                _ => CpuStatusValues.PerStackForHolder(change.Name),
            };
            total += unit * change.Amount;
        }
        return towardEnemy ? -total : total;
    }

    private static double AddCardWorth(CardEffect effect, CombatActor? owner, DataCatalog catalog, int depth)
    {
        if (string.IsNullOrEmpty(effect.CardRefId)
            || depth >= 2
            || !catalog.TryGetCard(effect.CardRefId, out var added))
            return 0;
        int count = Math.Max(1, effect.Amount);
        double addedWorth = Of(
            new BattleCardInstance($"worth:{added.Id}", added.Id, IsUpgraded: false, CostOverride: null),
            added, owner, catalog, depth + 1);
        // 相手のデッキへ混ぜる（カースの押し付け）は、相手の損がこちらの得。
        if (effect.Side == EffectSide.Enemy)
            return -addedWorth * count * 0.5;
        bool toHand = string.IsNullOrEmpty(effect.Pile) || effect.Pile == "hand";
        if (addedWorth < 0)
            return toHand ? 1.0 * count : addedWorth * count * 0.5;
        return addedWorth * count * (toHand ? 0.7 : 0.4);
    }

    /// <summary>
    /// 山（まだ引いていないカードの集まり）から 1 枚引いた時の、エナジー別の期待値。
    /// 添字はその時に残っているエナジー（0〜MaxEnergyIndex）。使えるコストのカードだけ価値を数える。
    /// </summary>
    public static double[] ExpectedDrawWorthByEnergy(
        IEnumerable<BattleCardInstance> hiddenPool, CombatActor? owner, DataCatalog catalog,
        out double averageCost)
    {
        var result = new double[MaxEnergyIndex + 1];
        int count = 0;
        double costSum = 0;
        foreach (var card in hiddenPool)
        {
            if (!catalog.TryGetCard(card.CardDefinitionId, out var definition))
                continue;
            count++;
            double worth = Of(card, definition, owner, catalog, depth: 0);
            int? cost = CostOf(card, definition, owner);
            costSum += cost ?? 0;
            for (int energy = 0; energy <= MaxEnergyIndex; energy++)
            {
                if (cost is { } playable && playable <= energy)
                    result[energy] += Math.Max(worth, 0);
                else if (worth < 0)
                    result[energy] += worth * 0.3;
            }
        }
        if (count == 0)
        {
            averageCost = 1;
            return result;
        }
        for (int energy = 0; energy <= MaxEnergyIndex; energy++)
            result[energy] /= count;
        averageCost = costSum / count;
        return result;
    }

    public const int MaxEnergyIndex = 6;
}
