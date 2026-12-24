using System.Collections.Immutable;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Potions;

// 専用薬は戦闘内でだけ生成する。通常の報酬・商人・図鑑の抽選母集団には加えない。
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
    }.ToImmutableDictionary(d => d.Id);

    public static string? RandomEffectText(string id) => id switch
    {
        Star => "味方単体に[S:strength]1・[S:dexterity]1・[S:barrier]1・[S:vigor]1のいずれか1つを等確率で付与する。",
        Smoke or Eclipse => "敵単体に" + (id == Smoke ? "30%の確率で" : "必ず")
            + "ランダムなデバフを1つ付与する。",
        _ => null,
    };

    internal static IReadOnlyList<CardEffect> RollEffects(PotionDefinition def, IRng rng) => def.Id switch
    {
        Smoke when rng.NextInt(0, 100) >= SmokeChancePercent => [],
        Smoke or Eclipse or Star => [def.Effects[rng.NextInt(0, def.Effects.Count)]],
        _ => def.Effects,
    };

    public static bool CanBrew(BackpackState bag) =>
        !bag.HasOutside && bag.FindSpace(PackShape.Bottle) != null;

    internal static BackpackState Brew(BackpackState bag, bool fill, IRng rng)
    {
        if (bag.HasOutside) return bag;
        while (bag.FindSpace(PackShape.Bottle) is { } position)
        {
            var def = Medicines[rng.NextInt(0, 2) == 0 ? Spark : Frost];
            bag = bag.Receive(def, Receipt.Stored, brewed: true).Move(bag.NextId, position);
            if (!fill) break;
        }
        return bag;
    }

    public static ImmutableArray<string> DrawPool(DataCatalog catalog, IEnumerable<string> discovered) =>
        discovered.Select(PotionDefinition.BaseIdOf).Distinct(StringComparer.Ordinal)
            .Where(id => catalog.Potions.TryGetValue(id, out var def) && !def.IsUpgraded
                && def.Name.Contains("ポーション") && def.Shape == PackShape.Bottle)
            .Order(StringComparer.Ordinal).ToImmutableArray();

    public sealed record Recipe(string? ResultId, bool Copy = false, bool Draw = false);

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

    public static Recipe? Preview(PackItem first, PackItem second, DataCatalog catalog)
    {
        if (first.Id == second.Id || first.Position == null || second.Position == null
            || first.Card != null || second.Card != null || !Medicines.ContainsKey(first.DefinitionId)
            || !catalog.TryGetPotion(second.DefinitionId, out var def)
            || !def.IsPotion || def.Shape != PackShape.Bottle) return null;
        return Resolve(first.DefinitionId, second.DefinitionId);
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
        var recipe = Preview(a, b, catalog) ?? throw new InvalidOperationException("調合できない組み合わせです。");
        if (recipe.Draw)
        {
            if (pool.IsDefaultOrEmpty) throw new InvalidOperationException("図鑑でポーションを解放してください。");
            string Pick() => pool[rng.NextInt(0, pool.Length)];
            return Transform(Transform(bag, first, Pick()), second, Pick());
        }
        if (recipe.Copy) return Transform(bag, a.DefinitionId == Dawn ? first : second, recipe.ResultId!);
        return Transform(bag.Remove(second), first, recipe.ResultId!);
    }
}
