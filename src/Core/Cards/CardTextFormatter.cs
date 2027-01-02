using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Statuses;

namespace RoguelikeCardGame.Core.Cards;

/// <summary>
/// CardEffect 配列から日本語 description を生成する純関数 (v2)。
/// JSON の description override が空のときに利用される。
///
/// 出力には marker syntax を含む:
///   [N:5]            数字 (Client で黄色表示)
///   [N:7|up]         数字 (context 適用後 base より上振れ → 赤、10.5.C)
///   [N:3|down]       数字 (context 適用後 base より下振れ → 青、10.5.C)
///   [K:wild]         キーワード ID (Client で表示名 / 色変え)
///   [T:OnTurnStart]  power カードの発火タイミング
///   [V:X|手札の数]    Variable X (AmountSource を持つ場合)
///   [C:strike]       カード参照 (addCard 等)
///
/// 関連 spec: docs/superpowers/specs/2026-05-01-phase10-5-design.md §1-3 / §2.
/// </summary>
public static class CardTextFormatter
{
    /// <summary>
    /// CardDefinition と upgraded フラグから表示テキストを生成する (context 無し)。
    /// 既存呼出互換のため <see cref="CardActorContext.Empty"/> を渡す薄いラッパ。
    /// </summary>
    public static string Format(CardDefinition def, bool upgraded)
        => Format(def, upgraded, CardActorContext.Empty);

    /// <summary>
    /// CardDefinition + upgraded + actor context から表示テキストを生成する。
    /// override (Description/UpgradedDescription) が非空ならそれを返し、
    /// 空ならその時点の effects 配列 + キーワード行から自動生成する。
    /// context が <see cref="CardActorContext.Empty"/> でない場合、attack / block の
    /// amount は context により調整され、base と異なれば |up / |down マーカーを emit する。
    /// </summary>
    /// <summary>コストの無い（使えない）カードの説明文。</summary>
    public const string UnplayableText = "使用できない。";

    public static string Format(
        CardDefinition def,
        bool upgraded,
        CardActorContext context,
        IReadOnlyList<(string Id, int Count)>? augmentedKeywords = null,
        IReadOnlyList<CardEffect>? augmentedEffects = null,
        bool consumable = false)
    {
        string? manual = upgraded ? def.UpgradedDescription : def.Description;
        var keywords = MergeAugmentedKeywords(def.EffectiveKeywords(upgraded), augmentedKeywords);
        string mainBody;
        string conditionalBody = string.Empty;
        if (!string.IsNullOrWhiteSpace(manual))
        {
            mainBody = manual!;
        }
        else
        {
            var effects = upgraded && def.UpgradedEffects is not null
                ? def.UpgradedEffects
                : def.Effects;
            // カード面では、通常効果の後に乗勢等の条件付き効果をまとめる。
            // FormatEffects 単体は解決順を表す共通 API なので、表示用の整列はここだけで行う。
            mainBody = FormatEffects(
                effects.Where(effect => effect.MaxComboMin is null).ToArray(),
                context);
            conditionalBody = FormatEffects(
                effects.Where(effect => effect.MaxComboMin is not null).ToArray(),
                context);
            // コストの無いカード（カースなど）は使えない。手書きの説明に頼らず、ここで文にする（2026-12-05〜）。
            if (def.Cost is null)
                mainBody = string.IsNullOrEmpty(mainBody) ? UnplayableText : $"{UnplayableText}\n{mainBody}";
        }

        var body = AppendAugmentedEffects(
            FormatCardAbilities(
                mainBody,
                conditionalBody,
                keywords,
                def.EffectiveAbilities(upgraded),
                consumable),
            augmentedEffects, context);

        var limit = def.EffectiveUsesPerTurn(upgraded);
        body = UseLimit.Prefix(def.UseLimit, def.UseCondition) + body;
        var usageLine = limit > 0
            ? $"ターン中{limit}度だけ使用可能(0/{limit})。"
            : null;
        return usageLine is null
            ? body
            : string.IsNullOrEmpty(body) ? usageLine : $"{usageLine}\n{body}";
    }

    /// <summary>
    /// Formats a card and replaces its card-level per-turn usage counter with
    /// the authoritative count for this card instance.
    /// </summary>
    public static string FormatWithUsageCount(
        CardDefinition def,
        bool upgraded,
        CardActorContext context,
        int usageCount,
        IReadOnlyList<(string Id, int Count)>? augmentedKeywords = null,
        IReadOnlyList<CardEffect>? augmentedEffects = null,
        bool consumable = false)
    {
        var text = Format(def, upgraded, context, augmentedKeywords, augmentedEffects, consumable);
        var limit = def.EffectiveUsesPerTurn(upgraded);
        if (limit <= 0) return text;

        return text.Replace(
            $"(0/{limit})",
            $"({Math.Clamp(usageCount, 0, limit)}/{limit})",
            System.StringComparison.Ordinal);
    }

    /// <summary>
    /// カード定義のキーワードの後ろに、カード個体へ後から足されたキーワードを並べる。
    /// 後付けは "id|+" / "id|+数"（数は 2 以上のとき。表示は「双究」「双究2」で、刻印の印として背景色が付く）。
    /// 定義と同じ ID は数を合算して 1 つにする。
    /// </summary>
    private static IReadOnlyList<string>? MergeAugmentedKeywords(
        IReadOnlyList<string>? keywords,
        IReadOnlyList<(string Id, int Count)>? augmented)
    {
        if (augmented is null || augmented.Count == 0) return keywords;
        var result = new List<string>(keywords ?? System.Array.Empty<string>());
        foreach (var (id, count) in augmented)
        {
            if (count <= 0) continue;
            if (id == "storeCharge")
            {
                result.Add(count == 1 ? "storeCharge|+" : $"storeCharge|+{count}");
                continue;
            }
            int index = result.IndexOf(id);
            int total = count + (index >= 0 ? 1 : 0);
            string token = total >= 2 ? $"{id}|+{total}" : $"{id}|+";
            if (index >= 0) result[index] = token;
            else result.Add(token);
        }
        return result;
    }

    /// <summary>
    /// effects 配列単体から description 文字列を組み立てる (context 無し)。
    /// 既存呼出互換のため <see cref="CardActorContext.Empty"/> を渡す薄いラッパ。
    /// </summary>
    public static string FormatEffects(IReadOnlyList<CardEffect> effects)
        => FormatEffects(effects, CardActorContext.Empty);

