using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

public static partial class BattleEngine
{
    public static BattleState EditBackpack(BattleState state, string participantId,
        int? itemId, PackPosition? position, IReadOnlyList<int>? confirmed)
    {
        if (state.Phase != BattlePhase.PlayerInput
            || !BattleParticipantAccess.TryGet(state, participantId, out var owner)
            || owner.ControllerKind != BattleParticipantControllerKind.Human
            || owner.PendingCardPlay != null || owner.IsReady || !IsParticipantActorAlive(state, owner))
            throw new InvalidOperationException("今は整理できません。");
        var bag = owner.Backpack;
        bag = (itemId, confirmed) switch
        {
            ({ } id, null) => bag.Move(id, position),
            (null, { Count: > 0 }) when position == null => bag.Close(confirmed),
            _ => throw new InvalidOperationException("移動する品か外に残した品を指定してください。"),
        };
        return IncrementActionRevision(BattleParticipantAccess.Replace(state, owner with { Backpack = bag }));
    }

    public static BattleCardInstance BackpackCard(PackItem item, string owner)
    {
        if (item.Card is not { } card || !item.Consumable || item.Position == null)
            throw new InvalidOperationException("収納したカードではありません。");
        return new BattleCardInstance($"pack:{owner}:{item.Id}", card.Id, card.Upgraded, null)
        {
            Consumable = true,
            Augments = DeckCardAugments.ToBattle(card),
        };
    }

    public static (BattleState, IReadOnlyList<BattleEvent>) UseBackpack(
        BattleState state, string participantId, int itemId, int? enemy, int? ally, IRng rng, DataCatalog catalog)
    {
        if (!BattleParticipantAccess.TryGet(state, participantId, out var owner))
            throw new InvalidOperationException("使用者が見つかりません。");
        RejectIfParticipantReady(state, participantId, "UseBackpack");
        if (enemy is { } e && (e < 0 || e >= state.Enemies.Length || !state.Enemies[e].IsAlive)
            || ally is { } a && (a < 0 || a >= state.Allies.Length || !state.Allies[a].IsAlive))
            throw new InvalidOperationException("対象がいません。");
        var item = owner.Backpack.Get(itemId);
        if (item.Card == null)
            return UsePotion(state, participantId, itemId, enemy, ally, rng, catalog);

        // 使用成立時だけ通常の手札処理へ合流。選択待ちでも手札の同じ個体から再開できる。
        // 入力が拒否された場合はこの一時状態を返さない。
        var playing = owner with
        {
            Backpack = owner.Backpack.Remove(itemId),
            Hand = owner.Hand.Add(BackpackCard(item, participantId)),
        };
        return PlayCard(BattleParticipantAccess.Replace(state, playing), participantId, owner.Hand.Length,
            enemy, ally, rng, catalog);
    }

    public static EffectSide? BackpackTarget(PackItem item, DataCatalog data)
    {
        if (item.Card is not { } card)
            return data.TryGetPotion(item.DefinitionId, out var potion) ? potion.TargetSide : null;
        if (!data.TryGetCard(card.Id, out var def)) return null;
        var effects = card.Upgraded ? def.UpgradedEffects ?? def.Effects : def.Effects;
        var target = effects.FirstOrDefault(e => e.Scope == EffectScope.Single);
        return target?.Action == "attack" ? EffectSide.Enemy : target?.Side;
    }

    public static string? BackpackRestriction(BattleState projected, CombatActor actor, PackItem item,
        DataCatalog catalog)
    {
        if (projected.Backpack.HasOutside) return "整理を終えてください";
        if (item.Card == null)
        {
            if (!catalog.TryGetPotion(item.DefinitionId, out var potion)) return "不明な品";
            return PotionUsageTracker.HasReachedLimit(projected, potion.Id, potion.UsesPerTurn)
                ? "このターンの使用上限です" : null;
        }
        if (!catalog.TryGetCard(item.DefinitionId, out var def)) return "不明なカード";
        var card = BackpackCard(item, actor.InstanceId);
        if (CardUsageTracker.HasReachedLimit(projected, def.Id, def.EffectiveUsesPerTurn(card.IsUpgraded)))
            return "このターンの使用上限です";
        if (BattleCardCostCalculator.GetPlayRestrictionReason(projected, actor, def) != null)
            return "状態異常で使えません";
        if (def.ComboGaugeCost > projected.ComboGauge) return "ゲージ不足";
        var cost = BattleCardCostCalculator.EvaluateForHand(projected, card, def, actor);
        if (cost.PayableCost is not { } pay) return "使用不可";
        return pay > projected.Energy ? "エナジー不足" : null;
    }
}
