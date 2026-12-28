# 統合ごとのブラウザ確認（2026-12-28）

**必須8件の実行コマンドと CI の分離を実装した。ブラウザでの合否は未確認。** 必須分も通常の全件も、Playwright が最初のサーバーを起動する際の `spawn EPERM` で実行0件だった。起動失敗を記録して終了コード1を返すところまで確認した。

## 基点と受け渡し

- [指示書](2026-12-28-codex-e2e-runner.md) の基点は `tmp/cti` の master 先端 `8f838ef92cf6e962129b1f11819a069423baa9e4`（保全 8/8 `ebdc71e9` の次）。
- 作業ツリーは `C:\Users\Metaverse\projects\roguelike-cardgame\tmp\cti\.worktrees\e2e-runner-20261228`。以下、実行結果とログのパスはこのツリーからの相対パス。
- ブランチは `e2e-runner-20261228`。コミットは `19598cca4e39cb31d80448a0e54c408424e9d3c8`「統合時のブラウザ確認を専用の空きポートで実行し、同じ8件をCIで必須にする」の1件。親コミットは上記の基点と一致。
- 兄弟ディレクトリの作成と親の `.git` への書き込みはこの環境の権限外。権限申請は `approval request failed` で拒否された。ローカルクローンも Git の sh 起動時に Win32 error 5 となり、権限申請が同じ理由で成立しなかった。そこで Git 管理外の `.worktrees` に専用の bare リポジトリ `e2e-runner-20261228.git` を作り、親のオブジェクトを読み取り参照する別の作業ツリーを作成した。親のブランチ一覧には出ない。取り込みまではこの2つを残す。
- push・親への取り込み・許可設定の変更はしていない。`tmp/cti` の作業ファイルに直接加えたのはこの報告書だけ。

## マスターの PC での実行

Git、Node.js、.NET 10、Chrome と Client の依存パッケージがある状態で、実装を含むツリーの直下から PowerShell で次を1回実行する。上記作業ツリーでは `npm ci` 済み。`tools\e2e-core.cmd` のダブルクリックでもよい。

```powershell
.\tools\e2e-core.cmd
```

- [今回の1枚](../../.worktrees/e2e-runner-20261228/docs/agent-log/2026-12-28-e2e-core-result.md) は `docs/agent-log/<日本日付>-e2e-core-result.md`。同じ日は最新の1回に更新する。実行別の全文ログ・JSON・画像・トレースは `.artifacts/e2e-core/<日付>-<識別子>/`。この2種類の実行結果はコミットに含めていない。
- OS にループバックの空きポートを2つ割り当ててもらう。両方決まってから解放し、Playwright が Server と Vite を起動する。既存サーバーの再利用は無効。ビルドと `.e2e-data` は実行ごとに分け、通常 E2E のデータを消す初期化処理も通さない。通常の直接実行では従来の 5115・5174 を使う。
- 失敗、起動エラー、対象の改名による未検出、スキップは非ゼロ終了。CI の再試行は最終結果で数え、最後まで失敗したテストには最初のエラーの先頭行を載せる。

## 必須にする8件の案

複数のテストがあるファイルも1件ずつに絞った。正確な名前は [tools/e2e-core.txt](../../.worktrees/e2e-runner-20261228/tools/e2e-core.txt) が手元・CI 共通の一覧。テストの追加・書き換えやゲーム画面の変更はしていない。

| ファイル | 選んだ確認と理由 |
|---|---|
| `ui-v2` | 初訪問から新画面で戦闘を始め、旧画面を経て戻る。同じ戦闘を再開できるか確認する。 |
| `combat-turn` | 2回の攻撃予約からターン解決まで。予告と実際のヒットが一致するかを見る。 |
| `party-run` | 1人で2キャラを操作し、レリック・戦闘・報酬を両者で進める。 |
| `room-run` | 別アカウントの2席で投票・戦闘・報酬まで進め、同期が途切れる箇所を拾う。 |
| `summon-card` | 1枚目の召喚と2枚目の処理で、味方の召喚枠を確認する。 |
| `character-layout` | 図鑑と選択画面の下端、3人目の表示、タブの高さを確認する。 |
| `merchant` | 固定の店で価格・購入確認・お礼と購入処理の呼び出しを確認する。 |
| `mobile-layout` | 664×390 の図鑑と説明窓の縮尺を確認する。実機確認は含まない。 |

## 実行結果

| 確認 | 結果 |
|---|---|
| 必須8件 | コミット後は API 58412・Vite 58413。0.5秒で環境エラー、終了1。実行0、成功0、テスト失敗0、未実行8。完成前の動作確認も別の空きポートで同じエラー。完走時間と10分以内の達成は未測定。 |
| 通常の全件を最後に1回 | `src/Client` で `npx playwright test`（出力先とレポーターを指定）。約1.7秒で環境エラー、終了1。成功0、テスト失敗0、実行0。個別の失敗名はなし。テストの古さ・画面不具合は判定できない。 |
| 選定と CI | `--list --test-list` で8ファイル8件、`--list --test-list-invert` で30ファイル66件。列挙計74件。通常は `network-usage` が条件付きスキップ、`run-walk` の通しは未指定。必須分の JSON 上のファイル名・タイトルも一覧と一致。 |
| 静的確認 | `npm run lint`、`npx tsc --noEmit -p tsconfig.app.json`、`playwright.config.ts` の単独型チェック、`node --check tools/e2e-core.mjs`、`git diff --check` が成功。`js-yaml` で CI を読み、必須ステップと試験運用だけの `continue-on-error: true` を確認。GitHub Actions は未実行。 |
| 待受 | 作業前後とも 5114・5173・4173・5450・5451 は順に PID 44092・40224・66340・102780・60212 で継続。5115・5174 と今回の動的ポートに残留なし。プロセスの停止操作なし。 |