    /// <summary>
    /// effects 配列単体 + context から description 文字列を組み立てる。
    /// </summary>
    public static string FormatEffects(IReadOnlyList<CardEffect> effects, CardActorContext context)
    {
        if (effects.Count == 0) return string.Empty;

        // 連続する完全同一 spec を 1 個にまとめて " × [N:N] 回" 表記。
        var grouped = GroupConsecutive(effects);
        var sentences = new List<string>();
        for (int i = 0; i < grouped.Count; i++)
        {
            var (effect, count) = grouped[i];
            // 同じ対象への連続した付与は表示だけまとめる。抽選・耐性判定や解決順は変えない。
            if (CanJoinStatuses(grouped[i]))
            {
                int end = i + 1;
                while (end < grouped.Count && CanJoinStatuses(grouped[end])
                    && grouped[end].Effect.Scope == effect.Scope && grouped[end].Effect.Side == effect.Side
                    && grouped[end].Effect.BattleOnly == effect.BattleOnly)
                    end++;
                if (end > i + 1)
                {
                    effect = effect with
                    {
                        StatusChanges = grouped.GetRange(i, end - i)
                            .SelectMany(g => g.Effect.EffectiveStatusChanges()).ToArray(),
                    };
                    i = end - 1;
                }
            }
            sentences.Add(DescribeGroup(effect, count, context));
            // 後続の可変効果にだけ反映する。空き不足・形状も本番と同じ規則で判定する。
            if (effect.Action == "brewItem" && i + 1 < grouped.Count && context.Backpack is { } bag)
            {
                context = context with
                {
                    Backpack = effect.Condition is null && context.Catalog is { } catalog
                        ? Potions.Alchemy.BrewItem(bag, effect.CardRefId, effect.Amount * count, catalog)
                        : null,
                };
            }
        }
        return string.Join("\n", sentences);
    }

    /// <summary>
    /// Shared card/skill text projection. Keyword markers are emitted before
    /// effect sentences so the Client can render their definitions below the
    /// dashed separator, exactly like a card tooltip.
    /// </summary>
    public static string FormatEffectsWithKeywords(
        IReadOnlyList<CardEffect> effects,
        IReadOnlyList<string>? keywords,
        CardActorContext context)
    {
        var lines = new List<string>();
        if (keywords is { Count: > 0 })
            lines.Add(string.Join("/", keywords.Distinct().Select(k => KeywordMarker(k, keywords))));
        var effectText = FormatEffects(effects, context);
        if (effectText.Length > 0)
            lines.AddRange(effectText.Split('\n'));
        return string.Join("\n", lines);
    }

    /// <summary>
    /// Shared entity-level usage header followed by the same keyword/effect
    /// text used for cards, potions, and character skills.
    /// </summary>
    public static string FormatUsableEffects(
        IReadOnlyList<CardEffect> effects,
        IReadOnlyList<string>? keywords,
        CardActorContext context,
        int usesPerTurn,
        int usesThisTurn = 0)
    {
        var body = FormatEffectsWithKeywords(effects, keywords, context);
        if (usesPerTurn <= 0) return body;

        var usage = $"ターン中{usesPerTurn}度だけ使用可能({Math.Clamp(usesThisTurn, 0, usesPerTurn)}/{usesPerTurn})。";
        return string.IsNullOrEmpty(body) ? usage : $"{usage}\n{body}";
    }

    private record EffectGroup(CardEffect Effect, int Count);

    private static bool CanJoinStatuses(EffectGroup group) =>
        group.Count == 1 && group.Effect is
        {
            Action: "buff" or "debuff", Scope: EffectScope.Self or EffectScope.Single or EffectScope.All,
            Trigger: null, ChancePercent: null, Condition: null, ComboMin: null, MaxComboMin: null,
            AmountSource: null, AmountScalePercent: null,
        } e && (e.StatusChanges is { Count: > 0 } || !string.IsNullOrEmpty(e.Name));

    private static List<EffectGroup> GroupConsecutive(IReadOnlyList<CardEffect> effects)
    {
        var result = new List<EffectGroup>();
        foreach (var e in effects)
        {
            if (result.Count > 0 && IsSameSpec(result[^1].Effect, e))
            {
                result[^1] = new EffectGroup(result[^1].Effect, result[^1].Count + 1);
            }
            else
            {
                result.Add(new EffectGroup(e, 1));
            }
        }
        return result;
    }

    private static bool IsSameSpec(CardEffect a, CardEffect b)
        => a.Action == b.Action
        && a.Scope == b.Scope
        && a.Side == b.Side
        && a.Amount == b.Amount
        && a.Name == b.Name
        && a.BattleOnly == b.BattleOnly
        && Equals(a.Condition, b.Condition)
        && a.UnitId == b.UnitId
        && a.ComboMin == b.ComboMin
        && a.MaxComboMin == b.MaxComboMin
        && a.CardRefId == b.CardRefId
        && a.Select == b.Select
        && a.AmountSource == b.AmountSource
        && a.AmountScalePercent == b.AmountScalePercent
        && a.Trigger == b.Trigger
        && a.ChancePercent == b.ChancePercent
        && a.Pile == b.Pile
        && a.CostDuration == b.CostDuration
        && a.CardCount == b.CardCount
        && a.CardTypeFilter == b.CardTypeFilter
        && Equals(a.AugmentEffect, b.AugmentEffect)
        && StatusChangesEqual(a.StatusChanges, b.StatusChanges);

    private static bool StatusChangesEqual(
        IReadOnlyList<StatusChange>? a,
        IReadOnlyList<StatusChange>? b)
    {
        if (ReferenceEquals(a, b)) return true;
        if (a is null || b is null || a.Count != b.Count) return false;
        for (var index = 0; index < a.Count; index++)
        {
            if (a[index] != b[index]) return false;
        }
        return true;
    }

