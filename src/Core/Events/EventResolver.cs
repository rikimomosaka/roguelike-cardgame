using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Events;

/// <summary>
/// イベントの選択と効果の適用。効果は先頭から順に適用し、プレイヤーが選ぶ効果に当たったら
/// 保留にして止まる（<see cref="SelectCards"/> / <see cref="ChooseRelic"/> で続きを適用する）。
/// </summary>
public static class EventResolver
{
    /// <summary>「？」マスの中身を変えられる種類（ボス・スタート等は不可）。</summary>
    public static readonly ImmutableArray<TileKind> AssignableUnknownKinds = ImmutableArray.Create(
        TileKind.Enemy, TileKind.Elite, TileKind.Merchant, TileKind.Rest, TileKind.Treasure, TileKind.Event);

    public static RunState ApplyChoice(
        RunState s, int choiceIndex, DataCatalog catalog, IRng rng)
    {
        if (s.ActiveEvent is null) throw new InvalidOperationException("No active event");
        var inst = s.ActiveEvent;
        if (inst.ChosenIndex is not null) throw new InvalidOperationException("Event already resolved");
        if (choiceIndex < 0 || choiceIndex >= inst.Choices.Length)
            throw new ArgumentOutOfRangeException(nameof(choiceIndex));
        var choice = inst.Choices[choiceIndex];
        if (choice.Condition is not null && !choice.Condition.IsSatisfied(s, catalog))
            throw new InvalidOperationException($"Condition not met for choice {choiceIndex}");

        var chosen = inst with
        {
            ChosenIndex = choiceIndex,
            ResultMessage = null,
            PendingEffects = ImmutableArray<EventEffect>.Empty,
            NextStep = null,
        };
        return Run(s with { ActiveEvent = chosen }, choice.Effects, catalog, rng);
    }

    /// <summary>保留中のカード選択に答える。選べるカードが Count 枚未満なら、選べる全てを選ぶ。</summary>
    public static RunState SelectCards(
        RunState s, IReadOnlyList<int> deckIndices, DataCatalog catalog, IRng rng)
    {
        ArgumentNullException.ThrowIfNull(deckIndices);
        var inst = s.ActiveEvent ?? throw new InvalidOperationException("No active event");
        var pending = inst.PendingCardSelection
            ?? throw new InvalidOperationException("No pending card selection");
        var eligible = EligibleDeckIndices(s, pending.Operation, pending.Filter, catalog, pending.Engrave);
        int required = Math.Min(pending.Count, eligible.Length);
        var picked = deckIndices.Distinct().ToArray();
        if (picked.Length != deckIndices.Count)
            throw new InvalidOperationException("Duplicate deck index");
        if (picked.Length != required)
            throw new InvalidOperationException($"Select exactly {required} card(s)");
        foreach (int index in picked)
        {
            if (!eligible.Contains(index))
                throw new ArgumentOutOfRangeException(nameof(deckIndices), $"deck[{index}] cannot be selected");
        }

        s = ApplyDeckOperation(s, pending.Operation, picked, catalog, rng, pending.Engrave);
        var remaining = inst.PendingEffects;
        s = s with
        {
            ActiveEvent = s.ActiveEvent! with
            {
                PendingCardSelection = null,
                PendingEffects = ImmutableArray<EventEffect>.Empty,
            },
        };
        return Run(s, remaining, catalog, rng);
    }

    /// <summary>保留中のレリック選択（入手 / 手放す）に答える。</summary>
    public static RunState ChooseRelic(RunState s, string relicId, DataCatalog catalog, IRng rng)
    {
        ArgumentNullException.ThrowIfNull(relicId);
        var inst = s.ActiveEvent ?? throw new InvalidOperationException("No active event");
        var pending = inst.PendingRelicSelection
            ?? throw new InvalidOperationException("No pending relic selection");
        if (!pending.RelicIds.Contains(relicId, StringComparer.Ordinal))
            throw new ArgumentOutOfRangeException(nameof(relicId), $"relic \"{relicId}\" is not offered");

        s = pending.Lose ? RemoveRelic(s, relicId) : AddRelic(s, relicId, catalog);
        var remaining = inst.PendingEffects;
        s = s with
        {
            ActiveEvent = s.ActiveEvent! with
            {
                PendingRelicSelection = null,
                PendingEffects = ImmutableArray<EventEffect>.Empty,
            },
        };
        return Run(s, remaining, catalog, rng);
    }

