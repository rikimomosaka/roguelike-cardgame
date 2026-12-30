using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Diagnostics.CodeAnalysis;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Summons;

/// <summary>サモンカードの ID から、カードの定義と呼び出すユニットを作る。</summary>
public static class SummonCards
{
    /// <summary>
    /// サモンカードの定義。名前は呼ぶ相手の名前、効果は「召喚 + 追加効果」。
    /// 強化はできず（強化後の定義を持たない）、削除・変化もされない（CardKeywords.IsPermanent）。
    /// </summary>
    public static bool TryCreateDefinition(
        DataCatalog catalog, string id, [MaybeNullWhen(false)] out CardDefinition definition)
    {
        definition = null;
        if (!SummonCardId.TryParse(id, out var spec)) return false;
        if (!catalog.TryGetUnit(spec.SourceId, out var unit)) return false;

        int hp = Math.Clamp(spec.CurrentHp ?? unit.Hp, 1, Math.Max(1, unit.Hp));
        var effects = new List<CardEffect>
        {
            // 召喚の効果: Amount = 今の HP、CardCount = 最大 HP、Name = 表示する名前（カードの文に使う）。
            new("summon", EffectScope.Self, null, hp, Name: unit.Name, UnitId: spec.SourceId, CardCount: unit.Hp),
        };
        foreach (var bonusId in spec.BonusIds)
        {
            // 設定から消えた追加効果は、無かった物として読む（古いカードを壊さない）。
            if (catalog.Summons.TryGetBonus(bonusId, out var bonus))
                effects.AddRange(bonus.Effects);
        }

        definition = new CardDefinition(
            Id: id,
            Name: unit.Name,
            DisplayName: null,
            Rarity: spec.Rarity,
            CardType: CardType.Unit,
            Cost: Math.Max(0, spec.Cost),
            UpgradedCost: null,
            Effects: effects,
            UpgradedEffects: null,
            // 削除・変化されないのはサモンカードの決まり（CardKeywords.IsPermanent が ID で見る）。キーワード「固着」は面に出さない。
            Keywords: null,
            PoolClass: CardPoolClass.Universal,
            PoolKinds: Array.Empty<CardPoolKind>());
        return true;
    }

    /// <summary>
    /// 敵を、同じ能力値・同じデッキの召喚ユニットとして読む。
    /// 初期エナジーだけは写さない（2026-12-24〜）: 敵の値は「最初のターン開始の回復の前」の残り（どの敵も 0）で、
    /// 呼んだユニットには、呼ばれたターンの回復が無い。回復した後の値（規定値。それより多ければそのまま）を持たせて、
    /// 呼ばれたターンから行動できるようにする。
    /// </summary>
    private static CharacterSkillDefinition[] AllySkills(EnemyDefinition enemy)
    {
        var skills = new List<CharacterSkillDefinition>();
        Add("tactical", enemy.AllyTacticalSkill ?? enemy.TacticalSkill);
        Add("ultimate", enemy.AllyUltimateSkill ?? enemy.UltimateSkill);
        return skills.ToArray();

        void Add(string id, EnemySkillDefinition? skill)
        {
            if (skill != null)
                skills.Add(new(id, skill.Name, new ResourceCost(0, skill.GaugeCost ?? 0), true, skill.Effects)
                    { UseLimit = skill.Limit, UseCondition = skill.UseCondition });
        }
    }

    public static UnitDefinition UnitFromEnemy(EnemyDefinition enemy) =>
        new(enemy.Id, enemy.Name, enemy.ImageId, enemy.Hp, enemy.InitialMoveId, enemy.Moves,
            LifetimeTurns: null,
            HeightTier: enemy.HeightTier,
            Deck: enemy.AllyDeck ?? enemy.Deck,
            Skills: AllySkills(enemy),
            InitialEnergy: Math.Max(enemy.InitialEnergy, enemy.EnergyPerTurn),
            EnergyPerTurn: enemy.EnergyPerTurn,
            DrawPerTurn: enemy.DrawPerTurn,
            HandLimit: enemy.HandLimit,
            AiProfileId: enemy.AiProfileId,
            Attack: enemy.Attack,
            Defense: enemy.Defense,
            OpeningActions: enemy.OpeningActions)
        {
            IsEnemySource = true,
        };

