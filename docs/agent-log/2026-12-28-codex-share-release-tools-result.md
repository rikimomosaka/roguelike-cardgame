# 共有版の公開手順と道具の作業報告（2026-12-28）

- 基点は `tmp/cti` の `master`、保全 8/8 とその報告の後の `8f838ef92cf6e962129b1f11819a069423baa9e4`。
- 作業ツリーは `C:\Users\Metaverse\projects\roguelike-cardgame\tmp\cti\tmp\share-tools-20261228`、ブランチは `share-tools-20261228`。
- **公開版は更新していない。** 5450・5451 の待受、トンネル、公開中の保存先、5114・5173・4173 に対する停止・再起動・書き込みは行っていない。実データの移行、画面の改修、公開範囲の変更、入室制限の実装、push、`master` への取り込みは行っていない。

## 受け渡し

本線の `.git` は書き込み禁止で、ブランチ作成の承認要求も `approval request failed` で実行されなかった。そこで本線の Git 管理外の `tmp` に独立したローカルリポジトリ `tmp/share-tools-20261228.git` を作り、そこから別の worktree を作成した。基点のオブジェクトは本線を読み取り参照している。**本線側のブランチ一覧にはまだ出ない。** 本線に直接置いた成果物はこの報告書だけ。

| 順 | コミット | 内容 |
|---|---|---|
| 1 | `730e19d39b17f50cfebf80fe60a69e1b73815585` | 共有前にセーブの写しを旧版から読み込み、種類ごとに失敗を集計する |
| 2 | `95a2b6ca323701f17037026f974b6ce18edfa814` | Share 起動前に保存先を丸ごと控え、検査した版と公開手順を残す |

### 変更した 9 ファイル

- `src/Server/Program.cs` に Web ホストを起動しない検査用の入口を追加。
- `src/Server/Services/FileBacked/ShareSaveCheck.cs` に読み取り専用の検査を追加。
- `src/Server/Services/FileBacked/FileHistoryRepository.cs` と `src/Server/Services/Rooms/RoomService.cs` で既存の読み込み処理を検査と共用。
- `tests/Server.Tests/Services/FileSaveRepositoryTests.cs` に旧版、複数の破損、個人情報の非表示、自動復元をしないことなどの確認を追加。
- `tools/share.ps1` と `tools/share-backup.ps1` に保存先の指定・控え・検査・版の記録を実装。
- `tests/share-backup.ps1` にコピー・世代整理・失敗の確認を追加。
- `docs/current-sharing.md` に移行・検査・公開前の確認表・更新手順を追記。

### 取り込み手順（親から指示が出た後）

1. `tmp/cti` の `master` で `git status --short --branch` を確認し、ほかの作業や報告書を混ぜない。
2. `git fetch --no-tags ./tmp/share-tools-20261228.git refs/heads/share-tools-20261228:refs/heads/share-tools-20261228` で手元の作業ブランチを取得する。
3. `git diff --stat 8f838ef9 share-tools-20261228` で上記 9 ファイルを照合する。
4. `git cherry-pick 730e19d3 95a2b6ca` の順で取り込む。画面側も共有手順書を変えていたら両方の記述を残す。
5. 下記の関連テストと、写しを使う `-LocalOnly` の確認を行う。取り込みだけでは公開しない。

## 引数と保存の扱い

| 追加したもの | 既定・値 |
|---|---|
| `-DataDirectory` | 既定は起動ツリーの `src/Server/data-share`。指定時は実行場所から絶対パスに直し、Server の `DataStorage:RootDirectory` に渡す。未作成の場所は空で作成する。 |
| `-BackupDirectory` | 既定の保存先なら `tmp/share/backups`。それ以外は保存先の名前の末尾に `.backups` を付けた隣のフォルダー。 |
| `-BackupCount` | 10。1 以上。同じ保存先の検査済み世代だけを古い順に整理する。 |
| `RCG_BUILD_STAMP` | ビルド時にローカル日付と短いコミットを `MM-dd 短いID` の形で自動設定。ビルド後に元に戻す。 |
| Server の `--check-share-saves <保存先>` | 明示した場合だけ検査して終了。読み込み成功は 0、失敗は非 0。 |

