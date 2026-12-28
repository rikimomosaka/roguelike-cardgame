using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Tutorial;

/// <summary>
/// バトルのチュートリアル（docs/proposed-tutorial-script.md、2026-12-01）。
/// 案内役の歌言つかさ（非表示キャラ）で、ホブゴブリン（能力値・行動デッキは既存のまま）と戦う。
/// 手札はつかさのデッキの並び順のまま引き、ホブゴブリンは行動デッキの引く順番だけを台本どおりに決める。
/// </summary>
public static class TutorialBattle
{
    public const string CharacterId = "tutorial_tsukasa";
    public const string EncounterId = "enc_e_hobgoblin";
    public const string EnemyId = "hobgoblin";
    /// <summary>最初から 1 つ持っているポーション（3 ターン目に使い方を教える。2026-12-05）。</summary>
    public const string PotionId = "health_potion";
    // カード報酬の候補を1枚増やす。練習戦闘の手札・ダメージ・ゲージには影響しない。
    public const string RelicId = "scholar_lens";

    /// <summary>
    /// ホブゴブリンが引く順番（1 ターン 2 枚）。
    /// 1 ターン目: 通常攻撃＋通常防御、2 ターン目: 突進＋通常攻撃、3 ターン目: 通常攻撃＋連続攻撃。
    /// </summary>
    public static readonly IReadOnlyList<string> EnemyDrawOrder = new[]
    {
        "enemy_common_attack", "enemy_common_defend",
        "enemy_hobgoblin_rush", "enemy_common_attack",
        "enemy_common_attack", "enemy_common_double_attack",
    };

    public static BattleStartOptions StartOptions { get; } = new(
        KeepDeckOrder: true,
        EnemyDrawOrder: new Dictionary<string, IReadOnlyList<string>>
        {
            [EnemyId] = EnemyDrawOrder,
        });

    /// <summary>チュートリアルの戦闘だけを持つラン（通常のランとは別に保存する）。</summary>
    public static RunState CreateRun(DataCatalog catalog, DateTimeOffset nowUtc, ulong rngSeed = 20261201UL)
    {
        ArgumentNullException.ThrowIfNull(catalog);
        var run = RunState.NewSoloRun(
            catalog,
            rngSeed,
            startNodeId: 0,
            unknownResolutions: ImmutableDictionary<int, TileKind>.Empty,
            encounterQueueWeak: ImmutableArray<string>.Empty,
            encounterQueueStrong: ImmutableArray<string>.Empty,
            encounterQueueElite: ImmutableArray<string>.Empty,
            encounterQueueBoss: ImmutableArray<string>.Empty,
            nowUtc,
            characterId: CharacterId,
            runId: "tutorial");
        run = run with { FirstActPatternId = FirstActPattern.Legacy.Id, Relics = ImmutableArray.Create(RelicId) };
        run = run with { Backpack = BackpackState.FromItems([PotionId]) };
        return BattlePlaceholder.StartEncounter(run, EncounterId, catalog);
    }
}
