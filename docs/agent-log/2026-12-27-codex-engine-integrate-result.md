# エンジン系作業の本体統合結果

2026-12-27 JST　[統合指示 v1](2026-12-27-codex-engine-integrate.md)　作業先 `tmp/cti`　[受け渡し報告と全パス](2026-12-26-codex-engine-ceres-cards-merchant-result.md)

**817 件を反映し、未解決の競合は 0 件。** 受け渡し版と 813 件がバイト単位で一致し、残る 4 件は本体の満杯判定と強化不可表示を保つために差がある。対象外の変更は実行ログを除き不変。関連する Core・Server・Vitest、型検査、統合した TypeScript の lint は成功した。全体検査と実画面の制限は後述する。

**5114 は反映時に再起動が必要。** カードとキャラは Core の埋め込みリソースで、Server にも取引 API、DTO、接続管理、ルーム監視、開発版の許可 ID の変更がある。現行プロセスでは新しい Client に対応できない。今回は 5114・5173・4173 の停止・再起動、4173 の配信更新、公開版 KarmicShare20261226 の操作をしていない。表示作業が終わり、運用担当が反映するまで新旧の混在に注意。

## 基点と保全

- 本体と受け渡しの HEAD は `2f84400d7da3b18595e92c12f0796243e7c755fb`。基点は 2026-12-26 23:51 JST の未コミット分を含む。元の `baseline.txt` の SHA-256 は報告記載の `1c8e8d0907f4c46efd0740f111c5cb6e284f42d8da08d876911a954df6fe43d0` と一致。パッチの SHA-256 は `67eab0d98f0b0b1c16e810008eef0e8866ddd22239a82596cf5f459b158495fa`。
- [適用前 HEAD と git status --porcelain 全 450 行](2026-12-27-codex-engine-integrate-before-status.txt)と[適用前のハッシュ一覧](2026-12-27-codex-engine-integrate-before-sha256.txt)を保存。後者は `-uall` の 1,241 パス、パッチ対象の既存 55 件、表示作業とインデックスを重複なくまとめた 1,281 行。削除済み 42 件は `-` で記録した。
- **退避先のみ指定と相違。** 指定された本体外の `tmp/engine-integrate-backup-20261227/` は書込許可範囲外。新規退避と検証済みフォルダのコピーは自動承認で拒否された（`approval request failed`、詳細理由なし）。本体外には作成されていない。適用前に本体内の [tmp/engine-integrate-backup-20261227/](../../tmp/engine-integrate-backup-20261227/) を新設し、既存 55 件すべてを相対パスで上書きせず複製。適用前後に 55 件とも控えの SHA-256 と一致した。Git 管理外なので復旧が必要な間はこのフォルダを保持する。
- `-uall` は変更 255、削除 42、未追跡 944。統合と重なったのは既存変更 23 件。対象外 1,218 件のうちログ以外は現存 1,157 件の SHA-256 と削除 42 件の状態がすべて一致した。ログ 19 件でも差があったのは実行中の `2026-12-27-codex-engine-integrate-run.log` だけ。対象外の Git 状態も一致した。
- `data-local/dev-overrides/` と `src/Server/data-local/dev-overrides/` は存在せず、管理画面の調整との競合なし。ローカルデータの取込み・退避なし。読み取り専用の `../engine-20261226b/` は変更せず、元の 817 件とパッチの適用前後の SHA-256 も一致。元の作業用複製・ログ・候補台帳・依存やビルド出力・パッチ自体は転送していない。
- HEAD と `.git/index` は不変。インデックスの SHA-256 は `75246f77fab218e41af109e8f93a479e926765feda8d5f5987a38b1993c16b4e`。ステージ差分 0 件。ステージ、コミット、push はしていない。

## 適用結果と全件照合

[統合で変わった全 817 件の一覧](2026-12-27-codex-engine-integrate-after-sha256.tsv)には相対パス、適用前・受け渡し・統合後の SHA-256、照合結果を記載した。新規の適用前は `-`。ハッシュは生のファイルを使い、ソースの行比較は LF にそろえた。

| 区分 | 適用 | 一致 | 本体差分を統合 |
|---|---:|---:|---:|
| 既存テキスト | 55 | 51 | 4 |
| 新規テキスト | 233 | 233 | 0 |
| テキスト計 | 288 | 284 | 4 |
| 原本 PNG | 264 | 264 | 0 |
| 表示用 PNG | 264 | 264 | 0 |
| 基本攻防比較 PNG | 1 | 1 | 0 |
| PNG 計 | 529 | 529 | 0 |
| 合計 | 817 | 813 | 4 |

