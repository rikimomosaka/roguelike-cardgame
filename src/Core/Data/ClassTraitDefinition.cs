using System.Text.Json;
using RoguelikeCardGame.Core.Cards;

namespace RoguelikeCardGame.Core.Data;

// 個人特性の編集候補には含めない、クラス共通の契機。
public enum ClassTraitTrigger
{
    OnFirstAttackHpLossDealt,
    OnAllyAttacked,
    OnCharacterSkillUsed,
    OnFirstAllyHeroDown,
}

/// <summary>クラスごとに固定の特性。各契機に対応する効果は1つ。説明文は効果から生成する。</summary>
public sealed record ClassTraitDefinition(
    CharacterClass OwnerClass, string Id, string Name, ClassTraitTrigger Trigger,
    CardEffect Effect, int UsesPerTurn)
{
    private static readonly IReadOnlyDictionary<CharacterClass, ClassTraitDefinition> Traits = Load();

    public static ClassTraitDefinition For(CharacterClass owner) => Traits[owner];

    internal static ClassTraitDefinition? Find(string? id) =>
        Traits.Values.FirstOrDefault(t => t.Id == id);

    private static IReadOnlyDictionary<CharacterClass, ClassTraitDefinition> Load()
    {
        using var stream = typeof(ClassTraitDefinition).Assembly.GetManifestResourceStream(
            "RoguelikeCardGame.Core.Data.Party.class-traits.json")
            ?? throw new InvalidOperationException("Missing class-traits.json");
        using var doc = JsonDocument.Parse(stream);
        var result = new Dictionary<CharacterClass, ClassTraitDefinition>();
        foreach (var owner in Enum.GetValues<CharacterClass>())
        {
            var row = doc.RootElement.GetProperty(owner.ToString());
            var trigger = Enum.Parse<ClassTraitTrigger>(row.GetProperty("trigger").GetString()!);
            var effect = CardEffectParser.ParseEffect(row.GetProperty("effects").EnumerateArray().Single(),
                message => new InvalidDataException($"{owner}: {message}"));
            var uses = row.TryGetProperty("usesPerTurn", out var limit) ? limit.GetInt32() : 0;
            var expected = trigger switch
            {
                ClassTraitTrigger.OnFirstAttackHpLossDealt => ("gainComboGauge", EffectScope.All),
                ClassTraitTrigger.OnAllyAttacked => ("redirectDamage", EffectScope.Single),
                ClassTraitTrigger.OnCharacterSkillUsed => ("buff", EffectScope.All),
                ClassTraitTrigger.OnFirstAllyHeroDown => ("reviveAlly", EffectScope.Single),
                _ => throw new InvalidDataException($"Unknown trigger: {trigger}"),
            };
            if ((effect.Action, effect.Scope) != expected || effect.Side != EffectSide.Ally || uses < 0 ||
                (effect.Action != "redirectDamage" && effect.Amount <= 0) ||
                (effect.Action == "buff" && effect.Name is null))
                throw new InvalidDataException($"Invalid class trait: {owner}");
            result.Add(owner, new(owner, row.GetProperty("id").GetString()!,
                row.GetProperty("name").GetString()!, trigger, effect, uses));
        }
        return result;
    }
}