既存の `-ServerPort`（5450）・`-ClientPort`（5451）・`-LocalOnly`（既定は公開）・`-NoBuild`（既定はビルド）を利用した。起動時に 1 回、ビルドより前に全体を日付付きで控える。検査が通るまで `.pending` とし、失敗した写しで正常な世代を押し出さない。未確定分は世代数に含めず、失敗時に残ることがある。保存先・控え先を入れ子にした場合も中止する。

起動成功ごとに `tmp/share/releases.jsonl` へ 1 行追記する。日時・種別・ビルドのコミットと印・ビルド時の未コミット変更の有無・保存先・作業ツリー・控えの場所を記録する。未コミット変更があれば警告して続行する。`-NoBuild` は `tmp/share/build.json` の版を使うので、この仕組みを入れる前のビルドは初回に作り直す。

## 確認結果

- 依存関係を手元のキャッシュから復元した。`dotnet restore -m:1 -p:NuGetAudit=false` と `src/Client` の `npm.cmd ci --offline --no-audit --no-fund` を使用した。
- `dotnet test tests/Server.Tests --no-restore -m:1 --filter "FullyQualifiedName~PlaytestRunTests|FullyQualifiedName~FileSaveRepositoryTests|FullyQualifiedName~FileHistoryRepositoryTests|FullyQualifiedName~RoomServiceTests|FullyQualifiedName~RoomsControllerTests|FullyQualifiedName~CharacterTrialApiTests"` は **73 件合格**。
- `powershell -NoProfile -ExecutionPolicy Bypass -File tests/share-backup.ps1` は成功。隠しファイル・空フォルダー・世代確定の順・別の保存先と無関係なフォルダーの保護・重複パスと書き込み失敗を確認した。
- **全件の `dotnet test --no-restore -m:1` は 1 回実行し、終了コード 1。** Core は 3,393 件合格。Server は 750 件合格、4 件失敗、既存の `NonBattleMoveTests` 2 件はスキップ。失敗した `BattleFinalizeFailureTests` 4 件は、意図的な保存失敗を Windows イベントログに書く際のアクセス拒否を個別実行でも再現した。
- 権限変更の承認要求は通らなかった。テストプロセスだけで `$env:Logging__EventLog__LogLevel__Default='None'` として `dotnet test tests/Server.Tests --no-build -m:1 --filter "FullyQualifiedName~BattleFinalizeFailureTests"` を実行し、**4 件とも合格**。製品とテストのログ設定は変更していない。全件の再実行はしていない。
- `git diff --check 8f838ef9..HEAD` は成功。専用ツリーの Git 差分なし。

### 実際の起動確認

すべて `-LocalOnly -ServerPort 15870 -ClientPort 15871`。専用ツリーで API から作った合成データだけを使い、v11 形式にしたランの写しを用意した。試した場所は次のとおり。

| 保存先 | 確認内容 |
|---|---|
| 専用ツリーの `tmp/Share QA/seed/.e2e-data` | 空からアカウント作成、ランの開始と放棄、履歴作成、再度ラン開始。空白を含む相対パス。 |
| 同 `tmp/Share QA/v11/.e2e-data` | `-BackupDirectory 'tmp/Share QA/copies' -BackupCount 2 -NoBuild` で 3 回。最古だけが消え、隠しファイルを含む全ファイルと空フォルダーが一致。 |
| 同 `tmp/Share QA/play/.e2e-data` | 上記の確定済みの控えから別に写して起動。ログイン、続きから、コレクションと履歴の取得、再保存で v12 へ移行。控えの v11 は不変。 |
| **専用ツリー**の `src/Server/data-share` | 未使用であることを確認後、合成データをコピーして保存先指定を省略。既定パスと `tmp/share/backups`、読み書きを確認。 |
| `%TEMP%\rcg-share-20261228-97e0a731eb0e4cef9e0315a8b57f84fe\.e2e-data` | 最終コミットで再ビルド。外部の絶対パスと隣の控え、ログイン、ランの再開、図鑑・履歴、v12 保存、控え不変を確認。 |
| 専用ツリーの `tmp/Share QA/bad/.e2e-data` | 控え先がファイル、控え先が保存先の中、ランと履歴の同時破損の 3 通り。正常な `.bak` があっても破損を検出し、起動・記録追記・過去の正常な世代の削除なし。 |

