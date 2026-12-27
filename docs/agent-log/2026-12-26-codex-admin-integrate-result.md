# 管理画面 段階3の本体統合結果

2026-12-26　[統合指示](2026-12-26-codex-admin-integrate.md) ／ [段階3の引き継ぎ](2026-12-25-codex-admin-impl-stage3-result.md)

**本体の作業ファイルに統合済み。稼働中の 5114 は旧版で、現時点では 5173 から管理画面を開けない。** 5114 の Server と 4173 の Vite preview の再起動をそれぞれ申請したが、自動承認処理がいずれも `Rejected("approval request failed")` を返した。理由の詳細は返らず、停止・起動は実行されていない。実データの `test` は既存、管理者登録は未実施。下記の順で中継の更新と本人登録が必要。

## マスター向けの開き方

1. PC のブラウザーで http://localhost:5173/ を開く。タイトル画面なら「続きから」タブで ID `test` と既存のパスワードを入力し「ログイン」。既に本人のメニューならそのままでよい。プレイ中の操作や通信が終わってからサーバーを切り替える。以降の PowerShell はいずれも本体の `tmp\cti` 直下から開始する。
2. **管理者登録の前に、4173 の中継を更新する。** 4173 を起動中の窓で Ctrl+C し、下のコマンドで同じ Tailscale アドレスに限定して起動する。アドレスは停止前に別の PowerShell で取得しておく。スマホ用の静的ファイルはそのまま使える。5173 は稼働を続けてよい。

   まず 4173 が動いている間に、起動し直す側の窓で次を実行する。

   ```powershell
   $phoneAddress = (Get-NetTCPConnection -State Listen -LocalPort 4173).LocalAddress
   $phoneAddress
   ```

   この PC の Tailscale の番地が1件だけ出たことを確認し、旧 preview を止めてから同じ窓で実行する。全インターフェースには公開しない。

   ```powershell
   Set-Location src/Client
   npx vite preview --host $phoneAddress --port 4173 --strictPort
   ```

   別の窓で次を実行する。先頭が `404 0`（中継せず本文なし）、次が `200` なら新版の拒否処理と通常配信が動いている。旧中継のままなら、登録前に 4173 を止めておく。

   ```powershell
   $phoneAddress = (Get-NetTCPConnection -State Listen -LocalPort 4173).LocalAddress
   curl.exe -s -o NUL -w "%{http_code} %{size_download}\n" "http://${phoneAddress}:4173/api/v1/admin/access"
   curl.exe -s -o NUL -w "%{http_code}\n" "http://${phoneAddress}:4173/"
   ```

3. 本体の **5114 の Server だけ** を起動中の窓で Ctrl+C して、次を実行する。保存先を普段と同じ `src\Server\data-local` に固定する。初回登録時は端末の入力要求にだけ本人がパスワードを入力する。引数や報告には書かない。既に登録済みなら登録コマンドを省き、起動コマンドだけ実行する。

   ```powershell
   $env:ASPNETCORE_ENVIRONMENT = 'Development'
   $env:DataStorage__RootDirectory = Join-Path $PWD 'src\Server\data-local'
   $env:Admin__Origin = 'http://localhost:5173'
   dotnet run --project src/Server --no-launch-profile -- --register-admin
   if ($LASTEXITCODE -eq 0) {
     dotnet run --project src/Server --no-launch-profile -- --urls http://127.0.0.1:5114
   }
   ```

   起動窓が見当たらない場合は、下記で対象を確認できる。5114 はこのツリーの Server、4173 はこのツリーの Vite preview に限る。古い PID を使い回さない。

   ```powershell
   Get-NetTCPConnection -State Listen -LocalPort 5114,4173 | ForEach-Object {
     Get-CimInstance Win32_Process -Filter "ProcessId=$($_.OwningProcess)" |
       Select-Object ProcessId,ExecutablePath,CommandLine
   }
   ```

4. 別の窓で次の結果が `True` と `200` になることを確認する。5173 が古い変換結果を返す場合はその Vite だけを再起動する（`src/Client` で `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort`）。

   ```powershell
   (Invoke-WebRequest -UseBasicParsing http://127.0.0.1:5114/openapi/v1.json).Content.Contains('/api/v1/admin/work')
   (Invoke-WebRequest -UseBasicParsing http://localhost:5173/api/v1/catalog/art).StatusCode
   ```

5. http://localhost:5173/ を再読み込みし、必要なら再ログインする。v2 メインメニューの「設定」（音・画面の動き・文字の大きさ）を1回開く。**開いた設定画面の左上、帯の中の「設定」の文字** を2秒以内に7回押す。Tab で文字に合わせ Enter を7回でもよい。メニュー項目やラン中の設定、旧 `?dev=cards` は入口にならない。登録直後は設定を開き直す。
6. 「管理者の再認証」に本人のパスワードを入力し「管理を開く」。「データ管理 Development」と「カードを空から作る」「イベントを空から作る」を確認する。無操作15分で失効するので作業は下書き保存し、「管理を終了」で閉じる。登録・台帳・ランの版は `src/Server/data-local/admin` 配下に保存される。

