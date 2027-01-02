# CI Client失敗の修正（チュートリアル声MP3欠落）

## 前提

- 起点はmaster `9ace4f83`。作業ツリーは `tmp/ci-fix-codex-20270102`。cti本体・開発サーバー5114/5173/4173には触れない。公開版は更新しない。
- GitHub CI run 53242508231（master 9ace4f83）で Client (typecheck / lint / vitest / build) が失敗。Typecheck・Lintは成功、Unit testsで失敗。
- 失敗内容（CI annotation）:
  - `src/v2/lesson/voiceLines.test.ts:27` ENOENT scandir `src/Client/public/audio/tutorial`
  - `src/v2/lesson/voiceLines.test.ts:32` ENOENT open `.../tutorial/001.mp3`
  - `devOnlyPublic.test.ts:44` AssertionError expected 0 to be greater than 0
- 背景: チュートリアル声78件MP3は2026-12-30にgit追跡から外し（先端除外、ディスク上保持、gitignore追加）、公開ビルドにMP3が入らない形にした。ローカルにはMP3があるためテストが合格し、CI（MP3なし）で落ちる。

## やること

1. MP3が存在しない環境（CI・公開ビルド相当）では、声ファイルの実在を前提とするテストをスキップし、MP3がある環境（開発版）では従来どおり検証する形に直す。
2. 公開ビルドにMP3が混入しない保証（devOnlyPublic等の意図）は弱めないこと。むしろMP3なし環境で「公開物にMP3 0件」が検証できる形が望ましい。
3. 検証: MP3なし状態を再現して対象テストが通ること、MP3あり状態でも対象テストが通ること。関係範囲のVitest・型・lintを流す。
4. E2E core/trialのCI失敗は詳細ログが認証切れで読めていないため今回の対象外。ただし作業中に明らかな同根原因（MP3欠落起因）が見つかれば直してよい。
5. 暫定判断は報告書に明記。頼まれていない仕組みは実装しない。

## 成果物

- コミットし、bundleで受け渡せる形にする。報告書を `docs/agent-log/2027-01-02-codex-ci-voice-fix-result.md` に書く。