    /// <summary>デッキ操作の対象にできるカードの位置。</summary>
    public static ImmutableArray<int> EligibleDeckIndices(
        RunState s, EventDeckOperation operation, EventCardFilter? filter, DataCatalog catalog,
        DeckCardAugment? engrave = null) =>
        Enumerable.Range(0, s.Deck.Length)
            .Where(i => EventCardFilters.IsEligible(s.Deck[i], operation, filter, catalog, engrave))
            .ToImmutableArray();

    // ---------------------------------------------------------------- 効果の列

    private static RunState Run(
        RunState s, ImmutableArray<EventEffect> effects, DataCatalog catalog, IRng rng)
    {
        var queue = new List<EventEffect>(effects.IsDefault ? ImmutableArray<EventEffect>.Empty : effects);
        string? battleEncounterId = null;
        while (queue.Count > 0)
        {
            var effect = queue[0];
            queue.RemoveAt(0);
            switch (effect)
            {
                case EventEffect.Chance chance:
                {
                    var outcome = PickOutcome(chance.Outcomes, rng);
                    if (outcome is null) break;
                    if (!string.IsNullOrEmpty(outcome.ResultMessage))
                        s = s with { ActiveEvent = s.ActiveEvent! with { ResultMessage = outcome.ResultMessage } };
                    if (!outcome.Effects.IsDefaultOrEmpty)
                        queue.InsertRange(0, outcome.Effects);
                    break;
                }
                case EventEffect.Continue next:
                    s = s with { ActiveEvent = s.ActiveEvent! with { NextStep = next } };
                    break;
                case EventEffect.StartBattle battle:
                    // 戦闘はイベントを終わらせるので、他の効果を全て適用した最後に始める。
                    battleEncounterId = battle.EncounterId;
                    break;
                default:
                    s = Apply(s, effect, catalog, rng);
                    break;
            }

            if (s.ActiveEvent is { HasPendingSelection: true })
            {
                if (battleEncounterId is not null)
                    queue.Add(new EventEffect.StartBattle(battleEncounterId));
                return s with { ActiveEvent = s.ActiveEvent with { PendingEffects = queue.ToImmutableArray() } };
            }
        }

        if (s.ActiveEvent?.NextStep is { } step)
        {
            s = s with
            {
                ActiveEvent = s.ActiveEvent with
                {
                    Choices = step.Choices,
                    ChosenIndex = null,
                    Message = step.Message,
                    ResultMessage = null,
                    NextStep = null,
                },
            };
        }

        if (battleEncounterId is not null && s.CurrentHp > 0)
            s = StartBattle(s, battleEncounterId, catalog);
        return s;
    }

    private static EventOutcome? PickOutcome(ImmutableArray<EventOutcome> outcomes, IRng rng)
    {
        if (outcomes.IsDefaultOrEmpty) return null;
        int total = outcomes.Sum(o => Math.Max(0, o.Weight));
        if (total <= 0) return null;
        int roll = rng.NextInt(0, total);
        foreach (var outcome in outcomes)
        {
            int weight = Math.Max(0, outcome.Weight);
            if (roll < weight) return outcome;
            roll -= weight;
        }
        return outcomes[^1];
    }

