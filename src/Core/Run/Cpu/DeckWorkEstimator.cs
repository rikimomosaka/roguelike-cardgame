using System.Collections.Concurrent;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Run.Cpu;

/// <summary>見積もりに使うデッキの 1 枚。Key は同じ場面の中で変わらない個体の名前。</summary>
public sealed record RunDeckCard(string Key, string CardId, bool Upgraded);

/// <summary>戦う本人の数値。SavesCombo は、終撃のコンボ中の全アタックを残光で再実行する特性を持つか。</summary>
public sealed record RunFighter(int Attack, int Defense, int Energy, int Draw, bool SavesCombo);

/// <summary>
/// デッキの 1 ターンの「働き」（アタック 1 ダメージ = 1 点）を見積もる。
/// 手札を何組か作り、エナジーの範囲で一番よい使い方をした時の点を平均する。
/// コンボの軽減・ワイルド・乗勢・終撃・残光の再実行は、使う順番の中で数える。
/// 戦闘は回さない（敵・持ち越し・ドローで引き直す分は見ない。ドローとエナジーは素点で数える）。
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

    private readonly RunValueTable _values;
    private readonly DataCatalog _catalog;
    private readonly ConcurrentDictionary<(string, bool), Traits> _traits = new();

    public DeckWorkEstimator(RunValueTable values, DataCatalog catalog)
    {
        _values = values;
        _catalog = catalog;
    }

    /// <summary>カードの定義から読む、点ではない性質。</summary>
    private sealed record Traits(
        int? Cost, bool Wild, bool SuperWild, bool Finisher, bool Blocks, bool HitsAll, double Extra, RunCardSide? Side);

    private readonly record struct Playable(
        string CardId, bool Upgraded, int? Cost, double Value, double Attack, int Afterimage,
        RunMomentumValue[] Momentum, bool Wild, bool SuperWild, bool Finisher);

    private readonly record struct Table(
        int Energy, int Combo, int MaxCombo, int LastCost, bool Free, bool WildUsed,
        double ComboAttack, double LastAttack, double Saved, int Afterimage, double Value);

    /// <summary>
    /// 1 ターンの働き。同じ seed・同じ Key なら同じ引きになるので、1 枚だけ違うデッキどうしの差を比べられる。
    /// </summary>
    public double Work(IReadOnlyList<RunDeckCard> deck, RunFighter fighter, int seed, int samples)
    {
        if (deck.Count == 0) return 0;
        var cards = new Playable[deck.Count];
        var keys = new ulong[deck.Count];
        int blocks = 0;
        bool area = false;
        for (int i = 0; i < deck.Count; i++)
        {
            var traits = _traits.GetOrAdd((deck[i].CardId, deck[i].Upgraded), Read);
            cards[i] = ToPlayable(deck[i], traits, fighter);
            keys[i] = Hash(deck[i].Key);
            if (traits.Blocks) blocks++;
            area |= traits.HitsAll;
        }

        int draw = Math.Min(Math.Max(0, fighter.Draw), deck.Count);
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
                fighter.SavesCombo);
        }

        double shortage = Math.Max(0, BlockShare - (double)blocks / deck.Count) * BlockShortage;
        return total / samples - shortage - (area ? 0 : NoAreaAttack);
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
    private static double Best(Playable[] hand, int used, in Table t, bool savesCombo)
    {
        double repeated = t.Saved > 0 ? t.Saved : t.LastAttack;
        double best = t.Value + t.Afterimage * repeated + GaugePoint * t.MaxCombo;
        for (int i = 0; i < hand.Length; i++)
        {
            if ((used & 1 << i) != 0 || SameAsEarlier(hand, used, i)) continue;
            if (Play(hand[i], t, savesCombo) is { } next)
                best = Math.Max(best, Best(hand, used | 1 << i, next, savesCombo));
        }
        return best;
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
    private static Table? Play(in Playable card, in Table t, bool savesCombo)
    {
        int cost = card.Cost!.Value;
        bool linked = t.Combo > 0 && (t.Free || cost == t.LastCost + 1);
        bool wild = card.Wild && !card.SuperWild && !t.WildUsed;
        bool chained = linked || t.Combo > 0 && (card.SuperWild || wild);
        int paid = Math.Max(0, linked ? cost - 1 : cost);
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
        // 終撃: ゲージ +1、現在コンボを 0 に。特性があれば、コンボ中のアタックを残光のために保存する。
        return card.Finisher
            ? next with
            {
                Combo = 0, Free = false, WildUsed = false, ComboAttack = 0,
                Saved = savesCombo ? comboAttack : t.Saved,
                Value = next.Value + GaugePoint,
            }
            : next;
    }

    private Playable ToPlayable(RunDeckCard card, Traits traits, RunFighter fighter)
    {
        // サモンカードなど査定に無い札は、使えない札として場所だけを取る。
        if (traits.Side is not { } side)
            return new Playable(card.CardId, card.Upgraded, null, 0, 0, 0, [], false, false, false);
        double attack = side.AttackUnits * Math.Max(0, fighter.Attack);
        double block = side.BlockUnits * Math.Max(0, fighter.Defense) * _values.BlockPoint;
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
