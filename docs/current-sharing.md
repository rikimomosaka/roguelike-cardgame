# 友達に URL で遊んでもらう（共有）

> 更新日: 2026-11-29

`tools\share.cmd` をダブルクリック（または `powershell -ExecutionPolicy Bypass -File tools\share.ps1`）。

1. サーバーを **Share 環境** で起動する（ポート 5450）。
   - 開発用の API（ゲームデータ管理・カードイラスト・DEBUG -10HP・イベント／戦闘の強制発生など）は無効（404）。
   - ゲームデータ管理で調整したデータ（`data-local/dev-overrides`）は読む（書き換えはしない）。設定は `src/Server/appsettings.Share.json`。
   - 友達のアカウント・セーブは `src/Server/data-share/` に保存する（開発用の `data-local` とは別。git 管理外）。
2. クライアントを本番ビルドし、`vite preview` で出す（ポート 5451、`/api` はサーバーへ中継）。DEBUG ボタンと開発メニューは本番ビルドで消える。
3. Cloudflare Quick Tunnel（無料・アカウント不要）で `https://〜.trycloudflare.com` を付ける。cloudflared は初回に公式 GitHub リリースから `tools/share/bin/` へ取得する。

- URL は起動するたびに変わる。送る前に自分の端末でその URL を開いて確認する。
- 公開中は PC とこの窓を起動したままにする。窓で Enter を押す／閉じると全部止まり、公開も終わる。
- 残ってしまった時は `tools\share-stop.ps1`。
- `-LocalOnly` で公開せず自分の PC だけで確認、`-NoBuild` で前回のビルドを使う。
