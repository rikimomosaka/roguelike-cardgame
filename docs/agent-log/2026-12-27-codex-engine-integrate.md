# エンジン系作業 本体統合指示 v1（2026-12-27）

- 版: v1（2026-12-27 01:00 JST 送付版。旧版なし）
- 担当: Codex（チャッピー）。作業場所は本体 `tmp/cti`（`C:\Users\Metaverse\projects\roguelike-cardgame\tmp\cti`）。
- あなたは統合担当。実装の新規設計はせず、受け渡しを本体へ適用し、競合を両立させ、検証して報告すること。

## 統合対象（読み取り専用ソース）

エンジン系作業が別コピー `tmp/engine-20261226b` で完了している。ソース側は一切変更しないこと。

- テキストパッチ288件（変更55・新規233）: `tmp/engine-20261226b/docs/agent-log/2026-12-26-codex-engine-ceres-cards-merchant-handoff.patch`
- 新規PNG529件: 相対パスコピー。報告書末尾にSHA-256一覧と適用PowerShell手順がある。
- 報告書: `tmp/engine-20261226b/docs/agent-log/2026-12-26-codex-engine-ceres-cards-merchant-result.md`（適用手順・競合しやすいファイル一覧入り。**作業前に原文を最後まで読むこと**。特に「適用手順と競合箇所」節）
- 内容: セレス追加（回復キャラ仮性能）、カード配置225種新規＋既存汎用27種絵割当（全12人20/20/20/3）、基本攻撃/防御12人24枚、マルチねだる/おごる（両画面、サーバー検証、SignalR同期）。

## 状況・最重要注意

- 本体 `tmp/cti` では Claude が表示系（等身・アイコン・チュートリアル吹き出し・デッキ並び替え・強化画面）を作業中だったが、5時間枠上限で停止中（01:30リセット後に再開予定）。統合は今のうちに行い、Claude再開時に統合済み状態で作業できるようにすること。
- **Claudeが停止時点までに本体へ入れた変更を上書き・破棄しないこと。** 本体には未コミット変更が多数ある（管理画面、CPU統合、ジャストガード、Claude表示系途中分など）。既存未コミット変更はすべて保全対象。
- 競合ファイル（`src/Client/src/v2/run/MerchantLayer.tsx`・同test、`party.ts`、`src/Client/src/v2/styles/run.css`、`src/Client/src/screens/MapScreen.tsx`、`MerchantScreen.tsx`・`MerchantScreen.css`、`src/Client/src/api/merchant.ts`・`types.ts`、`src/Client/src/presentation/generated/actor-assets.json`、`adoptedArt.test.ts`、E2E（character-layout / character-trial）、仕様書各種、`src/Server/appsettings.Development.json`、`AGENTS.md`・`CLAUDE.md`、カード一覧・査定）は、**Claude側変更とエンジン側変更の両方を残す形で解消すること**。
  - `actor-assets.json` は `cardArt` / `cardArtFull` の追加分のみ統合し、並行作業のキャラ・動作情報を保つこと。
  - 管理画面による上書きが本体側にある場合はそちらを優先確認し、必要に応じて管理番号と査定だけを更新すること（報告書の注意通り）。
- 判断に迷う競合は無理に潰さず、該当箇所を残したまま報告書に明記すること。ただし迷いを理由に全体を止めず、解消できる分は進めること。

## 手順

1. **適用前の控え**: 本体の現行状態を控えること。
   - HEAD、`git status --porcelain` 全件を `docs/agent-log/2026-12-27-codex-engine-integrate-before-status.txt` に保存。
   - パッチ対象288件のうち本体に既存のファイルと、競合しやすいファイルについてSHA-256一覧を控え、競合しやすい既存ファイルの実コピーを本体外 `tmp/engine-integrate-backup-20261227/` に相対パスで退避すること（Claude変更の復旧用。退避先は新規フォルダとし、既存を上書きしない）。
   - Claude表示系の途中成果（`.artifacts/proportions-adopt/`、`art/source/_archive/2026-12-26-proportions/`、`standing-hd.mjs`、`v2-standing.mjs`、`DeckSelectSheet.test.tsx` 等、存在するもの）のハッシュも控え、統合後に不変であることを確認すること。
