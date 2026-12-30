using System.Collections.Immutable;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

public sealed record ChargeEvent(int Sequence, int Turn, string ActorId, string Kind, int Amount, int Charge);
public sealed record DischargePreview(int Cost, int Missing);

public static class ChargeRules
{
    public static IReadOnlyList<DischargePreview> Preview(IEnumerable<CardEffect> effects, int charge)
    {
        var result = new List<DischargePreview>();
        foreach (var effect in effects)
        {
            if (effect.Discharge <= 0) continue;
            result.Add(new(effect.Discharge, Math.Max(0, effect.Discharge - charge)));
            if (effect.Discharge <= charge) charge -= effect.Discharge;
        }
        return result;
    }

    internal static BattleState Record(BattleState state, CombatActor actor, string kind, int amount) =>
        state with { ChargeEvents = state.ChargeEvents.Add(new ChargeEvent(
            state.ChargeEvents.Count, state.Turn, actor.InstanceId, kind, amount, actor.Charge)) };

    internal static BattleState Change(BattleState state, string id, int amount, string kind)
    {
        var side = state.Allies.Any(a => a.InstanceId == id) ? state.Allies : state.Enemies;
        var actor = side.FirstOrDefault(a => a.InstanceId == id);
        if (actor == null || !actor.IsAlive) return state;
        int charge = Math.Clamp(actor.Charge + amount, 0, 99);
        var updated = actor with { Charge = charge };
        var actors = side.SetItem(side.IndexOf(actor), updated);
        return Record(actor.Side == ActorSide.Ally ? state with { Allies = actors } : state with { Enemies = actors },
            updated, kind, charge - actor.Charge);
    }

    internal static BattleState EnterHand(BattleState state, CombatActor? owner, BattleCardInstance card, DataCatalog? catalog)
    {
        if (owner == null) return state;
        if (catalog != null && catalog.TryGetCard(card.CardDefinitionId, out var def)
            && def.EffectiveKeywords(card.IsUpgraded)?.Contains("storeCharge") == true)
            state = Change(state, owner.InstanceId, 1, "store");
        for (int n = card.KeywordCount("storeCharge"); n > 0; --n)
            state = Change(state, owner.InstanceId, 1, "inscribedStore");
        return state;
    }

    // 敵は予約時に、味方と再実行は効果の解決時に呼ぶ。支払済みの予約は再判定しない。
    internal static bool Pay(ref BattleState state, ref CombatActor actor, ref CardEffect effect)
    {
        if (effect.Discharge == 0 && !effect.DrainAll) return true;
        string id = actor.InstanceId;
        var side = actor.Side == ActorSide.Enemy ? state.Enemies : state.Allies;
        actor = side.First(a => a.InstanceId == id);
        int cost = effect.DrainAll ? actor.Charge : effect.Discharge;
        if (actor.Charge < cost)
        {
            state = Record(state, actor, "insufficient", cost - actor.Charge);
            return false;
        }
        state = Change(state, id, -cost, "discharge");
        actor = actor with { Charge = actor.Charge - cost };
        if (effect.DrainAll)
        {
            if (cost == 0) return false;
            effect = effect with { DrainAll = false, AmountScalePercent = Math.Min(5, cost) * 100 };
        }
        effect = effect with { Discharge = 0 };
        return true;
    }

    internal static BattleState Inscribe(BattleState state, CombatActor actor, CardEffect effect, IRng rng)
    {
        int left = effect.Amount;
        var draw = Mark(state.DrawPile);
        var discard = effect.Pile == "drawThenDiscard" ? Mark(state.DiscardPile) : state.DiscardPile;
        return Record(state with { DrawPile = draw, DiscardPile = discard }, actor, "inscribe", effect.Amount - left);

        ImmutableArray<BattleCardInstance> Mark(ImmutableArray<BattleCardInstance> pile)
        {
            if (left == 0 || pile.IsDefaultOrEmpty) return pile;
            var cards = pile.ToBuilder();
            var choices = Enumerable.Range(0, pile.Length).ToList();
            while (left > 0 && choices.Count > 0)
            {
                var fresh = choices.Where(i => cards[i].KeywordCount("storeCharge") == 0).ToList();
                var pool = fresh.Count > 0 ? fresh : choices;
                int index = pool[rng.NextInt(0, pool.Count)];
                cards[index] = cards[index].AddKeyword("storeCharge", 1);
                choices.Remove(index);
                left--;
            }
            return cards.ToImmutable();
        }
    }
}
