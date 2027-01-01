using System.Collections.Immutable;
using System.Text.RegularExpressions;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;

namespace RoguelikeCardGame.Core.Run.Cpu;

/// <summary>ある手を選んだ後の、ランの見込みの状態。</summary>
/// <param name="ExtraStrength">中身の決まらない物（ランダムなレリック・カード報酬など）の強さ。1 = 初期デッキの働き。</param>
/// <param name="ExtraItemPoints">中身の決まらない持ち物の点。</param>
/// <param name="UnknownAs">イベントで、この層の「？」の中身が全部これに変わった。</param>
public sealed record RunProjection(
    ImmutableArray<RunDeckCard> Deck,
    double Hp,
    int MaxHp,
    int Gold,
    ImmutableArray<string> RelicIds,
    ImmutableArray<string> ItemIds,
    int AttackBonus = 0,
    int DefenseBonus = 0,
    int EnergyBonus = 0,
    int DrawBonus = 0,
    double ExtraStrength = 0,
    double ExtraItemPoints = 0,
    TileKind? UnknownAs = null)
{
    public RunProjection AddCard(string cardId, bool upgraded = false) =>
        this with { Deck = Deck.Add(new RunDeckCard($"new{Deck.Length}", cardId, upgraded)) };

    public RunProjection RemoveCard(string key) => this with { Deck = Deck.RemoveAll(c => c.Key == key) };

    public RunProjection UpgradeCard(string key) =>
        this with { Deck = [.. Deck.Select(c => c.Key == key ? c with { Upgraded = true } : c)] };

    /// <summary>HP を増減する。最大 HP は超えない。0 以下は倒れた状態。</summary>
    public RunProjection ChangeHp(double amount) => this with { Hp = Math.Clamp(Hp + amount, 0, MaxHp) };

    /// <summary>レリックを得る。取得時の効果（最大 HP・金）もここで入れる。</summary>
    public RunProjection GainRelic(string id, DataCatalog catalog)
    {
        var next = this with { RelicIds = RelicIds.Add(id) };
        if (!catalog.TryGetRelic(id, out var relic) || !relic.Implemented) return next;
        foreach (var effect in relic.Effects.Where(e => e.Trigger == "OnPickup"))
            next = effect.Action switch
            {
                "gainMaxHp" => next with { MaxHp = next.MaxHp + effect.Amount, Hp = next.Hp + effect.Amount },
                "gainGold" => next with { Gold = next.Gold + effect.Amount },
                "healHp" => next.ChangeHp(effect.Amount),
                "expandBackpackRight" or "expandBackpackUp" => next with { ExtraStrength = next.ExtraStrength + 0.01 },
                _ => next,
            };
        return next;
    }
}

/// <summary>結果が分かれる手の、1 つの結果。</summary>
public readonly record struct RunOutcome(double Weight, RunProjection State);