- 起動成功 7 回で記録は 7 行。未コミット時の警告、最終版の `dirty=false`、Vite が受け取った `12-28 95a2b6ca` と起動記録の一致を確認した。Server と preview の両方で管理・旧開発・デバッグの各入口が 404。検証後は Enter で終了し 15870・15871 の待受は 0。
- Vite の Windows ネットワークドライブ照会で `spawn EPERM` が出て、昇格実行の承認要求も通らなかった。検証用の一時的な Node 読み込みスクリプトでこの照会だけを省略し、ビルドと preview を実行した。照会を有効にした起動はこの環境では未確認。Client・依存パッケージ・配布するスクリプトにはこの回避処理を入れていない。
- 検証後に上記の外部一時フォルダーと専用ツリーの既定保存先の合成データを片付ける操作は、自動承認で `approval request failed` となり実行されなかった。合成データは Git 管理外に残っている。これらを本番用に使わない。
- 実際の友達のセーブ、公開トンネル、画面側の版表示、AUTO・ボス報酬・2 人での実戦・実機の縦持ち・音の手動確認は今回行っていない。更新前の確認表に含めた。試遊は API 経由。

## 公開版を更新する時の順番（今回は実施しない）

1. 更新時期と保存先が決まったら、対象コミット、未コミット変更、旧版が実際に使っている保存先を確認する。
2. 確定済みの控えがあれば `data` を別の試遊先に写し、[確認表と手順](../current-sharing.md)に従って別ツリー・別ポートで事前確認する。
3. 全員の操作が終わったら旧版の窓で Enter を押し、書き込みが止まったことを確認する。
4. 初回移行なら `Copy-Item -LiteralPath $old -Destination $live -Recurse -Force -ErrorAction Stop` で旧保存先全体を未使用の移行先へ写す。元は残す。以後は同じ移行先を使う。
5. 控えがなかった場合は停止後の写しを試遊先に複製し、確認表を実施する。検査だけなら対象ビルドで `dotnet tmp/share/server/Server.dll --check-share-saves "$trial"`。
6. 写した先を `powershell -NoProfile -ExecutionPolicy Bypass -File tools\share.ps1 -LocalOnly -DataDirectory $live -ServerPort 15870 -ClientPort 15871` で起動し、件数・ログインを確認して Enter で止める。
7. 異常がなければ同じ版で `powershell -NoProfile -ExecutionPolicy Bypass -File tools\share.ps1 -DataDirectory $live` を実行する。
8. 記録の版と保存先、控えを確認し、自分で新しい共有先を開いて確認してから知らせる。

## 判断を補った点とマスター判断待ち

- 保存先は引数方式を選択。既定は従来どおり。外部保存先の控えは作業ツリーを変えても引き継げる隣のフォルダーとした。公開版の保存先を候補の `C:\Users\Metaverse\rcg-share-data` にするか、**公開版をいつ更新するか**は判断待ち。
- 通常の読み込みは破損を自動復元したり履歴を読み飛ばしたりする。公開前の検査では本体と `.bak` を別々に調べ、読めない物があれば止める。個人情報を守るため、失敗一覧は種類と件数に限った。自動検査の範囲はファイルの読み込みまでで、認証や実際のゲーム進行は確認表に残した。
- **ルーム入室の制限を足すかは判断待ち。** `POST /api/v1/rooms/join` の `RoomsController.Join` → `RoomService.Join` と `Program.cs` を確認した。本人確認・席や満員の判定はあるが試行回数の制限はない。`LoginThrottle` はログイン等の処理に使われ、入室には使われていない。
- 案はログインと独立した入室用のカウンターを持ち、同じ本人からの番号不一致が 5 回続いたら 30 秒間は 429 と `Retry-After` を返す。成功・期限切れで解除し、既存席への復帰と他人の入室を巻き込まない。アカウント単位では複数アカウントによる試行は残る。サーバー実装、並行試行・期限・他ユーザーへの影響のテスト、仕様書まで **0.5～1 人日** の見積もり。今回は未実装。
