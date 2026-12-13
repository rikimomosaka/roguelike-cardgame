using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.IO;
using System.Linq;
using System.Text;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// ストライカー 3 人の初期デッキを、決まった手順（下の <see cref="PlayTurn"/>）で自動で戦わせる（2026-12-06）。
/// 目的は 2 つ:
/// 1. どのキャラでも、組込データの最初の層の戦闘が例外なく最後まで進むこと（毎回のテストで確かめる。少ない回数）。
/// 2. 数値の調整の目安（勝率・ターン数・残り HP）。環境変数 RCG_SIM_OUT に書き出し先を指定した時だけ、回数を増やして表を書く。
///    例: RCG_SIM_OUT=C:/tmp/sim.md dotnet test --filter StrikerBattleSimulation
/// 自動の手順は人より下手なので、数字はキャラ同士を比べるために使う（絶対値は当てにしない）。
/// </summary>
public sealed class StrikerBattleSimulationTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();
    private static readonly string[] Strikers = { "default", "striker_shion", "striker_cain" };
    private const int MaxTurns = 40;

    private sealed record Result(bool Won, int Turns, int HpLeft, int MaxHp);

    private static IEnumerable<string> FirstActEncounters() =>
        Catalog.Encounters.Keys
            .Where(id => !id.Contains("act2", StringComparison.Ordinal) && !id.Contains("act3", StringComparison.Ordinal))
            .OrderBy(id => id, StringComparer.Ordinal);

    private static RunState NewRun(string characterId, ulong seed) =>
        RunState.NewSoloRun(
            Catalog, rngSeed: seed, startNodeId: 0,
            unknownResolutions: ImmutableDictionary<int, TileKind>.Empty,
            encounterQueueWeak: ImmutableArray<string>.Empty,
            encounterQueueStrong: ImmutableArray<string>.Empty,
            encounterQueueElite: ImmutableArray<string>.Empty,
            encounterQueueBoss: ImmutableArray<string>.Empty,
            nowUtc: DateTimeOffset.UnixEpoch,
            characterId: characterId);

    private static Result Simulate(
        string characterId, string encounterId, ulong seed, IReadOnlyList<string>? extraCards = null,
        bool extraCardsUpgraded = false)
    {
        var rng = new SequentialRng(seed);
        var run = NewRun(characterId, seed);
        if (extraCards is { Count: > 0 })
            run = run with
            {
                Deck = run.Deck.AddRange(extraCards.Select(id =>
                    new CardInstance(id, extraCardsUpgraded && Catalog.Cards[id].IsUpgradable))),
            };
        var (state, _) = BattleEngine.Start(run, encounterId, rng, Catalog);
        var character = Catalog.Characters[characterId];
        int turns = 0;
        while (state.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending && turns < MaxTurns)
        {
            turns++;
            state = PlayTurn(state, character, rng);
            if (state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending) break;
            (state, _) = BattleEngine.EndTurn(state, rng, Catalog);
        }
        var hero = state.Allies[0];
        return new Result(
            state.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory,
            turns, Math.Max(0, hero.CurrentHp), hero.MaxHp);
    }

    /// <summary>
    /// 1 ターンの手順: 選択待ちは先頭から選ぶ → 戦技は使えるなら使う → 奥義は使えるなら使う（カインは除外が 3 枚以上の時）
    /// → カードは「コンボが続く札」を優先し、無ければ元コストの低い札から。払えない・使えない札は飛ばす。
    /// カースは、払うコストが 0 の時（カインの現在コンボ 0）だけ使う。
    /// </summary>
    private static BattleState PlayTurn(BattleState state, CharacterDefinition character, IRng rng)
    {
        var refused = new HashSet<string>(StringComparer.Ordinal);
        var refusedSkills = new HashSet<string>(StringComparer.Ordinal);
        for (int step = 0; step < 60; step++)
        {
            if (state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
                || state.Phase != BattlePhase.PlayerInput)
                return state;

            if (state.PendingCardPlay is { } pending)
            {
                var picks = pending.Choice.CandidateInstanceIds
                    .Take(Math.Max(0, pending.Choice.Count)).ToImmutableArray();
                (state, _) = BattleEngine.ResolveCardChoice(state, picks, rng, Catalog);
                continue;
            }

            if (TryUseSkill(ref state, character, rng, refusedSkills)) continue;

            var hero = state.Allies[0];
            int best = -1;
            (int continues, int cost) bestKey = (-1, int.MaxValue);
            for (int i = 0; i < state.Hand.Length; i++)
            {
                var card = state.Hand[i];
                if (refused.Contains(card.InstanceId)) continue;
                var definition = Catalog.Cards[card.CardDefinitionId];
                var breakdown = BattleCardCostCalculator.EvaluateForHand(state, card, definition, hero);
                if (breakdown.PayableCost is not { } payable || payable > state.Energy) continue;
                if (definition.CardType == CardType.Curse && payable > 0) continue;
                var key = (breakdown.ComboContinues ? 1 : 0, definition.Cost ?? 0);
                if (key.Item1 > bestKey.continues || (key.Item1 == bestKey.continues && key.Item2 < bestKey.cost))
                {
                    best = i;
                    bestKey = key;
                }
            }
            if (best < 0) return state;

            var playedId = state.Hand[best].InstanceId;
            try
            {
                (state, _) = BattleEngine.PlayCard(state, best, WeakestEnemy(state), 0, rng, Catalog);
            }
            catch (InvalidOperationException)
            {
                // 束縛・沈黙・1 ターン 1 回など、今は使えない札。このターンは候補から外す。
                refused.Add(playedId);
            }
        }
        return state;
    }

    private static bool TryUseSkill(
        ref BattleState state, CharacterDefinition character, IRng rng, HashSet<string> refusedSkills)
    {
        foreach (var skill in character.Skills ?? [])
        {
            if (refusedSkills.Contains(skill.Id)) continue;
            if (state.ComboGauge < skill.Cost.ComboGauge) continue;
            if (state.UsedCharacterSkillIdsThisTurn.Contains(skill.Id)) continue;
            // 奥義は戦技より高いので、戦技の分を残さず使ってよい。カインの奥義は除外が貯まってから。
            if (character.Id == "striker_cain" && skill.Id == "ultimate" && state.ExhaustPile.Length < 3) continue;
            try
            {
                var before = state;
                state = BattleEngine.SetTarget(state, ActorSide.Enemy, WeakestEnemy(state));
                (state, _) = BattleEngine.UseCharacterSkill(state, skill.Id, Catalog, rng);
                if (!ReferenceEquals(before, state)) return true;
            }
            catch (InvalidOperationException)
            {
                refusedSkills.Add(skill.Id);
            }
        }
        return false;
    }

    private static int WeakestEnemy(BattleState state)
    {
        int index = 0, hp = int.MaxValue;
        for (int i = 0; i < state.Enemies.Length; i++)
        {
            var enemy = state.Enemies[i];
            if (!enemy.IsAlive || enemy.CurrentHp >= hp) continue;
            hp = enemy.CurrentHp;
            index = i;
        }
        return index;
    }

    [Fact]
    public void Every_striker_finishes_first_act_battles_without_errors()
    {
        foreach (var characterId in Strikers)
        foreach (var encounterId in FirstActEncounters())
        for (ulong seed = 1; seed <= 3; seed++)
        {
            var result = Simulate(characterId, encounterId, seed * 7919UL);
            Assert.InRange(result.Turns, 1, MaxTurns);
        }
    }

    [Fact]
    public void Writes_the_comparison_table_when_requested()
    {
        var outPath = Environment.GetEnvironmentVariable("RCG_SIM_OUT");
        if (string.IsNullOrWhiteSpace(outPath)) return;

        const int runs = 200;
        var text = new StringBuilder();
        text.AppendLine("| 戦闘 | " + string.Join(" | ", Strikers.Select(id => Catalog.Characters[id].Name + " 勝率・ターン・残りHP%")) + " |");
        text.AppendLine("|---|" + string.Concat(Strikers.Select(_ => "---|")));
        var totals = Strikers.ToDictionary(id => id, _ => (wins: 0, turns: 0.0, hp: 0.0, n: 0));
        foreach (var encounterId in FirstActEncounters())
        {
            var cells = new List<string>();
            foreach (var characterId in Strikers)
            {
                int wins = 0; double turns = 0, hp = 0;
                for (ulong seed = 1; seed <= runs; seed++)
                {
                    var result = Simulate(characterId, encounterId, seed * 7919UL + 13UL);
                    if (result.Won) wins++;
                    turns += result.Turns;
                    hp += result.Won ? 100.0 * result.HpLeft / result.MaxHp : 0;
                }
                cells.Add($"{100.0 * wins / runs:0}%・{turns / runs:0.0}・{hp / runs:0}%");
                var total = totals[characterId];
                totals[characterId] = (total.wins + wins, total.turns + turns, total.hp + hp, total.n + runs);
            }
            text.AppendLine($"| {encounterId} | {string.Join(" | ", cells)} |");
        }
        text.AppendLine("| **全体** | " + string.Join(" | ", Strikers.Select(id =>
        {
            var total = totals[id];
            return $"**{100.0 * total.wins / total.n:0.0}%・{total.turns / total.n:0.00}・{total.hp / total.n:0.0}%**";
        })) + " |");
        File.WriteAllText(outPath, text.ToString());
    }

    /// <summary>そのキャラが報酬で取れるクラスのカード（汎用・共有・専用）。</summary>
    private static IReadOnlyList<CardDefinition> ClassRewardCards(CharacterDefinition character) =>
        Catalog.Cards.Values
            .Where(card => CardPoolRules.IsClassRewardFor(card, character))
            .OrderBy(card => card.Id, StringComparer.Ordinal)
            .ToList();

    private static (double winRate, double turns, double hp) Measure(
        string characterId, IReadOnlyList<string> encounters, int runs, IReadOnlyList<string>? extraCards,
        bool extraCardsUpgraded = false)
    {
        int wins = 0, n = 0; double turns = 0, hp = 0;
        foreach (var encounterId in encounters)
        for (ulong seed = 1; seed <= (ulong)runs; seed++)
        {
            var result = Simulate(characterId, encounterId, seed * 7919UL + 13UL, extraCards, extraCardsUpgraded);
            if (result.Won) wins++;
            turns += result.Turns;
            hp += result.Won ? 100.0 * result.HpLeft / result.MaxHp : 0;
            n++;
        }
        return (100.0 * wins / n, turns / n, hp / n);
    }

    /// <summary>
    /// 報酬カードを 1 種ずつ、初期デッキに 2 枚足して戦わせ、足す前との差を表にする（数値の調整の目安）。
    /// 環境変数 RCG_SIM_CARDS_OUT に書き出し先を指定した時だけ動く。ボス以外の最初の層の戦闘を使う。
    /// 例: RCG_SIM_CARDS_OUT=C:/tmp/cards.md dotnet test --filter StrikerBattleSimulation
    /// RCG_SIM_CARDS_UPGRADED=1 で、足す 2 枚を強化済みにする（強化後の強さを比べる時）。
    /// RCG_SIM_CARDS_ONLY=id,id で、そのカードだけを測る（1 枚の前後を比べる時）。
    /// </summary>
    [Fact]
    public void Writes_the_per_card_table_when_requested()
    {
        var outPath = Environment.GetEnvironmentVariable("RCG_SIM_CARDS_OUT");
        if (string.IsNullOrWhiteSpace(outPath)) return;
        bool upgraded = Environment.GetEnvironmentVariable("RCG_SIM_CARDS_UPGRADED") == "1";
        var only = (Environment.GetEnvironmentVariable("RCG_SIM_CARDS_ONLY") ?? "")
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .ToHashSet(StringComparer.Ordinal);

        const int runs = 40;
        var encounters = FirstActEncounters()
            .Where(id => !id.StartsWith("enc_b_", StringComparison.Ordinal)).ToList();
        var text = new StringBuilder();
        foreach (var characterId in Strikers)
        {
            var character = Catalog.Characters[characterId];
            var baseline = Measure(characterId, encounters, runs, null);
            text.AppendLine($"### {character.Name}（初期デッキ: 勝率 {baseline.winRate:0.0}%・{baseline.turns:0.00} ターン・残りHP {baseline.hp:0.0}%）");
            text.AppendLine();
            text.AppendLine("| カード | レア | コスト | 勝率の差 | ターンの差 | 残りHPの差 |");
            text.AppendLine("|---|---|---|---|---|---|");
            var rows = new List<(double key, string line)>();
            foreach (var card in ClassRewardCards(character))
            {
                if (only.Count > 0 && !only.Contains(card.Id)) continue;
                var measured = Measure(characterId, encounters, runs, new[] { card.Id, card.Id }, upgraded);
                var owner = card.Code is not { Length: > 2 } code ? "?"
                    : code[2] == 'P' ? "専用" : code[2] == 'K' ? "共有" : "汎用";
                rows.Add((measured.hp - baseline.hp,
                    $"| {card.Name}{(upgraded && card.IsUpgradable ? "+" : "")}（{owner}） | {card.Rarity} | {(card.Cost is { } cost ? cost.ToString() : "X")} | {measured.winRate - baseline.winRate:+0.0;-0.0;0.0} | {measured.turns - baseline.turns:+0.00;-0.00;0.00} | {measured.hp - baseline.hp:+0.0;-0.0;0.0} |"));
            }
            foreach (var row in rows.OrderByDescending(row => row.key)) text.AppendLine(row.line);
            text.AppendLine();
        }
        File.WriteAllText(outPath, text.ToString());
    }
}