## 取り込んだ範囲

- 本体の基点は `master` の `2f84400d7da3b18595e92c12f0796243e7c755fb`。レビュー側では指示された報告書と `admin-stage3.bundle` だけを読んだ。bundle の基点 `667e7bd98107933d405f4c145a2cc058752c843b` が本体の祖先であることと、先端 `449f64ccd6effad609c6008e95cb18ff2feb337d` を確認。レビュー中のファイルは取り込んでいない。レビュー側への書き込み、`tmp/cpu` へのアクセス、push はなし。
- 本体内の `tmp/adm-1226/merge` に独立した Git 管理領域とクリーンな `admin-integration` ブランチを用意した。bundle を verify、fetch し、履歴を確認後、指定の `667e7bd9..FETCH_HEAD` を順に cherry-pick。本体には検査済みの差分だけを適用した。下記の右側のコミットは作業用リポジトリだけにある。本体は HEAD を進めず、今回のファイルも含めてステージしていない。

| bundle | 作業用ブランチ | 内容 |
|---|---|---|
| `bbb6cd19` | `2d722695` | 明示登録、再認証、旧経路閉鎖 |
| `cdba4d7b` | `77fd9942` | 下書き、候補検証、反映・復元、版管理 |
| `804c306c` | `0734dfbb` | カード編集・採番・取得枠、隔離戦闘 |
| `e127c37b` | `685ff257` | イベント試遊、投票・支払い・保留・次戦、仕様書 |
| `449f64cc` | `3f813567` | 段階3報告書の追記 |
| 本体への適合 | `f0893793` | 金額・収納、回帰テスト、操作説明 |

統合差分は本報告書を除いて65ファイル（新規22、変更43）。開始時の変更59、削除42、未追跡753件はすべて残っている。事前の追跡差分と統合差分はそれぞれ `git apply --reverse --check` が成功。重複した5ファイルは検証用コピーだけから既存差分を逆適用し、LFで比較して統合ブランチと一致した。本体のインデックスは開始時と同じ SHA-256、`git diff --cached` は空。組込データ、素材原本、オーナーの保存先は編集していない。従来の `data-local/dev-overrides` は0件。

## 競合解決と補った判断

- 行単位の競合はなし。未コミット変更と重なる `presentation/assets.ts` と `current-ui-v2-spec.md` では主人公のアニメーション・原画・既存絵違いの解決と仕様を維持した。開発用の割当がある場合のみ本人別、次に共通絵を優先する。`EventScreen.tsx`、`MapScreen.tsx`、`current-events.md` は収納済みの処理・案内を残し、開発背景・新入口の説明と旧HP操作の撤去を適用。
- 金額版の `StructuredJsonEditor`、`eventSchemas`、`MapScreen.test` と仕様書の変更を保持。試遊の初期値を99Gから1000Gに変更。支払欄では既存の代金を更新し、Core が価格を差し替えられる「数値 ゴールド」に統一。選択肢の必要額と支払効果も同時に変更する。候補検証は条件・固定入出金を10G単位で確認する。割合は従来どおり。商人価格、削除料、セーブv12に変更なし。
- `AdminTrial` の指定イベントは `RunMover` と同じ `NodeContent` の乱数から `EventInstance.Create` を1回だけ呼び、全員に同じ価格を渡す。通常抽選は同じ用途の乱数で `NodeEffectResolver` を通す。指定時はイベント選出の抽選を省くため、同一シードの通常抽選との価格一致は前提にしない。選択・投票・カード保留・レリック保留の種は `EventController` と照合済み。戦闘用乱数も別。試遊開始時の消耗品には `FindSpace` で座標を割り当て、入らない指定は説明付きで拒否する。
- 段階3報告の試用例は当時の記録として残した。現行手順では固定10Gの札を受け取ると1000Gから990Gになる。代金が変動する工房などは提示額を使う。[現行仕様](../current-content-workbench-spec.md)も更新した。

## テストと実行結果

