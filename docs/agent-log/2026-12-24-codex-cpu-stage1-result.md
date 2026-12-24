# 戦闘CPU第1段階　調合の探索と記録

2026-12-24　作業ブランチ `cpu-stage1-20261224`、基点 `ba3311c0a00223bdbc61e1f678c4be068e3bcb85`。この作業ツリーで Core・Server の戦闘処理、関連テスト、現行仕様を更新した。UI・Client 表示、UI v2 報告書、ゲームデータには変更なし。依頼書と計画書は当初から未追跡のため引き渡し対象から外した。

## 受け渡し

変更はこの作業ツリーに保存済み。Git 管理領域が書き込み範囲外で、`git add` の追加承認も失敗したため未ステージ・未コミット。push なし。対象20ファイルだけの差分を `tmp/cpu-stage1.patch` にも保存した。既に変更の入ったこの作業ツリーへの再適用は不要。

## 同じ手札と予告での比較

[CpuAlchemyTests](../../tests/Core.Tests/Battle/Engine/Cpu/CpuAlchemyTests.cs) で先に手動の処理を通し、変更前の AUTO で8ケース中5件成功、3件失敗を確認した。変更後は8件すべて成功。

| ケース | 変更前の AUTO | 手動で確認した結果と変更後の AUTO |
|---|---|---|
| 火花2本、予約4×2、敵HP12 | 直接2本で勝利 | 直接2本で6×2。紅蓮1本だと敵HP2が残る。被弾予告なし、手札で全防御可能の両対照では飲まない |
| 霜花、通常ブロック4×2、予告10 | 2被弾 | 守勢で10まで防ぐ。確定ブロック8だけ、ブロックなしでは飲まない |
| 火花2本と霜花2本、単発20 | 20被弾 | 合成3手の後に暁光を使い、バリアで無傷 |
| 暁光と強化ブロックポーション、6×2 | 6被弾 | 複製した強化薬を使って無傷。持込の原本は残る |

## 実装

- 手動は Human 限定を維持。合成の判定と適用を共有し、計画は探索専用乱数、CPU 確定は本人・操作権・生存・入力可否・素材の再照合を通す。個体番号だけ合っても内容が違えば実行しない。戦闘中の移動・廃棄と敵の合成候補は追加していない。
- 順序付き2個体の合成を1手にし、操作版と行動数を1回ずつ進める。READY 再開の合法手、対象の仕上げ、再評価でも区別する。使用イベントと行動微加点は合成時に出さない。
- 合成は手動同様に `backpack`、続く使用だけが `usePotion`。前後状態を保存する。AUTO と操作権切替にも既存の命令受付記録を適用し、AUTO 再送では初回の記録範囲から `autoEntries` を返す。再生時の再抽選はない。
- 合流時に薬の使用回数、次の個体番号、抽選候補、未知札、対象確定、消費履歴も照合する。探索乱数の種から相手の非公開情報を外した。抽選候補が1種の暁光同士でも確定後に再計画する。
- 強化込みの定義・調合印ごとに代表を取り、合成を初回4手、再拡幅で計8手まで試す。消費なしの防御・合成なしの連打・合成経由・通常最高点を優先して残す。9×9の36本、初手の予算不足、無傷で縦枠を作る仕込みも回帰テストに含めた。
- 使用、収納カード取出、持込素材消失を計上し、生成や複製元の保持は数えない。持込消失時の温存点は1個につき `10 × OwnHp`。調合品に一律の温存点は課さず、継続時に最良の1用途を最大8点で見積もる。詳しくは [CPU仕様](../current-cpu-card-play-policy.md)、[バックパック](../current-backpack-spec.md)、[参加者と再生](../current-participant-cpu-replay-spec.md)。

## 確認

.NET SDK 10.0.405。テスト両プロジェクトのビルドで Core と Server も型検査した。警告・エラーとも0。最終の関連テストは Core 252件（17秒）、Server 151件（15秒）、計403件成功。失敗・スキップとも0。時間はテストランナーの表示で、復元・ビルドを含まない。

```powershell
dotnet test tests/Core.Tests --no-restore --filter "FullyQualifiedName~Alchemy|FullyQualifiedName~Backpack|FullyQualifiedName~CpuTurnSearch|FullyQualifiedName~CpuSearchContentSmoke|FullyQualifiedName~BattleCpuPlanning|FullyQualifiedName~BattlePartyCpu|FullyQualifiedName~AutoTargetingParity|FullyQualifiedName~AutoReplayTargeting|FullyQualifiedName~BattleEngineUsePotion|FullyQualifiedName~EnemyCardPlanner" --disable-build-servers -m:1 -p:UseSharedCompilation=false
dotnet test tests/Server.Tests -p:NuGetAudit=false --filter "FullyQualifiedName~AlchemyApi|FullyQualifiedName~PartyBattleApi|FullyQualifiedName~BattleActionJournal|FullyQualifiedName~BattleReplay|FullyQualifiedName~RoomBattleJournal|FullyQualifiedName~RoomWatchdog|FullyQualifiedName~BattleCommand|FullyQualifiedName~CpuSearchLogging|FullyQualifiedName~BattleController|FullyQualifiedName~RoomRunAccess|FullyQualifiedName~SummonBattleApi" --disable-build-servers -m:1 -p:UseSharedCompilation=false --artifacts-path tmp/server-tests
```

- 初回の Server の並列ビルドで進捗が止まったため、出力を分離して単一ノードで再実行した。停止したビルドの時刻とモジュールを照合して待機中の MSBuild ワーカーを終了した。開発サーバーの起動・停止、5114・5173・4173 の占有はしていない。
- Server は実際の API への同一命令再送・参加者違いの衝突、操作権切替、切断代行後の READY 再開とホスト席の再生を確認。Core は4群のほか対象選択、確率効果、再計画、収納カード、全コンテンツの探索スモークを含む。
- 重い計測は0本。ラン通し・全件テスト・ベンチマーク、Client の型検査・ブラウザーでの表示検証は未実施。画面の変更はない。

## 判断を補った点と残課題

- 持込1本と調合品2本で同じ被害にできる場合、持込消失の少ない案を先に比較してから使用数で絞る。持込を残せる火花2本の勝利が落ちないようにした。薬なしで無傷なら飲まない条件は維持した。
- 在庫評価は幅8・深さ3。追加生成は1用途に利用できる最大4本までで火花・霜花の本数分布を使う。将来の手札や敵の次の行動を予測する値ではない。係数、上限8点、合成4手・8手の妥当性は実戦の比較待ち。
- 最初の確率手が黒煙・黒蝕で本体予算に余裕があれば、不発と各効果を分けて計算する。連続抽選は標本近似。別標本で素材が合わない場合はそこで止め、消費段階が変わり同条件の対照が取れなければ案を保留する。標本ごとの後続再探索は行わず、確定後に見えた状態で再計画する。
- 枝落ちの正解数はテスト側から既知の正解経路を指定した時だけ数えられる。全手順を列挙した正解率、長期勝率、実機での応答時間は未計測。追加の仕様判断を要するのは、無傷でも戦闘限定品で勝ち切る例外を将来設ける場合と、実測を基に上記の係数・探索枠を変更する場合。
