using System.Collections.Concurrent;
using System.Collections.Immutable;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Run.Cpu;

/// <summary>見積もりに使うデッキの 1 枚。Key は同じ場面の中で変わらない個体の名前。</summary>
public sealed record RunDeckCard(string Key, string CardId, bool Upgraded);

/// <summary>戦う本人の数値。特性のうち、使う順番に効く物はデータから読んでここに入れる。</summary>
/// <param name="SavesCombo">終撃のコンボ中の全アタックを残光で再実行する特性を持つか。</param>
/// <param name="OpenerDiscount">現在コンボが 0 の時、手札のコストがいくつ下がるか。</param>
public sealed record RunFighter(
    int Attack, int Defense, int Energy, int Draw, bool SavesCombo, int OpenerDiscount = 0);

/// <summary>
/// デッキの 1 ターンの「働き」（アタック 1 ダメージ = 1 点）を見積もる。
/// 手札を何組か作り、エナジーの範囲で一番よい使い方をした時の点を平均する。
/// コンボの軽減・ワイルド・乗勢・終撃・残光の再実行は、使う順番の中で数える。
/// 戦闘は回さない（敵・持ち越し・ドローで引き直す分は見ない。ドローとエナジーは素点で数える）。
/// 戦術（<see cref="RunTactics"/>）を渡すと、キャラごとの軸・位相・素点の補いも数える。
/// 渡さない時（セラ）の計算は 2027-01-02 の較正の時と同じで、テスト SeraWorkInvarianceTests が固定している。
/// </summary>
public sealed class DeckWorkEstimator
{
    // 査定と戦闘 CPU に無い係数は、どれも仮の値（2027-01-01。計測の後に見直す）。
    private const int MaxHand = 6;                 // 使い方を全部試すのは 6 枚まで
    private const double GaugePoint = 2.5;         // ゲージ 1（戦闘 CPU の gainComboGauge と同じ）
    private const double LaterTriggers = 2.5;      // アーツが残りの戦闘で効果を出す回数（戦闘 CPU と同じ）
    private const double BlockShare = 0.25;        // ブロックの札がこの割合を切ると、守りの不足として引く
    private const double BlockShortage = 24;       // 不足 100% あたりの点
    private const double NoAreaAttack = 1;         // 全体アタックが 1 枚も無い時の点

    // ここから下は、戦術を渡した時だけ使う（仮の値。2027-01-02）。
    private const double UnknownSource = 5;        // 見込みを持たない参照元のアタック（セラの経路と同じ）
    private const double PlayShare = 0.7;          // 引いた札のうち、エナジーの範囲で使える割合
    private const double ExileTurns = 3;           // 除外の枚数を参照する札を使うまでに、除外がたまるターン数
    private const double MaxExile = 8;             // 参照する除外の枚数の上限

    private readonly RunValueTable _values;
    private readonly DataCatalog _catalog;
    private readonly RunTactics? _tactics;
    private readonly ConcurrentDictionary<(string, bool), Traits> _traits = new();

    public DeckWorkEstimator(RunValueTable values, DataCatalog catalog, RunTactics? tactics = null)
    {
        _values = values;
        _catalog = catalog;
        _tactics = tactics;
    }

    private enum Phase { None, Calm, Motion, Invert }

    /// <summary>能力値ではない物（自身のブロック・除外の枚数など）を参照する効果。Scale は倍率 × 起きる見込み。</summary>
    private readonly record struct Reference(bool Attack, string Source, double Scale);

    /// <summary>カードの定義から読む、点ではない性質。</summary>
    private sealed record Traits(
        int? Cost, bool Wild, bool SuperWild, bool Finisher, bool Blocks, bool HitsAll, double Extra, RunCardSide? Side)
    {
        // 戦術を渡した時だけ読む。
        public ImmutableDictionary<string, double> Tags { get; init; } = ImmutableDictionary<string, double>.Empty;
        public Reference[] References { get; init; } = [];
        public double FixedBlock { get; init; }
        public bool IsAttack { get; init; }
        public bool Bipolar { get; init; }
        public Phase PhaseChange { get; init; }
    }

    private readonly record struct Playable(
        string CardId, bool Upgraded, int? Cost, double Value, double Attack, int Afterimage,
        RunMomentumValue[] Momentum, bool Wild, bool SuperWild, bool Finisher)
    {
        public double Block { get; init; }
        public bool IsAttack { get; init; }
        public bool Bipolar { get; init; }
        public Phase PhaseChange { get; init; }
    }