| 対象 | 結果 |
|---|---|
| 型検査・ESLint | `src/Client` で `npx tsc -b`、`npm run lint` 成功。素材テスト追加後も型検査と対象 ESLint 成功 |
| 関連 Vitest | 24ファイル377件成功。素材テスト追加後に管理の4件も成功。決済表示、旧入口、アカウント、設定、マップ、イベント、絵違いなど |
| Client 全体 | 231ファイル2,938件成功。別に配布ビルドの5件成功。計232ファイル2,943件。通常の Vite 読込は `spawn EPERM`、権限申請も不成立のため `--configLoader native --pool threads --maxWorkers 4` を使用。作業用 `test-results` を除外し、`skinBundles.test.ts` だけは内部ビルドにも native 読込を指定した一時コピーで検査。jsdom の Canvas 未実装の警告あり |
| 本番ビルド | 別出力先 `tmp/adm-1226/dist` に成功。相対 import の拡張子と preserveSymlinks を一時設定で指定。v1・v2 の CSS が各1本、管理 API・再認証・試遊コードの混入なし。出力場所と500 kB超チャンクの警告あり |
| 関連 .NET | Core 551件、Server 147件成功。Server 既存2件スキップ。新設の4ケースが修正前に失敗し、修正後に成功。工房3シードの価格帯・10G刻み、全員同額、同じ条件での再読込、残高不足、本人だけの支払い、収納、通常セーブなしを確認 |
| .NET 全体 | `Logging__EventLog__LogLevel__Default=None` で `dotnet test --artifacts-path tmp/adm-1226/out --no-restore -m:1 -nodeReuse:false -p:NuGetAudit=false` を1回実施。Core 3,207件、Server 684件成功。失敗0件。既存スキップは `NonBattleMoveTests` の Event と Treasure |
| 一覧・差分 | `node tools/card-codes.mjs --check` 成功。既存の目標との差11枠はそのまま。組込の札や効果を変えていないため再発番・再査定なし。本体と統合ブランチの `git diff --check` 成功 |
| Playwright | `content-workbench` と `ui-v2.e2e` の4件を別保存先・別出力で列挙。起動は `spawn EPERM`、権限申請は `approval request failed`。ブラウザー接続ホストを利用できず、Computer Use の Chrome 操作も許可されなかった。実ブラウザーでの4件は未実行。既存の `.e2e-data` は不使用。5115・5174の待受なし |

## ポートと確認範囲

| ポート | 確認できたこと |
|---|---|
| 5114 | 本体の旧 Server が稼働。キャラ取得200、初期1000G、OpenAPI に `autoOnly` と `confirmFull` あり。管理ルートはなく、旧開発ルートが残る。新版での応答は未確認 |
| 5173 | トップ、v2、設定、管理入口、編集部品をHTTP 200で取得。配信中の変換済みコードでも2秒・7回・再認証を確認。中継先の `catalog/art` と管理の access・open・work・trial は404。現在の 5114 では本人登録しても新画面を使えない |
| 4173 | 配信中の版は変更なし。現行の配信元 `.artifacts/ui-v2-served-1226-backpack/dist`、配信先、HTTP取得の全922ファイルをバイト比較して一致。現行 JS に管理 API・入口なし。キャラ一覧200、管理の access・work・open・trial は404。管理の404は旧 Server 由来（本文162バイト）で、旧開発・debug は中継前の404（本文0バイト）。新版の拒否処理への切替は要再起動 |
| 隔離確認 | 5277 の Vite と 25861 の新版 Development Server を一時保存先で起動。一時 `test` で未登録404、CLI登録後200。jsdom で実際の v2 メニューから設定へ進み、6回では開かず7回で再認証。実 API 経由で管理画面を開き、原本429件・候補カード249件、工房の提示330G、支払後670G、自動収納、通常ランなし204、管理終了204、終了後の作業取得401を確認。React の act 警告あり。別の新版 preview では有効な認証付きでも管理3経路が本文なし404。検査用プロセスは終了、検査用データは片付けた |

実運用の本人登録、再起動後の3ポートの連携、実ブラウザーでの描画・タップ・試遊、スマホ実機、CI、長時間の対戦シミュレーションは未確認。実アカウントのパスワードやトークンは取得・記録していない。

## Claude レビュー改修の後続取り込み

レビュー済みの先端と基点を確認し、`449f64cc` の内容に対する追加差分だけを受け取る。レビュー側で通常の HEAD が `667e7bd9` のままなら、作業ツリー全体の差分には段階0〜3も入る。bundle の先端とレビュー済み内容を別のクリーンな場所で比較する。今回の bundle や `tmp/adm-1226/integration.diff` を現在の本体へ再適用しない。

後続で特に照合する箇所は `Fields.tsx`・`model.ts` の支払欄と所持金、`AdminTrial` の乱数と収納、`AuthoringCandidate` の検証、画面・背景の割当、旧経路の閉鎖、関連テストと手順。既存ラン、台帳、登録情報をレビュー側からコピーしない。登録後の実機で設定見出し、再認証、下書き、指定試遊の支払い・次戦、管理終了、4173 の遮断を再確認する。段階4以降やレビュー中の改修は今回の対象外。
