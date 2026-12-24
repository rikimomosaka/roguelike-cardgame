using System.Collections.Immutable;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Potions;

namespace RoguelikeCardGame.Core.Battle.Engine;

// 同じ個体を変換した後に飲んでも、持ち込みの消失は最初の一度だけ。
internal readonly record struct CpuItemHistory(int Uses, int Transfers, int Materials, int Mixes,
    ImmutableSortedSet<int>? Lost)
{
    public int Spent => Uses + Transfers + Materials;
    public int Carry => Lost?.Count ?? 0;

    public CpuItemHistory After(CpuBackpackInput? input, BattleParticipantState? after)
    {
        if (input == null || after == null) return this;
        var lost = Lost ?? ImmutableSortedSet<int>.Empty;
        void Track(PackItem item)
        {
            if (!item.Brewed && !after.Backpack.Items.Any(i => i.Id == item.Id && !i.Brewed))
                lost = lost.Add(item.Id);
        }
        Track(input.First);
        if (input.Second is { } second)
        {
            Track(second);
            return this with { Mixes = Mixes + 1, Materials = Materials + lost.Count - Carry, Lost = lost };
        }
        return input.First.Card == null
            ? this with { Uses = Uses + 1, Lost = lost }
            : this with { Transfers = Transfers + 1, Lost = lost };
    }
}

/// <summary>計画ごとの在庫見積もり。ここでは戦闘を進めず、抽選もしない。</summary>
internal sealed class CpuAlchemy
{
    private readonly DataCatalog _catalog;
    private readonly Dictionary<(string Stock, double Copy), double> _cache = new();
    private readonly Dictionary<string, double> _worth = new(StringComparer.Ordinal);
    private readonly int _hits, _blocks;
    private readonly CombatActor _actor;
    private readonly HashSet<string> _knownHand;

    public CpuAlchemy(BattleState state, BattleParticipantState owner, DataCatalog catalog)
    {
        _catalog = catalog;
        _knownHand = owner.Hand.Select(c => c.InstanceId).ToHashSet(StringComparer.Ordinal);
        _actor = state.Allies.First(a => a.InstanceId == owner.ActorInstanceId);
        _hits = _actor.AttackSingle.AddCount + _actor.AttackAll.AddCount + _actor.AttackRandom.AddCount;
        _blocks = _actor.Block.AddCount;
        foreach (var card in owner.Hand)
        {
            if (!catalog.TryGetCard(card.CardDefinitionId, out var def)) continue;
            var effects = card.IsUpgraded ? def.UpgradedEffects ?? def.Effects : def.Effects;
            _hits += effects.Count(e => e.Action == "attack");
            _blocks += effects.Count(e => e.Action == "block");
        }
    }

    internal readonly record struct Pair(PackItem First, PackItem Second, Alchemy.Recipe Recipe);

    internal static IEnumerable<Pair> Pairs(BattleParticipantState owner, DataCatalog catalog)
    {
        // 強化は DefinitionId の一部。通常変換は逆順で空く位置が異なる。複製・抽選は一方向だけ。
        var groups = owner.Backpack.Items.Where(i => i.Card == null && i.Position != null)
            .GroupBy(i => (i.DefinitionId, i.Brewed)).Select(g => g.Take(2).ToArray()).ToArray();
        foreach (var left in groups)
        {
            if (!Alchemy.Medicines.ContainsKey(left[0].DefinitionId)) continue;
            foreach (var right in groups)
            {
                bool same = ReferenceEquals(left, right);
                if (same && right.Length < 2) continue;
                var a = left[0];
                var b = right[same ? 1 : 0];
                var recipe = Alchemy.Preview(a, b, catalog);
                if (recipe == null || (recipe.Draw && owner.AlchemyPool.IsDefaultOrEmpty)) continue;
                if ((recipe.Copy || recipe.Draw) && Alchemy.Medicines.ContainsKey(b.DefinitionId) && a.Id > b.Id)
                    continue;
                yield return new(a, b, recipe);
                if (same && !recipe.Copy && !recipe.Draw) yield return new(b, a, recipe);
            }
        }
    }

    // まず異なる結果を1つずつ。残り枠に空き位置違いを入れる。
    public Pair[] Ranked(BattleParticipantState owner)
    {
        var pairs = Pairs(owner, _catalog).ToArray();
        var types = pairs.GroupBy(p => (p.Recipe, p.First.Brewed, p.Second.Brewed,
            A: string.CompareOrdinal(p.First.DefinitionId, p.Second.DefinitionId) < 0
                ? (p.First.DefinitionId, p.Second.DefinitionId) : (p.Second.DefinitionId, p.First.DefinitionId)))
            .OrderByDescending(g => g.First().Second.Brewed || g.Key.Recipe.Copy)
            .ThenByDescending(g => g.Key.Recipe.ResultId is { } id ? Worth(id) : 0)
            .ToArray();
        return types.Select(g => g.First()).Concat(types.SelectMany(g => g.Skip(1))).ToArray();
    }

    private double Worth(string id)
    {
        if (_worth.TryGetValue(id, out double value)) return value;
        if (!_catalog.TryGetPotion(id, out var potion)) return 0;
        value = id switch
        {
            Alchemy.Spark => 1 + _hits,
            Alchemy.Frost => 1 + _blocks * 2,
            Alchemy.Star => 3,
            Alchemy.Smoke => 0.6,
            Alchemy.Eclipse => 2,
            _ => CpuCardWorth.EffectsWorth(potion.Effects, _actor, _catalog) * 0.35,
        };
        return _worth[id] = Math.Clamp(value, 0, 8);
    }

