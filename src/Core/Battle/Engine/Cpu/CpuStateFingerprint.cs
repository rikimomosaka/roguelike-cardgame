using System;
using System.Collections.Immutable;
using RoguelikeCardGame.Core.Battle.State;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// CPU の探索用の「状態の指紋」（64 ビットのハッシュ）。使い道は 3 つ:
/// 探索の中で同じ状態へ別の順番で着いたのを見分ける／計画どおりに進んだかを確かめる（外れたら計画し直す）／探索用の乱数の種。
/// 山札・捨札・除外は「何が入っているか」だけを数え、並び順は入れない（CPU は山札の順番を知らない前提なので、
/// 順番が違うだけの状態は同じ指紋になる）。操作の通し番号・READY・CPU の手数のように、進み方で変わるだけの値も入れない。
/// プロセスごとに変わる string.GetHashCode は使わない（同じ状態からは、いつ動かしても同じ計画になる）。
/// </summary>
internal static class CpuStateFingerprint
{
    private const ulong OffsetBasis = 14695981039346656037UL;
    private const ulong Prime = 1099511628211UL;

    // visibleTo を省略した内部照合用の値は探索乱数に渡さない。
    public static ulong Compute(BattleState state, string? visibleTo = null, bool enemyView = false)
    {
        ulong hash = OffsetBasis;
        Add(ref hash, state.Turn);
        Add(ref hash, (int)state.Phase);
        Add(ref hash, (int)state.Outcome);
        Add(ref hash, state.NextGeneratedCardOrdinal);
        if (state.RescueUsed) Add(ref hash, "rescue");

        foreach (var actor in state.Allies) AddActor(ref hash, actor);
        Add(ref hash, 0x5EAD);
        foreach (var actor in state.Enemies) AddActor(ref hash, actor);

        if (!enemyView)
        {
            if (!state.RelicUsesThisTurn.IsEmpty)
                foreach (var (key, count) in state.RelicUsesThisTurn.OrderBy(x => x.Key, StringComparer.Ordinal))
                {
                    Add(ref hash, key);
                    Add(ref hash, count);
                }
            foreach (var participant in BattleParticipantAccess.EffectiveParticipants(state))
                AddParticipant(ref hash, participant, visibleTo);
        }
        Add(ref hash, 0xE0E0);
        if ((visibleTo == null || enemyView) && !state.EnemyParticipants.IsDefaultOrEmpty)
        {
            foreach (var participant in state.EnemyParticipants)
                if (visibleTo == null || participant.ParticipantId == visibleTo)
                    AddParticipant(ref hash, participant, visibleTo);
        }
        Add(ref hash, state.PendingTurnResolution is null ? 0 : 1);
        return hash;
    }

    private static void AddActor(ref ulong hash, CombatActor actor)
    {
        Add(ref hash, actor.InstanceId);
        Add(ref hash, actor.DefinitionId);
        if (actor.GuardTargetInstanceId is { } guarded) Add(ref hash, guarded);
        // 追加前の戦闘では公開情報から作る探索用シードも変えない。
        if (actor.JustGuardCount > 0)
        {
            Add(ref hash, "justGuard");
            Add(ref hash, actor.JustGuardCount);
        }
        if (actor.Charge > 0) Add(ref hash, actor.Charge);
        if (actor.MarkTriggered) Add(ref hash, "markHit");
        Add(ref hash, actor.CurrentHp);
        Add(ref hash, actor.MaxHp);
        Add(ref hash, actor.Block.Sum);
        Add(ref hash, actor.Block.AddCount);
        Add(ref hash, actor.Block.Fixed);
        if (actor.NextAttackBlockLimit > 0)
        {
            Add(ref hash, "nextAttackBlock");
            Add(ref hash, actor.NextAttackBlockLimit);
        }
        if (actor.BlockReserve > 0) Add(ref hash, actor.BlockReserve);
        if (actor.PreserveBlockThisTurn) Add(ref hash, "preserveBlock");
        AddPool(ref hash, actor.AttackSingle);
        AddPool(ref hash, actor.AttackRandom);
        AddPool(ref hash, actor.AttackAll);
        // 状態異常は並び順に意味が無いので、足し合わせて順番によらない値にする。
        ulong statuses = 0;
        foreach (var status in actor.Statuses)
        {
            ulong one = OffsetBasis;
            Add(ref one, status.Key);
            Add(ref one, status.Value);
            statuses += one;
        }
        Add(ref hash, statuses);
        Add(ref hash, (int)actor.Phase);
        Add(ref hash, actor.PhaseExitPending ? 1 : 0);
        Add(ref hash, actor.AttackPower);
        Add(ref hash, actor.DefensePower);
        Add(ref hash, actor.ExecutionStrengthBonus);
        Add(ref hash, actor.RemainingLifetimeTurns ?? -1);
        Add(ref hash, actor.PlannedEffects.IsDefault ? 0 : actor.PlannedEffects.Length);
        if (!actor.PlannedEffects.IsDefaultOrEmpty)
        {
            foreach (var planned in actor.PlannedEffects)
            {
                Add(ref hash, planned.Effect.Action);
                Add(ref hash, planned.Effect.Amount);
                Add(ref hash, (int)planned.Effect.Scope);
                Add(ref hash, planned.Source.DefinitionId ?? string.Empty);
            }
        }
    }

