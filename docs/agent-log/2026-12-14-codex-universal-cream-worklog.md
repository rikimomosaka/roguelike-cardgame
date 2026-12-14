# 2026-12-14　ユニバーサルのクリーム色フレーム

[説明欄とカード名の調整](2026-12-14-codex-card-textbox-worklog.md)（`785cd52c`）に続く表示変更。前回の個別PNGのうち次の2枚を同じ場所に上書きし、他の6枚は維持した。各1,088×1,440px、sRGB。

- [05-universal-precise-strike.png](2026-12-14-card-textbox/05-universal-precise-strike.png)　気合い打ち（コモン）
- [08-universal-golden-dawn.png](2026-12-14-card-textbox/08-universal-golden-dawn.png)　黄金の夜明け（レジェンダリー）

## 配色と読みやすさ

- 通常のユニバーサルは、名前欄からイラスト周囲、説明欄までクリーム色 `#fff0c8` で統一。四隅の弧と星は元のドット配置のまま、茶色の下地と象牙色の光で見分けやすくした。コストの台座は中央を濃い茶にして白い数字との明暗差を確保した。
- レジェンダリーは虹色の外縁と四隅のないデザインを維持し、内側の線を明るくした。全面絵では名前の下にクリーム色を約95%、説明欄の下に84%重ねて絵を透かした。等級ごとの金属色、中央下部の宝石、21pxバッジの条件と並び、名前のサイズと位置は変更なし。
- ユニバーサルの名前は等級に応じて濃い茶、紺、紫、琥珀色に変更。説明文は濃い茶、数値・状態は赤茶、キーワードは濃い青。増減は緑と赤で示し、刻印の紫の縁取りは明るい藤色にした。通常枠で本文と地色の計算上のコントラスト比は約16対1、半透明の紋章上では約12.9対1。紋章の不透明度は16%を維持した。
- 他クラスは従来の色を既定値として使用。共有の紋章画像の差分はユニバーサルの区画（x=80〜99）のみ。ゲームロジック、数値、CPU、サーバー、コンボや選択の光、演出は変更なし。

## 素材と確認範囲

- [色と四隅](../../tools/art-pipeline/lib/card-enamels.mjs)、[通常枠・台座・紋章](../../tools/art-pipeline/gen-affiliation-frames.mjs)、[虹色枠](../../tools/art-pipeline/gen-legend-frames.mjs) は本プロジェクトの自作ドット絵の描画元。原本は `art/source/cards/frames/`、配布用は `src/Client/public/assets/cards/frames/`。外部素材・追加ライセンスなし。
- [Card.css](../../src/Client/src/components/Card.css) と [CardDesc.css](../../src/Client/src/components/CardDesc.css) でカード面にのみ明るい地色用の文字色を指定。[Gilded.css](../../src/Client/src/styles/Gilded.css) と重複していた既存の装飾SVGの参照を共通化した。配布用の変更PNG4枚は前後とも計1,468 B。カードPNG全体も636,423 Bで変化なし。変更CSS3ファイルはLF換算で合計2,057 B減。ビルド後の圧縮量は未計測。
- Playwright は環境の承認設定により使用できず、Chrome、Firefox と画面操作用の Node 環境も起動できなかった。プロジェクトのPNG処理・描画処理をV8で実行し、既存の fflate で圧縮。個別PNGは保存済みのカードカタログ、配布素材、CSSの配置・配色、同梱の DotGothic16 と Silkscreen（SIL Open Font License）の字形を使って静的に再構成した。直接撮影ではなく、ブラウザーの字詰めや影、発色と差が出る可能性がある。
- 2枚を目視し、名前・本文・強調表示、四隅、紋章と宝石を確認。スマートフォン実機や戦闘中の操作と演出は未確認。テスト、シミュレーション、開発サーバーの起動・停止は行っていない。
- 元の .git が読み取り専用のため、今回の変更だけを `tmp/universal-cream-20261214.bundle` に保存。取り込み後はこの1コミットの取り消しで前回の説明欄版に戻せる。push なし。
