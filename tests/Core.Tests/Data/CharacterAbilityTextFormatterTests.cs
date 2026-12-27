using System.Collections.Generic;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Data;

/// <summary>
/// 特性・戦技・奥義の説明は、効果のデータから自動で作る（手書きの説明は持たない。2026-12-09〜）。
/// </summary>
public sealed class CharacterAbilityTextFormatterTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();

    [Fact]
    public void Automatic_first_trigger_and_manual_skill_limit_are_distinct()
    {
        var theo = Catalog.Characters["tactician_theo"];
        Assert.Equal("このターン初めて、自身の[K:wild]か[K:superwild]の効果が発動した時、自身に[S:comboCarryover][N:1]を付与。[N:1]枚引く。",
            CharacterAbilityTextFormatter.FormatTrait(theo.Trait));
        Assert.Equal("このターン初めて、自身がアタックで敵のHPにダメージを与えた時、ストライカー以外の味方全体にゲージ+[N:1]。",
            CharacterAbilityTextFormatter.FormatClassTrait(CharacterClass.Striker));
        Assert.Equal("このターン初めて、自身が戦技・奥義を使用した時、タクティシャン以外の味方全体に[S:insight][N:1]を付与。",
            CharacterAbilityTextFormatter.FormatClassTrait(CharacterClass.Tactician));
        var skill = CharacterAbilityTextFormatter.FormatSkillWithUsage(theo.Skills![0], CardActorContext.Empty);
        Assert.Contains("度だけ使用可能", skill);
        Assert.Contains("[K:wild]を刻印する。[N:1]枚引く。", skill);
        var baldo = Catalog.Characters["guardian_baldo"];
        Assert.Contains("[V:X|自身のブロック×0.1]", CharacterAbilityTextFormatter.FormatTrait(baldo.Trait));
        Assert.Contains("自身のブロックが[N:1]以上なら、[N:1]枚引く。", CharacterAbilityTextFormatter.FormatSkill(baldo.Skills![0]));
    }

    [Fact]
    public void Trait_text_lists_the_passive_line_then_one_line_per_trigger()
    {
        var text = CharacterAbilityTextFormatter.FormatTrait(Catalog.Characters["striker_cain"].Trait);

        Assert.Equal(
            "現在コンボが[N:0]なら、手札のカードのコスト-[N:1]。\nカースが除外された時、ゲージ+[N:1]。",
            text);
    }

    [Fact]
    public void Passive_text_names_the_card_type_and_the_condition()
    {
        var trait = new CharacterTraitDefinition(
            "t", "T", CharacterTraitTrigger.OnTurnStart, System.Array.Empty<CardEffect>(),
            Passives: new[]
            {
                new CardEffect("modifyCardCost", EffectScope.Self, null, -2, CardTypeFilter: "Attack")
                {
                    Condition = new EffectCondition(EffectConditions.SelfHpAtMost, 50),
                },
                new CardEffect("modifyCardCost", EffectScope.Self, null, 1, CardTypeFilter: "Skill"),
            });

        // 常時の効果だけの特性は、発動条件の行を出さない。
        Assert.Equal(
            "自身のHPが[N:50]%以下なら、手札のアタックカードのコスト-[N:2]。\n手札のスキルカードのコスト+[N:1]。",
            CharacterAbilityTextFormatter.FormatTrait(trait));
    }

    [Theory]
    [InlineData(CharacterTraitTrigger.OnBattleStart, "戦闘開始時、")]
    [InlineData(CharacterTraitTrigger.OnTurnEnd, "自身のターン終了時、")]
    [InlineData(CharacterTraitTrigger.OnPlayCard, "カードを使用した時、")]
    [InlineData(CharacterTraitTrigger.OnDamageReceived, "ダメージを受けた時、")]
    [InlineData(CharacterTraitTrigger.OnEnemyDeath, "敵が倒れた時、")]
    [InlineData(CharacterTraitTrigger.OnCardDiscarded, "カードが効果で捨てられた時、")]
    public void Trait_text_covers_the_triggers_shared_with_cards(CharacterTraitTrigger trigger, string head)
    {
        var trait = new CharacterTraitDefinition(
            "t", "T", trigger, new[] { new CardEffect("draw", EffectScope.Self, null, 1) });

        Assert.StartsWith(head, CharacterAbilityTextFormatter.FormatTrait(trait));
    }

    [Fact]
    public void Every_trait_trigger_has_a_sentence_head()
    {
        foreach (var trigger in System.Enum.GetValues<CharacterTraitTrigger>())
            Assert.NotEqual("", CharacterAbilityTextFormatter.TraitTriggerText(trigger, 3));
    }

    [Fact]
    public void Sera_trait_text_is_built_from_the_effect_parameters()
    {
        Assert.Equal(
            "[K:finisher]を使用したターン、[S:afterimage]によって再実行するカードを、このコンボ中に使用した全てのアタックカードにする。",
            CharacterAbilityTextFormatter.FormatTrait(Catalog.Characters["default"].Trait));

        var lastTwoSkills = new CharacterTraitDefinition(
            "t", "T", CharacterTraitTrigger.OnFinisherUsed,
            new[] { new CardEffect("saveComboAttacks", EffectScope.Self, null, 0, CardCount: 2, CardTypeFilter: "Skill") });
        Assert.Equal(
            "[K:finisher]を使用したターン、[S:afterimage]によって再実行するカードを、このコンボ中に使用した最後のスキルカード[N:2]枚にする。",
            CharacterAbilityTextFormatter.FormatTrait(lastTwoSkills));
    }

    [Fact]
    public void Trait_text_follows_the_data_when_the_effect_changes()
    {
        var trait = new CharacterTraitDefinition(
            "t", "T", CharacterTraitTrigger.OnTurnStart,
            new[] { new CardEffect("gainComboGauge", EffectScope.Self, null, 2) },
            UsesPerTurn: 1);

        Assert.Equal(
            "このターン初めて、自身のターン開始時、ゲージ+[N:2]。",
            CharacterAbilityTextFormatter.FormatTrait(trait));
    }

    [Fact]
    public void Trait_text_is_null_without_a_trait()
    {
        Assert.Null(CharacterAbilityTextFormatter.FormatTrait(null));
    }

    [Fact]
    public void Skill_text_appends_one_line_per_phase()
    {
        var ultimate = Skill("striker_shion", "ultimate");

        Assert.Equal(
            "自身に[N:14]ブロック。\n[P:calm]：エナジー+[N:3]。\n[P:motion]：[N:3]枚引く。",
            CharacterAbilityTextFormatter.FormatSkill(ultimate));
    }

    [Fact]
    public void Skill_text_with_usage_puts_the_per_turn_counter_first()
    {
        var tactical = Skill("striker_cain", "tactical");

        Assert.Equal(
            "ターン中1度だけ使用可能(0/1)。\n[C:curse_severance]を手札に[N:1]枚加える。\n[N:1]枚引く。",
            CharacterAbilityTextFormatter.FormatSkillWithUsage(tactical, CardActorContext.Empty));
    }

    [Fact]
    public void Skill_text_shows_the_condition_of_an_effect()
    {
        var skill = new CharacterSkillDefinition(
            "s", "S", new ResourceCost(ComboGauge: 1), OncePerTurn: false,
            Effects: new[]
            {
                new CardEffect("draw", EffectScope.Self, null, 1)
                {
                    Condition = new EffectCondition(EffectConditions.ExileAtLeast, Value: 3),
                },
            });

        var plain = CharacterAbilityTextFormatter.FormatSkill(skill with
        {
            Effects = new[] { new CardEffect("draw", EffectScope.Self, null, 1) },
        });
        var conditional = CharacterAbilityTextFormatter.FormatSkill(skill);

        Assert.NotEqual(plain, conditional);
        Assert.EndsWith(plain, conditional);
    }

    [Fact]
    public void Built_in_characters_carry_no_hand_written_ability_text()
    {
        foreach (var character in Catalog.Characters.Values)
        {
            if (character.Trait is null) continue;
            Assert.True(string.IsNullOrEmpty(character.TraitDescription), $"{character.Id}: traitDescription");
            Assert.True(string.IsNullOrEmpty(character.Trait.Description), $"{character.Id}: trait.description");
            foreach (var skill in character.EffectiveSkills)
                Assert.True(string.IsNullOrEmpty(skill.Description), $"{character.Id}/{skill.Id}: description");
        }
    }

    private static CharacterSkillDefinition Skill(string characterId, string skillId)
    {
        foreach (var skill in Catalog.Characters[characterId].EffectiveSkills)
            if (skill.Id == skillId) return skill;
        throw new KeyNotFoundException(skillId);
    }
}