    private static string DescribeGroup(CardEffect e, int count, CardActorContext context)
    {
        // Phase 10.6.B: Trigger == "Passive" の effect は専用文言テーブルで処理
        if (e.Trigger == "Passive")
        {
            return DescribePassiveEffect(e);
        }

        // 猛毒はコンテンツ制約上「1を複数回」だけを許可しているが、
        // カード面では倍率表記ではなく最終付与量として読めるよう合算する。
        // 他の状態異常は耐性で各付与の結果が変わり得るため一般化しない。
        bool combineVirulentPoison = count > 1
            && e.Action == "debuff"
            && e.Name == "virulentPoison"
            && e.AmountSource is null
            && e.Amount > 0;
        var displayedEffect = combineVirulentPoison
            ? e with
            {
                Amount = (int)Math.Min(
                    int.MaxValue,
                    (long)e.Amount * count),
            }
            : e;
        var head = DescribeOne(displayedEffect, context);
        // 「除外された時、現在コンボを0にする」のように、このカード自身の発動タイミングは読点でつなぐ。
        var triggerPrefix = CardEffectTriggers.IsSelfTrigger(e.Trigger) ? $"[T:{e.Trigger}]、"
            : !string.IsNullOrEmpty(e.Trigger) ? $"[T:{e.Trigger}]に" : "";
        var chancePrefix = e.ChancePercent is int chance
            ? $"[N:{chance}]%の確率で"
            : "";
        var momentumPrefix = e.MaxComboMin is int maxComboMin
            ? $"[K:momentum][N:{maxComboMin}]："
            : "";
        // 効果の条件（「対象が手薄を持つなら、」など。2026-12-08〜）。
        var conditionPrefix = e.Condition is { } condition ? EffectConditions.Describe(condition) : "";
        var prefix = triggerPrefix + chancePrefix + momentumPrefix + conditionPrefix;
        if (e.Discharge > 0) prefix += $"放電{e.Discharge}：";
        if (e.DrainAll) return prefix + "放電X(Xは自身の帯電):敵全体に(X×自身のA)ダメージ。";
        count *= e.Repeat;
        if (count <= 1 || combineVirulentPoison)
            return prefix + head + "。";
        // Phase 10.5.M6.4: 数字 marker 周辺のスペース全削除に伴い × も詰める。
        return prefix + head + "×[N:" + count + "]。";
    }

    private static string FormatCardAbilities(
        string mainBody,
        string conditionalBody,
        IReadOnlyList<string>? keywords,
        IReadOnlyList<CardAbilityDefinition> abilities,
        bool consumable)
    {
        var lines = new List<string>();

        // 表示上の優先度は Wild 系 → 終撃 → 喪失。終撃は型付き能力のままとし、
        // ここで表示マーカーだけを通常キーワードと同じ行に合流させる。
        var headerKeywordIds = new List<string>();
        if (keywords is not null)
        {
            foreach (var keyword in keywords)
            {
                if (!headerKeywordIds.Contains(keyword, System.StringComparer.Ordinal))
                    headerKeywordIds.Add(keyword);
            }
        }
        if (abilities.Any(ability => ability is FinisherAbilityDefinition) &&
            !headerKeywordIds.Contains("finisher", System.StringComparer.Ordinal))
        {
            headerKeywordIds.Add("finisher");
        }

        if (consumable && !headerKeywordIds.Contains(CardKeywords.Consumable))
            headerKeywordIds.Add(CardKeywords.Consumable);

        if (headerKeywordIds.Count > 0)
        {
            var keywordLine = string.Join("/", headerKeywordIds
                .Select((id, index) => new { Id = id, Index = index })
                .OrderBy(entry => CardHeaderKeywordPriority(entry.Id))
                .ThenBy(entry => entry.Index)
                .Select(entry => KeywordMarker(entry.Id, keywords)));
            lines.Add(keywordLine);
        }

        // 伏策条件は優先キーワード行の後、待機中に解決される本文の前に置く。
        lines.AddRange(abilities
            .OfType<ContingencyAbilityDefinition>()
            .Select(DescribeContingency));
        if (!string.IsNullOrEmpty(mainBody))
            lines.AddRange(mainBody.Split('\n'));

        // 再演は主効果の一部として、条件付き効果より前に表示する。
        lines.AddRange(abilities
            .OfType<RepriseAbilityDefinition>()
            .Select(DescribeReprise));
        if (!string.IsNullOrEmpty(conditionalBody))
            lines.AddRange(conditionalBody.Split('\n'));
        return string.Join("\n", lines);
    }

    /// <summary>キーワードの印。数を持つキーワード（代償）を重ねて書いた時は、数を付ける（[K:sacrifice|2] = 代償2）。</summary>
    private static string KeywordMarker(string id, IReadOnlyList<string>? keywords)
    {
        if (!CardKeywords.IsCounted(id) || keywords is null) return $"[K:{id}]";
        int count = keywords.Count(keyword => keyword == id);
        return count >= 2 ? $"[K:{id}|{count}]" : $"[K:{id}]";
    }

    private static int CardHeaderKeywordPriority(string id) => id switch
    {
        "wild" or "superwild" => 0,
        "finisher" => 1,
        "sacrifice" => 2,
        "exhaust" => 3,
        _ => 4,
    };

    private static string DescribeReprise(RepriseAbilityDefinition ability)
        => $"[K:reprise]：{DescribeRepriseFilter(ability.Filter)}。";

    private static string DescribeRepriseFilter(RepriseCardFilter filter)
    {
        string subject = filter.EffectiveCardTypes.Count switch
        {
            0 => "カード",
            1 => CardTypeJp(filter.EffectiveCardTypes[0]),
            _ => string.Join("・", filter.EffectiveCardTypes.Select(CardTypeJp)),
        };

        string primary = DescribeCostQualifiedSubject(
            filter.MinOriginalCost,
            filter.MaxOriginalCost,
            subject,
            useOriginalPrefixForExact: false,
            prefix: "");
        var additional = new List<string>();
        if (filter.MinPaidCost is not null || filter.MaxPaidCost is not null)
        {
            additional.Add(DescribeCostQualifiedSubject(
                filter.MinPaidCost,
                filter.MaxPaidCost,
                "カード",
                useOriginalPrefixForExact: false,
                prefix: "支払"));
        }
        if (filter.EffectiveRequiredKeywords.Count > 0)
        {
            additional.Add(
                $"{string.Join("・", filter.EffectiveRequiredKeywords.Select(id => $"[K:{id}]"))}を持つカード");
        }
        return additional.Count == 0
            ? primary
            : $"{primary}かつ{string.Join("かつ", additional)}";
    }

