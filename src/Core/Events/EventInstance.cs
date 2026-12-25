using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Events;

/// <summary>RunState に保持される「現在解決中のイベント」スナップショット。</summary>
/// <remarks>
/// 選択後に「プレイヤーが選ぶ」効果（カードの削除・強化やレリックの選択など）があると、
/// PendingCardSelection / PendingRelicSelection に保留し、残りの効果を PendingEffects に積んで止まる。
/// 選び終わると残りの効果を続けて適用する。保留が残っている間はイベントを閉じられない。
/// </remarks>
public sealed record EventInstance(
    string EventId,
    ImmutableArray<EventChoice> Choices,
    int? ChosenIndex = null)
{
    public static EventInstance Create(EventDefinition definition, IRng rng) =>
        new(definition.Id, definition.Choices.Select(choice => PriceChoice(choice, rng)).ToImmutableArray());

    private static EventChoice PriceChoice(EventChoice choice, IRng rng)
    {
        // 商品・工房・占いの代金だけを抽選し、賭け金やお供えは固定する。
        if (!choice.Effects.Any(e => e is EventEffect.GainPotion or EventEffect.UpgradePotion
                or EventEffect.ExpandBackpack or EventEffect.GainRelic or EventEffect.GainRelicRandom)
            || choice.Effects.OfType<EventEffect.PayGold>().FirstOrDefault() is not { } cost)
            return choice;

        int price = GoldAmounts.RollPrice(cost.Amount, rng);
        EventCondition UpdateCost(EventCondition condition) => condition switch
        {
            EventCondition.MinGold min when min.Amount == cost.Amount => new EventCondition.MinGold(price),
            EventCondition.All all => new EventCondition.All(all.Conditions.Select(UpdateCost).ToImmutableArray()),
            _ => condition,
        };
        return choice with
        {
            Label = choice.Label.Replace($"{cost.Amount} ゴールド", $"{price} ゴールド")
                                .Replace($"{cost.Amount}ゴールド", $"{price}ゴールド"),
            Condition = choice.Condition is null ? null : UpdateCost(choice.Condition),
            Effects = choice.Effects.Replace(cost, new EventEffect.PayGold(price)),
        };
    }

    /// <summary>多段イベントで差し替えた本文（null なら定義の StartMessage）。</summary>
    public string? Message { get; init; }

    /// <summary>確率分岐で決まった結果文（null なら選んだ選択肢の ResultMessage）。</summary>
    public string? ResultMessage { get; init; }

    public EventPendingCardSelection? PendingCardSelection { get; init; }

    public EventPendingRelicSelection? PendingRelicSelection { get; init; }

    /// <summary>保留の選択が終わった後に続けて適用する効果。</summary>
    public ImmutableArray<EventEffect> PendingEffects { get; init; } = ImmutableArray<EventEffect>.Empty;

    /// <summary>効果を全て適用し終えたら差し替える次の段（多段イベント）。</summary>
    public EventEffect.Continue? NextStep { get; init; }

    /// <summary>
    /// パーティで 1 つの答えにそろえるイベント（戦闘が始まる選択肢を持つ物）での、このメンバーの票。
    /// 全員の票がそろうまでは確定しない（<c>PartyNodeFlow.VoteEventChoice</c>）。
    /// </summary>
    public int? VoteIndex { get; init; }

    public bool HasPendingSelection => PendingCardSelection is not null || PendingRelicSelection is not null;
}

/// <summary>デッキから Count 枚選んで Operation を行う保留。</summary>
public sealed record EventPendingCardSelection(
    EventDeckOperation Operation,
    int Count,
    EventCardFilter? Filter = null,
    Cards.DeckCardAugment? Engrave = null);

/// <summary>レリックを 1 つ選ぶ保留（Lose=true なら手放すものを選ぶ）。</summary>
public sealed record EventPendingRelicSelection(
    bool Lose,
    ImmutableArray<string> RelicIds);