    private static RunState Apply(RunState s, EventEffect eff, DataCatalog catalog, IRng rng)
    {
        switch (eff)
        {
            case EventEffect.GainGold gg:
                return s with { Gold = s.Gold + gg.Amount };
            case EventEffect.PayGold pg:
                return s with { Gold = Math.Max(0, s.Gold - pg.Amount) };
            case EventEffect.PayGoldPercent pp:
                return s with { Gold = Math.Max(0, s.Gold - GoldAmounts.PercentPayment(s.Gold, pp.Percent)) };
            case EventEffect.Heal h:
                return HealBy(s, h.Amount);
            case EventEffect.HealPercent hp:
                return HealBy(s, PercentOf(s.MaxHp, hp.Percent));
            case EventEffect.FullHeal:
                return s with { CurrentHp = s.MaxHp };
            case EventEffect.TakeDamage td:
                return s with { CurrentHp = Math.Max(0, s.CurrentHp - td.Amount) };
            case EventEffect.TakeDamagePercent tp:
                return s with { CurrentHp = Math.Max(0, s.CurrentHp - PercentOf(s.MaxHp, tp.Percent)) };
            case EventEffect.GainMaxHp gm:
                return s with { MaxHp = s.MaxHp + gm.Amount, CurrentHp = s.CurrentHp + gm.Amount };
            case EventEffect.LoseMaxHp lm:
                int newMax = Math.Max(1, s.MaxHp - lm.Amount);
                return s with { MaxHp = newMax, CurrentHp = Math.Min(newMax, s.CurrentHp) };
            case EventEffect.ModifyStat ms:
                return ModifyStat(s, ms.Stat, ms.Amount);
            case EventEffect.GainRelicRandom gr:
                return GainRelic(s, new EventEffect.GainRelic(EventPickMode.Random, Rarity: gr.Rarity), catalog, rng);
            case EventEffect.GainRelic relic:
                return GainRelic(s, relic, catalog, rng);
            case EventEffect.LoseRelic lose:
                return LoseRelic(s, lose, rng);
            case EventEffect.GrantCardReward reward:
                return GrantCardReward(s, reward, catalog, rng);
            case EventEffect.GainCard gc:
                return GainCard(s, gc, catalog);
            case EventEffect.GainLegendaryConsumable:
                return GainLegendaryConsumable(s, catalog, rng);
            case EventEffect.ModifyDeck deck:
                return ModifyDeck(s, deck, catalog, rng);
            case EventEffect.GainPotion potion:
                return GainPotion(s, potion, catalog, rng);
            case EventEffect.LosePotion lose:
                return LosePotion(s, lose, rng);
            case EventEffect.UpgradePotion upgrade:
                return UpgradePotion(s, upgrade, rng);
            case EventEffect.ExpandBackpack slots:
                return s with { Backpack = s.Backpack.Expand(false, slots.Amount) };
            case EventEffect.NextBattle next:
                return s with
                {
                    PendingBattleEffects = (s.PendingBattleEffects.IsDefault
                        ? ImmutableArray<PendingBattleEffect>.Empty
                        : s.PendingBattleEffects).Add(next.Effect with { Battles = Math.Max(1, next.Effect.Battles) }),
                };
            case EventEffect.RevealMap:
                return s with { UnknownRoomsRevealed = true };
            case EventEffect.SetUnknownRooms set:
                return SetUnknownRooms(s, set.Kind);
            default:
                return s;
        }
    }

    private static int PercentOf(int value, int percent) =>
        percent <= 0 || value <= 0 ? 0 : (int)Math.Ceiling(value * Math.Min(percent, 100) / 100.0);

    private static RunState HealBy(RunState s, int amount) =>
        s with { CurrentHp = Math.Min(s.MaxHp, s.CurrentHp + Math.Max(0, amount)) };

    private static RunState ModifyStat(RunState s, RunStat stat, int amount)
    {
        var b = s.StatBonuses ?? RunStatBonuses.None;
        b = stat switch
        {
            RunStat.Attack => b with { Attack = b.Attack + amount },
            RunStat.Defense => b with { Defense = b.Defense + amount },
            RunStat.Energy => b with { Energy = b.Energy + amount },
            RunStat.Draw => b with { Draw = b.Draw + amount },
            _ => b,
        };
        return s with { StatBonuses = b };
    }

    // ---------------------------------------------------------------- レリック

    /// <summary>入手候補: RelicIds 指定があればその中、なければ通常入手プール。未所持・レア度一致のもの。</summary>
    public static ImmutableArray<string> RelicCandidates(
        RunState s, EventEffect.GainRelic relic, DataCatalog catalog)
    {
        IEnumerable<string> ids = !relic.RelicIds.IsDefaultOrEmpty
            ? relic.RelicIds.Where(id => catalog.Relics.ContainsKey(id))
            : RelicPoolHelper.GetNormalAcquisitionRelics(catalog).Select(r => r.Id);
        return ids
            .Where(id => !s.Relics.Contains(id))
            .Where(id => relic.Rarity is null
                || (catalog.Relics.TryGetValue(id, out var def) && def.Rarity == relic.Rarity))
            .Distinct(StringComparer.Ordinal)
            .OrderBy(id => id, StringComparer.Ordinal)
            .ToImmutableArray();
    }