    private static string DescribeCostQualifiedSubject(
        int? min,
        int? max,
        string subject,
        bool useOriginalPrefixForExact,
        string prefix = "")
    {
        if (min is null && max is null) return subject;
        var costLabel = prefix.Length == 0 ? "コスト" : $"{prefix}コスト";
        if (min is int exactMin && max == exactMin)
        {
            if (useOriginalPrefixForExact)
                return $"元コスト[N:{exactMin}]の{subject}";
            return $"{costLabel}[N:{exactMin}]の{subject}";
        }
        if (min is null)
            return $"{costLabel}[N:{max}]以下の{subject}";
        if (max is null)
            return $"{costLabel}[N:{min}]以上の{subject}";
        return $"{costLabel}[N:{min}]～[N:{max}]の{subject}";
    }

    private static string DescribeContingency(ContingencyAbilityDefinition ability)
    {
        string trigger = ability.Trigger.Timing switch
        {
            ContingencyTriggerTiming.TurnStart => "ターン開始時",
            ContingencyTriggerTiming.BeforeEnemyAttack => "相手のアタック時",
            ContingencyTriggerTiming.ComboReached =>
                $"[N:{ability.Trigger.ComboThreshold ?? 0}]コンボ達成時",
            _ => ability.Trigger.Timing.ToString(),
        };
        return $"[K:contingency]：{trigger}。";
    }

    private static string CardTypeJp(CardType cardType) => cardType switch
    {
        CardType.Attack => "アタック",
        CardType.Skill => "スキル",
        CardType.Power => "アーツ",
        CardType.Unit => "ユニット",
        CardType.Status => "状態異常",
        CardType.Curse => "カース",
        _ => cardType.ToString(),
    };

    private static string BrewItemName(string? id, CardActorContext context)
    {
        if (string.IsNullOrWhiteSpace(id)) return "?";
        if (context.Catalog is { } data)
            return data.TryGetPotion(id, out var potion) ? potion.Name : id;
        return Data.EmbeddedDataLoader.PotionNames.Value.GetValueOrDefault(id, id);
    }

    private static string DescribeOne(CardEffect e, CardActorContext context) => e.Action switch
    {
        "attack" => DescribeAttack(e, context),
        "block" => DescribeBlock(e, context),
        "temporaryBlock" => $"{DescribeBlock(e, context)}。この分はターン終了時に失う",
        "preserveBlock" => "その一撃からターン終了まで、自身はダメージでブロックを消費しない",
        "blockReserve" => $"このターン、自身がアタックを受けるたび、かばう・護衛の時も含め、不足分だけブロックを得る（合計{AmountToken(e, context)}まで）",
        "nextAttackBlock" => $"このターン、次に自身が受けるアタックの直前に、不足分だけ自身に最大{AmountToken(e, context)}ブロック",
        "searchContingency" => "山札からランダムな[K:contingency]を[N:1]枚手札に加える",
        "copyContingencies" => "自身の発動待ちの[K:contingency]を仕込んだ順に手札の空きまで各[N:1]枚コピーする。コピーは[K:exhaust]を持つ",
        "drawWithWild" => "自分の山札の[N:1]番上のカードに[K:wild]を刻印する。[N:1]枚引く",
        "clearBlock" => "自身のブロックを[N:0]にする",
        "attackPerStrength" => $"{TargetPrefix(e.Scope, e.Side)}{AmountToken(e, context)}アタック×[V:X|自身の攻勢の数]",
        "clearCharge" => "味方か敵1人の帯電を全て失わせる",
        "gainCharge" => $"自身の帯電+{e.Amount}",
        "electricalDamage" => $"敵全体に{e.Amount}ダメージ",
        "inscribeCharge" => $"自身の山札のランダムな{e.Amount}枚に刻印【蓄電】" +
            (e.Pile == "drawThenDiscard" ? "（不足分は捨札）" : ""),
        "gatherMarks" => "敵全体の[S:marked]を選択中の敵へ集める",
        "dispelBuff" => (e.Scope == EffectScope.All ? "敵全体" : "敵単体") + "のバフを全て解除する",
        "dispelDebuff" => "味方単体のデバフを全て解除する",
        "stealBuff" => "敵単体のバフをランダムに[N:1]種類消し、自身に同じ量を付与する",
        "healAttackDamagePercent" => $"減らしたHPの[N:{e.Amount}]%だけ味方全体のHPを回復する（端数切り捨て）",
        "spendAllBlock" => "自身のブロックを全て失う（1以上必要）",
        "draw" => DescribeDraw(e, context),
        "drawCards" => DescribeDraw(e, context),
        "discard" => DescribeDiscard(e, context),
        "redirectDamage" => "代わりに自身がそのダメージを受ける(自身のブロックがある場合はブロックを消費して防ぐ)",
        "reviveAlly" => $"HP{AmountToken(e, context)}で復活させる",
        "buff" => DescribeStatusChange(e, context, isDebuff: false),
        "debuff" => DescribeStatusChange(e, context, isDebuff: true),
        "heal" => DescribeHeal(e, context),
        // Phase 10.5.M6.7: unit ID は marker [U:id] にして Client 側で JP 名に解決。
        //  "召喚" は keyword 化 ([K:summon])、tooltip 二段目で説明 popup を出す。
        // サモンカード（名前と HP を効果に持つ）は「ウィスプ(50/50)」のように、今の HP と最大 HP を付けて書く。
        "summon" when !string.IsNullOrEmpty(e.Name)
            => $"「{e.Name}({e.Amount}/{e.CardCount ?? e.Amount})」を[K:summon]",
        "summon" => $"[U:{e.UnitId ?? "?"}]を[K:summon]",
        "exhaustCard" => DescribeExhaustOrUpgrade(e, context, isUpgrade: false),
        // Phase 10.5.M3: exhaustSelf も keyword "exhaust" 化。後方互換のため
        // formatter は marker を emit して、二段ポップで定義を出す。
        "exhaustSelf" => "[K:exhaust]",
        // retainSelf は Phase 10.5.M2 で「待機」キーワード化された。後方互換のため
        // formatter は文言を残すが、新規カードではキーワードを使うことを推奨。
        "retainSelf" => "[K:wait]",
        "expandBattleBackpackUp" => $"自身のバックパックを戦闘終了まで上に{AmountToken(e, context)}行拡張する",
        // レリックの、ランの間ずっと続く拡張（大きなバッグ・継ぎ足しの革帯）。文の形は、上の戦闘中だけの拡張（アルルの特性）とそろえる。
        "expandBackpackRight" => $"自身のバックパックを右に{AmountToken(e, context)}列拡張する",
        "expandBackpackUp" => $"自身のバックパックを上に{AmountToken(e, context)}行拡張する",
        "brewReagent" => "ランダムな「試薬」を[N:1]つ調合する",
        "fillReagents" => "ランダムな「試薬」を可能な限り調合する",
        "brewItem" => $"「{BrewItemName(e.CardRefId, context)}」を{e.Amount}つ調合する",
        "gainEnergy" => $"{ResourceOwnerPrefix(e)}エナジー+{AmountToken(e, context)}",
        // 負の値は「ゲージ-1」（ゲージを減らす。カース「断絶」など）。
        "gainComboGauge" when string.IsNullOrEmpty(e.AmountSource) && e.Amount < 0
            => $"{ResourceOwnerPrefix(e)}ゲージ-[N:{System.Math.Abs((long)e.Amount)}]",
        "gainComboGauge" when e.ExcludeCasterClass => $"{TargetPrefix(e.Scope, e.Side)}ゲージ+{AmountToken(e, context)}",
        "gainComboGauge" => $"{ResourceOwnerPrefix(e)}ゲージ+{AmountToken(e, context)}",
        "gainMaxEnergy" => $"{ResourceOwnerPrefix(e)}ターン開始時のエナジー回復量+{AmountToken(e, context)}",
        "upgrade" => DescribeExhaustOrUpgrade(e, context, isUpgrade: true),
        "selfDamage" => $"{TargetPrefix(e.Scope, e.Side)}{AmountToken(e, context)}ダメージ",
        "addCard" => DescribeAddCard(e, context),
        "recoverFromDiscard" => DescribeRecoverFromDiscard(e, context),
        "recoverFromExhaust" => DescribeRecoverFromExhaust(e, context),
        "modifyCardCost" => DescribeModifyCardCost(e),
        "setPhase" => $"{PhaseOwnerPrefix(e)}位相を{PhaseJp(e.Name)}にする",
        "invertPhase" => $"{PhaseOwnerPrefix(e)}位相を[K:invert]する",
        "resetCombo" => "現在コンボを[N:0]にする",
        "saveComboAttacks" => DescribeSaveComboAttacks(e),
        "augmentCards" => DescribeAugmentCards(e, context),
        // Phase 10.5.L1: relic 固有 action の自動文章化。formatter は battle 用と
        // 共有のため、relic action もここに併記する。
        "gainMaxHp" => $"最大HP+{AmountToken(e, context)}",
        "gainGold" => $"ゴールド+{AmountToken(e, context)}",
        "healHp" => $"{AmountToken(e, context)}HP回復",
        // Phase 10.6.B: Trigger=="Passive" の場合は DescribePassiveEffect (上で early-return) が
        // 「休息時の回復量 +N。」と書くので、こちらの legacy 文言は非 Passive 経路用。
        "restHealBonus" => $"休憩でのHP回復+{AmountToken(e, context)}",
        "healPercent" => $"HPを{AmountToken(e, context)}%回復",
        "extraEnergyOnFirstTurn" => $"戦闘1ターン目のみエナジー+{AmountToken(e, context)}",
        // 自分の召喚ユニットに掛ける効果（サモンカードの追加効果）。
        var action when action.StartsWith(Summons.SummonConfig.OwnSummonPrefix, System.StringComparison.Ordinal)
            => DescribeOwnSummon(e, context),
        _ => $"(未対応 action: {e.Action})",
    };

