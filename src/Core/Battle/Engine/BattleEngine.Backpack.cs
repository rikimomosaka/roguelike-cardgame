using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

public static partial class BattleEngine
{
    public static BattleState MixPotions(BattleState state, string participantId, int first, int second,
        IRng rng, DataCatalog catalog)
    {
        if (state.Phase != BattlePhase.PlayerInput
            || !BattleParticipantAccess.TryGet(state, participantId, out var owner)
            || owner.CharacterId != Potions.Alchemy.Character || owner.Backpack.HasOutside
            || owner.ControllerKind != BattleParticipantControllerKind.Human
            || owner.PendingCardPlay != null || owner.IsReady || !IsParticipantActorAlive(state, owner))
            throw new InvalidOperationException("今は調合できません。");
        var bag = Potions.Alchemy.Mix(owner.Backpack, first, second, owner.AlchemyPool, rng, catalog);
        return IncrementActionRevision(BattleParticipantAccess.Replace(state, owner with { Backpack = bag }));
    }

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

    public static BattleState AddBackpackCardToHand(
        BattleState state, string participantId, int itemId, IRng rng, DataCatalog catalog)
    {
        if (state.Phase != BattlePhase.PlayerInput
            || !BattleParticipantAccess.TryGet(state, participantId, out var owner)
            || owner.PendingCardPlay != null)
            throw new InvalidOperationException("今は手札に加えられません。");
        RejectIfParticipantReady(state, participantId, nameof(AddBackpackCardToHand));
        var actor = FindLivingParticipantCaster(state, owner.ActorInstanceId, allowEnemy: false);
        var item = owner.Backpack.Get(itemId);
        var card = BackpackCard(item, participantId);
        var projected = BattleParticipantAccess.ProjectToRoot(state, participantId);
        if (BackpackRestriction(projected, actor, item, catalog) is { } reason)
            throw new InvalidOperationException(reason);

        // ドローでも使用でもない。手札に入る時の混乱だけを適用する。
        card = BattleStatusRules.ApplyConfusionOnHandEntry(projected, card, rng, actor);
        return IncrementActionRevision(BattleParticipantAccess.Replace(state, owner with
        {
            Backpack = owner.Backpack.Remove(itemId),
            Hand = owner.Hand.Add(card),
        }));
    }

    internal static (BattleState, IReadOnlyList<BattleEvent>) ApplyCpuBackpackAction(
        BattleState state, string participantId, int itemId, int? enemy, int? ally, IRng rng, DataCatalog catalog)
    {
        if (!BattleParticipantAccess.TryGet(state, participantId, out var owner))
            throw new InvalidOperationException("使用者が見つかりません。");
        return owner.Backpack.Get(itemId).Card == null
            ? UsePotion(state, participantId, itemId, enemy, ally, rng, catalog)
            : (AddBackpackCardToHand(state, participantId, itemId, rng, catalog), []);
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
        if (!catalog.TryGetCard(item.DefinitionId, out _)) return "不明なカード";
        return projected.Hand.Length >= EffectApplier.ResolveHandLimit(projected, actor, catalog)
            ? "手札がいっぱいです" : null;
    }
}
