using System.Collections.Immutable;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

public static class FieldRules
{
    public const string Rain = "thunderstorm";
    public const string Light = "searchlight";
    public const string City = "kyoshoku";
    public static string? Description(string? id) => id switch
    {
        Rain => "ターン開始時、全体に帯電+1。ターン終了時、全体にXダメージ(Xはそれぞれの帯電の数)。",
        Light => "奇数ターンの開始時、HPが最も多い敵全てに標的+1。偶数ターンの開始時、HPが最も多い味方全てに標的+1。",
        _ => null,
    };

    public static string[] Illuminated(BattleState state, int turn)
    {
        if (state.FieldId != Light) return [];
        var side = turn % 2 == 1 ? state.Enemies : state.Allies;
        int max = side.Where(a => a.IsAlive).Select(a => a.CurrentHp).DefaultIfEmpty().Max();
        return side.Where(a => a.IsAlive && a.CurrentHp == max).Select(a => a.InstanceId).ToArray();
    }

    internal static BattleState Start(BattleState state, List<BattleEvent> events, ref int order, IRng rng, DataCatalog data)
    {
        if (state.FieldId == Rain)
            foreach (var actor in state.Enemies.Concat(state.Allies).Where(a => a.IsAlive))
                state = ChargeRules.Change(state, actor.InstanceId, 1, "rain");
        foreach (string id in Illuminated(state, state.Turn))
        {
            var actor = state.Enemies.Concat(state.Allies).First(a => a.InstanceId == id);
            var (next, applied) = EffectApplier.Apply(state, actor,
                new("debuff", EffectScope.Self, null, 1, "marked"), rng, data,
                new(CombatSourceKind.Status, null, null, id, Light));
            state = next;
            foreach (var ev in applied) events.Add(ev with { Order = order++ });
        }
        return state;
    }

    internal static BattleState End(BattleState state, List<BattleEvent> events, ref int order, IRng rng, DataCatalog data)
    {
        if (state.FieldId != Rain) return state;
        foreach (var side in new[] { ActorSide.Enemy, ActorSide.Ally })
        {
            if (!state.Enemies.Any(e => e.IsAlive)) break;
            foreach (var original in side == ActorSide.Enemy ? state.Enemies : state.Allies)
            {
                var actors = side == ActorSide.Enemy ? state.Enemies : state.Allies;
                var actor = actors.FirstOrDefault(a => a.InstanceId == original.InstanceId);
                if (actor is not { IsAlive: true, Charge: > 0 } || actor.LightningImmune) continue;
                state = ChargeRules.Record(state, actor, "lightning", actor.Charge);
                state = EnvironmentalHit(state, actor, actor.Charge, "lightning", events, ref order, rng, data);
            }
        }
        return state;
    }

    internal static BattleState EnvironmentalHit(BattleState state, CombatActor actor, int damage,
        string kind, List<BattleEvent> events, ref int order, IRng rng, DataCatalog data, CombatSource? origin = null)
    {
        var id = actor.InstanceId;
        var source = origin ?? new CombatSource(CombatSourceKind.Status, null, null, id, kind);
        var context = new HitContext(DamageType.Environment, source,
            new DamageCauseChain([new(0, DamageType.Environment, source, null, kind)]));
        var (updated, hits, died) = DealDamageHelper.Apply(actor, actor, damage, kind, order, context: context);
        state = actor.Side == ActorSide.Enemy
            ? state with { Enemies = state.Enemies.Replace(actor, updated) }
            : state with { Allies = state.Allies.Replace(actor, updated) };
        foreach (var ev in hits)
            if (ev.Kind != BattleEventKind.ActorDeath || !ClassTraitRuntime.TryRescue(ref state, updated, events, ref order, rng, data))
                events.Add(ev with { Order = order++ });

        state = EffectApplier.AfterRevive(state, hits, events, ref order, rng, data);
        if (died) state = DeathRules.Notify(state, id, events, ref order, rng, data);
        if (died && actor.Side == ActorSide.Enemy)
        {
            var (afterRelic, relicEvents) = RelicTriggerProcessor.FireOnEnemyDeath(state, id, data, rng, order);
            foreach (var ev in relicEvents) events.Add(ev with { Order = order++ });
            var (afterPower, powerEvents) = PowerTriggerProcessor.FireOnEnemyDeath(afterRelic, id, data, rng, order);
            foreach (var ev in powerEvents) events.Add(ev with { Order = order++ });
            state = afterPower;
        }
        else if (!died && actor.Side == ActorSide.Ally && updated.CurrentHp < actor.CurrentHp)
        {
            var (next, reactions) = PowerTriggerProcessor.FireOnDamageReceived(state, id, data, rng, order);
            state = next;
            foreach (var ev in reactions) events.Add(ev with { Order = order++ });
        }
        return state;
    }
}
