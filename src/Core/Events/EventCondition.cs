using System;
using System.Collections.Immutable;
using System.Linq;
using System.Text.Json.Serialization;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Events;

/// <summary>EventChoice / EventDefinition の選択可否・出現判定。null なら常に可。</summary>
/// <remarks>文章（選択肢に添える条件の説明）は <see cref="EventText.DescribeCondition"/>。</remarks>
[JsonPolymorphic(TypeDiscriminatorPropertyName = "$type")]
[JsonDerivedType(typeof(MinGold), typeDiscriminator: "minGold")]
[JsonDerivedType(typeof(MinHp), typeDiscriminator: "minHp")]
[JsonDerivedType(typeof(MinMaxHp), typeDiscriminator: "minMaxHp")]
[JsonDerivedType(typeof(HpPercentAtLeast), typeDiscriminator: "hpPercentAtLeast")]
[JsonDerivedType(typeof(HpPercentAtMost), typeDiscriminator: "hpPercentAtMost")]
[JsonDerivedType(typeof(HasRelic), typeDiscriminator: "hasRelic")]
[JsonDerivedType(typeof(LacksRelic), typeDiscriminator: "lacksRelic")]
[JsonDerivedType(typeof(MinRelicCount), typeDiscriminator: "minRelicCount")]
[JsonDerivedType(typeof(DeckCount), typeDiscriminator: "deckCount")]
[JsonDerivedType(typeof(MinDeckSize), typeDiscriminator: "minDeckSize")]
[JsonDerivedType(typeof(Character), typeDiscriminator: "character")]
[JsonDerivedType(typeof(CharacterClassIs), typeDiscriminator: "characterClass")]
[JsonDerivedType(typeof(ActRange), typeDiscriminator: "act")]
[JsonDerivedType(typeof(HasPotion), typeDiscriminator: "hasPotion")]
[JsonDerivedType(typeof(HasEmptyPotionSlot), typeDiscriminator: "hasEmptyPotionSlot")]
[JsonDerivedType(typeof(All), typeDiscriminator: "all")]
[JsonDerivedType(typeof(Any), typeDiscriminator: "any")]
[JsonDerivedType(typeof(Not), typeDiscriminator: "not")]
public abstract record EventCondition
{
    /// <summary>catalog が要る条件（カードの種類・キャラクターのクラス）は catalog が無いと満たさない扱い。</summary>
    public abstract bool IsSatisfied(RunState state, DataCatalog? catalog = null);

    public sealed record MinGold(int Amount) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) => s.Gold >= Amount;
    }

    public sealed record MinHp(int Amount) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) => s.CurrentHp >= Amount;
    }

    public sealed record MinMaxHp(int Amount) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) => s.MaxHp >= Amount;
    }

    public sealed record HpPercentAtLeast(int Percent) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) =>
            s.MaxHp > 0 && s.CurrentHp * 100 >= Percent * s.MaxHp;
    }

    public sealed record HpPercentAtMost(int Percent) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) =>
            s.MaxHp > 0 && s.CurrentHp * 100 <= Percent * s.MaxHp;
    }

    public sealed record HasRelic(string RelicId) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) => s.Relics.Contains(RelicId);
    }

    public sealed record LacksRelic(string RelicId) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) => !s.Relics.Contains(RelicId);
    }

    public sealed record MinRelicCount(int Amount) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) => s.Relics.Count >= Amount;
    }

    /// <summary>デッキに Filter に合うカードが Min 枚以上（Max 指定時は Max 枚以下）ある。</summary>
    public sealed record DeckCount(int Min = 1, EventCardFilter? Filter = null, int? Max = null) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null)
        {
            int count = s.Deck.Count(card => EventCardFilters.Matches(card, Filter, catalog));
            return count >= Min && (Max is null || count <= Max.Value);
        }
    }

    public sealed record MinDeckSize(int Amount) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) => s.Deck.Length >= Amount;
    }

    /// <summary>キャラクターが CharacterIds のどれか。</summary>
    public sealed record Character(ImmutableArray<string> CharacterIds) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) =>
            !CharacterIds.IsDefaultOrEmpty && CharacterIds.Contains(s.CharacterId, StringComparer.Ordinal);
    }

    public sealed record CharacterClassIs(CharacterClass Class) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) =>
            catalog is not null
            && catalog.TryGetCharacter(s.CharacterId, out var character)
            && character.CharacterClass == Class;
    }

    /// <summary>今の層が Min..Max（含む）。</summary>
    public sealed record ActRange(int Min = 1, int Max = 3) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) =>
            s.CurrentAct >= Min && s.CurrentAct <= Max;
    }

    /// <summary>ポーションを持っている（PotionId 指定時はそのポーション）。</summary>
    public sealed record HasPotion(string? PotionId = null) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) =>
            PotionId is null
                ? s.Potions.Any(potion => potion != "")
                : s.Potions.Contains(PotionId);
    }

    public sealed record HasEmptyPotionSlot() : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) => s.Potions.Any(potion => potion == "");
    }

    public sealed record All(ImmutableArray<EventCondition> Conditions) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) =>
            Conditions.IsDefaultOrEmpty || Conditions.All(c => c.IsSatisfied(s, catalog));
    }

    public sealed record Any(ImmutableArray<EventCondition> Conditions) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) =>
            !Conditions.IsDefaultOrEmpty && Conditions.Any(c => c.IsSatisfied(s, catalog));
    }

    public sealed record Not(EventCondition Condition) : EventCondition
    {
        public override bool IsSatisfied(RunState s, DataCatalog? catalog = null) => !Condition.IsSatisfied(s, catalog);
    }
}
