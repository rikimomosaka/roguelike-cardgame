# 残光と位相の裁定検証・AUTO 消耗品条件の作業報告（2026-12-19）

基点は master `a474259b`。実装コミットは `650bdc28`。関連する Core テストは **430 件合格、失敗 0 件、スキップ 0 件**。

## 1. 残光と位相

両ケースで裁定との差を確認し、エンジンを修正した。動、残光 1、敵 HP 100、ブロックなしで、ターン終了時の保存列を再実行した。「位相を変更する」には自身の反転（`invertPhase`）を使った。

| 保存列 | 修正前のダメージと処理後の位相 | 修正後のダメージと処理後の位相 | 修正後の敵 HP |
|---|---|---|---|
| 10 アタック＋位相変更 | 5・静 | 15・静 | 85 |
| 10 アタック → 10 アタック＋位相変更 → 10 アタック | 15・動 → 5・静 → 5・静 | 15・動 → 15・静 → 5・解除 | 85 → 70 → 65 |

3 枚目の「5 アタックで位相解除」は、**静で 10 アタックに 0.5 倍を掛けて 5 ダメージを与え、その処理が終わってから静を解除する**と解釈した。テストでは 3 枚通しのダメージ列に加え、同じ列を 1 枚目、2 枚目まで実行した時の HP と位相も直接検査した。

従来は位相変更を含む全効果を処理してから攻撃を当て、再実行時の静の解除判定もなかった。修正後は自身の位相を変更する直前にそれまでの追加攻撃を当てる。保存したアタックごとに解除を予約し、位相を得直さなければ最後の攻撃後に解除する。攻撃予告にも同じ処理順を反映した。選択待ち後の再開で既に当てた攻撃が重複しないこと、同じカードの途中で敵が倒れても次の単体攻撃が別の敵に移らないことも確認した。

## 2. 味方 AUTO の消耗品

`CpuTurnSearch` で、手動主人公の 1 ターン AUTO と CPU 操作の味方に共通の条件を追加した。対象は本人の薬・1 マス品・収納カード。敵の候補列挙と評価は従来どおり。

- その時点でターンを終えても味方に被害がなければ、消耗品の候補を追加しない。
- 探索済みの手順を消費個数ごとに比較する。より少ない個数で済む手順（0 個を含む）より戦闘不能数を減らせるか、同数で HP 減少の合計を減らせる時だけ、消耗品を使う手順を得点比較に残す。これにより勝利点だけで消費を決めることを防ぐ。
- 計画開始時に生きていた味方を `InstanceId` で照合する。各自の開始時 HP を超える回復は、他の味方の被害軽減に算入しない。
- 既存の温存点は 1 個につき −25 点（平常時の HP 10 相当）を維持した。収納カードは取り出し時だけ数える。軽い被弾では温存する場合がある。

| 検証した場面 | 結果 |
|---|---|
| 手動主人公の AUTO。収納カードを使えば今ターン勝てる。敵の予告が 0、または 12 を手札で全て防げる | 手動使用で勝利を確認。修正前の AUTO は両方で消費し、修正後は両方で温存。味方 HP 70 を維持 |
| エナジー 0。火花の飴で 10 アタックを使えば勝てる | 被弾なしなら温存。70 ダメージで倒れる場合は使って勝利し、HP 70 を維持 |
| HP 50 の主人公にヘルスポーション | 被弾なしなら HP 50 のまま温存。14 被弾なら使用して HP 51 |
| 2 または 14 ダメージに対するブロックポーション | 2 なら温存、14 なら使用。既存の温存点を確認 |
| 別の主人公が前列で 12 ダメージを受ける | CPU メンバーが前列にブロック 12 を付与。自身の過去の HP 減少には回復薬を使わない |
| 収納カードの攻撃で敵の攻撃を止められない／止めれば敗北を防げる | 前者は温存。後者は取り出してプレイ |

## 3. 確認範囲と未検証事項

変更中はケースごとに絞り、最終ビルドで関連範囲を 1 回まとめて実行した。位相、残光、対象固定、攻撃予告、選択再開、消耗品、パーティ、CPU 探索、`CpuSearchContentSmokeTests` を含む。所要 12 秒。ビルドでは既存の `CpuSearchContentSmokeTests.cs:228` の CS8602、テスト終了時には VSTest の一時ディレクトリに関する通知が出た。

```powershell
$targets = @(
    'PlayerAttacking',
    'QueuedTurnChoiceContinuationTests',
    'BattleEngineCardAbilityRuntimeTests',
    'CardTargetUnityTests',
    'SingleAttackTargetLockTests',
    'CombatIntentProjectorTests',
    'PhaseRulesTests',
    'PhasePlayCardTests',
    'PhaseTurnEndTests',
    'EffectApplierPhaseTests',
    'AttackDamageMathPhaseTests',
    'ShionPhaseCharacterTests',
    'OnHitAttackResolutionTests',
    'AfterimageCardDesignTests',
    'EndTurnPileSnapshotTests',
    'BackpackBattleTests',
    'BattleEngineUsePotionTests',
    'BattleCpuPlanningCoordinatorTests',
    'BattlePartyCpuHeroTests',
    'BattlePartyControllerSwitchTests',
    'BattleCpuSkillUseTests',
    'CpuTurnSearch',
    'AutoReplayTargetingTests',
    'AutoTargetingParityTests',
    'CpuSearchContentSmokeTests'
)
$filter = ($targets | ForEach-Object { "FullyQualifiedName~$_" }) -join '|'
dotnet test tests/Core.Tests --filter $filter --no-build --no-restore
```

- 消耗品の条件は、探索上限内で見つかったこのターンの手順と最初の先読み結果で判定する。ランダムな効果を含む候補の得点は従来どおり再標本化する。すべての乱数列での保証、次ターン以降の勝敗、長期の消費率は未検証。
- 指示に従い、全件テスト・長時間シミュレーション・ブラウザ E2E は実行していない。Server・Client のテストも対象外。開発サーバー（5114、5173）は再起動していない。
- AUTO ボタンの説明、緋天一閃の強化による残光倍増、黄金の夜明けの強化時の喪失、カード数値・プール、ローカル調整データは変更していない。

## 4. 変更ファイルと受け渡し

- `docs/current-backpack-spec.md`
- `docs/current-cpu-card-play-policy.md`
- `docs/current-participant-cpu-replay-spec.md`
- `docs/current-party-run-foundation-spec.md`
- `docs/current-phase-spec.md`
- `src/Core/Battle/Engine/BattleEngine.CardAbilities.cs`
- `src/Core/Battle/Engine/Cpu/CpuTurnSearch.cs`
- `src/Core/Battle/Engine/PlayerAttackingResolver.cs`
- `src/Core/Battle/Projection/AfterimageIntentProjector.cs`
- `tests/Core.Tests/Battle/Engine/BackpackBattleTests.cs`
- `tests/Core.Tests/Battle/Engine/PlayerAttackingAfterimageHookTests.cs`
- `docs/agent-log/2026-12-19-codex-afterglow-auto-report.md`

元の作業ツリーの `.git` は書き込み制限で `index.lock` を作れなかったため、`tmp/afterglow-auto-git` に別の Git 管理領域を用意し、同じ基点から指定ブランチ `codex/afterglow-auto-20261219` を作成した。元のブランチは master のまま、作業ツリーには実装・仕様・テストとこの報告を残した。受け渡し用の `tmp/afterglow-auto-20261219.bundle` は基点以後の実装と報告を含む。依頼の指示書は未追跡のまま除外した。
