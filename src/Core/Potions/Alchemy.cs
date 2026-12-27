using System.Collections.Immutable;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Potions;

// 専用薬は戦闘内でだけ生成する。通常の報酬・商人・図鑑の抽選母集団には加えない。
public sealed record MixRule(string Id, string First, string Second, string Kind, string? Result, int Priority);
public static class Alchemy
{
    public const string Character = "tactician_arle";
    public const string Spark = "arle_spark", Frost = "arle_frost", Blaze = "arle_blaze",
        Ice = "arle_ice", Star = "arle_star", Flame = "arle_flame", Crystal = "arle_crystal",
        Dawn = "arle_dawn", Smoke = "arle_smoke", Eclipse = "arle_eclipse";

    private static CardEffect Buff(string name, int amount = 1) =>
        new("buff", EffectScope.Single, EffectSide.Ally, amount, name, BattleOnly: true);
    private static CardEffect Debuff(string name) =>
        new("debuff", EffectScope.Single, EffectSide.Enemy, 1, name, BattleOnly: true);
    private static PotionDefinition Bottle(string id, string name, params CardEffect[] effects) =>
        new(id, name, CardRarity.Token, effects, Shape: PackShape.Bottle);

    private static readonly CardEffect[] Blessings =
        [Buff("strength"), Buff("dexterity"), Buff("barrier"), Buff("vigor")];

    // 敵に作用する通常のデバフだけ。反動や味方の手札・コンボ・ゲージ専用の状態を抽選しない。
    internal const int SmokeChancePercent = 30;
    internal static readonly string[] EnemyDebuffs =
        ["weak", "vulnerable", "poison", "virulentPoison", "burn", "scorch", "disruption", "sleep"];

    public static readonly IReadOnlyDictionary<string, PotionDefinition> Medicines = new[]
    {
        Bottle(Spark, "火花の試薬", Buff("strength"), Debuff("sparkRecoil") with { Side = EffectSide.Ally }),
        Bottle(Frost, "霜花の試薬", Buff("dexterity"), Debuff("frostRecoil") with { Side = EffectSide.Ally }),
        Bottle(Blaze, "紅蓮の霊薬", Buff("strength")),
        Bottle(Ice, "氷壁の霊薬", Buff("dexterity")),
        Bottle(Star, "宵星の霊薬", Blessings),
        Bottle(Flame, "烈火の神薬", Buff("strength", 2)),
        Bottle(Crystal, "水晶の神薬", Buff("dexterity", 2)),
        Bottle(Dawn, "暁光の神薬", Blessings),
        Bottle(Smoke, "黒煙の劇薬", EnemyDebuffs.Select(Debuff).ToArray()),
        Bottle(Eclipse, "黒蝕の劇薬", EnemyDebuffs.Select(Debuff).ToArray()),
    }.Select(d => d with
    {
        ReagentWeight = d.Id is Spark or Frost ? 1 : 0,
        RandomChance = d.Id switch { Smoke => SmokeChancePercent, Eclipse or Star => 100, _ => null }
    }).ToImmutableDictionary(d => d.Id);

    public static string? RandomEffectText(string id) => id switch
    {
        Star => "味方単体に[S:strength]1・[S:dexterity]1・[S:barrier]1・[S:vigor]1のいずれか1つを等確率で付与する。",
        Smoke or Eclipse => "敵単体に" + (id == Smoke ? "30%の確率で" : "必ず")
            + "ランダムなデバフを1つ付与する。",
        _ => null,
    };

    internal static IReadOnlyList<CardEffect> RollEffects(PotionDefinition def, IRng rng)
    {
        if (def.RandomChance is not int chance) return def.Effects;
        if (chance < 100 && rng.NextInt(0, 100) >= chance) return [];
        return [def.Effects[rng.NextInt(0, def.Effects.Count)]];
    }

    public static bool CanBrew(BackpackState bag) =>
        !bag.HasOutside && bag.FindSpace(PackShape.Bottle) != null;

    internal static PotionDefinition? BrewTarget(DataCatalog catalog, string? id) =>
        !string.IsNullOrWhiteSpace(id) && !PotionDefinition.IsUpgradedId(id)
        && catalog.TryGetPotion(id, out var def) && def.IsPotion ? def : null;

    internal static BackpackState BrewItem(BackpackState bag, string? id, int count, DataCatalog catalog)
    {
        if (bag.HasOutside || BrewTarget(catalog, id) is not { } def) return bag;
        // 試薬と同じく外には出さない。入らなかった分の個体番号も消費しない。
        for (int i = 0; i < count && bag.FindSpace(def.Shape) is { } position; i++)
            bag = bag.Receive(def, Receipt.Stored, brewed: true).Move(bag.NextId, position);
        return bag;
    }

    internal static BackpackState Brew(BackpackState bag, bool fill, IRng rng, DataCatalog? catalog = null)
    {
        if (bag.HasOutside) return bag;
        var pool = catalog == null || ReferenceEquals(catalog.Medicines, Medicines) ? null
            : catalog.Medicines.Values.Where(d => d.ReagentWeight > 0)
                .OrderByDescending(d => d.Id == Spark).ThenBy(d => d.Id, StringComparer.Ordinal).ToArray();
        var total = pool?.Sum(d => d.ReagentWeight) ?? 2;
        while (bag.FindSpace(PackShape.Bottle) is { } position)
        {
            var roll = rng.NextInt(0, total);
            var def = pool == null ? Medicines[roll == 0 ? Spark : Frost]
                : pool.First(d => (roll -= d.ReagentWeight) < 0);
            bag = bag.Receive(def, Receipt.Stored, brewed: true).Move(bag.NextId, position);
            if (!fill) break;
        }
        return bag;
    }

