using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

public static partial class BattleEngine
{
    // 本人を投影した状態で判定。入力・AUTO・画面表示のどこでも抽選や消費は行わない。
    public static string? SkillEffectRestriction(
        BattleState state, CombatActor hero, CharacterSkillDefinition skill, DataCatalog catalog)
    {
        if (UseLimit.Reason(state, hero, "skill:" + skill.Id, skill.UseLimit, skill.UseCondition) is { } reason)
            return reason;
        foreach (var effect in skill.EffectsForPhase(PhaseRules.Name(hero.Phase)))
        {
            if (effect.Action is "searchContingency" or "copyContingencies" or "drawWithWild"
                && state.Hand.Length >= EffectApplier.ResolveHandLimit(state, hero, catalog))
                return "手札がいっぱいです";
            switch (effect.Action)
            {
                case "searchContingency" when !EffectApplier.SearchableCards(state, catalog).Any():
                    return "山札に伏策がありません";
                case "copyContingencies" when !EffectApplier.ArmedCards(state, hero).Any():
                    return "自身の発動待ちの伏策がありません";
                case "drawWithWild" when state.DrawPile.IsEmpty && state.DiscardPile.IsEmpty:
                    return "引けるカードがありません";
                case "attack" when effect.AmountSource == "comboCount" && state.ComboCount == 0:
                    return "現在コンボが1以上必要です";
                case "stealBuff" when !EffectApplier.StealableBuffs(state).Any():
                    return "バフを持つ敵を選択してください";
            }
        }
        return null;
    }
}

internal static partial class EffectApplier
{
    internal static IEnumerable<BattleCardInstance> SearchableCards(BattleState state, DataCatalog catalog) =>
        state.DrawPile.Where(card => catalog.TryGetCard(card.CardDefinitionId, out var definition)
            && definition.EffectiveAbilities(card.IsUpgraded).OfType<ContingencyAbilityDefinition>().Any());

    internal static IEnumerable<BattleCardInstance> ArmedCards(BattleState state, CombatActor hero) =>
        from armed in state.ArmedContingencies
        where armed.ActorInstanceId == hero.InstanceId
        join card in state.ExhaustPile on armed.CardInstanceId equals card.InstanceId
        orderby armed.ArmedOrdinal
        select card;

    private static (BattleState, IReadOnlyList<BattleEvent>) ApplyContingencies(
        BattleState state, CombatActor caster, bool copy, IRng rng, DataCatalog catalog, CombatSource? source)
    {
        int space = ResolveHandLimit(state, caster, catalog) - state.Hand.Length;
        if (space <= 0) return (state, []);
        var events = new List<BattleEvent>();
        if (copy)
        {
            foreach (var original in ArmedCards(state, caster).Take(space))
            {
                var allocation = AllocateBattleCardInstanceId(state, original.CardDefinitionId, null);
                state = allocation.State;
                Add(new BattleCardInstance(allocation.InstanceId, original.CardDefinitionId, original.IsUpgraded, null)
                {
                    PoolClassOverride = original.PoolClassOverride,
                    IntrinsicExhaust = true,
                });
            }
        }
        else
        {
            var candidates = SearchableCards(state, catalog).ToArray();
            if (candidates.Length == 0) return (state, []);
            var card = candidates[rng.NextInt(0, candidates.Length)];
            state = state with { DrawPile = state.DrawPile.Remove(card) };
            Add(card);
        }
        return (state, events);

        void Add(BattleCardInstance card)
        {
            state = AddInstanceToPile(state, card, "hand", rng, caster, catalog);
            events.Add(new BattleEvent(BattleEventKind.AddCard, Order: events.Count,
                CasterInstanceId: caster.InstanceId, CardId: card.CardDefinitionId, Amount: 1,
                Note: $"{card.CardDefinitionId}:hand", Source: source));
        }
    }

    // 解除は表示順で最初の正のバフ1種。執行の派生分は執行そのものと一緒に消える。
    internal static IEnumerable<string> Dispellable(CombatActor target, bool buffs) =>
        BattleStatusRules.NormalizeStatusDisplayOrder(target).Where(id =>
        {
            int amount = target.GetStatus(id) - (id == BattleStatusIds.Strength ? target.ExecutionStrengthBonus : 0);
            return buffs ? amount > 0 && StatusDefinition.Get(id).Kind == StatusKind.Buff
                : amount < 0 || StatusDefinition.Get(id).Kind == StatusKind.Debuff;
        });

    internal static CombatActor Dispel(CombatActor target, string id) =>
        id == BattleStatusIds.Strength && target.ExecutionStrengthBonus > 0
            ? target with { Statuses = target.Statuses.SetItem(id, target.ExecutionStrengthBonus) }
            : BattleStatusRules.Clear(target, id);

    private static (BattleState, IReadOnlyList<BattleEvent>) DispelBuff(
        BattleState state, CombatActor caster, CardEffect effect, IRng rng, CombatSource? source)
    {
        var events = new List<BattleEvent>();
        foreach (var target in ResolveTargets(state, caster, effect, rng))
        {
            if (!target.IsAlive) continue;
            var updated = target;
            foreach (var name in Dispellable(target, effect.Action == "dispelBuff"))
            {
                updated = Dispel(updated, name);
                events.Add(new(updated.GetStatus(name) == 0 ? BattleEventKind.RemoveStatus : BattleEventKind.ApplyStatus,
                    Order: events.Count, CasterInstanceId: caster.InstanceId, TargetInstanceId: target.InstanceId,
                    Amount: updated.GetStatus(name) - target.GetStatus(name), Note: name, Source: source));
            }
            state = ReplaceActor(state, target.InstanceId, updated);
        }
        return (state, events);
    }

    // 定義順で種類ごとに一票。ブロック・位相・負の攻勢等は含めない。
    internal static IEnumerable<StatusDefinition> StealableBuffs(BattleState state) =>
        CardTargetRules.LivingEnemyIndex(state, state.TargetEnemyIndex) is { } index
            ? StatusDefinition.All.Where(status => status.Kind == StatusKind.Buff
                && state.Enemies[index].GetStatus(status.Id) > 0)
            : [];

    private static (BattleState, IReadOnlyList<BattleEvent>) StealBuff(
        BattleState state, CombatActor caster, IRng rng, DataCatalog catalog, CombatSource? source)
    {
        var buffs = StealableBuffs(state).ToArray();
        if (buffs.Length == 0) return (state, []);
        var enemy = state.Enemies[CardTargetRules.LivingEnemyIndex(state, state.TargetEnemyIndex)!.Value];
        string name = buffs[rng.NextInt(0, buffs.Length)].Id;
        int amount = enemy.GetStatus(name);
        state = ReplaceActor(state, enemy.InstanceId, BattleStatusRules.Clear(enemy, name));
        var (next, applied) = ApplyStatusChange(state, caster,
            new CardEffect("buff", EffectScope.Self, null, amount, Name: name), rng, catalog, source);
        var events = new List<BattleEvent>
        {
            new(BattleEventKind.RemoveStatus, Order: 0, CasterInstanceId: caster.InstanceId,
                TargetInstanceId: enemy.InstanceId, Note: name, Source: source),
        };
        foreach (var ev in applied) events.Add(ev with { Order = events.Count });
        return (next, events);
    }
}
