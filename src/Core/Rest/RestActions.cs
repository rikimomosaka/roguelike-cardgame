using System;
using System.Collections.Immutable;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Rest;

public static class RestActions
{
    public const int HealPercent = 30;

    /// <summary>
    /// 休息を選んだ場合の実結果を、実際の処理と同じレリック補正込みで予測する。
    /// UI はこの結果を表示するだけにし、ゲームルールを重複実装しない。
    /// </summary>
    public static RestHealPreview PreviewHeal(RunState s, DataCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(s);
        ArgumentNullException.ThrowIfNull(catalog);
        if (!s.ActiveRestPending)
            throw new InvalidOperationException("Rest is not pending");

        return CalculateHeal(s, catalog).Preview;
    }

    public static RunState Heal(RunState s, DataCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(s);
        ArgumentNullException.ThrowIfNull(catalog);
        if (!s.ActiveRestPending)
            throw new InvalidOperationException("Rest is not pending");
        if (s.ActiveRestCompleted)
            throw new InvalidOperationException("Rest already completed");

        return CalculateHeal(s, catalog).State;
    }

    public static RunState UpgradeCard(RunState s, int deckIndex, DataCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(s);
        ArgumentNullException.ThrowIfNull(catalog);
        if (!s.ActiveRestPending)
            throw new InvalidOperationException("Rest is not pending");
        if (s.ActiveRestCompleted)
            throw new InvalidOperationException("Rest already completed");
        if (deckIndex < 0 || deckIndex >= s.Deck.Length)
            throw new ArgumentOutOfRangeException(nameof(deckIndex));

        var card = s.Deck[deckIndex];
        if (!CardUpgrade.CanUpgrade(card, catalog))
            throw new InvalidOperationException(
                $"Card at deck[{deckIndex}] (\"{card.Id}\") cannot be upgraded");

        var upgraded = CardUpgrade.Upgrade(card);
        return s with
        {
            Deck = s.Deck.SetItem(deckIndex, upgraded),
            ActiveRestCompleted = true,
        };
    }

    private static (RunState State, RestHealPreview Preview) CalculateHeal(
        RunState s, DataCatalog catalog)
    {
        int baseAmount = (int)Math.Ceiling(s.MaxHp * (HealPercent / 100.0));
        int total = PassiveModifiers.ApplyPassiveRestHealBonus(baseAmount, s, catalog);
        int passiveBonus = total - baseAmount;
        int newHp = Math.Min(s.MaxHp, Math.Max(0, s.CurrentHp + total));
        // デッキのサモンカードも、同じ割合（最大 HP の 30%）だけ回復する。
        var rested = s with
        {
            CurrentHp = newHp,
            ActiveRestCompleted = true,
            Deck = Summons.SummonCards.HealDeckByPercent(s.Deck, catalog, HealPercent),
        };
        var final = NonBattleRelicEffects.ApplyOnRest(rested, catalog);
        return (final, new RestHealPreview(
            s.CurrentHp,
            s.MaxHp,
            HealPercent,
            baseAmount,
            passiveBonus,
            final.CurrentHp,
            final.MaxHp)
        {
            SummonCards = SummonHeals(s.Deck, rested.Deck, catalog),
        });
    }

    /// <summary>
    /// デッキのサモンカードの、休む前と後の HP（デッキの並び順。満タンで変わらないカードも入る）。
    /// 回復の計算はここでやり直さず、回復する前と後のデッキを見比べる。
    /// </summary>
    private static ImmutableArray<SummonRestHeal> SummonHeals(
        ImmutableArray<CardInstance> before, ImmutableArray<CardInstance> after, DataCatalog catalog)
    {
        if (before.IsDefaultOrEmpty) return ImmutableArray<SummonRestHeal>.Empty;
        var heals = ImmutableArray.CreateBuilder<SummonRestHeal>();
        for (int i = 0; i < before.Length && i < after.Length; i++)
        {
            if (!Summons.SummonCards.TryGetHp(catalog, before[i].Id, out int hpBefore, out int maxHp)) continue;
            if (!Summons.SummonCards.TryGetHp(catalog, after[i].Id, out int hpAfter, out _)) continue;
            heals.Add(new SummonRestHeal(i, hpBefore, hpAfter, maxHp));
        }
        return heals.ToImmutable();
    }
}

public sealed record RestHealPreview(
    int CurrentHpBefore,
    int MaxHpBefore,
    int BasePercent,
    int BaseHealAmount,
    int PassiveBonusAmount,
    int CurrentHpAfter,
    int MaxHpAfter)
{
    /// <summary>デッキのサモンカードの HP の動き（デッキの並び順）。</summary>
    public ImmutableArray<SummonRestHeal> SummonCards { get; init; } = ImmutableArray<SummonRestHeal>.Empty;
}

/// <summary>サモンカード 1 枚の、休む前と後の HP。<c>DeckIndex</c> はデッキの中の位置。</summary>
public sealed record SummonRestHeal(int DeckIndex, int HpBefore, int HpAfter, int MaxHp);
