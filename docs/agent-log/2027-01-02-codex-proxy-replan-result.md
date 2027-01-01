# 代理CPU「見直しの一巡」実装結果（2027-01-02）

## 結果と受け渡し

起点は `c58f90b4ad81da85ff4104d7fa118771aa201afc`、作業ブランチは `proxy-replan-codex-20270102`。指定済みの同名作業ツリーで実装・テスト・現行仕様書を `8038c783` にコミットした。報告書を含む先端は次の差分 bundle の同名ブランチで渡す。取り込みには起点が必要。未追跡の依頼書は含めていない。

```powershell
git bundle verify .artifacts/proxy-replan-codex-20270102.bundle
git bundle list-heads .artifacts/proxy-replan-codex-20270102.bundle
```

## 変更点と暫定判断

- [設計 §3.5・§5.6](2027-01-02-claude-enemy-proxy-eval-result.md) に従い、`BattleCpuPlanningCoordinator.PlanUntilReady` で、その呼び出しに参加した味方CPU全員の通常計画が終わってから一巡する。人間の入力は待たない。主人公が2人以上の戦闘を対象とした。人数にはCPUの主人公とダウン中の主人公も数え、召喚は数えない。主人公1人のランは召喚がいても従来のまま。
- 参加者別戦闘仕様 §5 に従い、確定済みの支払い・行動は巻き戻さない。対象は最後に合法手を温存したCPU（`PlanComplete`）で、現在も行動可能な人。味方化した敵・サモン・代理・一時的なAUTOも同じ扱い。使い切ったエナジーを戻して別の札に替えることや、先に積んだ余分なブロックを取り消すことはできない。
- 状況変化は本人が最後にReadyになった直後と通常計画終了時の `CpuStateFingerprint.Compute(state, participantId)` で判定する。予約攻撃・HP・状態・味方の資源など、探索から見える状態を比べる。自分の得点に影響しない味方の消費だけでも候補になり得る。Ready・ノード数・山札順・非公開の敵手札は比較に使わない。
- 対象は一巡の前に固定し、最後のReady順に最新状態で判断する。途中で召喚されたCPUも含む。新しい合法手が増えた時の即時再開は別に維持し、先の見直しで既に再開した人は飛ばす。呼び出しをまたいだ二重実行を防ぐため、参加者に `CpuReviewedThisTurn` を追加し、ターン境界で探索ノードと一緒に戻す。
- 見直しは本人の人数補正後の残りノードと同じ時間枠で1計画まで。行動数・同一状態の制限も共有する。読み切れない初手は見送り、ドローなどで予測が外れたら必要な選択を終えて残りを打ち切る。温存を続けた時は内部計数だけ反映し、追加行動があれば初手にReady解除を記録する。敵の予約・予告処理、案D（既定OFF）、重み、バランス値は変更していない。
- [探索仕様 §6.1](../current-cpu-card-play-policy.md)、[参加者・再生仕様 §3](../current-participant-cpu-replay-spec.md)、[パーティ仕様 §11](../current-party-run-foundation-spec.md) を更新した。

## 確認結果

起点で新規テストのうち先行4件を実行。代理と味方化した敵の見直し2件は未実装で失敗し、状態不変・召喚ありソロの2件は合格した。テスト作成中に `Cards` の名前空間との衝突をヘルパー名の明示で、同じ要素を持つ `ImmutableArray` の比較失敗を配列での要素比較で修正した。

最終版は **Core 134件、Server 35件が合格**。失敗・スキップ各0件。`git diff --cached --check` も問題なし。復元時は `-p:NuGetAudit=false` を指定した。

```powershell
dotnet test tests/Core.Tests -m:1 --no-restore --filter "FullyQualifiedName~CpuProxyReviewTests|FullyQualifiedName~BattleCpuPlanningCoordinatorTests|FullyQualifiedName~BattlePartyCpuHeroTests|FullyQualifiedName~BattleParticipantTurnLifecycleTests|FullyQualifiedName~CpuTurnSearchReplanningTests|FullyQualifiedName~CpuTurnSearchFoundationTests|FullyQualifiedName~BattleEngineReady|FullyQualifiedName~EnemyCardPlannerTests|FullyQualifiedName~BattleCpuSkillUseTests"
dotnet test tests/Server.Tests --no-restore -m:1 --filter "FullyQualifiedName~BattleActionJournalComposerTests|FullyQualifiedName~BattleActionJournalTests|FullyQualifiedName~BattleReplayDtoMapperTests"
```

新規の `CpuProxyReviewTests` は7件。敵HP10に対し、先手が自傷15付きの4点を温存し、後手の6点の後でのみ追加する。後手も札を残すが再探索は先手だけ。予告・敵計画の保持と前後状態の連続性も確認した。ほかにReadyのみの変化、残り6ノードから始める2人・4人戦（上限240・180）、同一ターンの再開とリセット、味方化した敵の見直し、同じ召喚がいるソロの計画順と使用札を固定した。

測定中のPCに合わせて関係テストに限定した。全件、統合時のE2E、実ルームでの操作、長い対戦・速度・勝率の計測は未実施。固定局面から勝率改善は判断できない。cti本体・稼働中のサーバーには触れていない。

## 2〜4人戦の対比較手順案（未実施）

1. 既存の通し計測は1人前提なので、後日、戦闘単位の比較用に同じ初期状態を再現できる実行器を用意する。起点と実装版を別々にビルドし、同じデータ、敵の重み、案D無効、通常のノード上限で比較する。探索の時間制限だけ外して手順を再現可能にする。
2. 主人公2・3・4人別に攻撃中心と防御・支援混成、通常戦・強敵・ボス、召喚なし・ありを組み合わせる。席順の入れ替えも両版でそろえる。全員CPUと、手動枠1人が同じ方針でAUTOを押す場合を分ける。全員CPUでは人間所有の席を保ち、代理全員を同じ計画処理に通す。2人で代理1人・召喚なしは見直しが起きない対照にする。
3. 編成・席順・遭遇・初期HP・手札・デッキ・持ち物・乱数種を対の鍵にして、まず各条件で同じ少数の種を両版に流す。戦闘終了か40ターンで止め、打ち切りを別記する。計画順、追加行動、消費ノード、上限到達、勝敗、残HP率、ダウン数、ターン数、持込品の消費を保存する。
4. 人数別に見直し発生率・追加行動率を出し、勝敗が逆転した対の内訳と各指標の対差を集計する。種単位で再標本化して95%区間を付ける。差が大きい戦闘は最初の行動差に戻って確認する。処理時間は他の計測終了後に本番の時間制限で別に測る。
