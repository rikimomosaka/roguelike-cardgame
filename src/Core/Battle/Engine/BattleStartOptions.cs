using System.Collections.Generic;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// 戦闘開始の特別な設定（チュートリアルで引く順番を決めるため、2026-12-01）。通常の戦闘では使わない。
/// </summary>
/// <param name="KeepDeckOrder">プレイヤーのデッキを並び順のまま山札にする（シャッフルしない）。</param>
/// <param name="EnemyDrawOrder">敵の定義 ID ごとに、山札の上から引くカード ID の順番。デッキの中身は変えない。</param>
public sealed record BattleStartOptions(
    bool KeepDeckOrder = false,
    IReadOnlyDictionary<string, IReadOnlyList<string>>? EnemyDrawOrder = null);