1. UTF-8 で受け渡し報告を末尾まで読み、パッチ全パスとテキスト一覧、PNG 一覧を照合。絶対パスで `git -c core.autocrlf=false apply --no-index --check $patch` を実行し、下表の先頭 3 件で競合した。元の `tmp/engine-check/before/` と本体控えの比較では、これに `run.css` を加えた 4 件だけが異なった。
2. 上記 3 件をそれぞれ `--exclude` に指定して再チェックし、同じ指定の `git -c core.autocrlf=false apply --no-index` で 285 件を適用。3 件は控え・変更前・完成版とパッチを照合し、`git merge-file -p` の結果を作業用ファイルで手修正。本体が控えと一致することを再確認して反映した。競合マーカーなし。既存 55 件に対する `git -c core.autocrlf=false diff --check` も成功。
3. 受け渡しの PowerShell 手順に従い、PNG 529 パスの重複・元のハッシュ・既存ファイルとの衝突を先に検査した。全件新規。コピー後も一覧・元・本体が全件一致した。原本と表示用は各 106×80 が 255 枚、112×157 が 9 枚。[基本攻防 24 枚の比較](2026-12-26-codex-engine-ceres-cards-merchant-basics.png)は 1480×1048。既存 PNG の差し替えなし。

### 受け渡しと異なる 4 件の理由と解消内容

| 本体相対パス | 本体に残した内容 | 取り込んだ内容 |
|---|---|---|
| `src/Client/src/api/merchant.ts` | `ApiError`、満杯の共通文言と該当する 409 だけを見分ける `isFullBackpackError` | `MerchantTradeItem`、`MerchantCommand`、予約・決済の `tradeAtMerchant` |
| `src/Client/src/screens/MerchantScreen.tsx` | 消耗品の読込中の購入禁止、サーバーで満杯と分かった場合の確認と了承後の再送 | 選択中の在庫確認、予約中の購入・削除制限、依頼・贈答・取引表示。購入禁止条件は読込中と予約中の両方を含めた |
| `src/Client/src/v2/run/MerchantLayer.tsx` | 消耗品の読込待ち、満杯 409 時の再取得と同じ取引だけの再確認、通常購入の演出 | 予約中の操作制限、右の取引欄、購入横の依頼と贈答、削除依頼、決済後の更新。import と購入禁止条件を両立 |
| `src/Client/src/v2/styles/run.css` | Claude の `.kv-pick[data-locked]` の暗く彩度を落とす表示とコメント | 末尾の商人用レイアウトを通常適用。右の取引欄、削除欄、下の購入欄の調整と既存の強化画面は別の位置 |

元の変更前から本体控えへの追加・削除行と、完成版から統合結果への追加・削除行を再比較した。同じ行に合流した取引用の import と `reserved ||` の部分を除くと、順に 9、12、25、2 行が一致。差分理由が不明なファイルはない。

## Claude が再開する時の確認箇所

表示作業から別に抽出した **77 件は全件不変**。内訳は `.artifacts/proportions-adopt/` 7 件、`art/source/_archive/2026-12-26-proportions/` 12 件、`art/source/_prototypes/2026-12-26-proportions/` 38 件、ツールと Client の 20 件。後者は `standing-hd.mjs`、`v2-standing.mjs`、`lib/standing-pose.mjs`、`DeckSelectSheet.tsx` とテスト、`deckOrder.ts` とテスト、`DeckViewer.tsx`、`RestLayer.tsx` とテスト、チュートリアル台本と会話テスト、`compact.css`、立ち絵・図鑑・アイコン・カード・戦闘表示を含む。

再開時は上の 4 件と下表の現行ファイルを読み直す。特に `run.css` の古いコピーを戻すと取引欄が消える。素材一覧を生成し直す場合もカード絵の追加を保持する。以下は通常適用できた箇所。受け渡しの変更前と本体が同じだったため、先行変更はそのまま引き継いでいる。