    private static RunState GainRelic(RunState s, EventEffect.GainRelic relic, DataCatalog catalog, IRng rng)
    {
        if (relic.Mode == EventPickMode.Specific)
        {
            if (relic.RelicId is not { Length: > 0 } id || s.Relics.Contains(id) || !catalog.Relics.ContainsKey(id))
                return s;
            return AddRelic(s, id, catalog);
        }

        var candidates = RelicCandidates(s, relic, catalog);
        if (candidates.IsEmpty) return s;
        if (relic.Mode == EventPickMode.Choose)
        {
            var offered = TakeRandom(candidates, Math.Max(1, relic.Count), rng);
            return s with
            {
                ActiveEvent = s.ActiveEvent! with
                {
                    PendingRelicSelection = new EventPendingRelicSelection(false, offered),
                },
            };
        }
        return AddRelic(s, candidates[rng.NextInt(0, candidates.Length)], catalog);
    }

    private static RunState AddRelic(RunState s, string relicId, DataCatalog catalog)
    {
        var s1 = s with { Relics = s.Relics.Append(relicId).ToList() };
        s1 = NonBattleRelicEffects.ApplyOnPickup(s1, relicId, catalog);
        return BestiaryTracker.NoteRelicsAcquired(s1, new[] { relicId });
    }

    private static RunState RemoveRelic(RunState s, string relicId)
    {
        var list = s.Relics.ToList();
        int index = list.IndexOf(relicId);
        if (index < 0) return s;
        list.RemoveAt(index);
        return s with { Relics = list };
    }

    private static RunState LoseRelic(RunState s, EventEffect.LoseRelic lose, IRng rng)
    {
        if (s.Relics.Count == 0) return s;
        switch (lose.Mode)
        {
            case EventPickMode.Specific:
                return lose.RelicId is { Length: > 0 } id ? RemoveRelic(s, id) : s;
            case EventPickMode.Choose:
                return s with
                {
                    ActiveEvent = s.ActiveEvent! with
                    {
                        PendingRelicSelection = new EventPendingRelicSelection(
                            true, s.Relics.Distinct(StringComparer.Ordinal).ToImmutableArray()),
                    },
                };
            case EventPickMode.All:
                return s with { Relics = new List<string>() };
            default:
                return RemoveRelic(s, s.Relics[rng.NextInt(0, s.Relics.Count)]);
        }
    }

    private static ImmutableArray<string> TakeRandom(ImmutableArray<string> source, int count, IRng rng)
    {
        var pool = source.ToList();
        var picked = ImmutableArray.CreateBuilder<string>();
        while (picked.Count < count && pool.Count > 0)
        {
            int index = rng.NextInt(0, pool.Count);
            picked.Add(pool[index]);
            pool.RemoveAt(index);
        }
        return picked.ToImmutable();
    }

    // ---------------------------------------------------------------- カード

    private static RunState GainCard(RunState s, EventEffect.GainCard gc, DataCatalog catalog)
    {
        for (int i = 0; i < Math.Max(1, gc.Count); i++)
        {
            s = RunDeckActions.AddCardToDeck(s, gc.CardId, catalog);
            int last = s.Deck.Length - 1;
            // AddCardToDeck の後のレリック効果でデッキ末尾が変わることはない（追加は末尾）。
            if (gc.Upgraded && last >= 0 && s.Deck[last].Id == gc.CardId && CardUpgrade.CanUpgrade(s.Deck[last], catalog))
                s = s with { Deck = s.Deck.SetItem(last, CardUpgrade.Upgrade(s.Deck[last])) };
        }
        return BestiaryTracker.NoteCardsSeen(s, new[] { gc.CardId });
    }

