using RoguelikeCardGame.Core;
using System.Collections.Immutable;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Rest;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Run.Cpu;

namespace BalanceRunner;

internal sealed record DeckEntry(string InstanceKey, CardInstance Card);
internal sealed record Snapshot(int Act, int NodeId, int Hp, int MaxHp, int Gold, DeckEntry[] Deck,
    string[] Relics, BackpackState Backpack, RunStatBonuses Bonuses, int DiscardUses, ImmutableArray<PendingBattleEffect> PendingBattleEffects, bool Pending);
internal sealed record Checkpoint(int Order, string Kind, Snapshot State);
internal sealed record HpFlow(int Damage, int Healing, int? Overheal, int MaxHpAdjustment = 0, int Other = 0);
internal sealed record Delta(string Reason, HpFlow Hp, int MaxHpChange, int GoldSpent, int GoldGained,
    DeckEntry[] Added, DeckEntry[] Removed, DeckEntry[] Changed, string[] RelicsAdded, string[] RelicsRemoved,
    PackItem[] ItemsIn, PackItem[] ItemsOut);
internal sealed record Step(int Order, int Act, int NodeId, Delta Delta);
internal sealed record Choice(int Order, DecisionPoint Point, string? Source, ImmutableArray<LegalMove> Options,
    string MoveId, string ReasonCode, ImmutableArray<MoveForecast> Forecasts, Snapshot Before, Delta Delta, int Row, string? MapSummary);

internal sealed class Journal(RunState initial, DataCatalog data)
{
    internal List<Choice> Decisions { get; } = [];
    internal List<BattleRow> Battles { get; } = [];
    internal List<Step> Steps { get; } = [];
    internal List<Checkpoint> Checkpoints { get; } = [];
    private int order;
    private int serial = initial.Deck.Length;
    private DeckEntry[] deck = initial.Deck.Select((c, i) => new DeckEntry($"c{i + 1}", c)).ToArray();

    internal string Key(int i) => deck[i].InstanceKey;
    internal int Serial => serial;

    internal void Restore(DeckEntry[] entries, int lastSerial)
    {
        deck = entries;
        serial = lastSerial;
    }

    internal Snapshot Capture(RunState s) => new(s.CurrentAct, s.CurrentNodeId, s.CurrentHp, s.MaxHp,
        s.Gold, deck, [.. s.Relics], s.Backpack, s.StatBonuses, s.DiscardUsesSoFar, s.PendingBattleEffects,
        s.ActiveReward != null || s.ActiveBattle != null || s.ActiveActStartRelicChoice != null ||
        s.ActiveMerchant != null || s.ActiveRestPending && !s.ActiveRestCompleted ||
        s.ActiveEvent is { ChosenIndex: null } or { HasPendingSelection: true } || s.Backpack.NeedsSorting);

    internal Snapshot Mark(string kind, RunState s)
    {
        var snapshot = Capture(s);
        Checkpoints.Add(new(++order, kind, snapshot));
        return snapshot;
    }

    internal static void VerifyTransition(Snapshot before, Snapshot after)
    {
        if (before.Pending || after.Pending || after.Act != before.Act + 1 || after.Hp != after.MaxHp ||
            after.MaxHp != before.MaxHp || after.Gold != before.Gold || after.Bonuses != before.Bonuses ||
            !after.PendingBattleEffects.SequenceEqual(before.PendingBattleEffects) ||
            after.DiscardUses != before.DiscardUses || !after.Deck.SequenceEqual(before.Deck) ||
            !after.Relics.SequenceEqual(before.Relics) || after.Backpack != before.Backpack)
            throw new InvalidOperationException($"Unsettled or changed carry-over at act {before.Act}");
    }

    // Core は追加を末尾、強化・変化・刻印を同じ位置に反映する。削除時は値でなく元の参照を照合する。
    private void TrackDeck(RunState before, RunState after, IReadOnlyCollection<int>? removed)
    {
        if (before.Deck == after.Deck) return;
        var remaining = deck.Where((_, i) => removed?.Contains(i) != true).ToArray();
        if (after.Deck.Length < remaining.Length)
            remaining = remaining.Where(c => after.Deck.Any(a => ReferenceEquals(a, c.Card))).ToArray();
        deck = after.Deck.Select((c, i) => new DeckEntry(
            i < remaining.Length ? remaining[i].InstanceKey : $"c{++serial}", c)).ToArray();
    }

