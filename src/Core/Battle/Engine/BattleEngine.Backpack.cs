using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

// 個体番号は本人の盤面内だけで一意。調合で同じ番号の中身が変わるので入力全体を保持する。
public sealed record CpuBackpackInput(string ParticipantId, string ActorId, int? Slot,
    PackItem First, PackItem? Second = null)
{
    internal static CpuBackpackInput Of(BattleParticipantState owner, PackItem first, PackItem? second = null) =>
        new(owner.ParticipantId, owner.ActorInstanceId, owner.OwnerPlayerSlot, first, second);

    internal bool Matches(BattleParticipantState owner) =>
        owner.ParticipantId == ParticipantId && owner.ActorInstanceId == ActorId && owner.OwnerPlayerSlot == Slot
        && owner.Backpack.Items.Contains(First) && (Second == null || owner.Backpack.Items.Contains(Second));
}

public static partial class BattleEngine
{
    public static BattleState MixPotions(BattleState state, string participantId, int first, int second,
        IRng rng, DataCatalog catalog)
    {
        if (!BattleParticipantAccess.TryGet(state, participantId, out var owner)
            || owner.ControllerKind != BattleParticipantControllerKind.Human)
            throw new InvalidOperationException("今は調合できません。");
        return MixCore(state, owner, first, second, rng, catalog);
    }

    internal static bool CanMix(BattleState state, BattleParticipantState owner, DataCatalog catalog) =>
        state.Phase == BattlePhase.PlayerInput
        && state.Outcome == State.BattleOutcome.Pending
        && owner.CharacterId == catalog.Alchemist && !owner.Backpack.HasOutside
        && owner.PendingCardPlay == null && !owner.IsReady && IsParticipantActorAlive(state, owner);

    private static BattleState MixCore(BattleState state, BattleParticipantState owner, int first, int second,
        IRng rng, DataCatalog catalog)
    {
        if (!CanMix(state, owner, catalog)) throw new InvalidOperationException("今は調合できません。");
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
        state = ChargeRules.EnterHand(state, actor, card, catalog);
        card = BattleStatusRules.ApplyConfusionOnHandEntry(projected, card, rng, actor);
        return IncrementActionRevision(BattleParticipantAccess.Replace(state, owner with
        {
            Backpack = owner.Backpack.Remove(itemId),
            Hand = owner.Hand.Add(card),
        }));
    }

    internal static bool CanCommitBackpack(BattleState state, string participantId, CpuBackpackInput input,
        DataCatalog catalog) =>
        BattleParticipantAccess.TryGet(state, participantId, out var owner)
        && owner.ControllerKind == BattleParticipantControllerKind.Cpu && input.Matches(owner)
        && !owner.IsReady && owner.PendingCardPlay == null && IsParticipantActorAlive(state, owner)
        && (input.Second == null || (CanMix(state, owner, catalog)
            && Potions.Alchemy.Preview(input.First, input.Second, catalog) is { } recipe
            && (!recipe.Draw || !owner.AlchemyPool.IsDefaultOrEmpty)));

    internal static (BattleState, IReadOnlyList<BattleEvent>) CommitCpuBackpackAction(
        BattleState state, string participantId, CpuBackpackInput input, int? enemy, int? ally, IRng rng, DataCatalog catalog)
    {
        if (!CanCommitBackpack(state, participantId, input, catalog))
            throw new InvalidOperationException("使用者または品が変わりました。");
        return ApplyBackpack(state, participantId, input, enemy, ally, rng, catalog);
    }

    internal static BattleState TryBackpackForSearch(BattleState state, string participantId,
        CpuBackpackInput input, int? enemy, int? ally, CpuSearchRng rng, DataCatalog catalog) =>
        ApplyBackpack(state, participantId, input, enemy, ally, rng, catalog).Item1;

    private static (BattleState, IReadOnlyList<BattleEvent>) ApplyBackpack(
        BattleState state, string participantId, CpuBackpackInput input, int? enemy, int? ally, IRng rng, DataCatalog catalog)
    {
        if (!BattleParticipantAccess.TryGet(state, participantId, out var owner) || !input.Matches(owner))
            throw new InvalidOperationException("使用者または品が変わりました。");
        int itemId = input.First.Id;
        if (input.Second is { } second)
            return (MixCore(state, owner, itemId, second.Id, rng, catalog), []);
        return input.First.Card == null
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
            if (potion.UseLimit?.Remaining(projected, actor, "potion:" + potion.Id) is > 0 and int left)
                return $"あと{left}ターン";
            return PotionUsageTracker.HasReachedLimit(projected, potion.Id, potion.UsesPerTurn)
                ? "このターンの使用上限です" : null;
        }
        if (!catalog.TryGetCard(item.DefinitionId, out _)) return "不明なカード";
        return projected.Hand.Length >= EffectApplier.ResolveHandLimit(projected, actor, catalog)
            ? "手札がいっぱいです" : null;
    }
}