    /// <summary>満タンに戻したカード（持ち帰った時など）。</summary>
    public static string AtFullHp(string cardId) => SummonCardId.WithCurrentHp(cardId, null);

    /// <summary>
    /// ランから持ち帰るサモンカード（デッキにある物を全部。同じ物も 1 枚ずつ。HP は満タンに戻す）。
    /// <paramref name="memberId"/> を渡すとその人のデッキだけ、null なら全員の分。
    /// </summary>
    public static ImmutableArray<string> BroughtBack(RunState state, string? memberId)
    {
        ArgumentNullException.ThrowIfNull(state);
        // 直下（ホストの写し）の方が新しいことがあるので、先にホストへ写してから読む。
        var decks = RunPartyAccess.CaptureRootIntoHost(state).PartyMembers
                .Where(member => memberId is null || member.MemberId == memberId)
                .OrderBy(member => member.SlotIndex)
                .Select(member => member.Deck);
        return decks
            .SelectMany(deck => deck.IsDefault ? ImmutableArray<CardInstance>.Empty : deck)
            .Where(card => SummonCardId.IsSummonCardId(card.Id))
            .Select(card => AtFullHp(card.Id))
            .ToImmutableArray();
    }

    /// <summary>カードの今の HP と最大 HP。サモンカードでなければ false。</summary>
    public static bool TryGetHp(DataCatalog catalog, string cardId, out int currentHp, out int maxHp)
    {
        currentHp = 0;
        maxHp = 0;
        if (!SummonCardId.TryParse(cardId, out var spec)) return false;
        if (!catalog.TryGetUnit(spec.SourceId, out var unit)) return false;
        maxHp = unit.Hp;
        currentHp = Math.Clamp(spec.CurrentHp ?? maxHp, 1, Math.Max(1, maxHp));
        return true;
    }

    /// <summary>HP を amount だけ回復したカード（最大 HP まで。満タンになったら「満タン」の ID に戻す）。</summary>
    public static string Heal(DataCatalog catalog, string cardId, int amount)
    {
        if (amount <= 0 || !TryGetHp(catalog, cardId, out int current, out int max)) return cardId;
        return WithHp(cardId, current + amount, max);
    }

    /// <summary>デッキのサモンカードを全部、最大 HP の percent % だけ回復する（切り上げ）。</summary>
    public static ImmutableArray<CardInstance> HealDeckByPercent(
        ImmutableArray<CardInstance> deck, DataCatalog catalog, int percent)
    {
        if (deck.IsDefaultOrEmpty || percent <= 0) return deck;
        var builder = deck.ToBuilder();
        for (int i = 0; i < builder.Count; i++)
        {
            var card = builder[i];
            if (!TryGetHp(catalog, card.Id, out int current, out int max) || current >= max) continue;
            int amount = (int)Math.Ceiling(max * (percent / 100.0));
            builder[i] = card with { Id = WithHp(card.Id, current + amount, max) };
        }
        return builder.ToImmutable();
    }

    /// <summary>HP を書き換えたカード（最大 HP 以上は満タン）。</summary>
    public static string WithHp(string cardId, int hp, int maxHp) =>
        SummonCardId.WithCurrentHp(cardId, hp >= maxHp ? null : Math.Max(1, hp));
}