    private static void AddPool(ref ulong hash, AttackPool pool)
    {
        var hits = pool.Hits;
        Add(ref hash, hits.IsDefault ? 0 : hits.Length);
        if (hits.IsDefaultOrEmpty) return;
        foreach (var hit in hits)
        {
            Add(ref hash, hit.Amount);
            Add(ref hash, hit.TargetInstanceId ?? string.Empty);
        }
    }

    private static void AddParticipant(ref ulong hash, BattleParticipantState participant, string? visibleTo)
    {
        Add(ref hash, participant.ParticipantId);
        Add(ref hash, participant.Energy);
        Add(ref hash, participant.EnergyPerTurn);
        Add(ref hash, participant.DrawPerTurn);
        Add(ref hash, participant.TargetAllyIndex ?? -1);
        Add(ref hash, participant.TargetEnemyIndex ?? -1);
        Add(ref hash, participant.ComboCount);
        Add(ref hash, participant.MaxComboThisTurn);
        Add(ref hash, participant.ComboGauge);
        Add(ref hash, participant.LastPlayedOrigCost ?? -1);
        Add(ref hash, participant.NextCardComboFreePass ? 1 : 0);
        Add(ref hash, participant.WildUsedInCurrentCombo ? 1 : 0);
        Add(ref hash, participant.CardUseLockedThisTurn ? 1 : 0);
        Add(ref hash, participant.ComboCarryoverPending ? 1 : 0);
        Add(ref hash, participant.LastFinisherRecordLocked ? 1 : 0);
        // 使ったカードの記録: 残光が再実行する攻撃・終撃で保存するコンボ中のアタック・再演が写す直前のカードは、
        // 使った順番で変わる。順番が違えば別の状態として数える（同じにすると、別の順番の読みを 1 つに潰してしまう）。
        AddHistory(ref hash, participant.LastFinisherRecord, int.MaxValue);
        AddHistory(ref hash, participant.CurrentComboCardHistory, int.MaxValue);
        AddHistory(ref hash, participant.RepriseEligibleHistory, 8);
        Add(ref hash, participant.PlayedCardHistoryThisTurn.IsDefault ? 0 : participant.PlayedCardHistoryThisTurn.Length);
        Add(ref hash, participant.ArmedContingencies.IsDefault ? 0 : participant.ArmedContingencies.Length);
        Add(ref hash, participant.PendingCardPlay is null ? 0 : 1);

        // 手札は並び順も入れる（手札の番号で使うカードを指すため）。
        Add(ref hash, participant.Hand.IsDefault ? 0 : participant.Hand.Length);
        if (!participant.Hand.IsDefaultOrEmpty)
        {
            foreach (var card in participant.Hand)
                Add(ref hash, CardHash(card));
        }
        Add(ref hash, Unordered(participant.DrawPile));
        Add(ref hash, Unordered(participant.DiscardPile));
        Add(ref hash, Unordered(participant.ExhaustPile));
        Add(ref hash, Unordered(participant.SummonHeld));
        Add(ref hash, Unordered(participant.PowerCards));
        if (participant.Backpack.Width != 3 || participant.Backpack.Height != 3)
        {
            Add(ref hash, participant.Backpack.Width);
            Add(ref hash, participant.Backpack.Height);
        }
        if (participant.Backpack.NextId != 1) Add(ref hash, participant.Backpack.NextId);
        if ((visibleTo == null || visibleTo == participant.ParticipantId) && !participant.AlchemyPool.IsDefaultOrEmpty)
            foreach (var id in participant.AlchemyPool) Add(ref hash, id);
        foreach (var item in participant.Backpack.Items)
        {
            Add(ref hash, item.Id);
            Add(ref hash, item.DefinitionId);
            Add(ref hash, item.Shape);
            Add(ref hash, item.Position?.X ?? -1);
            Add(ref hash, item.Position?.Y ?? -1);
            Add(ref hash, item.Consumable ? 1 : 0);
            if (item.Brewed) Add(ref hash, "brewed");
            if (item.Card is not { } stored) continue;
            Add(ref hash, stored.Upgraded ? 1 : 0);
            foreach (var mark in stored.EffectiveAugments)
            {
                Add(ref hash, mark.KeywordId ?? string.Empty);
                Add(ref hash, mark.Count);
                Add(ref hash, mark.EffectJson ?? string.Empty);
            }
        }

        ulong uses = 0;
        foreach (var use in participant.PotionUsesThisTurn)
        {
            ulong one = OffsetBasis;
            Add(ref one, "potion");
            Add(ref one, use.Key);
            Add(ref one, use.Value);
            uses += one;
        }
        foreach (var use in participant.CardUsesThisTurn)
        {
            ulong one = OffsetBasis;
            Add(ref one, use.Key);
            Add(ref one, use.Value);
            uses += one;
        }
        foreach (var use in participant.CharacterSkillUsesThisTurn)
        {
            ulong one = OffsetBasis;
            Add(ref one, "skill");
            Add(ref one, use.Key);
            Add(ref one, use.Value);
            uses += one;
        }
        foreach (var use in participant.CharacterTraitUsesThisTurn)
        {
            ulong one = OffsetBasis;
            Add(ref one, "trait");
            Add(ref one, use.Key);
            Add(ref one, use.Value);
            uses += one;
        }
        Add(ref hash, uses);
    }