    private static RunState GainLegendaryConsumable(RunState s, DataCatalog catalog, IRng rng)
    {
        // ボス報酬のクラス・専用キャラ条件やデッキとの重複除外は適用しない。
        var pool = catalog.Cards.Values
            .Where(card => card.Rarity == CardRarity.Legendary && !card.IsEnemyCard)
            .Select(card => card.Id)
            .OrderBy(id => id, StringComparer.Ordinal)
            .ToArray();
        if (pool.Length == 0) return s;

        var id = pool[rng.NextInt(0, pool.Length)];
        var bag = s.Backpack.FindReceiptSpace(PackShape.Card) is { } position
            ? s.Backpack.ReceiveCard(new(id), Receipt.Stored).Move(s.Backpack.NextId, position)
            : s.Backpack.ReceiveCard(new(id), Receipt.Event);
        return BestiaryTracker.NoteCardsSeen(s with { Backpack = bag }, [id]);
    }

    private static RunState ModifyDeck(RunState s, EventEffect.ModifyDeck deck, DataCatalog catalog, IRng rng)
    {
        var eligible = EligibleDeckIndices(s, deck.Operation, deck.Filter, catalog, deck.Engrave);
        if (eligible.IsEmpty) return s;
        int count = Math.Max(1, deck.Count);
        switch (deck.Mode)
        {
            case EventPickMode.Choose:
                return s with
                {
                    ActiveEvent = s.ActiveEvent! with
                    {
                        PendingCardSelection = new EventPendingCardSelection(deck.Operation, count, deck.Filter, deck.Engrave),
                    },
                };
            case EventPickMode.All:
                return ApplyDeckOperation(s, deck.Operation, eligible, catalog, rng, deck.Engrave);
            default:
            {
                var pool = eligible.ToList();
                var picked = new List<int>();
                while (picked.Count < count && pool.Count > 0)
                {
                    int i = rng.NextInt(0, pool.Count);
                    picked.Add(pool[i]);
                    pool.RemoveAt(i);
                }
                return ApplyDeckOperation(s, deck.Operation, picked, catalog, rng, deck.Engrave);
            }
        }
    }

    private static RunState ApplyDeckOperation(
        RunState s, EventDeckOperation operation, IReadOnlyCollection<int> indices, DataCatalog catalog, IRng rng,
        DeckCardAugment? engrave = null)
    {
        switch (operation)
        {
            case EventDeckOperation.Engrave:
            {
                if (engrave is null) return s;
                var deck = s.Deck;
                foreach (int index in indices)
                {
                    if (EventCardFilters.CanEngrave(deck[index], engrave, catalog))
                        deck = deck.SetItem(index, deck[index].AddAugment(engrave));
                }
                return s with { Deck = deck };
            }
            case EventDeckOperation.Remove:
            {
                var deck = s.Deck;
                foreach (int index in indices.OrderByDescending(i => i))
                    deck = deck.RemoveAt(index);
                return s with { Deck = deck };
            }
            case EventDeckOperation.Upgrade:
            {
                var deck = s.Deck;
                foreach (int index in indices)
                {
                    if (CardUpgrade.CanUpgrade(deck[index], catalog))
                        deck = deck.SetItem(index, CardUpgrade.Upgrade(deck[index]));
                }
                return s with { Deck = deck };
            }
            case EventDeckOperation.Duplicate:
            {
                var copies = indices.OrderBy(i => i).Select(i => s.Deck[i]).ToArray();
                foreach (var copy in copies)
                {
                    s = s with { Deck = s.Deck.Add(copy) };
                    s = NonBattleRelicEffects.ApplyOnCardAddedToDeck(s, catalog);
                }
                return s;
            }
            case EventDeckOperation.Transform:
            {
                var deck = s.Deck;
                var seen = new List<string>();
                foreach (int index in indices.OrderBy(i => i))
                {
                    var replacement = PickTransformCard(s, deck[index].Id, catalog, rng);
                    if (replacement is null) continue;
                    deck = deck.SetItem(index, new CardInstance(replacement));
                    seen.Add(replacement);
                }
                return BestiaryTracker.NoteCardsSeen(s with { Deck = deck }, seen);
            }
            default:
                return s;
        }
    }