| パス（Client 内は `src/Client/` から） | 維持した内容と統合点 |
|---|---|
| `src/v2/run/MerchantLayer.test.tsx` | 購入・満杯・長押しの既存テストに取引モックとルームの 4 ケースを追加 |
| `src/v2/run/party.ts` | 既存の進行案内に、離店後の自分宛ての申し出を追加 |
| `src/screens/MapScreen.tsx` | 既存の商人再表示・購入経路に取引案内と最新スナップショットの反映を追加 |
| `src/screens/MerchantScreen.css` | 従来画面の売り場に専用の取引欄、折り返し、地図の案内を追加 |
| `src/components/MerchantTrade.tsx`、`MerchantTrade.css` | 新規の共通部品。画面固有の CSS は v1・v2 各ファイルに分離 |
| `src/api/types.ts` | 既存の在庫・収納型に取引の品目、期限、相手、任意の `trades` を追加 |
| `src/presentation/generated/actor-assets.json` | `actors`・`heroes` と既存の絵の順序は一致。`cardArt` 166→421、`cardArtFull` 8→17 の追加 ID だけが変わり、各 PNG と一致 |
| `src/presentation/adoptedArt.test.ts` | 既存の絵の切替検査を残し、初期・報酬・伝説と基本攻防の本人別画像を検査 |
| `e2e/character-layout.e2e.ts` | レイアウト検査の表示順にセレスを追加 |
| `e2e/character-trial.e2e.ts` | 既存 3 人にセレスの開始・戦技と奥義の表示を追加 |

| 本体のその他の箇所 | 維持した内容と統合点 |
|---|---|
| `AGENTS.md`、`CLAUDE.md` | 既存の運用・試遊手順を保ち、4 クラスの枠、伝説数、開発許可、取引の検証を更新 |
| `docs/current-art-asset-spec.md` | 先行した等身・戦闘シートの記載を保ち、セレスの扱いとカード絵の採用範囲を更新 |
| `docs/current-ui-v2-spec.md` | 吹き出し・立ち絵・デッキの記載を保ち、商人の配置とセレスの紹介を更新 |
| `docs/current-sharing.md` | 共有版で選べる 3 人は維持。準備中 9 人、開発版 10 人の区別を反映 |
| `docs/current-backpack-spec.md` | 自動収納と廃棄の既存規則に受取側の満杯確認を追加 |
| `docs/current-gold-spec.md` | 価格・削除料を保ち、支払いと予約解除の条件を追加 |
| `docs/current-multiplayer-room-spec.md` | 席と再取得の規則を保ち、商人の同期と切断処理を追加 |
| `docs/current-card-code-spec.md`、`docs/current-character-class-card-pool-spec.md` | E2、各クラスの枠、本人伝説、贈答時の取得条件を反映 |
| `docs/current-characters-and-class-cards.md`、`docs/current-card-pool-list.md`、`docs/card-value-audit.md` | キャラ・カード効果、管理番号・候補数と査定を更新。管理番号と査定を再生成して一致を確認 |
| `src/Core/Data/Characters/` | 既存 8 人は `deck` 以外が適用前と一致。シルヴィのジャストガードを保持。セレスは新規 |
| `src/Core/Data/Cards/` | 既存カードの ID・定義を維持。新規 225 種は初期 36、本人専用 45、共有 63、汎用 72、本人伝説 9。ほか既存汎用 27 種に絵を割当 |
| `src/Core/Merchant/` | 既存の購入・収納・削除を保ち、在庫の予約、依頼と贈答の確定・解除を追加 |
| `src/Server/Controllers/MerchantController.cs` と `src/Server/Dtos/` | 通常購入の満杯了承を保ち、`reserve`・`resolve`、席と取引内容の検証、取引情報の返却を追加 |
| `src/Server/Services/Rooms/RoomPresence.cs`、`RoomWatchdog.cs` | 在席・CPU 移行処理と併せて接続の識別と古い予約の解除を実施 |
| `src/Server/appsettings.Development.json` | 開発用 `PlayableIds` に `enhancer_ceres` だけを追加。共通設定と Share 設定は変更なし |
| `tests/Core.Tests/`、`tests/Server.Tests/` | 既存の検査にセレス、初期デッキ、報酬・図鑑、伝説、商人 API と SignalR の検査を反映。個別パスは全件一覧に収録 |

組込カードは全 474 種、伝説 17 種。通常 12 人は全員コモン・レア・エピックが各 20 種、ボス候補 3 種。ユニバーサル各 10 種は別枠。つかさは教材専用のまま。セレスは開発版の試遊用仮性能で、ミレイユとリラは準備中。初期デッキの変更は新規ランに適用する。

## 検証

全体実行は dotnet と Vitest 各 1 回。以降は対象を限定した。各行の件数には重複がある。出力、隔離設定、比較用ファイルは本体内の `tmp/cti-check-20261227/` に置いた。