    private readonly record struct Table(
        int Energy, int Combo, int MaxCombo, int LastCost, bool Free, bool WildUsed,
        double ComboAttack, double LastAttack, double Saved, int Afterimage, double Value)
    {
        // 位相を追う時だけ使う、このターンの合計。
        public double TurnAttack { get; init; }
        public double TurnBlock { get; init; }
        public Phase Phase { get; init; }
    }

    /// <summary>手札の使い方の点の付け方。1 回の見積もりの間は変わらない。</summary>
    private readonly record struct Rules(
        bool SavesCombo, int OpenerDiscount, double GaugePoint, bool Phases, double CalmEndPoints);

    /// <summary>参照する数の、デッキから見た見込み。</summary>
    private readonly record struct Rates(double Block, double Exile);

    /// <summary>
    /// 1 ターンの働き。同じ seed・同じ Key なら同じ引きになるので、1 枚だけ違うデッキどうしの差を比べられる。
    /// </summary>
    public double Work(IReadOnlyList<RunDeckCard> deck, RunFighter fighter, int seed, int samples)
    {
        if (deck.Count == 0) return 0;
        var cards = new Playable[deck.Count];
        var keys = new ulong[deck.Count];
        int blocks = 0, attacks = 0;
        bool area = false;
        int draw = Math.Min(Math.Max(0, fighter.Draw), deck.Count);
        var traitsOf = deck.Select(c => _traits.GetOrAdd((c.CardId, c.Upgraded), Read)).ToArray();
        var rates = ReadRates(traitsOf, fighter, draw);
        for (int i = 0; i < deck.Count; i++)
        {
            var traits = traitsOf[i];
            cards[i] = ToPlayable(deck[i], traits, fighter, rates);
            keys[i] = Hash(deck[i].Key);
            if (traits.Blocks) blocks++;
            if (traits.IsAttack) attacks++;
            area |= traits.HitsAll;
        }

        var rules = new Rules(
            fighter.SavesCombo, fighter.OpenerDiscount, _tactics?.GaugePoint ?? GaugePoint,
            _tactics?.UsesPhases == true, _tactics?.CalmEndPoints ?? 0);
        double total = 0;
        for (int sample = 0; sample < samples; sample++)
        {
            ulong salt = Mix((ulong)(uint)seed << 32 | (uint)sample);
            var hand = Enumerable.Range(0, cards.Length)
                .OrderBy(i => Mix(keys[i] ^ salt)).ThenBy(i => i)
                .Take(draw)
                .Select(i => cards[i])
                .Where(c => c.Cost is not null)
                .ToArray();
            if (hand.Length > MaxHand)
                hand = hand.OrderByDescending(c => c.Value / (c.Cost!.Value + 1)).Take(MaxHand).ToArray();
            total += Best(hand, 0, new Table(Math.Max(0, fighter.Energy), 0, 0, 0, false, false, 0, 0, 0, 0, 0),
                rules);
        }

        double shortage = Math.Max(0, (_tactics?.BlockShare ?? BlockShare) - (double)blocks / deck.Count) * BlockShortage;
        double work = total / samples - shortage - (area ? 0 : NoAreaAttack);
        if (_tactics is null) return work;
        // 守りの札ばかりになると、敵を倒し切れない。足りない時の引き方は、ブロックの不足と同じにする。
        double noAttack = Math.Max(0, _tactics.AttackShare - (double)attacks / deck.Count) * BlockShortage;
        return work - noAttack + Synergy(traitsOf, draw);
    }

    /// <summary>デッキ全体で見る点: 軸（供給と需要の少ない方）と、ターンの最初の 1 回だけの特性。</summary>
    private double Synergy(Traits[] deck, int draw)
    {
        double perTurn = (double)draw / deck.Length * PlayShare;
        double Rate(ImmutableDictionary<string, double> weights) =>
            deck.Sum(card => weights.Sum(w => card.Tags.GetValueOrDefault(w.Key) * w.Value)) * perTurn;

        double points = _tactics!.Axes.Sum(axis => axis.Points * Math.Min(Rate(axis.Supply), Rate(axis.Demand)));
        if (_tactics.First is { } first)
        {
            int have = deck.Count(card => card.Tags.ContainsKey(first.Tag));
            double none = 1;
            for (int i = 0; i < draw; i++) none *= Math.Max(0.0, deck.Length - have - i) / (deck.Length - i);
            points += first.Points * (1 - none);
        }
        return points;
    }