    public static ImmutableArray<string> DrawPool(DataCatalog catalog, IEnumerable<string> discovered) =>
        discovered.Select(PotionDefinition.BaseIdOf).Distinct(StringComparer.Ordinal)
            .Where(id => catalog.Potions.TryGetValue(id, out var def) && !def.IsUpgraded
                && def.IsPotion && def.Name.Contains(catalog.DrawName) && def.Shape == PackShape.Bottle)
            .Order(StringComparer.Ordinal).ToImmutableArray();

    public sealed record Recipe(string? ResultId, bool Copy = false, bool Draw = false, bool CopyFirst = false);

    // 優先順位は図v5。既存薬を先頭にできるかどうかは呼び出し元で検査する。
    internal static Recipe Resolve(string a, string b)
    {
        if (a == Dawn && b == Dawn) return new(null, Draw: true);
        if (a == Dawn || b == Dawn) return new(a == Dawn ? b : a, Copy: true);
        static bool Strong(string id) => id is Smoke or Eclipse or Blaze or Ice or Star or Flame or Crystal;
        if (a is Smoke or Eclipse || b is Smoke or Eclipse)
            return new(Strong(a) && Strong(b) ? Eclipse : Smoke);
        if (a is Flame or Crystal || b is Flame or Crystal) return new(Dawn);
        if (!Medicines.ContainsKey(b)) return new(a is Spark or Frost ? Star : Smoke);
        return new((a, b) switch
        {
            (Spark, Spark) => Blaze,
            (Frost, Frost) => Ice,
            (Spark, Frost) or (Frost, Spark) => Star,
            (Blaze, Ice) or (Ice, Blaze) or (Star, Star) => Dawn,
            (Blaze or Star, Spark or Blaze) or (Spark or Blaze, Blaze or Star) => Flame,
            (Ice or Star, Frost or Ice) or (Frost or Ice, Ice or Star) => Crystal,
            _ => Smoke,
        });
    }

    // 調合品になった通常薬は、掴んだ順にかかわらず専用薬の相手にする。
    // 専用薬同士は編集レシピの順序を維持し、持込の通常薬は従来どおり2本目だけ。
    private static bool Reverse(PackItem first, PackItem second, DataCatalog catalog) =>
        first.Brewed && !catalog.Medicines.ContainsKey(first.DefinitionId)
        && catalog.Medicines.ContainsKey(second.DefinitionId);

    public static Recipe? Preview(PackItem first, PackItem second, DataCatalog catalog)
    {
        if (!Reverse(first, second, catalog)) return PreviewOrdered(first, second, catalog);
        var recipe = PreviewOrdered(second, first, catalog);
        return recipe is { Copy: true } ? recipe with { CopyFirst = !recipe.CopyFirst } : recipe;
    }

    private static Recipe? PreviewOrdered(PackItem first, PackItem second, DataCatalog catalog)
    {
        if (first.Id == second.Id || first.Position == null || second.Position == null
            || first.Card != null || second.Card != null || !catalog.Medicines.ContainsKey(first.DefinitionId)
            || !catalog.TryGetPotion(second.DefinitionId, out var def)
            || !def.IsPotion || (!second.Brewed && def.Shape != PackShape.Bottle)) return null;
        var recipe = LookupRecipe(first, second, catalog);
        // 通常合成は専用薬の場所を使う。複製・抽選は両方の位置と形を保てる時だけ。
        if (def.Shape != PackShape.Bottle && recipe is ({ Copy: true } or { Draw: true })) return null;
        return recipe;
    }

    private static Recipe? LookupRecipe(PackItem first, PackItem second, DataCatalog catalog)
    {
        if (catalog.Recipes == null) return Resolve(first.DefinitionId, second.DefinitionId);
        var rule = catalog.Recipes.FirstOrDefault(r => r.First == first.DefinitionId &&
            (r.Second == second.DefinitionId || r.Second == "*" && !catalog.Medicines.ContainsKey(second.DefinitionId)));
        return rule?.Kind switch
        {
            "mix" => new(rule.Result),
            "copySecond" => new(second.DefinitionId, Copy: true),
            "copyFirst" => new(first.DefinitionId, Copy: true, CopyFirst: true),
            "draw" => new(null, Draw: true),
            _ => null
        };
    }

    private static BackpackState Transform(BackpackState bag, int id, string definitionId)
    {
        var item = bag.Get(id);
        return bag with { Items = bag.Items.Replace(item, item with { DefinitionId = definitionId, Brewed = true }) };
    }

    internal static BackpackState Mix(BackpackState bag, int first, int second,
        ImmutableArray<string> pool, IRng rng, DataCatalog catalog)
    {
        var a = bag.Get(first);
        var b = bag.Get(second);
        if (Reverse(a, b, catalog)) (a, b) = (b, a);
        var recipe = PreviewOrdered(a, b, catalog) ?? throw new InvalidOperationException("調合できない組み合わせです。");
        if (recipe.Draw)
        {
            if (pool.IsDefaultOrEmpty) throw new InvalidOperationException("図鑑でポーションを解放してください。");
            string Pick() => pool[rng.NextInt(0, pool.Length)];
            return Transform(Transform(bag, a.Id, Pick()), b.Id, Pick());
        }
        if (recipe.Copy)
        {
            bool copyFirst = catalog.Recipes == null ? b.DefinitionId == Dawn : recipe.CopyFirst;
            return Transform(bag, copyFirst ? b.Id : a.Id, recipe.ResultId!);
        }
        return Transform(bag.Remove(b.Id), a.Id, recipe.ResultId!);
    }
}
