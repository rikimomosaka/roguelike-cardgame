using System.Collections.Generic;
using System.Collections.Immutable;

namespace RoguelikeCardGame.Core.Events;

/// <summary>確率分岐・多段イベントの中まで含めて、イベントの効果と条件を全て列挙する（検証用）。</summary>
public static class EventEffectWalker
{
    public static IEnumerable<(string Location, EventEffect Effect)> Effects(EventDefinition definition) =>
        EffectsInChoices(definition.Choices, $"event '{definition.Id}'");

    public static IEnumerable<(string Location, EventCondition Condition)> Conditions(EventDefinition definition)
    {
        if (definition.Condition is not null)
            foreach (var item in Flatten(definition.Condition, $"event '{definition.Id}' condition"))
                yield return item;
        foreach (var item in ConditionsInChoices(definition.Choices, $"event '{definition.Id}'"))
            yield return item;
    }

    private static IEnumerable<(string, EventEffect)> EffectsInChoices(ImmutableArray<EventChoice> choices, string prefix)
    {
        if (choices.IsDefault) yield break;
        for (int c = 0; c < choices.Length; c++)
            foreach (var item in EffectsInList(choices[c].Effects, $"{prefix} choices[{c}]"))
                yield return item;
    }

    private static IEnumerable<(string, EventEffect)> EffectsInList(ImmutableArray<EventEffect> effects, string prefix)
    {
        if (effects.IsDefault) yield break;
        for (int e = 0; e < effects.Length; e++)
        {
            string location = $"{prefix} effects[{e}]";
            yield return (location, effects[e]);
            switch (effects[e])
            {
                case EventEffect.Chance chance when !chance.Outcomes.IsDefault:
                    for (int o = 0; o < chance.Outcomes.Length; o++)
                        foreach (var item in EffectsInList(chance.Outcomes[o].Effects, $"{location} outcomes[{o}]"))
                            yield return item;
                    break;
                case EventEffect.Continue next:
                    foreach (var item in EffectsInChoices(next.Choices, location))
                        yield return item;
                    break;
            }
        }
    }

    private static IEnumerable<(string, EventCondition)> ConditionsInChoices(ImmutableArray<EventChoice> choices, string prefix)
    {
        if (choices.IsDefault) yield break;
        for (int c = 0; c < choices.Length; c++)
        {
            string location = $"{prefix} choices[{c}]";
            if (choices[c].Condition is not null)
                foreach (var item in Flatten(choices[c].Condition!, $"{location} condition"))
                    yield return item;
            foreach (var (effectLocation, effect) in EffectsInList(choices[c].Effects, location))
            {
                if (effect is EventEffect.Continue next)
                    foreach (var item in ConditionsInChoices(next.Choices, effectLocation))
                        yield return item;
            }
        }
    }

    private static IEnumerable<(string, EventCondition)> Flatten(EventCondition condition, string location)
    {
        yield return (location, condition);
        switch (condition)
        {
            case EventCondition.All all when !all.Conditions.IsDefault:
                for (int i = 0; i < all.Conditions.Length; i++)
                    foreach (var item in Flatten(all.Conditions[i], $"{location}.conditions[{i}]"))
                        yield return item;
                break;
            case EventCondition.Any any when !any.Conditions.IsDefault:
                for (int i = 0; i < any.Conditions.Length; i++)
                    foreach (var item in Flatten(any.Conditions[i], $"{location}.conditions[{i}]"))
                        yield return item;
                break;
            case EventCondition.Not not:
                foreach (var item in Flatten(not.Condition, $"{location}.condition"))
                    yield return item;
                break;
        }
    }
}
