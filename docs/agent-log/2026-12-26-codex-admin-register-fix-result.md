# 管理者登録の不具合修正結果

2026-12-26　[作業指示](2026-12-26-codex-admin-register-fix.md) ／ [管理画面の開き方](../current-content-workbench-spec.md#開き方)

**修正済み。5114 は停止中で、本人による登録を再実行できる。** 実アカウントの登録やパスワード照合は行っていない。アカウントの改名・再作成・パスワードの再設定は不要。

## マスターの再実行手順

1. 5114 を停止したまま、対話できる PowerShell で次を実行する。開発用の保存先を本体に固定する。

   ```powershell
   Set-Location -LiteralPath 'C:\Users\Metaverse\projects\roguelike-cardgame\tmp\cti'
   $env:DOTNET_ENVIRONMENT = 'Development'
   $env:ASPNETCORE_ENVIRONMENT = 'Development'
   $env:DataStorage__RootDirectory = Join-Path $PWD 'src\Server\data-local'
   $env:Admin__Origin = 'http://localhost:5173'
   dotnet run --project src/Server --no-launch-profile -- --register-admin
   ```

2. 「登録済み test のパスワードを入力してください > 」が出たら、普段のログイン用パスワードを本人が入力し、Enter を押す。文字も伏せ字も表示されない。コマンドの引数やチャットには入力しない。
3. PowerShell のプロンプトに戻ってから `$LASTEXITCODE` を実行する。「管理者を登録しました。」と終了コード `0` で完了。登録コマンドはサーバーを起動せずに終了する。`1` の場合は端末の理由を確認する。アカウントが見つからない場合は保存先を、パスワード不一致の場合は入力を確認する。

## 原因と確認

- 通常ログインは `FileAccountRepository.FindCaseInsensitivePath` でファイル名を大小文字の区別なく検索し、`AccountsController.Login` が保存時の ID 表記を返す。画面もその表記を保持する。
- 本体の保存先を読み取り専用で確認した。検索で `TEST.json` が一意に見つかり、旧登録処理がパスワード照合に進めない原因は、取得後の `Id: "test"` という小文字限定の比較だと真偽判定で確認した。実際に前回入力されたパスワードの正否は不明。
- 管理 API は保存済み ID とリクエストの ID を、Client は設定画面の入口、管理通信、ログアウトをそれぞれ小文字限定で判定していた。修正前の隔離テストでも、正しいパスワードで大文字・混在表記の登録が失敗し、ヘッダーの表記だけが違う場合は管理操作が 404 になった。画面でも大文字・混在表記のときに入口が出なかった。

## 修正内容

- `AdminAccess.cs` の登録・再認証・管理 API 認可で、対象 ID とヘッダーの照合を通常ログインと同じ `OrdinalIgnoreCase` に統一した。対象は引き続き既存の `test` 本人のみ。トークンと登録情報の照合には保存時の ID を使う。パスワード、接続元、Origin、セッションの検証条件は維持した。
- `Program.cs` ではローカル登録時に限り、環境、アカウントなし、パスワード未設定・不一致、保存先やファイルの問題を区別して表示する。管理 API の再認証失敗は理由を付けずに 401、本人情報を読み取れないときは未登録時と同じ 404 を返す。
- Client は `admin/accountId.ts` に判定をまとめ、`SettingsScreen.tsx`、`admin/api.ts`、`AccountContext.tsx` でログイン応答の ID をそのまま使う。通常ログイン、アカウントファイル、保存形式は変更していない。現行仕様と回帰テストも更新した。

## テスト結果

| 確認 | 結果 |
|---|---|
| 関連 .NET | `dotnet test tests/Server.Tests` の Admin、Account、LoginThrottle、PasswordHasher 関連 **127 件成功**。失敗・スキップ 0 件。出力先を `tmp/admin-regfix/out` に分離。通常ログインと登録、本人確認、セッション、ログアウト、誤入力時の応答、読込異常時の拒否を確認 |
| 登録コマンド | 隔離した一時データで上記の `dotnet run` が成功し、終了コード 0。ファイル名と内容は不変。ビルド済み Server の同じ登録処理で対象外環境、アカウントなし、ファイル形式不正、パスワード未設定、不一致の 5 ケースは各 1。理由表示、入力値の非表示、失敗時に登録が作られないことを確認 |
| Client | `src/Client` で `npx tsc -b` と `npm run lint` が成功。関連 Vitest は **6 ファイル 83 件成功**。jsdom と模擬 API で 3 通りの ID 表記を使い、通常ログイン、設定見出しの 7 回操作、再認証、管理画面の取得・終了、ログアウトを確認 |
| 配布・差分 | Vite のメモリ上の本番ビルドで 4 個の JS 出力に管理 API の URL・再認証文言などが含まれないことを確認。`git diff --check` 成功 |
| Playwright | `content-workbench` を大文字 ID に更新。既存の E2E データを避けた一時設定で 1 件を列挙した。実行は `spawn EPERM` で開始できず、再申請も自動承認処理が `approval request failed` で拒否した。詳細な理由は返らなかった。実ブラウザーでの確認は未実施。5115・5174 に残った待受なし |

本体 `tmp/cti` の基点は `master` の `2f84400d`。既存の未コミット変更を維持し、今回の変更も未ステージで残した。コミット・push なし。5173・4173 は操作していない。実データでの本人登録と登録後の実機確認、全件テスト、CI は未実施。
