using System.Collections.Immutable;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;

namespace RoguelikeCardGame.Core.Battle.Engine;

// 復活・救護で取り消されなかったダウンに対し、陣営を問わず1回だけ通知する。
internal static class DeathRules
{
    public static BattleState Notify(BattleState state, string id, List<BattleEvent> events, ref int order, IRng rng, DataCatalog catalog)
    {
        var dead = state.Allies.Concat(state.Enemies).FirstOrDefault(a => a.InstanceId == id);
        if (dead == null || dead.IsAlive) return state;
        int start = events.Count;
        int next = order;
        CombatActor React(CombatActor actor)
        {
            if (!actor.IsAlive) return actor;
            if (actor.DefinitionId == "hero" && dead.HealHeroesOnDeath > 0)
            {
                int amount = Math.Min(actor.MaxHp - actor.CurrentHp, dead.HealHeroesOnDeath);
                actor = actor with { CurrentHp = actor.CurrentHp + amount };
                events.Add(new(BattleEventKind.Heal, next++, id, actor.InstanceId, Amount: amount, Note: "can"));
            }
            if (actor.StrengthOnOtherDeath > 0 && actor.GetStatus("buffLock") <= 0)
            {
                actor = BattleStatusRules.AddSaturating(actor, "strength", actor.StrengthOnOtherDeath);
                events.Add(new(BattleEventKind.ApplyStatus, next++, actor.InstanceId, actor.InstanceId,
                    Amount: actor.StrengthOnOtherDeath, Note: "strength"));
            }
            return actor;
        }
        var result = state with { Allies = state.Allies.Select(React).ToImmutableArray(),
            Enemies = state.Enemies.Select(React).ToImmutableArray() };
        order = next;
        int end = events.Count;
        for (int i = start; i < end; i++)
            if (events[i] is { Kind: BattleEventKind.Heal, Amount: > 0, TargetInstanceId: { } target })
                result = EffectApplier.OnHealed(result, target, events, ref order, rng, catalog);
        return result;
    }
}