    /// <summary>変化先: そのキャラクターが報酬で得られるカード（自クラス・共通）から、元と違うもの。</summary>
    private static string? PickTransformCard(RunState s, string fromId, DataCatalog catalog, IRng rng)
    {
        if (!catalog.TryGetCharacter(s.CharacterId, out var character)) return null;
        var pool = catalog.Cards.Values
            .Where(c => c.Rarity is CardRarity.Common or CardRarity.Rare or CardRarity.Epic)
            .Where(c => !c.IsEnemyCard && c.Id != fromId)
            .Where(c => CardPoolRules.IsClassRewardFor(c, character) || CardPoolRules.IsUniversalRewardFor(c, character))
            .Select(c => c.Id)
            .OrderBy(id => id, StringComparer.Ordinal)
            .ToArray();
        return pool.Length == 0 ? null : pool[rng.NextInt(0, pool.Length)];
    }

    private static RunState GrantCardReward(
        RunState s, EventEffect.GrantCardReward reward, DataCatalog catalog, IRng rng)
    {
        string rewardTableId = $"act{s.CurrentAct}";
        if (!catalog.RewardTables.TryGetValue(rewardTableId, out var rt))
            throw new InvalidOperationException(
                $"RewardTable \"{rewardTableId}\" is not configured for the current act");
        var excl = ImmutableArray.CreateRange(s.Deck.Select(c => c.Id));
        ImmutableArray<string> picks;
        bool filtered = reward.Rarity is not null || reward.CardType is not null || reward.Keyword is { Length: > 0 };
        if (!filtered && reward.Pool == EventCardPool.Universal)
        {
            picks = RewardGenerator.RegenerateUniversalCardChoices(
                new EncounterPool(s.CurrentAct, EncounterGroup.Early), s.RewardRngState, excl, rt, catalog, rng, s);
        }
        else if (!filtered && reward.Pool == EventCardPool.Class)
        {
            picks = RewardGenerator.RegenerateCardChoicesForReward(
                new EncounterPool(s.CurrentAct, EncounterGroup.Early), s.RewardRngState, excl, rt, catalog, rng, s);
        }
        else
        {
            picks = FilteredCardChoices(s, reward, excl, catalog, rng);
        }
        // Event からのカード報酬は Gold / Potion を含めない（CardChoices のみ提示）
        var cardOnly = new RewardState(
            Gold: 0, GoldClaimed: true,
            PotionId: null, PotionClaimed: true,
            CardChoices: picks,
            CardStatus: picks.IsEmpty ? CardRewardStatus.Claimed : CardRewardStatus.Pending,
            // 引いたプールを、そのまま残す（画面が、カードパックの表紙を選ぶ。リロールできるのは Class だけ）。
            CardPoolKind: reward.Pool switch
            {
                EventCardPool.Class => CardRewardPoolKind.Class,
                EventCardPool.Universal => CardRewardPoolKind.Universal,
                _ => CardRewardPoolKind.Mixed,
            },
            Source: RewardSource.Event);
        return RewardActions.AssignReward(s, cardOnly, s.RewardRngState, catalog);
    }

    /// <summary>条件つきのカード報酬: 条件に合うカードから重複なしで 3 枚（報酬枚数ボーナス込み）。</summary>
    private static ImmutableArray<string> FilteredCardChoices(
        RunState s, EventEffect.GrantCardReward reward, ImmutableArray<string> exclusions, DataCatalog catalog, IRng rng)
    {
        if (!catalog.TryGetCharacter(s.CharacterId, out var character)) return ImmutableArray<string>.Empty;
        int target = PassiveModifiers.ApplyRewardCardChoicesBonus(3, s, catalog);
        var pool = catalog.Cards.Values
            .Where(c => c.Rarity is CardRarity.Common or CardRarity.Rare or CardRarity.Epic)
            .Where(c => !c.IsEnemyCard && !exclusions.Contains(c.Id))
            .Where(c => reward.Pool switch
            {
                EventCardPool.Class => CardPoolRules.IsClassRewardFor(c, character),
                EventCardPool.Universal => CardPoolRules.IsUniversalRewardFor(c, character),
                _ => CardPoolRules.IsClassRewardFor(c, character) || CardPoolRules.IsUniversalRewardFor(c, character),
            })
            .Where(c => reward.Rarity is null || c.Rarity == reward.Rarity)
            .Where(c => reward.CardType is null || c.CardType == reward.CardType)
            .Where(c => reward.Keyword is not { Length: > 0 } keyword
                || (c.Keywords?.Contains(keyword, StringComparer.Ordinal) ?? false))
            .Select(c => c.Id)
            .OrderBy(id => id, StringComparer.Ordinal)
            .ToImmutableArray();
        return TakeRandom(pool, target, rng);
    }