    private const string OwnSummonTarget = "自身の召喚ユニットに";

    private static string DescribeOwnSummon(CardEffect e, CardActorContext context)
    {
        // 中身は「自身に○○」と同じ文。対象だけを「自身の召喚ユニットに」へ読み替える。
        var inner = e with
        {
            Action = e.Action[Summons.SummonConfig.OwnSummonPrefix.Length..],
            Scope = EffectScope.Self,
            Side = null,
        };
        string text = DescribeOne(inner, CardActorContext.Empty);
        // 引く・エナジーを得るのはユニット自身（「〜に」ではなく「〜が引く」「〜のエナジー」と書く）。
        if (inner.Action is "draw" or "drawCards") return "自身の召喚ユニットが" + text;
        if (inner.Action == "gainEnergy") return "自身の召喚ユニットの" + text;
        const string selfPrefix = "自身に";
        return text.StartsWith(selfPrefix, System.StringComparison.Ordinal)
            ? OwnSummonTarget + text[selfPrefix.Length..]
            : OwnSummonTarget + text;
    }

    /// <summary>
    /// (Scope, Side) の組から日本語の対象表現プレフィックスを返す統一ヘルパ。
    /// 例: (Self, _) → "自身に"、(Single, Enemy) → "敵単体に"、(All, Ally) → "味方全体に"。
    /// 全 action (attack/block/buff/debuff/heal 等) で同じ法則を適用する。
    ///
    /// Phase 10.5.M6.4: 数字 marker 周辺のスペースを全削除する方針 (カード狭幅枠で
    /// テキストがはみ出す問題への対応)。視覚バランスは Client 側 .card-desc-num の
    /// 左右 margin で確保。
    /// </summary>
    private static string TargetPrefix(EffectScope scope, EffectSide? side) => (scope, side) switch
    {
        (EffectScope.Self, _) => "自身に",
        (EffectScope.Single, EffectSide.Enemy) => "敵単体に",
        (EffectScope.Single, EffectSide.Ally) => "味方単体に",
        // Random は「ランダムな (敵|味方) に」(M4: 単体 を除去)
        (EffectScope.Random, EffectSide.Enemy) => "ランダムな敵に",
        (EffectScope.Random, EffectSide.Ally) => "ランダムな味方に",
        (EffectScope.All, EffectSide.Enemy) => "敵全体に",
        (EffectScope.All, EffectSide.Ally) => "味方全体に",
        // side が null のフォールバック
        (EffectScope.Single, _) => "対象に",
        (EffectScope.Random, _) => "ランダムな対象に",
        (EffectScope.All, _) => "全体に",
        _ => "",
    };