    /// <summary>自身のブロックと除外の枚数の見込み。能力値を参照しない効果のために、先にデッキ全体から出す。</summary>
    private Rates ReadRates(Traits[] deck, RunFighter fighter, int draw)
    {
        if (_tactics is null) return default;
        double perTurn = (double)draw / deck.Length * PlayShare;
        double block = deck.Sum(c => c.FixedBlock + (c.Side?.BlockUnits ?? 0) * Math.Max(0, fighter.Defense));
        double exile = deck.Sum(c => c.Tags.GetValueOrDefault("keyword:exhaust") + c.Tags.GetValueOrDefault("keyword:sacrifice")
            + c.Tags.GetValueOrDefault("action:exhaustCard") + c.Tags.GetValueOrDefault("addCurse:hand"));
        return new Rates(block * perTurn * _tactics.BlockKept, Math.Min(MaxExile, exile * perTurn * ExileTurns));
    }

    /// <summary>デッキの中で、攻撃力・守備力 1 が 1 ターンに増やす点の目安。</summary>
    public (double Attack, double Defense) StatWork(IReadOnlyList<RunDeckCard> deck, RunFighter fighter)
    {
        if (deck.Count == 0) return (0, 0);
        double attack = 0, block = 0;
        foreach (var card in deck)
        {
            if (_values.Card(card.CardId, card.Upgraded) is not { } side) continue;
            attack += side.AttackUnits;
            block += side.BlockUnits * _values.BlockPoint;
        }
        double drawn = Math.Min(1.0, (double)fighter.Draw / deck.Count);
        return (attack * drawn, block * drawn);
    }

    // 今の状態で止めた時の点と、あと 1 枚使った時の点のよい方。
    private static double Best(Playable[] hand, int used, in Table t, in Rules rules)
    {
        double repeated = t.Saved > 0 ? t.Saved : t.LastAttack;
        double best = t.Value + t.Afterimage * repeated + rules.GaugePoint * t.MaxCombo;
        if (rules.Phases) best += PhaseAtEnd(t, rules);
        for (int i = 0; i < hand.Length; i++)
        {
            if ((used & 1 << i) != 0 || SameAsEarlier(hand, used, i)) continue;
            if (Play(hand[i], t, rules) is { } next)
                best = Math.Max(best, Best(hand, used | 1 << i, next, rules));
        }
        return best;
    }

    // 位相の倍率は、アタックもブロックもターンを終えた時の位相で決まる（docs/current-phase-spec.md）。
    private static double PhaseAtEnd(in Table t, in Rules rules) => t.Phase switch
    {
        Phase.Calm => (t.TurnBlock - t.TurnAttack) * 0.5 + rules.CalmEndPoints,
        Phase.Motion => (t.TurnAttack - t.TurnBlock) * 0.5,
        _ => 0,
    };

    // 静でアタック・動でアタック以外を使うと解除される（双究は除く）。
    // カードの効果で位相を得た時は解除が取り消される。反転は、使う前の位相から見る（動でスキルの反転 → 静）。
    private static Phase NextPhase(in Playable card, Phase phase)
    {
        var gained = card.PhaseChange switch
        {
            Phase.Invert => phase switch { Phase.Calm => Phase.Motion, Phase.Motion => Phase.Calm, _ => Phase.None },
            _ => card.PhaseChange,
        };
        if (gained != Phase.None) return gained;
        return !card.Bipolar && phase == (card.IsAttack ? Phase.Calm : Phase.Motion) ? Phase.None : phase;
    }

    // 同じカードが手札に 2 枚ある時は、先の 1 枚だけを試す。
    private static bool SameAsEarlier(Playable[] hand, int used, int index)
    {
        for (int i = 0; i < index; i++)
            if ((used & 1 << i) == 0 && hand[i].CardId == hand[index].CardId && hand[i].Upgraded == hand[index].Upgraded)
                return true;
        return false;
    }