必須のログは [playwright.log](../../.worktrees/e2e-runner-20261228/.artifacts/e2e-core/2026-12-28-Aq29nk/playwright.log) と同じ場所の `results.json`。全件は [.artifacts/e2e-all-20261228.log](../../.worktrees/e2e-runner-20261228/.artifacts/e2e-all-20261228.log) と `.artifacts/e2e-all-20261228.json`。ブラウザ起動前なので画像・トレースはない。

## 起動拒否の切り分けと許可案

1. 通常権限で Node 26.15.0、.NET SDK 10.0.405、Playwright の列挙、空きポートの取得、結果の書き込みは動いた。Chrome の実行ファイルもある。
2. 両ログとも空きポートへの事前接続の `ECONNREFUSED` は既存サーバーがいないことを示す。その次の `Starting WebServer process dotnet run` の直後、`Process started` の前に `spawn EPERM`。Playwright が Windows のシェル経由で最初の webServer を生成する段階で止まった。dotnet 自体のビルド失敗は観測していない。Vite と Chrome はまだ呼ばれていない。
3. Codex の Windows サンドボックス内で再現し、今回の許可済みコマンド一覧には専用コマンドも Playwright もない。同一コマンドのサンドボックス外での再試行は、必須分・全件とも自動承認処理に `approval request failed` で拒否された。詳細理由は返されず、特定の OS 制限か許可規則かを確定する比較はできていない。別スクリプト経由で拒否を回避していない。
4. 親の `.claude/settings.local.json` にはすでに `Bash(npx *)` があり、確認した2ファイルで deny は0件。[12/25の成功](2026-12-25-claude-gold-integrate-result.md)、[12/26の成功](2026-12-26-claude-admin-stage5-review-result.md)、12/27 は[拒否](2026-12-27-claude-standing-1020-result.md)と[成功](2026-12-27-claude-icons-order-result.md)の両方が記録されている。Claude の当時の拒否原因はこの実行だけでは特定できない。

**Codex の候補1行**。取り込み後の `tmp/cti` で、信頼できるコードについて専用コマンドのサンドボックス外実行を認める場合のみ、`~/.codex/rules/default.rules` に追加して再起動する。AI からはパターンと同じ絶対パスで呼ぶ。相対パスで呼ぶ別の作業ツリーには適用しない。

```text
prefix_rule(pattern=["C:\\Users\\Metaverse\\projects\\roguelike-cardgame\\tmp\\cti\\tools\\e2e-core.cmd"], decision="allow")
```

これは起動先のリポジトリ内の処理にも権限を与える。設定により承認画面の引数や管理側の制約が異なるため、今回の環境での有効性は未検証。全体の権限を広げず、当面はマスターの PC から直接流す案を勧める。[Codex のルール](https://developers.openai.com/codex/rules/)・[Windows のサンドボックス](https://developers.openai.com/codex/windows/)

Claude Code の PowerShell ツールで専用コマンド自体の許可が必要な場合に限り、`.claude/settings.local.json` の `permissions.allow` に追加する候補は `"PowerShell(.\\tools\\e2e-core.cmd)"`。シェルの承認と OS の子プロセス制限は別に確認する。[Claude Code の許可規則](https://code.claude.com/docs/en/permissions)

## 親の次の指示後に取り込む手順

変更は7ファイル。追加は `tools/e2e-core.cmd`、`tools/e2e-core.mjs`、`tools/e2e-core.txt`。更新は `src/Client/playwright.config.ts`、`.github/workflows/ci.yml`、`CLAUDE.md`、`AGENTS.md`。CI は同じコマンドを必須にし、残りは一覧の逆指定で試験運用する。反映は push 後。

親の `tmp/cti` で対象ファイルの作業中の差分を確認してから、ローカルの専用リポジトリから取り込む。以下は未実行。

```powershell
git status --short
git fetch ./.worktrees/e2e-runner-20261228.git refs/heads/e2e-runner-20261228
git show --stat FETCH_HEAD
git cherry-pick 19598cca4e39cb31d80448a0e54c408424e9d3c8
.\tools\e2e-core.cmd
```

## 判断を補った点とマスター判断待ち

- 「8本」を各ファイルの代表1件、合計8件とした。旧画面を含む8件を必須として採用するかはマスター判断待ち。
- 空きポートと保存先を毎回変え、同日の結果は最新1枚、詳細は実行別とした。親の Git が読み取り専用だったため、コミットの受け渡しには上記の別リポジトリを使う。
- 許可設定を追加するかはマスター判断待ち。現時点では設定を変更していない。