| 検査 | 結果 |
|---|---|
| 管理番号・査定 | 474 種、番号変更 0。再生成後に `--check` 成功。UTF-8・LF の査定と一覧は受け渡し同一 |
| 関連 dotnet | Core 506、Server 96 成功。カタログ・戦闘・報酬・CPU 探索・取得経路を含む |
| 関連 Vitest | 21 ファイル 305 件成功。商人両画面、API、パーティ、絵、査定、選択、図鑑、デッキ・強化など |
| 型検査・ESLint | `npx tsc -b` 成功。対象の TS・TSX 11 件はエラー・警告 0。全体の `npm run lint` は対象外の 1 エラー、警告 0 |
| dotnet 全体 | Core 3,281 成功、失敗・スキップ 0。Server 計 733、727 成功、4 失敗、2 スキップ |
| Vitest 全体 | 245 ファイル中 243 成功。計 3,063 件、3,059 成功、1 失敗、3 未実行。設定読込失敗 1 スイートとローカルの一時テスト 1 件 |
| 統合箇所の再確認 | Server 41 件成功。予約・支払い・切断のルーム通知、取引 API、監視、セレスの試遊を含む。Vitest 12 ファイル 206 件成功。両画面の購入・満杯 409、売切、ルームの依頼・贈答を含む |
| 管理画面の関連確認 | Client 6 ファイル 26 件、Server 41 件成功 |
| Playwright | 5294・5295 と専用データ領域に隔離した設定で 4 ファイル 11 件を列挙。実行は `spawn EPERM`、ブラウザー実行 0 件 |

### 失敗と未実行の切り分け

- **全体 lint** は `src/Client/src/v2/ui/DeckSelectSheet.test.tsx:82:36` の `_locked` が `@typescript-eslint/no-unused-vars` に該当。この未追跡ファイルは作業前後とも SHA-256 `852f0d19b68214167ec08250e6ac5b3fed25cdc711a18593faf216148341f3df`。Claude の再開対象なので手を加えていない。再開時にこの箇所の未使用変数を確認する。
- **Server** は `BattleFinalizeFailureTests` の保存・削除失敗の各 2 ケースで Windows の `EventLogInternal.OpenForWrite` がアクセス拒否。適用前の控えを使って新規ファイルを除いた本体の Core・Server・Server.Tests を `pre/` に複製し、同じ 4 件で同じアクセス拒否を再現した。統合後にテストプロセスだけ EventLog 出力を無効にして 4 件すべて成功。本番設定は変更なし。`NonBattleMoveTests` の 2 件は既存の明示的なスキップ。イベント専用マスがないことと、シード 58 の宝箱が深い行にあることによる。
- **Vitest の既知事象** は `skinBundles.test.ts:37`。アプリをビルドする前の Vite 設定読込で `spawn EPERM`。変更していない `vite.config.ts` の `loadConfigFromFile` 単独でも再現した。検証用設定 `skin.config.mts` でメモリ上のテストだけに設定の直接 import、`configFile: false`、`resolve.preserveSymlinks: true` を適用し、本番用ビルドの CSS 分離など同じ検査 5 件が成功。通常の自動読込は未成功。
- **Vitest の追加の失敗** は Git 管理外の `src/Client/test-results/admin-verify-1227/smoke.test.tsx:15`。専用環境変数と 5279 の Origin が揃わず、API を呼ぶ前の隔離チェックで `Error: isolation`。通常のテスト実行では専用環境を用意しない。一時サーバーと専用データでの再確認は自動承認で拒否された。上記の管理画面単体と API のテストに限定して再確認した。この一時テストの通し結果は未確認。
- **Playwright** は制限外での実行申請も 1 回で打ち切った。隔離テストと Playwright の申請はいずれも自動承認が `approval request failed` を返し、詳細理由なし。確認後に 5115・5174・5279・5294・5295 の待受なし。5114・5173・4173 の待受は維持。

### コマンド

本体ルート。各プロセスは独立して実行した。下の `$net` は共通オプションをまとめたもの。査定は出力と受け渡し版を照合してから保存した。