    // 判定の順番は docs/current-combo-spec.md のとおり。
    private static Table? Play(in Playable card, in Table t, in Rules rules)
    {
        int cost = card.Cost!.Value;
        bool linked = t.Combo > 0 && (t.Free || cost == t.LastCost + 1);
        bool wild = card.Wild && !card.SuperWild && !t.WildUsed;
        bool chained = linked || t.Combo > 0 && (card.SuperWild || wild);
        int paid = Math.Max(0, cost - (linked ? 1 : 0) - (t.Combo == 0 ? rules.OpenerDiscount : 0));
        if (paid > t.Energy) return null;

        int combo = chained ? t.Combo + 1 : 1;
        int max = Math.Max(t.MaxCombo, combo);
        double value = card.Value, attack = card.Attack;
        int afterimage = card.Afterimage;
        foreach (var bonus in card.Momentum)
        {
            if (max < bonus.Min) continue;
            value += bonus.Points - bonus.AfterimagePoints;
            attack += bonus.Attack;
            afterimage += bonus.Afterimage;
        }

        double comboAttack = (chained ? t.ComboAttack : 0) + attack;
        var next = new Table(
            t.Energy - paid, combo, max, cost, card.SuperWild || wild,
            chained ? t.WildUsed || wild : wild,
            comboAttack, attack > 0 ? attack : t.LastAttack, t.Saved,
            t.Afterimage + afterimage, t.Value + value);
        if (rules.Phases)
        {
            var phase = NextPhase(card, t.Phase);
            // 動から動への上書きも「動になった」に数える（特性の発動条件 OnMotionEntered と同じ）。
            bool entered = phase == Phase.Motion && card.PhaseChange != Phase.None;
            next = next with
            {
                TurnAttack = t.TurnAttack + attack, TurnBlock = t.TurnBlock + card.Block, Phase = phase,
                Value = next.Value + (entered ? rules.GaugePoint : 0),
            };
        }
        // 終撃: ゲージ +1、現在コンボを 0 に。特性があれば、コンボ中のアタックを残光のために保存する。
        return card.Finisher
            ? next with
            {
                Combo = 0, Free = false, WildUsed = false, ComboAttack = 0,
                Saved = rules.SavesCombo ? comboAttack : t.Saved,
                Value = next.Value + rules.GaugePoint,
            }
            : next;
    }

    private Playable ToPlayable(RunDeckCard card, Traits traits, RunFighter fighter, Rates rates)
    {
        // サモンカードなど査定に無い札は、使えない札として場所だけを取る。
        if (traits.Side is not { } side)
            return new Playable(card.CardId, card.Upgraded, null, 0, 0, 0, [], false, false, false);
        double attack = side.AttackUnits * Math.Max(0, fighter.Attack);
        double block = side.BlockUnits * Math.Max(0, fighter.Defense) * _values.BlockPoint;
        if (_tactics is { } tactics)
        {
            double Referenced(bool isAttack) => traits.References.Where(r => r.Attack == isAttack)
                .Sum(r => r.Scale * (r.Source switch
                {
                    "selfBlock" => rates.Block,
                    "exhaustPileCount" => rates.Exile,
                    "selfHpLost" => tactics.HpLost,
                    "maxComboThisTurn" => tactics.MaxCombo,
                    _ => Battle.Engine.AmountSourceEvaluator.Estimate(r.Source) ?? UnknownSource,
                }));
            double attackRef = Referenced(true), blockRef = Referenced(false) * _values.BlockPoint;
            double attackAll = (side.FixedAttack + attack + attackRef) * tactics.AttackRate;
            double blockAll = (traits.FixedBlock * _values.BlockPoint + block + blockRef) * tactics.BlockRate;
            // 倍率で増えた分だけを足す（元の点は Fixed と能力値の分に入っている）。
            double gained = attackAll * (1 - 1 / tactics.AttackRate) + blockAll * (1 - 1 / tactics.BlockRate);
            return new Playable(
                card.CardId, card.Upgraded, traits.Cost,
                side.Fixed - side.AfterimagePoints - side.PartyExtra + attack + block + attackRef + blockRef + gained
                    + side.Triggered * LaterTriggers + traits.Extra,
                attackAll, side.Afterimage,
                side.Momentum.IsDefaultOrEmpty ? [] : side.Momentum.ToArray(),
                traits.Wild, traits.SuperWild, traits.Finisher)
            {
                Block = blockAll, IsAttack = traits.IsAttack, Bipolar = traits.Bipolar, PhaseChange = traits.PhaseChange,
            };
        }
        return new Playable(
            card.CardId, card.Upgraded, traits.Cost,
            // 残光は決まった点ではなく、再実行するアタックの点で数える。
            side.Fixed - side.AfterimagePoints + attack + block + side.Triggered * LaterTriggers + traits.Extra,
            side.FixedAttack + attack,
            side.Afterimage,
            side.Momentum.IsDefaultOrEmpty ? [] : side.Momentum.ToArray(),
            traits.Wild, traits.SuperWild, traits.Finisher);
    }