    // 1種類に1文字を割り当てた個数ベクトル。確定レシピだけを幅8・深さ3で辿る。
    private static readonly string[] Kinds = Alchemy.Medicines.Keys.Order(StringComparer.Ordinal).ToArray();

    private double Best(string counts, double copyWorth)
    {
        var key = (counts, copyWorth);
        if (_cache.TryGetValue(key, out double best)) return best;
        double Direct(string inventory)
        {
            double max = 0;
            for (int i = 0; i < Kinds.Length; i++)
            {
                if (inventory[i] == 0) continue;
                max = Math.Max(max, Worth(Kinds[i]));
                if (Kinds[i] == Alchemy.Dawn) max = Math.Max(max, copyWorth);
            }
            return max;
        }
        best = Direct(counts);
        var beam = new[] { counts };
        for (int depth = 0; depth < 3 && beam.Length > 0 && best < 8; depth++)
        {
            var next = new Dictionary<string, double>();
            foreach (var inventory in beam)
            for (int i = 0; i < Kinds.Length; i++)
            {
                if (inventory[i] == 0) continue;
                for (int j = i; j < Kinds.Length; j++)
                {
                    if (inventory[j] < (i == j ? 2 : 1)) continue;
                    var recipe = Alchemy.Resolve(Kinds[i], Kinds[j]);
                    if (recipe.Draw || recipe.Copy) continue;
                    var result = inventory.ToCharArray();
                    result[i]--;
                    result[j]--;
                    result[Array.IndexOf(Kinds, recipe.ResultId)]++;
                    var stock = new string(result);
                    next[stock] = Direct(stock);
                    best = Math.Max(best, next[stock]);
                }
            }
            beam = next.OrderByDescending(pair => pair.Value).Take(8).Select(pair => pair.Key).ToArray();
        }
        return _cache[key] = best;
    }

    // 既存品を動かさずに入る縦瓶の数。1用途・3合成で使える素材は最大4本。
    private static int Slots(BackpackState bag)
    {
        var occupied = new bool[bag.Width, bag.Height];
        foreach (var item in bag.Items)
            foreach (var (x, y) in item.CellsAt(item.Position!.Value)) occupied[x, y] = true;
        int slots = 0;
        for (int x = 0; x < bag.Width; x++)
        for (int y = 0; y + 1 < bag.Height; y++)
        {
            if (occupied[x, y] || occupied[x, y + 1]) continue;
            if (++slots == 4) return slots;
            y++;
        }
        return slots;
    }

    private double WithReagents(char[] counts, double copy, int bottles)
    {
        // 火花の本数ごとに二項分布の重みを付ける。抽選結果を実際の在庫には入れない。
        int spark = Array.IndexOf(Kinds, Alchemy.Spark);
        int frost = Array.IndexOf(Kinds, Alchemy.Frost);
        int combinations = 1;
        double expected = 0;
        for (int fire = 0; fire <= bottles; fire++)
        {
            var option = (char[])counts.Clone();
            option[spark] += (char)fire;
            option[frost] += (char)(bottles - fire);
            expected += combinations * Best(new string(option), copy);
            combinations = combinations * (bottles - fire) / (fire + 1);
        }
        return expected / (1 << bottles);
    }

    public double Future(BattleState preview, BattleParticipantState owner)
    {
        if (preview.Outcome != State.BattleOutcome.Pending || owner.Backpack.HasOutside) return 0;
        var counts = new char[Kinds.Length];
        double direct = 0, copy = 0;
        foreach (var item in owner.Backpack.Items)
        {
            if (item.Card != null || !item.IsPotion || item.Shape != PackShape.Bottle) continue;
            int index = Array.IndexOf(Kinds, item.DefinitionId);
            if (index >= 0 && item.Brewed) counts[index]++;
            else if (item.Brewed) direct = Math.Max(direct, Worth(item.DefinitionId));
            else copy = Math.Max(copy, Worth(item.DefinitionId));
        }
        double best = Math.Max(direct, Best(new string(counts), copy));
        int slots = best < 8 && owner.ComboGauge > 0 ? Slots(owner.Backpack) : 0;
        if (slots > 0 && _catalog.TryGetCharacter(owner.CharacterId, out var character))
        {
            foreach (var skill in character.EffectiveSkills)
            {
                if (skill.Cost.ComboGauge > owner.ComboGauge
                    || !skill.Effects.Any(e => e.Action is "brewReagent" or "fillReagents")) continue;
                int count = skill.Effects.Any(e => e.Action == "fillReagents") ? slots : 1;
                best = Math.Max(best, WithReagents(counts, copy, count) - skill.Cost.ComboGauge);
            }
        }
        double remaining = preview.Enemies.Sum(a => Math.Max(0, a.CurrentHp));
        double continuation = Math.Min(1, remaining / Math.Max(1, _hits * _actor.AttackPower));
        bool energyUseful = owner.Hand.Any(c => _knownHand.Contains(c.InstanceId)
            && _catalog.TryGetCard(c.CardDefinitionId, out var def)
            && CpuCardWorth.CostOf(c, def, _actor) == owner.Energy + 1);
        return continuation * Math.Min(8, best + (best > 0 && energyUseful ? 1 : 0));
    }
}