/// <summary>倒した敵から、サモンカードが落ちるかを決める。</summary>
public static class SummonDropRoller
{
    /// <summary>
    /// 倒した敵 1 体ごとに抽選し、当たった中からランダムに 1 枚だけ返す（当たりが無ければ null）。
    /// 抽選の順: ①その敵が落とすか → ②レアリティ → ③コスト → ④追加効果の数 → ⑤追加効果の中身（②〜⑤は <see cref="Create"/>）。
    /// 追加効果の候補は拾う人のクラスで変わる。
    /// </summary>
    public static string? Roll(
        DataCatalog catalog, IEnumerable<string> defeatedEnemyIds, CardPoolClass pickerClass, IRng rng)
    {
        var config = catalog.Summons;
        var hits = new List<EnemyDefinition>();
        foreach (var enemyId in defeatedEnemyIds)
        {
            if (!catalog.TryGetEnemy(enemyId, out var enemy)) continue;
            double percent = config.DropPercentOverride
                ?? enemy.SummonDropPercent
                ?? (config.DropPercentByTier.TryGetValue(enemy.Pool.Tier, out var byTier) ? byTier : 0);
            if (percent > 0 && rng.NextDouble() * 100.0 < percent)
                hits.Add(enemy);
        }
        if (hits.Count == 0) return null;

        var source = hits[rng.NextInt(0, hits.Count)];
        return Create(catalog, source, pickerClass, rng);
    }

    /// <summary>指定した敵のサモンカードを 1 枚作る（レアリティ・コスト・追加効果を抽選する）。</summary>
    public static string Create(DataCatalog catalog, EnemyDefinition source, CardPoolClass pickerClass, IRng rng)
    {
        var config = catalog.Summons;
        // ② レアリティ: その敵の強さの段階で落とせる物（強敵はレア以上・ボスはエピック以上）だけの重みで引く。
        var minRarity = config.MinRarityByTier.TryGetValue(source.Pool.Tier, out var floor) ? floor : CardRarity.Common;
        var rarity = PickWeighted(
            config.RarityWeights.Where(pair => pair.Key >= minRarity)
                .OrderBy(pair => pair.Key).Select(pair => (pair.Key, pair.Value)).ToList(),
            rng, minRarity);


        // ③ コスト
        // 小数部を切り上げる確率にする。整数設定の強敵・ボスは乱数を余分に進めない。
        double mean = config.BaseCostByTier.TryGetValue(source.Pool.Tier, out var baseCost) ? baseCost : 1;
        int cost = (int)Math.Floor(mean);
        if (mean > cost && rng.NextDouble() < mean - cost) cost++;
        double reduction = config.CostReductionPercentByRarity.TryGetValue(rarity, out double percent) ? percent : 0;
        if (reduction > 0 && rng.NextDouble() * 100.0 < reduction) cost--;
        cost = Math.Max(config.MinCost, cost);

        // ④ 追加効果の数 → ⑤ 中身
        var (min, max) = config.BonusCountByRarity.TryGetValue(rarity, out var range) ? range : (0, 0);
        int count = max > min ? rng.NextInt(min, max + 1) : min;
        var pool = config.Bonuses
            .Where(bonus => bonus.MinRarity <= rarity
                && (bonus.Classes.IsDefaultOrEmpty || bonus.Classes.Contains(pickerClass)))
            .ToList();
        var picked = new List<SummonBonusDefinition>();
        while (picked.Count < count && pool.Count > 0)
        {
            var bonus = PickWeighted(pool.Select(b => (b, b.Weight)).ToList(), rng, pool[0]);
            pool.Remove(bonus);
            picked.Add(bonus);
        }
        // カードの文が毎回同じ並びになるよう、設定の並びにそろえる。
        var bonusIds = config.Bonuses
            .Where(picked.Contains)
            .Select(bonus => bonus.Id)
            .ToImmutableArray();

        return SummonCardId.Encode(new SummonCardSpec(source.Id, rarity, cost, null, bonusIds));
    }

    private static T PickWeighted<T>(IReadOnlyList<(T Item, int Weight)> entries, IRng rng, T fallback)
    {
        int total = entries.Sum(entry => Math.Max(0, entry.Weight));
        if (total <= 0) return fallback;
        int roll = rng.NextInt(0, total);
        foreach (var (item, weight) in entries)
        {
            if (weight <= 0) continue;
            if (roll < weight) return item;
            roll -= weight;
        }
        return fallback;
    }
}
