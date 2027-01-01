# 敵 CPU が伏策を警戒して攻撃を見送る問題の修正（2027-01-02）

起点は master `3b38e1ef1d2ad9d0d6389e21426bbb01520a817f`。指示書の推奨案を採用した。**敵の先読みだけから味方全員の発動待ちの伏策を隠す。** 攻撃の強制や手札の使い切りは行わない。

## 原因と再現

- `EnemyCardPlanner` はターン開始時に `CpuTurnSearch.PlanEnemy` で予約を選ぶ。探索は初手を使う前も、各手の後も、そこで終えた場合の点を比較する。エナジーが余っていても攻撃を見送れる。
- `CpuTurnSearch.Preview` は `BattleEngine.PreviewQueuedTurnUntilTurnStart` でターン終了まで進める。修正前は攻撃を予約した枝で `EnemyAttackingResolver` が初撃前に `ResolveBeforeEnemyAttack` を呼び、味方の伏策による反撃や防御まで解決していた。攻撃がなければその伏策は残る。
- `CpuStateEvaluator` は敵自身の HP 減少や相手に与えた損害を敵の視点で採点する。敵の `ResourceValue` は 0 で、伏策そのものへの直接の加点はない。先読みで反撃を受けることが攻撃を避ける理由になる。
- 組込の「積読の墨担ぎ」とユノの初期札 2 枚を使い、引く順を固定した。敵が防御だけの 1 ターン目に「横撃ち」「迎撃伏策」を仕込んだ。修正前は 2 ターン目に通常攻撃と防御を引いても防御だけを予約し、攻撃予約の検査が失敗した。修正後は攻撃を予約し、実戦で 2 枚が仕込んだ順に発動し、敵の HP が減った。
- 詳細な計測記録はこのツリーになく、背景の件数は指示書の要約に従った。再現したのは攻撃見送りの経路で、40 ターン打ち切りの全件の原因や改善率は未確認。

## 採用案と暫定判断

- 敵のターン終了までの先読み用の複製でだけ、`Participants` 全員と旧ソロ互換のルートの `ArmedContingencies` を空にする。発動条件を問わず待機中の記録だけを隠す。除外のカード、発動済みの効果、実戦の発動処理は保つ。
- 敵の探索乱数の種は元から味方参加者の情報を含まない。探索ノードの内部状態は予約後の照合にも使うため、そのまま保った。伏策を隠したことだけで `NeedsReplan` が再計画するのを避けるため。貪欲法はターン終了まで先読みせず、変更不要。
- 判定は現在の陣営による。AUTO・マルチ代理・独立召喚・敵から変換したサモンは `BattleCpuPlanningCoordinator` から `PlanAlly` を通る。元の敵定義に関係なく味方の伏策を読める。敵のカード予約は `BattleEngine.PlayCard` の敵用分岐で仕込み処理の前に戻り、現行の伏策発動候補も味方だけ。逆方向の処理追加は不要と判断した。
- 伏策以外の反射や自傷など、公開情報から攻撃が不利になる局面では引き続き見送り得る。敵側にも伏策を仕込む機能を追加する場合は、味方の先読みから隠す処理も必要になる。

## 変更ファイル

- `src/Core/Battle/Engine/Cpu/CpuTurnSearch.cs` で敵の先読み用の状態を調整。
- `tests/Core.Tests/Battle/Engine/Cpu/CpuTurnSearchFoundationTests.cs` に墨担ぎの再現と、別の参加者が仕込んだ伏策の見え方の比較を追加。後者では、敵は攻撃を選び、仕込みの有無で計画点と終了点が変わらない。味方主人公と敵由来のサモンは、伏策で倒し切れる場合の終了点が上がる。
- `docs/current-cpu-card-play-policy.md` の §3・§5・§9 に情報の範囲と、札を使わずに終えられることを明記。
- `docs/agent-log/2027-01-02-codex-enemy-trap-deadlock-result.md`（本報告）。

## 確認

修正前の再現テストは攻撃予約の検査で 1 件失敗。修正後は同じテストが成功し、最終版の次の確認は **534 件成功、失敗・スキップとも 0 件**（32 秒）。

```powershell
dotnet test tests/Core.Tests --no-restore --filter "FullyQualifiedName~Battle.Engine.Cpu|FullyQualifiedName~BattleCpu|FullyQualifiedName~BattlePartyCpuHeroTests|FullyQualifiedName~EnemyCardPlannerTests|FullyQualifiedName~ContingencyResolutionEngineTests|FullyQualifiedName~EffectApplierContingencyPileOperationTests|FullyQualifiedName~PartyAutoOwnershipTests|FullyQualifiedName~AutoTargetingParityTests|FullyQualifiedName~AutoReplayTargetingTests|FullyQualifiedName~BattlePartySummonTests|FullyQualifiedName~SummonBattleTests|FullyQualifiedName~SummonActsAtOnceTests|FullyQualifiedName~CharacterTrialTests"
```

戦闘 CPU の探索・再計画・コンテンツのスモークテスト、敵の予約、伏策、AUTO、パーティ、サモン、試遊キャラが対象。全件テスト、Server・Client、E2E、長時間の対戦計測は実施していない。公開版・開発サーバー・4173 は操作していない。

## 受け渡し

共有 Git 管理領域で `index.lock` の作成が権限エラーになったため、作業ツリー内の独立した Git 管理領域で指定起点から上記 4 ファイルだけをコミットし、直下に `enemy-trap-deadlock-codex-20270102.bundle` を作成。ブランチは `enemy-trap-deadlock-codex-20270102`。元の作業ツリーの HEAD は起点のまま。未追跡の指示書は含めず、push は行っていない。