/// <summary>
/// イベントの選択肢を、結果ごとの状態に直す。使うのは画面に出ている情報の範囲:
/// 分岐の確率は出ないことがあるので、重みを読まずに等確率とみなす。次の場面（多段イベント）の中身は読まない。
/// </summary>
/// <param name="strength">状態の強さ。</param>
/// <param name="fight">1 戦の見込み（勝つ見込みと、勝った後の HP）。2 つ目の引数は、要求どおりの強さの時に失う割合。</param>
internal sealed class RunEventModel(
    DataCatalog catalog, Func<RunProjection, double> strength, Func<RunProjection, double, (double Win, double Hp)> fight)
{
    // 中身の決まらない物の強さ（1 = 初期デッキの働き）。仮の値。
    private static double RandomRelic(CardRarity? rarity) => rarity switch
    {
        CardRarity.Epic => 0.06, CardRarity.Rare => 0.045, _ => 0.03,
    };

    private static double CardReward(CardRarity? rarity) => rarity switch
    {
        CardRarity.Epic => 0.055, CardRarity.Rare => 0.04, _ => 0.03,
    };

    private const double RandomPotion = 12;

    /// <summary>
    /// 提示された選択肢の文から、イベントの定義の選択肢を探す。代金は商品ごとに振れるので、数字は見ない。
    /// 見つからなければ null。
    /// </summary>
    public EventChoice? Find(LegalMove move, IReadOnlyList<LegalMove> options)
    {
        var labels = options.Where(o => o.Kind == move.Kind).Select(o => Shape(o.Label)).ToHashSet();
        foreach (var definition in catalog.Events.Values.OrderBy(e => e.Id, StringComparer.Ordinal))
        {
            var scenes = EventEffectWalker.Effects(definition)
                .Select(e => e.Effect).OfType<EventEffect.Continue>().Select(e => e.Choices)
                .Prepend(definition.Choices);
            foreach (var choices in scenes)
            {
                if (!labels.IsSubsetOf(choices.Select(c => Shape(c.Label)))) continue;
                return choices.FirstOrDefault(c => c.Label == move.Label)
                    ?? choices.First(c => Shape(c.Label) == Shape(move.Label));
            }
        }
        return null;
    }

    private static string Shape(string label) => Regex.Replace(label, "[0-9]+", "#");

    /// <summary>効果を順に当てた後の、結果の一覧。price は提示された代金（定義の金額の代わりに使う）。</summary>
    public IReadOnlyList<RunOutcome> Apply(
        ImmutableArray<EventEffect> effects, RunProjection state, int? price)
    {
        var results = new List<RunOutcome> { new(1, state) };
        if (effects.IsDefaultOrEmpty) return results;
        foreach (var effect in effects)
        {
            var next = new List<RunOutcome>();
            foreach (var (weight, current) in results)
            {
                // 倒れた後の効果は起きない。
                if (current.Hp <= 0) next.Add(new(weight, current));
                else if (effect is EventEffect.Chance chance)
                {
                    foreach (var outcome in chance.Outcomes)
                    foreach (var (part, after) in Apply(outcome.Effects, current, null))
                        next.Add(new(weight * part / chance.Outcomes.Length, after));
                }
                else if (effect is EventEffect.StartBattle battle)
                {
                    var tier = catalog.TryGetEncounter(battle.EncounterId, out var encounter)
                        ? encounter.Pool : new EncounterPool(1, EncounterGroup.Late);
                    var (kind, row) = tier.Tier switch
                    {
                        EncounterGroup.Boss => (TileKind.Boss, 16),
                        EncounterGroup.Elite => (TileKind.Elite, 8),
                        EncounterGroup.Early => (TileKind.Enemy, 1),
                        _ => (TileKind.Enemy, 8),
                    };
                    var (win, left) = fight(current, RunPathModel.TypicalLoss(tier.Act, kind, row));
                    next.Add(new(weight * win, current with
                    {
                        Hp = left, Gold = current.Gold + 200, ExtraStrength = current.ExtraStrength + CardReward(null),
                    }));
                    next.Add(new(weight * (1 - win), current with { Hp = 0 }));
                }
                else
                {
                    bool pays = effect is EventEffect.PayGold && price is not null;
                    next.Add(new(weight, pays
                        ? current with { Gold = Math.Max(0, current.Gold - price!.Value) }
                        : One(effect, current)));
                }
            }
            results = next;
        }
        return results;
    }

    private RunProjection One(EventEffect effect, RunProjection s) => effect switch
    {
        EventEffect.GainGold e => s with { Gold = s.Gold + e.Amount },
        EventEffect.PayGold e => s with { Gold = Math.Max(0, s.Gold - e.Amount) },
        EventEffect.PayGoldPercent e => s with { Gold = s.Gold - s.Gold * e.Percent / 100 },
        EventEffect.Heal e => s.ChangeHp(e.Amount),
        EventEffect.HealPercent e => s.ChangeHp(Math.Ceiling(s.MaxHp * e.Percent / 100.0)),
        EventEffect.FullHeal => s with { Hp = s.MaxHp },
        EventEffect.TakeDamage e => s.ChangeHp(-e.Amount),
        EventEffect.TakeDamagePercent e => s.ChangeHp(-Math.Ceiling(s.MaxHp * e.Percent / 100.0)),
        EventEffect.GainMaxHp e => s with { MaxHp = s.MaxHp + e.Amount, Hp = s.Hp + e.Amount },
        EventEffect.LoseMaxHp e => s with
        {
            MaxHp = Math.Max(1, s.MaxHp - e.Amount), Hp = Math.Min(s.Hp, Math.Max(1, s.MaxHp - e.Amount)),
        },
        EventEffect.ModifyStat e => e.Stat switch
        {
            RunStat.Attack => s with { AttackBonus = s.AttackBonus + e.Amount },
            RunStat.Defense => s with { DefenseBonus = s.DefenseBonus + e.Amount },
            RunStat.Energy => s with { EnergyBonus = s.EnergyBonus + e.Amount },
            _ => s with { DrawBonus = s.DrawBonus + e.Amount },
        },
        EventEffect.GainRelicRandom e => Stronger(s, RandomRelic(e.Rarity)),
        EventEffect.GainRelic { RelicId: { Length: > 0 } id } => s.GainRelic(id, catalog),
        EventEffect.GainRelic e => Stronger(s, RandomRelic(e.Rarity) * (e.Mode == EventPickMode.Choose ? 1.3 : 1)),
        EventEffect.LoseRelic => Stronger(s, -RandomRelic(null)),
        EventEffect.GrantCardReward e => Stronger(s, CardReward(e.Rarity)),
        EventEffect.GainCard e => Enumerable.Range(0, e.Count).Aggregate(s, (now, _) => now.AddCard(e.CardId, e.Upgraded)),
        EventEffect.GainLegendaryConsumable => s with { ExtraItemPoints = s.ExtraItemPoints + 20 },
        EventEffect.ModifyDeck e => ModifyDeck(e, s),
        EventEffect.GainPotion { PotionId: { Length: > 0 } id } e =>
            s with { ItemIds = s.ItemIds.AddRange(Enumerable.Repeat(id, e.Count)) },
        EventEffect.GainPotion e => s with { ExtraItemPoints = s.ExtraItemPoints + RandomPotion * e.Count },
        EventEffect.LosePotion { Mode: EventPickMode.All } => s with { ItemIds = [], ExtraItemPoints = 0 },
        EventEffect.LosePotion => s with { ItemIds = s.ItemIds.IsEmpty ? s.ItemIds : s.ItemIds.RemoveAt(0) },
        EventEffect.UpgradePotion e => s with
        {
            ExtraItemPoints = s.ExtraItemPoints
                + RandomPotion * Math.Min(s.ItemIds.Length, e.Mode == EventPickMode.All ? int.MaxValue : e.Count),
        },
        EventEffect.ExpandBackpack => Stronger(s, 0.01),
        EventEffect.NextBattle e => s with { ExtraItemPoints = s.ExtraItemPoints + NextBattle(e.Effect) },
        EventEffect.RevealMap => Stronger(s, 0.005),
        EventEffect.SetUnknownRooms e => s with { UnknownAs = e.Kind },
        // 次の場面と知らない効果は、得とも損とも数えない。
        _ => s,
    };

    private static RunProjection Stronger(RunProjection s, double amount) =>
        s with { ExtraStrength = s.ExtraStrength + amount };

    // 次の戦闘だけの効果は、使い切りの持ち物と同じに数える（3 ターン分の目安）。
    private static double NextBattle(PendingBattleEffect e) => e.Battles * (
        3.0 * (e.Attack + e.Defense + 7 * e.Energy + 3 * e.Draw)
        + 5.0 * (e.SelfStatuses?.Values.Sum() ?? 0) + 2.0 * (e.EnemyStatuses?.Values.Sum() ?? 0)
        + 0.3 * (100 - e.EnemyHpPercent));

    private RunProjection ModifyDeck(EventEffect.ModifyDeck e, RunProjection s)
    {
        var targets = s.Deck
            .Where(c => EventCardFilters.IsEligible(new CardInstance(c.CardId, c.Upgraded), e.Operation, e.Filter, catalog, e.Engrave))
            .ToList();
        if (targets.Count == 0) return s;
        if (e.Mode == EventPickMode.All)
            return targets.Aggregate(s, (now, card) => Change(now, card, e.Operation));
        if (e.Mode == EventPickMode.Random)
        {
            // ランダムな 1 枚は、対象の平均。
            double before = strength(s);
            double average = targets.DistinctBy(c => (c.CardId, c.Upgraded))
                .Average(c => strength(Change(s, c, e.Operation)) - before);
            return Stronger(s, average * Math.Min(e.Count, targets.Count));
        }
        for (int i = 0; i < e.Count && targets.Count > 0; i++)
        {
            var now = s;
            var best = targets.DistinctBy(c => (c.CardId, c.Upgraded))
                .MaxBy(c => strength(Change(now, c, e.Operation)))!;
            s = Change(now, best, e.Operation);
            targets.Remove(best);
        }
        return s;
    }

    /// <summary>デッキの 1 枚への操作。</summary>
    public RunProjection Change(RunProjection s, RunDeckCard card, EventDeckOperation operation) => operation switch
    {
        EventDeckOperation.Remove => s.RemoveCard(card.Key),
        EventDeckOperation.Upgrade => s.UpgradeCard(card.Key),
        EventDeckOperation.Duplicate => s.AddCard(card.CardId, card.Upgraded),
        // 変化先は分からないので、平均的な 1 枚とみなす。
        EventDeckOperation.Transform => Stronger(s.RemoveCard(card.Key), 0.02),
        // よく効いている札ほど、刻印も生きる。
        EventDeckOperation.Engrave => Stronger(s, 0.01 + 0.1 * Math.Max(0, strength(s) - strength(s.RemoveCard(card.Key)))),
        _ => s,
    };
}
