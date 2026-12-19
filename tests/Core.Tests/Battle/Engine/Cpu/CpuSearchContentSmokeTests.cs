using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using System.Threading.Tasks;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Summons;
using Xunit;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

/// <summary>
/// CPU のターン内探索を、ゲームの中身の全部に通す（2026-12-13〜。docs/current-cpu-card-play-policy.md §7）。
/// 本番では、探索の中の想定外の例外・探索が選んだ手をエンジンが断った時は、握りつぶして貪欲法へ切り替える（戦闘を止めない）。
/// そのままだと、あるカードやレリックの時だけ気付かないまま貪欲法で動く、ということが起こりうるので、
/// ここでは握りつぶさない設定で、全カード（強化済みも）・全キャラクター・全レリック・サモンカードで呼べる全ユニットを探索に通す。
/// 見るのは「例外が出ない・止まらない」だけ（どの手を選ぶかは、ほかのテストで見る）。読む量は減らしてある。
/// </summary>
public class CpuSearchContentSmokeTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();
    private static readonly string[] Strikers = { "default", "striker_shion", "striker_cain" };

    private static readonly CpuSearchLimits Limits = CpuSearchLimits.Default with
    {
        MaxNodesPerPlan = 80,
        MaxNodesPerTurn = 320,
        MaxMillisecondsPerCall = 0,
        ThrowOnSearchError = true,
    };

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

    /// <summary>
    /// 本番と同じ入口（戦闘開始 → AUTO）で、決めたターン数だけ戦う。主人公と敵の HP を大きくして、途中で決着しないようにする。
    /// </summary>
    /// <param name="summonCardId">最初に、このサモンカードで味方を 1 体呼ぶ。</param>
    /// <returns>流せたターン数と、呼んだ味方がいたか。</returns>
    private static (int Turns, bool Summoned) Play(
        string characterId, string encounterId, ulong seed, int turns,
        IReadOnlyList<string>? relics = null, string? summonCardId = null)
    {
        using var scope = CpuSearchLimits.Use(Limits);
        var rng = new SequentialRng(seed);
        var run = NewRun(characterId, seed);
        if (relics is not null)
            run = run with { Relics = relics };
        var (state, _) = BattleEngine.Start(run, encounterId, rng, Catalog);
        state = state with
        {
            Allies = state.Allies.SetItem(0, state.Allies[0] with { CurrentHp = 9999, MaxHp = 9999 }),
            Enemies = state.Enemies
                .Select(enemy => enemy with { CurrentHp = enemy.CurrentHp * 50, MaxHp = enemy.MaxHp * 50 })
                .ToImmutableArray(),
        };

        bool summoned = false;
        if (summonCardId is not null)
        {
            Assert.True(Catalog.TryGetCard(summonCardId, out var summonCard), summonCardId);
            Assert.True(BattleParticipantAccess.TryGet(state, Hero, out var hero));
            state = BattleParticipantAccess.Replace(state, hero with
            {
                Hand = hero.Hand.Add(new BattleCardInstance("smoke_summon", summonCardId, false, null)),
                Energy = hero.Energy + Math.Max(0, summonCard.Cost ?? 0),
            });
            BattleParticipantAccess.TryGet(state, Hero, out hero);
            state = BattleEngine.PlayCard(state, Hero, hero.Hand.Length - 1, null, null, rng, Catalog).Item1;
            summoned = state.Allies.Count(ally => ally.IsAlive) >= 2;
        }

        int played = 0;
        while (state.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending && played < turns)
        {
            played++;
            state = BattleEngine.AutoPlayTurn(state, Hero, rng, Catalog).State;
        }
        return (played, summoned);
    }

    /// <summary>並列に流して、失敗（例外）を全部集めてから 1 回で報告する（1 件目で止めない）。</summary>
    private static void RunAll<T>(IReadOnlyList<T> jobs, Func<T, string> describe, Action<T, int> run)
    {
        var failures = new ConcurrentBag<string>();
        Parallel.For(0, jobs.Count, index =>
        {
            try
            {
                run(jobs[index], index);
            }
            catch (Exception error)
            {
                failures.Add($"{describe(jobs[index])}: {error.GetType().Name}: {error.Message}");
            }
        });
        Assert.True(
            failures.IsEmpty,
            $"{failures.Count} of {jobs.Count} failed:\n" + string.Join("\n", failures.OrderBy(text => text, StringComparer.Ordinal)));
    }

    [Fact]
    public void Every_card_of_the_game_can_be_in_a_hand_the_search_plans()
    {
        // 敵 2 体（全体へ攻撃を予告）を相手に、手札 = 調べるカード + 基本の 3 枚、エナジーとゲージは多め。
        // 山札・捨札・除外にもカードを置く（回収・刻印・除外の枚数を見る効果に、相手が要るので）。
        var enemyHit = Card("e_smoke_hit", 1, CardType.Attack, Hit(6, EffectScope.All));
        var catalog = GameCatalog(enemyHit);

        var jobs = new List<(string CardId, bool Upgraded, string CharacterId)>();
        var cards = catalog.Cards.Values
            .Where(card => !card.IsEnemyCard && card.Id != enemyHit.Id && card.Id != "search_enemy_idle")
            .OrderBy(card => card.Id, StringComparer.Ordinal)
            .ToArray();
        foreach (var card in cards)
        {
            string characterId = card.EffectiveEligibleCharacterIds
                .FirstOrDefault(id => catalog.Characters.ContainsKey(id)) ?? Strikers[jobs.Count % Strikers.Length];
            jobs.Add((card.Id, false, characterId));
            if (card.IsUpgradable)
                jobs.Add((card.Id, true, characterId));
        }
        // サモンカードはデータのファイルが無く、ID から作る。追加効果を 1 つずつ付けた物を、呼ぶ相手を変えながら足す。
        var sources = catalog.Enemies.Keys.Where(id => id != EnemyId).OrderBy(id => id, StringComparer.Ordinal).ToArray();
        var bonuses = catalog.Summons.Bonuses;
        Assert.NotEmpty(bonuses);
        for (int i = 0; i < bonuses.Length; i++)
        {
            string summonId = SummonCardId.Encode(new SummonCardSpec(
                sources[i % sources.Length], CardRarity.Epic, 1, null, ImmutableArray.Create(bonuses[i].Id)));
            jobs.Add((summonId, false, Strikers[i % Strikers.Length]));
        }
        Assert.True(cards.Length >= 150, $"cards: {cards.Length}");

        RunAll(jobs, job => $"{job.CardId}{(job.Upgraded ? "+" : string.Empty)} ({job.CharacterId})", (job, index) =>
        {
            using var scope = CpuSearchLimits.Use(Limits);
            Assert.True(catalog.TryGetCard(job.CardId, out _), "card not in catalog");
            var state = NewCharacterBattle(
                catalog, job.CharacterId,
                hand: new[] { "universal_basic_attack", "universal_basic_defense", "universal_basic_attack" },
                drawPile: new[]
                {
                    "universal_basic_attack", "universal_basic_defense", "striker_basic_beheading",
                    "universal_basic_attack", "universal_basic_defense",
                },
                discardPile: new[] { "universal_basic_attack", "universal_basic_defense", "striker_basic_reaping_sweep" },
                exhaustPile: new[] { "curse_severance" },
                energy: 6,
                gauge: 6,
                enemies: new[] { new EnemySpec(40, enemyHit.Id), new EnemySpec(60, enemyHit.Id) });
            // 調べるカードは、手札の先頭に置く（ID に + が付くサモンカードもあるので、道具の「+ = 強化済み」の書き方は使わない）。
            Assert.True(BattleParticipantAccess.TryGet(state, Hero, out var hero));
            state = BattleParticipantAccess.Replace(state, hero with
            {
                Hand = hero.Hand.Insert(0, new BattleCardInstance("smoke_card", job.CardId, job.Upgraded, null)),
            });

            var result = BattleCpuPlanningCoordinator.PlanUntilReady(
                state, new SequentialRng((ulong)index + 1UL), catalog, Limits);

            Assert.True(BattleParticipantAccess.TryGet(result.State, Hero, out var after));
            Assert.True(
                after.IsReady || result.State.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending,
                "the hero did not finish the turn");
        });
    }

    [Fact]
    public void Every_character_of_every_class_plays_on_the_search()
    {
        // 遊べるのは今はストライカーだけだが、CPU のメンバー・ルームの相手としてほかのクラスも動く。特性・戦技・奥義・初期デッキを通す。
        const int Turns = 8;
        var jobs = (
            from characterId in Catalog.Characters.Keys.OrderBy(id => id, StringComparer.Ordinal)
            from encounterId in new[] { "enc_s_goblin_gang", "enc_e_golems" }
            select (characterId, encounterId)).ToArray();
        Assert.True(Catalog.Characters.Count >= 7, $"characters: {Catalog.Characters.Count}");

        RunAll(jobs, job => $"{job.characterId} vs {job.encounterId}", (job, index) =>
        {
            var (turns, _) = Play(job.characterId, job.encounterId, 7919UL + (ulong)index, Turns);
            Assert.Equal(Turns, turns);
        });
    }

    [Fact]
    public void Every_relic_can_be_owned_while_the_search_plays()
    {
        // レリックは 1 つずつ（どれが悪いか分かるように）と、全部いっぺん（組み合わせ）の両方。
        const int Turns = 5;
        var relicIds = Catalog.Relics.Keys.OrderBy(id => id, StringComparer.Ordinal).ToArray();
        Assert.True(relicIds.Length >= 30, $"relics: {relicIds.Length}");
        var jobs = new List<(string Name, string CharacterId, string[] Relics)>();
        for (int i = 0; i < relicIds.Length; i++)
            jobs.Add((relicIds[i], Strikers[i % Strikers.Length], new[] { relicIds[i] }));
        foreach (string striker in Strikers)
            jobs.Add(("all relics", striker, relicIds));

        RunAll(jobs, job => $"{job.Name} ({job.CharacterId})", (job, index) =>
        {
            var (turns, _) = Play(job.CharacterId, "enc_s_goblin_gang", 104729UL + (ulong)index, Turns, job.Relics);
            Assert.Equal(Turns, turns);
        });
    }

    [Fact]
    public void Every_unit_a_summon_card_can_call_plans_on_the_search()
    {
        // サモンカードは、倒した敵をそのまま味方として呼ぶ（敵のデッキを、味方の探索が使う）。元からの召喚ユニットも同じ入口。
        const int Turns = 8;
        Assert.NotNull(Catalog.Units);
        var sources = Catalog.Enemies.Keys.Concat(Catalog.Units.Keys)
            .Distinct(StringComparer.Ordinal)
            .OrderBy(id => id, StringComparer.Ordinal)
            .ToArray();
        Assert.True(sources.Length >= 34, $"sources: {sources.Length}");

        RunAll(sources, source => source, (source, index) =>
        {
            string cardId = SummonCardId.Encode(new SummonCardSpec(
                source, CardRarity.Common, 1, null, ImmutableArray<string>.Empty));
            var (turns, summoned) = Play(
                Strikers[index % Strikers.Length], "enc_s_goblin_gang", 15485863UL + (ulong)index, Turns,
                summonCardId: cardId);
            Assert.True(summoned, "nothing was summoned");
            Assert.Equal(Turns, turns);
        });
    }
}
