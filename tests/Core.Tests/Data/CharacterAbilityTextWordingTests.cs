using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Data;

/// <summary>
/// 回数の決まりの書き分け（2026-12-27〜）:
/// 自動で発動する特性・クラス特性の 1 ターン 1 回は「このターン初めて、」、
/// 自分で使う戦技・奥義は「ターン中1度だけ使用可能(0/1)。」。どちらも効果のデータから作る（手書きしない）。
/// </summary>
public sealed class CharacterAbilityTextWordingTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    [Fact]
    public void Trait_limit_wording_follows_the_number_of_uses()
    {
        var trait = new CharacterTraitDefinition(
            "t", "T", CharacterTraitTrigger.OnTurnStart,
            new[] { new CardEffect("gainComboGauge", EffectScope.Self, null, 2) },
            UsesPerTurn: 1);

        Assert.Equal(
            "このターン初めて、自身のターン開始時、ゲージ+[N:2]。",
            CharacterAbilityTextFormatter.FormatTrait(trait));
        Assert.Equal(
            "自身のターン開始時、ゲージ+[N:2]。\n1ターンに[N:2]度だけ発動する。",
            CharacterAbilityTextFormatter.FormatTrait(trait with { UsesPerTurn = 2 }));
        Assert.Equal(
            "自身のターン開始時、ゲージ+[N:2]。",
            CharacterAbilityTextFormatter.FormatTrait(trait with { UsesPerTurn = 0 }));
    }

    [Fact]
    public void Theo_trait_reads_as_an_automatic_first_time_trigger_once_the_data_limits_it()
    {
        // 今のデータの文（回数の決まりが 1 回なら「このターン初めて、」が頭に付く）。
        var current = Catalog.Characters["tactician_theo"].Trait!;
        var currentText = CharacterAbilityTextFormatter.FormatTrait(current)!;
        Assert.StartsWith(
            (current.UsesPerTurn == 1 ? "このターン初めて、" : "") + "自身の[K:wild]か[K:superwild]の効果が発動した時、",
            currentText);
        Assert.DoesNotContain("使用可能", currentText);

        // 1 ターン 1 回・連環 1 + 1 枚引く のデータを同じ生成に通した文（1 回の時は 1 行にまとめる）。
        var limited = current with
        {
            UsesPerTurn = 1,
            Effects = new[]
            {
                new CardEffect("buff", EffectScope.Self, null, 1, Name: "comboCarryover"),
                new CardEffect("draw", EffectScope.Self, null, 1),
            },
        };
        Assert.Equal(
            "このターン初めて、自身の[K:wild]か[K:superwild]の効果が発動した時、自身に[S:comboCarryover][N:1]を付与。[N:1]枚引く。",
            CharacterAbilityTextFormatter.FormatTrait(limited));
    }

    [Theory]
    [InlineData("guardian_baldo")]
    [InlineData("tactician_theo")]
    public void Baldo_and_Theo_skills_show_the_per_turn_counter(string characterId)
    {
        var tactical = Skill(characterId, "tactical");

        Assert.StartsWith(
            "ターン中1度だけ使用可能(0/1)。\n",
            CharacterAbilityTextFormatter.FormatSkillWithUsage(tactical, CardActorContext.Empty));
        Assert.StartsWith(
            "ターン中1度だけ使用可能(1/1)。\n",
            CharacterAbilityTextFormatter.FormatSkillWithUsage(tactical, CardActorContext.Empty, usesThisTurn: 1));
        // 使用回数の行を除いた本文は、効果のデータそのまま（カタログの文と同じ）。
        Assert.EndsWith(
            CharacterAbilityTextFormatter.FormatSkill(tactical),
            CharacterAbilityTextFormatter.FormatSkillWithUsage(tactical, CardActorContext.Empty));
    }

    [Fact]
    public void Class_trait_text_marks_a_once_per_turn_trigger_as_first_time_this_turn()
    {
        foreach (var owner in System.Enum.GetValues<CharacterClass>())
        {
            var trait = ClassTraitDefinition.For(owner);
            var text = CharacterAbilityTextFormatter.FormatClassTrait(owner);

            Assert.Equal(trait.UsesPerTurn == 1, text.StartsWith("このターン初めて、"));
            Assert.DoesNotContain("使用可能", text);
            if (trait.UsesPerTurn <= 1) Assert.DoesNotContain("1ターンに", text);
        }

        if (ClassTraitDefinition.For(CharacterClass.Tactician) is
            { Trigger: ClassTraitTrigger.OnCharacterSkillUsed, UsesPerTurn: 1 })
        {
            Assert.Equal(
                "このターン初めて、自身が戦技・奥義を使用した時、タクティシャン以外の味方全体に[S:insight][N:1]を付与。",
                CharacterAbilityTextFormatter.FormatClassTrait(CharacterClass.Tactician));
        }
    }

    private static CharacterSkillDefinition Skill(string characterId, string skillId)
    {
        foreach (var skill in Catalog.Characters[characterId].EffectiveSkills)
            if (skill.Id == skillId) return skill;
        throw new System.Collections.Generic.KeyNotFoundException(skillId);
    }
}