```powershell
node tools/card-codes.mjs
node tools/card-codes.mjs --check
$audit = ((node tools/card-value-audit.mjs) -join "`n") + "`n"
[IO.File]::WriteAllText((Join-Path (Get-Location) 'docs/card-value-audit.md'), $audit, [Text.UTF8Encoding]::new($false))
$net = @('--artifacts-path','tmp/cti-check-20261227/net','-m:1','-p:NuGetAudit=false','-p:UseSharedCompilation=false')
dotnet test @net --filter 'FullyQualifiedName~Merchant|FullyQualifiedName~MerchantTrade|FullyQualifiedName~CharacterTrial|FullyQualifiedName~CharacterFoundation|FullyQualifiedName~CharacterAvailability|FullyQualifiedName~.Data.|FullyQualifiedName~.Rewards.|FullyQualifiedName~CardPool|FullyQualifiedName~FourClass|FullyQualifiedName~RoomHub|FullyQualifiedName~RoomWatchdog|FullyQualifiedName~CpuSearchContentSmoke|FullyQualifiedName~PlaytestRun|FullyQualifiedName~GuardianTrial|FullyQualifiedName~CatalogController|FullyQualifiedName~Bestiary|FullyQualifiedName~ExpandedReward'
dotnet test @net
dotnet test tests/Server.Tests @net --no-build --filter 'FullyQualifiedName~MerchantTradeTests|FullyQualifiedName~RoomHubTests|FullyQualifiedName~RoomWatchdog|FullyQualifiedName~CharacterTrialApiTests'
dotnet test tests/Server.Tests @net --no-build --filter 'FullyQualifiedName~.Controllers.Admin'
dotnet test tmp/cti-check-20261227/pre/tests/Server.Tests --artifacts-path tmp/cti-check-20261227/pre-net -m:1 -p:NuGetAudit=false -p:UseSharedCompilation=false --filter 'FullyQualifiedName~BattleFinalizeFailureTests'
# 以下の 4 件だけ別プロセスで出力先を変更
$env:Logging__EventLog__LogLevel__Default='None'
dotnet test tests/Server.Tests @net --no-build --filter 'FullyQualifiedName~BattleFinalizeFailureTests'
```

Client は大文字ドライブの `src/Client` で実行。

```powershell
npx tsc -b
npm run lint
npx eslint e2e/character-layout.e2e.ts e2e/character-trial.e2e.ts src/api/merchant.ts src/api/types.ts src/components/MerchantTrade.tsx src/presentation/adoptedArt.test.ts src/screens/MapScreen.tsx src/screens/MerchantScreen.tsx src/v2/run/MerchantLayer.test.tsx src/v2/run/MerchantLayer.tsx src/v2/run/party.ts
npx vitest run --configLoader native --pool=threads --maxWorkers=4 MerchantLayer merchant.test MerchantScreen party.test adoptedArt CardArtOwner cardValue CharacterTrial CharacterSelect showcaseCast heroKit characterOrder Bestiary BattleScreen.skill DeckSelectSheet deckOrder RestLayer
npx vitest run --configLoader native --pool=threads --maxWorkers=4
npx vitest run --configLoader native --pool=threads --maxWorkers=4 RunScreen MapScreen MerchantScreen MerchantLayer merchant.test party.test
npx vitest run --configLoader native --pool=threads --maxWorkers=4 src/admin/
npx vitest run --configLoader native --pool=threads --maxWorkers=4 --config ../../tmp/cti-check-20261227/skin.config.mts skinBundles.test.ts
npx playwright test --config ../../tmp/cti-check-20261227/playwright.config.mts character-layout character-trial merchant room-run
npx playwright test --config ../../tmp/cti-check-20261227/playwright.config.mts character-layout character-trial merchant room-run --list
```

## 残る実画面確認

- 開発版の選択・図鑑の 2 段目右端にセレスが表示されること、初期手札、戦技「救いの灯」の対象指定、奥義「白百合の奇跡」、勝利後の報酬を確認する。専用の顔絵、HD 顔絵・立ち絵、大写し、個別テーマは元の受け渡しでも未整備。本人の立ち姿など既存素材での見え方を確認する。
- 基本攻防 24 枚と比較シート、通常・強化・原画設定、長文の収まり、管理画面の査定を確認する。数値の最終調整や長時間の対戦シミュレーションは実施していない。
- 別アカウントの 2 席で「ねだる」「削除をねだる」「おごる」を試し、支払い前後の在庫・残高・取得先、本人の削除回数、満杯時の了承とキャンセル、離店後の案内を確認する。予約の取消・拒否、2 分経過、切断、次マスへの移動も確認する。実ネットワークの WebSocket と同時操作は未確認。
- v2 と `/?ui=v1` のスマホ幅で、棚の右側、下の購入欄、削除欄、マップ案内が重ならず操作できるか、ソロでは取引が出ないかを確認する。強化不可の札の暗さと並び、チュートリアルの吹き出し、アイコンと立ち絵は表示作業を再開する際の確認点。