    private static string DescribeAttack(CardEffect e, CardActorContext context)
        => $"{TargetPrefix(e.Scope, e.Side)}{AmountToken(e, context)}アタック";

    private static string DescribeBlock(CardEffect e, CardActorContext context)
        => $"{TargetPrefix(e.Scope, e.Side)}{AmountToken(e, context)}ブロック";

    private static string DescribeDraw(CardEffect e, CardActorContext context)
        => e.Scope == EffectScope.Self
            ? $"{AmountToken(e, context)}枚引く"
            : $"{ResourceSubjectPrefix(e)}{AmountToken(e, context)}枚引く";

    private static string ResourceOwnerPrefix(CardEffect e) => (e.Scope, e.Side) switch
    {
        (EffectScope.Self, _) => "",
        (EffectScope.Single, EffectSide.Ally) => "味方単体の",
        (EffectScope.Random, EffectSide.Ally) => "ランダムな味方の",
        (EffectScope.All, EffectSide.Ally) => "味方全体の",
        _ => "対象の",
    };

    private static string ResourceSubjectPrefix(CardEffect e) => (e.Scope, e.Side) switch
    {
        (EffectScope.Single, EffectSide.Ally) => "味方単体が",
        (EffectScope.Random, EffectSide.Ally) => "ランダムな味方が",
        (EffectScope.All, EffectSide.Ally) => "味方全体が",
        _ => "対象が",
    };

    /// <summary>
    /// exhaustCard / upgrade を Select (random/choose/all) + Pile (hand/draw/discard) の
    /// 組合せで翻訳する。共通フォーマット:
    ///   Select=all → "{zone}を全て{verb}"
    ///   Select=random → "{zone}を{amount}枚ランダムに{verb}"
    ///   Select=choose / null → "{zone}を{amount}枚選んで{verb}"
    /// </summary>
    private static string DescribeExhaustOrUpgrade(CardEffect e, CardActorContext context, bool isUpgrade)
    {
        var zone = ZoneJp(e.Pile);
        var verb = isUpgrade ? "強化" : "除外";
        return e.Select switch
        {
            "all" => $"{zone}を全て{verb}",
            "random" => $"{zone}を{AmountToken(e, context)}枚ランダムに{verb}",
            _ => $"{zone}を{AmountToken(e, context)}枚選んで{verb}",
        };
    }

    private static string DescribeHeal(CardEffect e, CardActorContext context)
        => $"{TargetPrefix(e.Scope, e.Side)}{AmountToken(e, context)}HP回復";

    private static string DescribeStatusChange(CardEffect e, CardActorContext context, bool isDebuff)
    {
        if (e.StatusChanges is { Count: > 0 })
        {
            var statuses = string.Join("・", e.StatusChanges.Select(change =>
                $"[S:{change.Name}][N:{change.Amount}]"));
            return $"{TargetPrefix(e.Scope, e.Side)}{statuses}を付与";
        }

        // Phase 10.5.M2: status 名を [S:id] marker として emit。Client 側で JP 名と
        //  ホバー定義 popup へ展開する (旧: bare JP 文字列、scan 困難だった)。
        var statusToken = string.IsNullOrEmpty(e.Name) ? "ステータス" : $"[S:{e.Name}]";
        return $"{TargetPrefix(e.Scope, e.Side)}{statusToken}{AmountToken(e, context)}を付与";
    }

    private static string DescribeDiscard(CardEffect e, CardActorContext context)
    {
        if (string.IsNullOrEmpty(e.Select))
        {
            // 旧仕様 (Select なし) はランダム扱いの簡略文言
            return $"手札{AmountToken(e, context)}枚を捨てる";
        }
        return e.Select switch
        {
            "choose" => $"手札を選んで{AmountToken(e, context)}枚捨てる",
            "random" => $"手札からランダムに{AmountToken(e, context)}枚捨てる",
            "all" => "手札を全て捨てる",
            _ => $"手札{AmountToken(e, context)}枚を捨てる",
        };
    }

    private static string DescribeAddCard(CardEffect e, CardActorContext context)
    {
        var cardRef = !string.IsNullOrEmpty(e.CardRefId) ? $"[C:{e.CardRefId}]" : "[C:?]";
        var zone = ZoneJp(e.Pile);
        // 相手のデッキへ混ぜる形（敵の行動）。
        if (e.Side == EffectSide.Enemy) zone = $"敵の{zone}";
        return $"{cardRef}を{zone}に{AmountToken(e, context)}枚加える";
    }

    private static string DescribeRecoverFromDiscard(CardEffect e, CardActorContext context)
    {
        var selectJp = SelectJp(e.Select);
        var dest = ZoneJp(e.Pile);
        var amount = AmountToken(e, context);
        if (e.Select == "choose")
        {
            var source = $"捨札の選んだ{amount}枚";
            return e.Pile == "exhaust"
                ? $"{source}を除外する"
                : $"{source}を{dest}に戻す";
        }

        // exhaust の場合は「除外する」、それ以外は「<dest>に戻す」
        if (e.Pile == "exhaust")
        {
            return $"捨札から{selectJp}{amount}枚、除外する";
        }
        return $"捨札から{selectJp}{amount}枚、{dest}に戻す";
    }

    private static string DescribeRecoverFromExhaust(CardEffect e, CardActorContext context)
    {
        var selectJp = SelectJp(e.Select);
        var dest = ZoneJp(e.Pile);
        return $"除外から{selectJp}{AmountToken(e, context)}枚、{dest}に戻す";
    }

    /// <summary>位相の対象。自身は省略し、それ以外は「敵単体の」等。</summary>
    private static string PhaseOwnerPrefix(CardEffect e)
    {
        if (e.Scope == EffectScope.Self) return string.Empty;
        string target = TargetPrefix(e.Scope, e.Side);
        return target.EndsWith("に", System.StringComparison.Ordinal)
            ? target[..^1] + "の"
            : target;
    }

    /// <summary>静・動は [P:calm] / [P:motion]（クライアントで青・赤に色分け）、なしは文字のまま。</summary>
    private static string PhaseJp(string? name) => name switch
    {
        "calm" => "[P:calm]",
        "motion" => "[P:motion]",
        _ => "なし",
    };