    /// <summary>使ったカードの記録（新しい方から最大 tail 件）を、順番ごと入れる。</summary>
    private static void AddHistory(
        ref ulong hash, ImmutableArray<PlayedCardEffectSnapshot> history, int tail)
    {
        if (history.IsDefaultOrEmpty)
        {
            Add(ref hash, 0);
            return;
        }
        Add(ref hash, history.Length);
        int start = tail >= history.Length ? 0 : history.Length - tail;
        for (int i = start; i < history.Length; i++)
        {
            var snapshot = history[i];
            Add(ref hash, snapshot.CardDefinitionId);
            Add(ref hash, snapshot.IsUpgraded ? 1 : 0);
            Add(ref hash, snapshot.PaidCost);
        }
    }

    /// <summary>並び順によらない、カードの集まりの値（枚数も入る）。</summary>
    private static ulong Unordered(ImmutableArray<BattleCardInstance> cards)
    {
        if (cards.IsDefaultOrEmpty) return 0;
        ulong total = (ulong)cards.Length * Prime;
        foreach (var card in cards)
            total += CardHash(card);
        return total;
    }

    private static ulong CardHash(BattleCardInstance card)
    {
        ulong hash = OffsetBasis;
        Add(ref hash, card.InstanceId);
        Add(ref hash, card.CardDefinitionId);
        if (card.KeigyoUses > 0)
        {
            Add(ref hash, "keigyo");
            Add(ref hash, card.KeigyoUses);
        }
        if (card.IntrinsicExhaust) Add(ref hash, "exhaust");
        if (card.Consumable) Add(ref hash, 1);
        Add(ref hash, card.IsUpgraded ? 1 : 0);
        Add(ref hash, card.CostOverride ?? -1);
        foreach (var modifier in card.EffectiveCostModifiers)
        {
            Add(ref hash, modifier.Amount);
            Add(ref hash, (int)modifier.Duration);
        }
        foreach (var augment in card.EffectiveAugments)
        {
            Add(ref hash, augment.Kind);
            Add(ref hash, augment.KeywordId);
            Add(ref hash, augment.Count);
            if (augment.Effect is { } effect)
            {
                Add(ref hash, effect.Action);
                Add(ref hash, effect.Amount);
            }
        }
        // 足し合わせた時に偏らないよう、最後にかき混ぜる。
        hash ^= hash >> 33;
        hash *= 0xFF51AFD7ED558CCDUL;
        hash ^= hash >> 33;
        return hash;
    }

    private static void Add(ref ulong hash, int value)
    {
        unchecked
        {
            hash ^= (uint)value;
            hash *= Prime;
        }
    }

    private static void Add(ref ulong hash, long value)
    {
        unchecked
        {
            hash ^= (ulong)value;
            hash *= Prime;
        }
    }

    private static void Add(ref ulong hash, ulong value)
    {
        unchecked
        {
            hash ^= value;
            hash *= Prime;
        }
    }

    private static void Add(ref ulong hash, string value)
    {
        unchecked
        {
            foreach (char c in value)
            {
                hash ^= c;
                hash *= Prime;
            }
            // 文字列の区切り（"ab"+"c" と "a"+"bc" を分ける）。
            hash ^= 0xFF;
            hash *= Prime;
        }
    }
}