    private Traits Read((string Id, bool Upgraded) key)
    {
        if (!_catalog.TryGetCard(key.Id, out var def))
            return new Traits(null, false, false, false, false, false, 0, null);
        var effects = (key.Upgraded ? def.UpgradedEffects : null) ?? def.Effects;
        var keywords = def.EffectiveKeywords(key.Upgraded) ?? [];
        if (_tactics is not null) return ReadTactical(def, key.Upgraded, keywords);
        return new Traits(
            key.Upgraded ? def.UpgradedCost ?? def.Cost : def.Cost,
            keywords.Contains("wild"),
            keywords.Contains("superwild"),
            def.EffectiveAbilities(key.Upgraded).Any(a => a.Kind == CardAbilityKind.Finisher),
            effects.Any(e => e.Action == "block"),
            effects.Any(e => e.Action == "attack" && e.Scope == EffectScope.All),
            effects.Sum(e => Unpriced(e)),
            _values.Card(key.Id, key.Upgraded));
    }

    /// <summary>戦術を渡した時の読み方。点の補いは、効果ごとの決め打ちではなくタグの重みから出す。</summary>
    private Traits ReadTactical(CardDefinition def, bool upgraded, IReadOnlyList<string> keywords)
    {
        var effects = RunCardTags.Effects(def, upgraded).ToList();
        var tags = RunCardTags.Read(def, upgraded, _catalog, LaterTriggers);
        double points = tags.Sum(t => _tactics!.Weight(t.Key) * t.Value)
            + _tactics!.GaugePoint * tags.GetValueOrDefault("action:gainComboGauge")
            - _tactics.Worthless.Sum(tag => _values.Status(tag) * tags.GetValueOrDefault(tag));
        static bool FromStats(CardEffect e) => e.AmountSource is "selfAttack" or "selfDefense";
        return new Traits(
            upgraded ? def.UpgradedCost ?? def.Cost : def.Cost,
            keywords.Contains("wild"),
            keywords.Contains("superwild"),
            def.EffectiveAbilities(upgraded).Any(a => a.Kind == CardAbilityKind.Finisher),
            tags.ContainsKey("block:cards"),
            effects.Any(e => e.Action == "attack" && e.Scope == EffectScope.All),
            points,
            _values.Card(def.Id, upgraded))
        {
            Tags = tags,
            References = [.. effects
                .Where(e => e.Action is "attack" or "block" && e.AmountSource is { Length: > 0 } && !FromStats(e))
                .Select(e => new Reference(
                    e.Action == "attack", e.AmountSource!,
                    (e.AmountScalePercent ?? 100) / 100.0 * RunCardTags.Weight(e, LaterTriggers)))],
            FixedBlock = effects
                .Where(e => e.Action == "block" && e.AmountSource is null && !RunCardTags.IsLate(e) && !RunCardTags.IsConditional(e))
                .Sum(e => (double)e.Amount),
            IsAttack = def.CardType == CardType.Attack,
            Bipolar = keywords.Contains("bipolar"),
            PhaseChange = effects.LastOrDefault(e => e.Action is "setPhase" or "invertPhase") switch
            {
                { Action: "invertPhase" } => Phase.Invert,
                { Name: "calm" } => Phase.Calm,
                { Name: "motion" } => Phase.Motion,
                _ => Phase.None,
            },
        };
    }

    // 査定が 0 点にしている効果の補い（要判断）。ここに無い物は 0 点のまま。数は仮の値。
    private static double Unpriced(CardEffect effect) => effect.Action switch
    {
        "gainComboGauge" => GaugePoint * effect.Amount,
        "attack" when effect.AmountSource is { Length: > 0 } and not "selfAttack" => 5,
        "buff" => effect.EffectiveStatusChanges().Sum(c => c.Name == "handCostReduction" ? 5.0 * c.Amount : 0),
        _ => 0,
    };

    // string.GetHashCode は実行ごとに変わるので使わない（同じ種で同じ結果にするため）。
    private static ulong Hash(string text)
    {
        ulong hash = 14695981039346656037;
        foreach (char c in text) hash = unchecked((hash ^ c) * 1099511628211);
        return hash;
    }

    private static ulong Mix(ulong x)
    {
        unchecked
        {
            x += 0x9E3779B97F4A7C15;
            x = (x ^ x >> 30) * 0xBF58476D1CE4E5B9;
            x = (x ^ x >> 27) * 0x94D049BB133111EB;
            return x ^ x >> 31;
        }
    }
}
