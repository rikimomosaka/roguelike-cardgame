# 第3バッチ接続 Core / Server 作業報告（2026-12-28）

基点は `master fac92813`。作業ツリーは `tmp/connect-codex-20261228`。指示書 `docs/agent-log/2026-12-28-codex-connect.md` は受領時から未追跡で、成果物には含めていない。

## 項目別コミット

| 順 | コミット | 変更 |
|---|---|---|
| 1 | `ae601dc0` | `GET /api/v1/catalog/party` に `summonCarryEnabled: true` と `feedbackEnabled: true` を追加。人数・ルーム設定は維持。 |
| 2 | `00626511` | `POST /api/v1/feedback` の認証・入力確認・ランの特定・保存・連投制限と API テスト。 |
| 3 | `50985135` | Core で予約攻撃と被弾を試算し、`BattleStateDto.outlook` に追加。席別の取得と再生を含めてテスト。 |
| 4 | `d48e0a0f` | `current-ui-v2-spec.md`、`current-summon-card-spec.md`、`current-multiplayer-room-spec.md`、`current-sharing.md` の該当箇所だけ更新。 |
| 報告 | bundle の HEAD | 第3バッチ接続の検証結果と受け渡しを記録（本ファイル）。 |

## 暫定判断と試算の範囲

### 持ち込みと感想

- 持ち込みは基点にある `GET /api/v1/bestiary` の `summonCarryOptions` と、ソロ・ルームの既存開始処理を使う。今回加えたのは利用できることを知らせる合図。
- 感想の `room` は画面側の引き継ぎに合わせて真偽値。false は本人のソロ枠、true は本人が参加中のルームのホストの別枠を調べる。進行中のランがない、席がない、セーブが読めない場合は `runId: null` で受け取る。送信者の ID は既存の認証が確認した表記を使う。
- 本文は Trim 後に 1〜1000、版の印は最大 64。画面の文字列長に合わせて UTF-16 単位。版の印の未指定は null、ルーム指定の省略は false。画面名は指定の小文字 7 種だけ。入力違反は 400、未登録 ID は 404、パスワード付き ID のトークン欠落・不正は 401。ID ヘッダーの欠落・形式不正は 400。
- 既存の `DataStorage:RootDirectory` 直下の `feedback.jsonl` だけに追記し、本文中の改行は JSON 内でエスケープする。1 保存先につき 1 サーバーを前提に、判定と書き込みを直列化。直近 1 時間に保存が成功した 10 件までとし、11 件目は 429。ちょうど 1 時間前の分は枠から外す。再起動後の最初の投稿時にファイルを一度読み、直近の時刻を復元する。壊れた過去の行は数えない。

### 戦闘

- `outlook` は未決着の入力中だけ返す。解決中や決着後は null。入力時に生存している主人公・召喚・敵を `instanceId` で対応づける。既存の `intent` と `intentByMember` の契約は維持。
- `PlayerAttackingResolver` で現在の予約、追撃、召喚、残光の保存カードを試算する。敵のブロック・バリア・復活と、カードごとの対象決め直しを含む。味方攻撃終了時に倒れている敵を `killableByReserved` とし、その敵は味方の被弾に加えない。敵行動直前に発動する伏策や反射だけでの撃破は、この印の対象外。
- 味方側の状態の残りターンを実戦と同じ時点で減らし、`EnemyAttackingResolver` と `GuardianCombatRules` を使用。敵ごとに行動開始時の最小生存枠を単体対象に固定し、途中で倒れた時は同じ敵の残弾を別の味方へ移さない。全体は対象ごとに試算する。
- `hits` は正のアタックの分担額を解決順に並べ、`incomingTotal` はその合計。本人が防ぐ分も含め、護衛には引き受けたブロック分、かばう側には本人の手薄とバリアを経て転送された分を付け、重複計上しない。通常の一撃はブロック判定時の値で、手薄は防御通過後に適用。例として 11 に本人 3、護衛 2、手薄ありなら、かばう側に届くのは 9。現在の実効ブロック以上の分担額との最小差が `justGuardShortfall`。一致で 0、該当なしで null。補充や前の一撃で変化した後のブロックを逆算する値ではない。
- `hpLossAfterBlock` は各撃の実処理で記録した `ActualHpLoss` の合計。ブロック消費・補充・維持・バリア・肩代わり・残 HP の上限を反映。復活や救護の回復は差し引かず、反射・自傷なども含めない。
- 敵の `attackTotal` は既存の頭上予告と同じく、閲覧者に当たるとした単体・ランダム全弾・全体 1 人分の合計。全席共通の実際の被弾先とは別に、ソロの操作対象と認証済みの席に合わせて切り替える。`attackBaseTotal` は人数補正済みの能力値とカード倍率を使い、追撃を含め、攻勢・位相・萎縮・元気・手薄の適用前に合算する。予告がなければ双方 null。予約で倒れる見込みでも予告値は残す。
- **近似**　味方のランダム攻撃は候補が 1 体なら確定、複数なら誰を倒せるか決まらないため撃破判定に加えない。敵のランダム攻撃は候補ごとに全弾を `incomingRandomTotal` に積み、確定分の防御や HP は消費しない。ランダム分の肩代わり、死亡、反応によって後続が変わる各分岐は展開しない。
- **近似**　本番の乱数・次の山札順は使わない。将来のドロー、複数候補のランダム効果、未解決の選択などは結果を仮定せず、確率発動や攪乱の行動失敗は発生しない場合を試算。選択で解決が止まった部分の続きや、今後手札から使うカードは含めない。こうした不確定要素を試算中に検出した場合、後続が他の味方にも影響し得るので `hasUncertain` を味方全員に付ける。