    internal Step Record(RunState before, RunState after, string reason, LegalMove? move = null,
        HpFlow? battle = null, IReadOnlyCollection<int>? removed = null)
    {
        var old = deck;
        TrackDeck(before, after, removed);
        var hp = battle ?? NonBattleHp(before, after, move);
        int net = after.Gold - before.Gold;
        int paid = Math.Max(-net, move?.Price ?? 0);
        var delta = new Delta(reason, hp, after.MaxHp - before.MaxHp, paid, net + paid,
            deck.ExceptBy(old.Select(c => c.InstanceKey), c => c.InstanceKey).ToArray(),
            old.ExceptBy(deck.Select(c => c.InstanceKey), c => c.InstanceKey).ToArray(),
            deck.Where(c => old.Any(o => o.InstanceKey == c.InstanceKey && o.Card != c.Card)).ToArray(),
            [.. after.Relics.Except(before.Relics)], [.. before.Relics.Except(after.Relics)],
            [.. after.Backpack.Items.Where(a => !before.Backpack.Items.Any(b => SameItem(a, b)))],
            [.. before.Backpack.Items.Where(b => !after.Backpack.Items.Any(a => SameItem(a, b)))]);
        var step = new Step(++order, after.CurrentAct, after.CurrentNodeId, delta);
        Steps.Add(step);
        return step;
    }

    private static bool SameItem(PackItem a, PackItem b) =>
        a.Id == b.Id && a.DefinitionId == b.DefinitionId && a.Card == b.Card;

    private HpFlow NonBattleHp(RunState before, RunState after, LegalMove? move)
    {
        int net = after.CurrentHp - before.CurrentHp;
        int max = after.MaxHp - before.MaxHp;
        int adjustment = max > 0 ? max : Math.Min(0, after.MaxHp - before.CurrentHp);
        int overflow = 0, damage = 0, healing = 0;
        if (move?.Kind == "heal")
        {
            var preview = RestActions.PreviewHeal(before, data);
            overflow = Math.Max(0, preview.BaseHealAmount + preview.PassiveBonusAmount - net);
        }
        if (move?.Kind == "event-choice")
        {
            // 上限で失われた量だけ、公開済みの回復効果を空のHPにも適用して測る。
            // 抽選は再実行しない。最大HP変更との順序（全快してから最大HP低下など）も保持。
            var state = before;
            adjustment = 0;
            foreach (var effect in before.ActiveEvent!.Choices[int.Parse(move.Id)].Effects)
            {
                if (effect is not (EventEffect.Heal or EventEffect.HealPercent or EventEffect.FullHeal or
                    EventEffect.GainMaxHp or EventEffect.LoseMaxHp or EventEffect.TakeDamage or EventEffect.TakeDamagePercent))
                    continue;
                RunState Probe(RunState s) => EventResolver.ApplyChoice(s with
                    { ActiveEvent = new("measure", [new("", null, [effect])]) }, 0, data, new SequentialRng(1));
                var next = Probe(state);
                if (effect is EventEffect.Heal or EventEffect.HealPercent)
                    overflow += Probe(state with { CurrentHp = 0 }).CurrentHp - (next.CurrentHp - state.CurrentHp);
                int change = next.CurrentHp - state.CurrentHp;
                if (effect is EventEffect.LoseMaxHp or EventEffect.GainMaxHp) adjustment += change;
                else if (change < 0) damage -= change;
                else healing += change;
                state = next;
            }
            // 抽選結果や取得レリックの分は確定後の値から補う。
            adjustment += after.MaxHp - state.MaxHp;
        }
        int rest = net - adjustment - healing + damage;
        return new(damage + Math.Max(0, -rest), healing + Math.Max(0, rest), overflow, adjustment);
    }
}