2. **テキスト適用**: 報告書の手順通り、まず `git -c core.autocrlf=false apply --no-index --check <パッチ絶対パス>` で確認すること。
   - チェックが通ればそのまま適用。
   - 競合する場合は全体を諦めず、競合ファイルごとに照合して手作業で両立マージすること（パッチの該当ハンク、ソース側完成版、適用前退避、必要ならソース側 `tmp/engine-check/before/` の変更前複製を参照）。競合しないファイルは通常適用してよい。`git checkout` / `reset` / `stash` 等で本体変更を捨てる操作は禁止。
   - パッチには報告書・進捗の新規テキストも含まれる。適用前に同じパスへ報告書を置かないこと（この指示書は別名なので問題ない）。
3. **PNG529件コピー**: 報告書末尾のPowerShell手順通り、SHA-256一覧からコピーすること。既存の異なるファイルがあれば上書きせず停止して照合・報告すること。作業用ファイル（`tmp/engine-check`、ログ類、`.codex-disabled`、ローカルデータ、依存、ビルド出力、候補台帳）は転送対象外。
4. **適用後照合**: 全817件（テキスト288＋PNG529）について、ソースとのSHA-256一致、または差分の理由を確認すること。
   - PNG529件は全件一致が原則。
   - テキスト288件のうちソースと異なるものは、ファイルごとに「Claude側変更を残したため」等の理由を報告書に列挙すること。理由なく異なるものが残らないこと。
   - 統合対象外の既存未コミット変更（Claude表示系途中分を含む）が統合前後で不変であることも確認すること（テスト生成物・ログ・この報告書・控えファイルは除く）。

## 禁止・制約

- push・コミット・ステージなし。インデックスを進めないこと。
- 既存未コミット変更を破棄しないこと。ソース `tmp/engine-20261226b` を変更しないこと。
- 公開版（KarmicShare20261226）・5114/5173/4173を止めないこと。4173スマホ配信更新は今回はしない（Claude完了後にまとめて行う）。
- 5114再起動が必要な場合は、せずに報告書に明記すること（公開版に影響させない）。
- 人格ファイル（persona.md、SOUL.md等）の中身を見ないこと。

## 統合後テスト

- 型検査（`npx tsc -b`）・ESLint。
- 関係Vitest（MerchantLayer、merchant、MerchantScreen、party、adoptedArt、CardArtOwner、cardValue、CharacterTrial、CharacterSelect、Bestiary 等、報告書の最終確認コマンドを参考に）。
- Core/Server関係テスト（Merchant、MerchantTrade、CharacterTrial、Data、Rewards、CardPool、FourClass、RoomHub、RoomWatchdog 等）。
- 全体実行は段階終わりに1回まで（dotnet全体・Vitest全体を各1回まで）。既知の環境依存失敗（Vitest `skinBundles.test.ts` の spawn EPERM、Server `BattleFinalizeFailureTests` のイベントログ権限4件）は、再現したら既知として切り分け、今回起因かを確認すること。
- Playwrightが spawn EPERM の場合はその旨報告すること（無理に権限付き再実行を繰り返さない）。

## 報告書

`docs/agent-log/2026-12-27-codex-engine-integrate-result.md` に以下を残すこと。

- 適用結果（テキスト288・PNG529の内訳、SHA-256照合結果、差分ファイルと理由の一覧）。
- 競合解消の内訳（ファイルごとに、Claude側の何を残し、エンジン側の何を入れたか）。
- Claude表示系途中成果が不変であることの確認結果と、Claude再開時に注意すべき点（統合で変わったファイル一覧）。
- テスト結果（コマンドと件数。既知失敗の切り分け含む）。
- 未了事項・判断に迷って残した競合・マスターが実画面で確認すべき点。
- 5114再起動の要否（必要な場合は理由。実施はしない）。

TASK-END-20261227-ENGINE-INTEGRATE