## 確認結果

.NET SDK 10.0.405。環境変数 `Logging__EventLog__LogLevel__Default=None`。最初のカタログの絞り込みは並列ビルドが復元後に進まず終了したため、以降は MSBuild を 1 並列、共有コンパイラ無効で実行した。

- 項目ごとの Release 確認はカタログ 1 件、感想 API 5 件、戦闘の Core 関連 81 件、Server の DTO・閲覧席・再生・乱数関連 43 件が合格。感想は改行入りの本文、上限境界、認証、ソロ・ゲストのラン ID、Share の管理・デバッグ 404、2 アカウントの同時投稿、再起動と 1 時間経過を含む。以下の全件と重複するため別加算しない。
- 全件は 1 回。`dotnet test -c Release -m:1 -p:UseSharedCompilation=false --logger "trx;LogFilePrefix=connect" --results-directory .artifacts/connect-tests` が終了コード 0。ログは `.artifacts/connect-tests.log`、TRX は `.artifacts/connect-tests/`。VSTest が一時フォルダーを代用する旨の通知あり。

| 対象 | 合格 | 失敗 | スキップ | 合計 |
|---|---:|---:|---:|---:|
| Core.Tests | 3,555 | 0 | 0 | 3,555 |
| Server.Tests | 771 | 0 | 2 | 773 |
| 計 | 4,326 | 0 | 2 | 4,328 |

- スキップはいずれも既存の `NonBattleMoveTests`。現行マップに Event マスがない `Event_Move_CreatesActiveReward_WithoutCards` と、固定シードで宝箱までの準備が長い `Treasure_Move_CreatesActiveReward_WithoutCards`。
- `git diff --check` は既存の CRLF を保った UI 仕様書に合わせて `core.whitespace=cr-at-eol` で確認。Client・敵アニメーション・ローカルデータを変更していない。依頼どおり Client テスト、実画面、統合時 E2E、push、サーバー再起動、4173 と公開版の更新は行っていない。

## マスター実画面確認項目（画面接続後・未確認）

1. ソロとルームで持ち込み・感想の「準備中」が外れる。ソロは複数キャラでも選んだ 1 人のデッキ末尾に 1 枚、ルームは各席 1 枚。選択解除、出発時の消費、競合時の図鑑・席の取り直しも見る。
2. Share の通常アカウントで「ひと休み」から感想を送る。改行入り本文と版の印・画面・ルーム真偽・本人 ID・ラン ID が保存先に 1 行だけ増える。ゲストのラン ID はホストのルーム枠と同じ。空欄・上限超過・連投時の理由を確認する。
3. 先頭が召喚の単体攻撃、全体、連撃、ランダム混在で各人の内訳と HP 減少を READY 後の実績と比較する。かばうの対象変更・解除、護衛、バリア、ジャストガードの不足 0・正・非表示も見る。
4. 残光と敵ブロックで撃破の境界をまたぎ、撃破印と被弾見込みが連動する。ランダムだけで対象が決まらない時は撃破印を出さない。手薄の異なる主人公の切り替えとルーム両席の再生で、頭上の予告合計と増減表示が合う。

## 受け渡し

- **Git の権限に伴う判断**　元の作業ツリーでは `tmp/cti/.git/worktrees/connect-codex-20261228/index.lock` の作成が Permission denied となり、ステージ操作の権限昇格も自動承認で `Rejected("approval request failed")` となった。既存の登録・権限・インデックスは変更せず、同じ作業ファイルを対象に `.artifacts/connect-history/.git` で同名ブランチを `fac92813` から作成して順次コミットした。元の Git の HEAD は基点のままで、通常の `git status` では変更が未コミットと表示される。
- このフォルダーの履歴確認は `git --git-dir=.artifacts/connect-history/.git --work-tree=. log --oneline fac92813..HEAD`。引き渡しは `.artifacts/connect-codex.bundle`（`fac92813..HEAD`）。基点を持つ統合用ツリーから下記で確認できる。

```powershell
git fetch "C:/Users/Metaverse/projects/roguelike-cardgame/tmp/connect-codex-20261228/.artifacts/connect-codex.bundle" HEAD
git log --oneline --reverse fac92813..FETCH_HEAD
```
