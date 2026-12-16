# master 6303c091 の CI 失敗調査と修正

2026年12月17日　Codex

[GitHub Actions の実行 49850925678](https://github.com/rikimomosaka/roguelike-cardgame/actions/runs/49850925678) で失敗したテストは **Core 1件と E2E 1件**。Server は637件合格、既存の2件がスキップ。Client の lint は事前情報の5か所に対し、CI ログと修正前のローカル実行で確認できたのは **2か所** だった。

バックパック導入前の手順が残っていたテスト2本と、JSX の空白の書き方を修正した。ゲームの挙動、既存の検証条件、待ち時間、CI 設定は変更していない。**実ブラウザでの E2E 再実行は未完了**。

## 原因と修正

- **Core**　[AutoTargetingParityTests.A_potion_thrown_at_another_enemy_moves_the_queued_attacks_too](../../tests/Core.Tests/Battle/Engine/Cpu/AutoTargetingParityTests.cs) は、旧スロット番号の 0 を `UsePotion` に渡していた。現在は 1 から採番するバックパックの個体 ID を受け取るため、`BackpackState.Get(0)` で「その品はありません。」が発生。単独実行でも同じ例外を再現した。テストでは爆弾1個だけを用意し、`Assert.Single` で取得した個体の ID を渡す。予約済み攻撃と爆弾の両方が2体目を狙うという元の検証は維持した。
- **E2E**　[tutorial.e2e.ts](../../src/Client/e2e/tutorial.e2e.ts) の「the tutorial can be played from the first line to the end, including the potion step」で、ポーション報酬の受取直後に背面の「カード報酬」をクリックしていた。CI では初回と再試行2回とも、前面のバックパックがクリックを受けて旧89行目で10秒後にタイムアウトした。仮置きのヘルスポーションを1列1行に置き、縦2マスを占めたことを確認して閉じる操作を追加した。「三段突き」を選んだ後は行き先の「デッキに加える」も押す。報酬4件の受取、デッキの2枚、再読込後の完了確認を残した。
- **Client**　[EventScreen.tsx](../../src/Client/src/screens/EventScreen.tsx#L135) と [RewardPopup.tsx](../../src/Client/src/screens/RewardPopup.tsx#L201) に全角空白が1文字ずつ直接入っており、`no-irregular-whitespace` に違反していた。同じ文字を `{'\u3000'}` と明記し、表示上の間隔を保った。

## 検証結果

| 項目 | 修正後の結果 |
|---|---|
| .NET 10 ソリューションのビルドと xUnit | ビルド成功。Core 2,943件合格、Server 637件合格、既存2件スキップ、失敗0件 |
| TypeScript | CI のアプリ型検査と、対象の E2E ファイルを別途指定した型検査が合格 |
| ESLint、Vitest、本番ビルド | lint エラー・警告ともに0件。126ファイル、1,160件合格。ビルド成功。500 kB 超のチャンク警告あり |
| Playwright | テスト一覧で該当の1件を確認。サーバー起動時と別起動後のワーカー生成時に `spawn EPERM`。Chrome の操作も未承認のため、実際のクリックと画面の重なりは再検証できていない |
| 代替の結合確認 | 一時的な Vitest／jsdom テストと E2E 用の実サーバーで、最初の会話から戦闘の20操作、報酬の収納、カードの行き先選択、デッキ確認、メニュー復帰まで通過。API で `offered: true` と `completed: true` を確認。戦闘中の対象位置は模擬した |

ローカルでは MSBuild を単一ノードで実行した。Server の初回は障害処理を検証する `BattleFinalizeFailureTests` の4件が Windows イベントログへの書き込み拒否で失敗したため、テストプロセスだけ `Logging__EventLog__LogLevel__Default=None` にして全件を再実行した。ビルド時に既存の CS8602 と NuGet の脆弱性情報取得に関する NU1900 が出た。Vite のネットワークドライブ照会には既存の `tmp/ci16-local.cjs` を使い、Vitest は threads で実行した。これらの検証用設定と一時ファイルは bundle に含めていない。

## 受け渡し

- [差分 bundle](../../tmp/ci-6303-fix-20261217.bundle) の基点は `6303c091e6bfe94fb4c2b70e9e8b7f2df7ba2d4f`。作業用リポジトリ `tmp/ci6303` の `codex/ci-6303-fix-20261217` に修正 `a213bd64` と本報告を収録した。
- `git diff --check`、`git bundle verify`、別リポジトリでの展開とツリー照合を実施。元の master にはコミットしていない。リモートへの push と CI の再実行は行っていない。
- 検証用に起動した 15115、15174 だけを停止した。開発サーバー 5114、5173 は作業前と同じ PID で稼働している。

## 所要時間と使用量の増分

- 日本時間 2026年12月17日 07時41分20秒から07時52分02秒まで約10分42秒。以下は報告の最終記入と梱包の直前までの記録。
- Codex 週間使用率は 23.0% から 24.0% へ。表示上の増分は **1.0ポイント**（アカウント単位の丸め値）。
- 本セッションのトークン増分は入力 5,642,578（キャッシュ 5,520,120、キャッシュを除く入力 122,458）、出力 15,756、合計 5,658,334。各呼び出しの再入力を含む。
