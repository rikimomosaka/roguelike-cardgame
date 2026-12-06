using System.Collections.Immutable;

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