    /// <summary>
    /// 例: 「手札の選んだアタック[N:1]枚に[K:enhance]【[K:bipolar]】する」。数が 2 以上なら【[K:bipolar|2]】（表示は双究2）。
    /// 対象の言い方は modifyCardCost（選んだ／ランダムな／全）に合わせる。
    /// </summary>
    private static string DescribeAugmentCards(CardEffect e, CardActorContext context)
    {
        // 上限のあるキーワード（双究は 1）は、上限を超える数を書かない。
        int shown = CardKeywords.MaxCount(e.Name ?? "") is { } max ? System.Math.Min(e.Amount, max) : e.Amount;
        string keyword = e.AugmentEffect is { } engraved
            // 効果の刻印は【1枚引く】のように効果の文を入れる（文末の「。」は付けない）。
            ? EngravedEffectText(engraved, context) + (e.Amount >= 2 ? $"×[N:{e.Amount}]" : "")
            : shown >= 2 ? $"[K:{e.Name ?? "?"}|{shown}]" : $"[K:{e.Name ?? "?"}]";
        string enhance = $"[K:enhance]【{keyword}】する";
        if (e.Pile == "self") return $"このカードに{enhance}";
        string zone = ZoneJp(e.Pile ?? "hand");
        string kind = string.IsNullOrEmpty(e.CardTypeFilter)
            || !System.Enum.TryParse<CardType>(e.CardTypeFilter, ignoreCase: true, out var type)
            ? "カード"
            : CardTypeJp(type);
        int count = e.CardCount ?? 1;
        string targets = e.Select switch
        {
            "all" => $"{zone}の全{kind}",
            "random" => $"{zone}のランダムな{kind}[N:{count}]枚",
            _ => $"{zone}の選んだ{kind}[N:{count}]枚",
        };
        return $"{targets}に{enhance}";
    }

    /// <summary>刻印する効果の文（例: 「[N:1]枚引く」）。複数行・文末の「。」は付けない。</summary>
    private static string EngravedEffectText(CardEffect effect, CardActorContext context) =>
        FormatEffects([effect], CardActorContext.Empty with { Catalog = context.Catalog }).Replace("\n", "").TrimEnd('。');

    /// <summary>
    /// カードに刻印された効果の行。行頭の [E:+] は「刻印で付いた」印（表示側で紫のフチにする）。
    /// 刻印された効果はカードの効果の後に実行するので、本文の最後に並べる。
    /// </summary>
    private static string AppendAugmentedEffects(string body, IReadOnlyList<CardEffect>? augmentedEffects, CardActorContext context)
    {
        if (augmentedEffects is null || augmentedEffects.Count == 0) return body;
        var lines = augmentedEffects.Select(effect => "[E:+]" + EngravedEffectText(effect, context) + "。");
        var appended = string.Join("\n", lines);
        return string.IsNullOrEmpty(body) ? appended : $"{body}\n{appended}";
    }

    /// <summary>
    /// 例: 「[S:afterimage]によって再実行するカードを、このコンボ中に使用した全てのアタックカードにする」。
    /// 種類は CardTypeFilter（無ければアタック）、枚数は CardCount（新しい方から N 枚。無ければ全て）。
    /// </summary>
    private static string DescribeSaveComboAttacks(CardEffect e)
    {
        string kind = string.Equals(e.CardTypeFilter, "Skill", System.StringComparison.OrdinalIgnoreCase)
            ? CardTypeJp(CardType.Skill)
            : CardTypeJp(CardType.Attack);
        string which = e.CardCount is int count && count > 0
            ? $"最後の{kind}カード[N:{count}]枚"
            : $"全ての{kind}カード";
        return $"[S:afterimage]によって再実行するカードを、このコンボ中に使用した{which}にする";
    }

    private static string DescribeModifyCardCost(CardEffect e)
    {
        string zone = ZoneJp(e.Pile);
        int count = e.CardCount ?? 1;
        string targets = e.Select switch
        {
            "all" => $"{zone}の全カード",
            "random" => $"{zone}のランダムな[N:{count}]枚",
            _ => $"{zone}の選んだ[N:{count}]枚",
        };
        if (string.Equals(e.AmountSource, "currentCost", System.StringComparison.Ordinal))
        {
            string zeroDuration = e.CostDuration == "untilTurnEnd"
                ? "ターン中"
                : "使用されるまで";
            return $"{ResourceOwnerPrefix(e)}{targets}のコストを{zeroDuration}0にする";
        }
        long magnitude = System.Math.Abs((long)e.Amount);
        string sign = e.Amount < 0 ? "-" : "+";
        string duration = e.CostDuration == "untilTurnEnd"
            ? "ターン中"
            : "使用されるまで";
        return $"{ResourceOwnerPrefix(e)}{targets}のコストを{duration}{sign}[N:{magnitude}]";
    }

    /// <summary>
    /// effect の amount を context で調整した上で marker token を返す。
    /// AmountSource (Variable X) があればそちらを優先 (10.5.D で engine 評価予定)。
    /// 調整後 == base なら無修飾 [N:base]、上振れ |up、下振れ |down を付ける。
    /// </summary>
    private static string AmountToken(CardEffect e, CardActorContext context)
    {
        if (!string.IsNullOrEmpty(e.AmountSource))
        {
            // 能力値参照は使用者の能力値が分かれば具体値（攻勢・守勢等の補正込み）で表示する。
            int? stat = e.AmountSource switch
            {
                "selfAttack" => context.AttackPower,
                "selfDefense" => context.DefensePower,
                // 攻撃力と除外の枚数が両方わかる時（戦闘中）は、今の値を出す。
                "backpackFreeCells" => context.Backpack?.FreeCells,
                "backpackOccupiedCells" => context.Backpack?.OccupiedCells,
                "backpackPotionCount" => context.Backpack?.PotionCount,
                "selfAttackTimesExhaustCount" =>
                    context.AttackPower is { } attackPower && context.ExhaustCount is { } exhaustCount
                        ? (int)System.Math.Min(int.MaxValue, (long)attackPower * exhaustCount)
                        : null,
                _ => null,
            };
            var label = AmountSourceJp(e.AmountSource);
            if (e.AmountScalePercent is { } pct && pct != 100)
                label += $"×{FormatScale(pct)}";
            if (stat is { } statValue)
            {
                // [R:値|修飾:参照ラベル]。カード面は値（上振れ/下振れ色付き）、
                // ポップアップでは「値(参照ラベル)」（例: 5(自身のA)）と表示し、固定値カードと見分けられるようにする。
                var resolved = e with
                {
                    Amount = Battle.Engine.AmountSourceEvaluator.Scale(statValue, e.AmountScalePercent),
                    AmountSource = null,
                    AmountScalePercent = null,
                };
                int adjustedStat = AdjustAmount(resolved, context);
                string statModifier = adjustedStat > resolved.Amount
                    ? "up"
                    : adjustedStat < resolved.Amount ? "down" : "";
                return $"[R:{adjustedStat}|{statModifier}:{label}]";
            }
            // 能力値参照で使用者が分からない場面（図鑑・マップ）: 「(自身のA)」。
            // 印の値は「A / D + 倍率(%)」。画面は能力値が分かれば「5(自身のA)」と数も出す。
            // 除外の数のように戦闘の外で決まらないものは倍率を付けない（括弧だけ出す）。
            switch (e.AmountSource)
            {
                case "selfAttack": return $"[V:A{e.AmountScalePercent ?? 100}|{label}]";
                case "selfDefense": return $"[V:D{e.AmountScalePercent ?? 100}|{label}]";
                case "selfAttackTimesExhaustCount": return $"[V:A|{label}]";
            }
            // 1 個目変数は X (将来 Y/Z 採番予定。本フェーズでは X 固定)
            return $"[V:X|{label}]";
        }
        int adjusted = AdjustAmount(e, context);
        if (adjusted == e.Amount) return $"[N:{e.Amount}]";
        var modifier = adjusted > e.Amount ? "up" : "down";
        return $"[N:{adjusted}|{modifier}]";
    }