    // ---------------------------------------------------------------- ポーション

    private static RunState GainPotion(RunState s, EventEffect.GainPotion gain, DataCatalog catalog, IRng rng)
    {
        for (int n = 0; n < Math.Max(1, gain.Count); n++)
        {
            string? id = gain.Mode == EventPickMode.Specific
                ? (gain.PotionId is { Length: > 0 } pid && catalog.Potions.ContainsKey(pid) ? pid : null)
                : RandomPotion(catalog, rng);
            if (id is null) break;
            var definition = catalog.Potions[id];
            s = BackpackActions.TryStorePotion(s, definition)
                ?? s with { Backpack = s.Backpack.Receive(definition, Receipt.Event) };
        }
        return s;
    }

    private static string? RandomPotion(DataCatalog catalog, IRng rng)
    {
        var pool = catalog.Potions.Values.Where(p => p.IsPotion)
            .Where(p => p.Rarity is CardRarity.Common or CardRarity.Rare or CardRarity.Epic or CardRarity.Legendary)
            .Select(p => p.Id)
            .OrderBy(id => id, StringComparer.Ordinal)
            .ToArray();
        return pool.Length == 0 ? null : pool[rng.NextInt(0, pool.Length)];
    }

    private static RunState LosePotion(RunState s, EventEffect.LosePotion lose, IRng rng)
    {
        var filled = s.Backpack.Items.Where(i => i.IsPotion).ToArray();
        if (filled.Length == 0) return s;
        if (lose.Mode != EventPickMode.All) filled = [filled[rng.NextInt(0, filled.Length)]];
        return s with { Backpack = filled.Aggregate(s.Backpack, (b, item) => b.Remove(item.Id)) };
    }

    private static RunState UpgradePotion(RunState s, EventEffect.UpgradePotion upgrade, IRng rng)
    {
        // まだ強化していないポーションだけが対象。
        var candidates = s.Backpack.Items
            .Where(i => i.IsPotion && !PotionDefinition.IsUpgradedId(i.DefinitionId)).Select(i => i.Id)
            .ToList();
        if (candidates.Count == 0) return s;
        var picked = new List<int>();
        if (upgrade.Mode == EventPickMode.All)
        {
            picked.AddRange(candidates);
        }
        else
        {
            for (int n = 0; n < Math.Max(1, upgrade.Count) && candidates.Count > 0; n++)
            {
                int at = rng.NextInt(0, candidates.Count);
                picked.Add(candidates[at]);
                candidates.RemoveAt(at);
            }
        }
        var items = s.Backpack.Items.Select(i => picked.Contains(i.Id)
            ? i with { DefinitionId = PotionDefinition.UpgradedIdOf(i.DefinitionId) } : i);
        return s with { Backpack = s.Backpack with { Items = items.ToImmutableArray() } };
    }

    // ---------------------------------------------------------------- マップ・戦闘

    private static RunState SetUnknownRooms(RunState s, TileKind kind)
    {
        if (!AssignableUnknownKinds.Contains(kind)) return s;
        var resolutions = s.UnknownResolutions;
        foreach (var nodeId in s.UnknownResolutions.Keys)
        {
            if (s.VisitedNodeIds.Contains(nodeId) || nodeId == s.CurrentNodeId) continue;
            resolutions = resolutions.SetItem(nodeId, kind);
        }
        return s with { UnknownResolutions = resolutions, UnknownRoomOverride = kind };
    }

    private static RunState StartBattle(RunState s, string encounterId, DataCatalog catalog)
    {
        // カード報酬など別の画面が開いている時は戦闘を始められない（定義側で組み合わせない）。
        if (s.ActiveReward is not null || s.ActiveBattle is not null) return s;
        if (!catalog.Encounters.ContainsKey(encounterId)) return s;
        return BattlePlaceholder.StartEncounter(s with { ActiveEvent = null }, encounterId, catalog);
    }
}
