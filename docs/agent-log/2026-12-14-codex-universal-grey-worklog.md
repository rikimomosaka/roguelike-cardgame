# 2026-12-14　ユニバーサルのフレームを中間グレーに変更

[クリーム色版](2026-12-14-codex-universal-cream-worklog.md)（`15432f6a`）を基点とする訂正。前回の個別PNGのうち次の2枚を同じ場所で更新した。他の6枚は変更なし。各1,088×1,440px、sRGB。

- [05-universal-precise-strike.png](2026-12-14-card-textbox/05-universal-precise-strike.png)　気合い打ち（コモン）
- [08-universal-golden-dawn.png](2026-12-14-card-textbox/08-universal-golden-dawn.png)　黄金の夜明け（レジェンダリー）

## 配色

- ユニバーサルの名前欄、イラスト周囲、説明欄の地色を `#6b6e73` に統一。コスト台座の中央と角の下地は濃いグレー。四隅の弧と星は配置を維持し、白銀の色で描いた。背面の紋章は濃いグレーで不透明度16%を維持した。
- 本文を白に戻し、共通の黒い縁取りを使用。通常枠で白い本文と地色のコントラスト比は相対輝度からの計算で約5.12対1、紋章上では約5.85対1。カード名は等級別の明るい色、数値・状態は淡い金、キーワードは淡い青にした。
- レジェンダリーでは虹色の縁と四隅のないデザインを維持。全面絵の上で名前欄に約95%、説明欄に94%のグレーを重ねた。他クラスの説明欄は従来の84%。共有の紋章画像の画素変更はユニバーサル区画（x=80〜99）のみ。
- 名前の配置、バッジの形・大きさ・優先順、レアリティの金属色、下部中央の宝石は維持。手札の光、対象選択、演出、ゲームロジック、数値、CPU、サーバーには変更なし。

## 素材と確認

- 配色の変更元は [card-enamels.mjs](../../tools/art-pipeline/lib/card-enamels.mjs) と [Card.css](../../src/Client/src/components/Card.css)。[通常枠・台座・紋章](../../tools/art-pipeline/gen-affiliation-frames.mjs) と [虹色枠](../../tools/art-pipeline/gen-legend-frames.mjs) はプロジェクト用の自作ドット絵。原本は `art/source/cards/frames/`、配布用は `src/Client/public/assets/cards/frames/`。新規外部素材や追加ライセンスなし。
- 配布用PNG4枚は変更前後とも合計1,468 B、カードPNG全体は636,423 B。Card.css はLF換算で25,229 Bから25,161 Bへ68 B減。確認用PNGは配布対象外。ビルド後の圧縮容量は未計測。
- Node、Chrome、Firefox が起動できず、Playwright も環境の承認設定で利用できなかった。プロジェクトの描画・PNG処理をV8で実行し、既存の fflate で圧縮した。個別PNGは前回と同じく、保存済みのカードカタログ、配布素材、CSSの配置・配色、同梱の DotGothic16 と Silkscreen（SIL Open Font License）の字形から静的に再構成した。ブラウザーの直接撮影とは字詰め・影・発色などに差が出る可能性がある。
- 2枚を目視し、名前、効果文、四隅、紋章と宝石を確認。スマートフォン実機や戦闘時の操作・演出は未確認。テスト・シミュレーションは実行せず、開発サーバーの起動・停止なし。
- 元の .git は読み取り専用。今回分のみ `tmp/universal-grey-20261214.bundle` に保存。取り込み後はこの1コミットの取り消しでクリーム色版に戻せる。push なし。