    /// <summary>
    /// attack: strength 加算 → weak>0 なら 0.75 倍 (floor)。
    /// block: dexterity を単純加算。
    /// その他 action は当面比較対象外で base を返す。
    /// engine 側 (BattleEngine / EffectApplier) の計算とずれる場合は formatter 内で完結。
    /// </summary>
    private static int AdjustAmount(CardEffect e, CardActorContext ctx)
    {
        if (e.Action == "attack")
        {
            // 頭上の予定アタックと同じ計算（攻勢・位相・萎縮・元気）。カードに書く数＝自分が出すアタックの値。
            return Battle.Engine.AttackDamageMath.AdjustForAttacker(
                e.Amount, ctx.Strength, ctx.Weak, ctx.Vigor, ctx.Phase);
        }
        if (e.Action == "block")
        {
            return e.Amount + ctx.Dexterity;
        }
        return e.Amount;
    }

    private static string FormatScale(int pct) =>
        (pct / 100m).ToString("0.##", System.Globalization.CultureInfo.InvariantCulture);

    private static string AmountSourceJp(string src) => src switch
    {
        "handCount" => "手札の数",
        "drawPileCount" => "山札の数",
        "discardPileCount" => "捨札の数",
        "backpackFreeCells" => "バックパックの空きマス数",
        "backpackOccupiedCells" => "バックパックの占有マス数",
        "backpackPotionCount" => "バックパックの薬の本数",
        "exhaustPileCount" => "除外の数",
        "selfHp" => "自身のHP",
        "selfHpLost" => "自身の失ったHP",
        "selfBlock" => "自身のブロック",
        "comboCount" => "現在のコンボ",
        "maxComboThisTurn" => "このターンの最大コンボ",
        "energy" => "現在のエナジー",
        "powerCardCount" => "アーツカード枚数",
        "selfAttack" => "自身のA",
        "selfDefense" => "自身のD",
        "selfAttackTimesExhaustCount" => "自身のA×除外の数",
        "currentCost" => "対象カードの現在コスト",
        _ => src,
    };

    private static string ZoneJp(string? pile) => pile switch
    {
        "hand" => "手札",
        "draw" => "山札",
        "discard" => "捨札",
        "exhaust" => "除外",
        null or "" => "手札",  // 旧 effect (Pile 未指定) は手札を想定
        _ => pile!,
    };

    private static string SelectJp(string? select) => select switch
    {
        "random" => "ランダムに",
        "choose" => "選んで",
        "all" => "全て",
        null or "" => "",
        _ => select,
    };

    private static string JpStatusName(string? id)
    {
        if (string.IsNullOrEmpty(id)) return "ステータス";
        return BattleStatusTextCatalog.All.TryGetValue(id, out var text)
            ? text.Name
            : id;
    }

    /// <summary>
    /// Phase 10.6.B: Passive trigger 用の専用文言テーブル。
    /// trigger プレフィックスなしでプレイヤー視点の意味のある表記を生成する。
    /// 正の値には "+" プレフィックス、負の値には "-" プレフィックスを付け、絶対値を [N:abs] で表示。
    /// </summary>
    private static string DescribePassiveEffect(CardEffect eff)
    {
        int amount = eff.Amount;
        string sign = amount >= 0 ? "+" : "-";
        int abs = System.Math.Abs(amount);
        string n = $"[N:{abs}]";

        return eff.Action switch
        {
            "energyPerTurnBonus"          => $"ターン開始時のエナジー回復量{sign}{n}。",
            "cardsDrawnPerTurnBonus"      => $"ターン開始時のドロー枚数{sign}{n}。",
            "attackPowerBonus"            => $"攻撃力{sign}{n}。",
            "defensePowerBonus"           => $"守備力{sign}{n}。",
            "goldRewardMultiplier"        => $"[T:OnBattleEnd]のゴールド報酬 {sign}{n}%。",
            "shopPriceMultiplier"         => $"ショップ価格 {sign}{n}%",
            "rewardCardChoicesBonus"      => $"カード報酬選択肢{sign}{n}。",
            "rewardRerollAvailable"       => $"カード報酬のリロール回数{sign}{n}。",
            "unknownTileWeightDelta"      => $"ハテナマスの{UnknownTileLabel(eff.Name)}出現率 {sign}{n}",
            "restHealBonus"               => $"[T:OnRest]の回復量 {sign}{n}。",
            _                             => $"(未対応 Passive action: {eff.Action})",
        };
    }

    private static string UnknownTileLabel(string? name) => name switch
    {
        "enemy"    => "敵戦闘",
        "elite"    => "強敵との戦闘",
        "merchant" => "ショップ",
        "rest"     => "休憩所",
        "treasure" => "宝箱",
        "event"    => "イベント",
        _          => "(タイル未指定)",
    };
}
