# 2026-12-14　カードバッジの枠統一と優先順

前回のバッジ版 `a8ed0f03` に対する表示変更。

## 個別PNG

1枚ずつ、余白込み1,088×1,440px、sRGB。画像の作成方法と確認範囲は下記のとおり。

| カード | イラスト横の表示 | 個別画像 |
| --- | --- | --- |
| 足固め | 強化のみ。最上段に翡翠の二重山形 | [01-guardian-upgraded.png](2026-12-14-card-badge2/01-guardian-upgraded.png) |
| 緋天一閃 | 刻印のみ。最上段に紫の星 | [02-striker-engraved.png](2026-12-14-card-badge2/02-striker-engraved.png) |
| 露払い | 1段目が強化、2段目が刻印 | [03-universal-upgraded-engraved.png](2026-12-14-card-badge2/03-universal-upgraded-engraved.png) |

## 実装と移植

- [描画元](../../tools/art-pipeline/gen-affiliation-frames.mjs) の marks() で刻印の金縁の八角形を共通化。強化と刻印は内側の色と印だけを変えた。各15×15pxで、刻印の画素は前回と同一。原本は `art/source/cards/frames/rarity/marks.png`、同一の配布用画像は `src/Client/public/assets/cards/frames/rarity/marks.png`。上半分が強化、下半分が刻印。プロジェクト用の自作ドット絵で、外部素材や追加ライセンスなし。
- [Card.tsx](../../src/Client/src/components/Card.tsx) の2つのバッジを [Card.css](../../src/Client/src/components/Card.css) で1列に配置。表示対象だけを order の昇順で詰める。強化は −2、刻印は −1、追加時の既定値は 0。片方だけなら常に最上段。入力は通過する。
- 6種類のイラスト枠の上端はすべて原寸の y=26。バッジ列の左上はカード左上基準で (82, 26)。上下の間隔は2px、2段目は y=43。右上のクラス柄は x=98 からなので間を1px空けた。名前と効果文の位置、クラス柄、等級別金属色と宝石、透かし、レジェンダリーの四隅なし、トークンの右上の菱形なしを維持。
- 強化の effectiveUpgraded と刻印の CardDesc に対する表示条件を維持。カード数値、ルール、CPU、サーバー、手札の光、対象選択、演出の変更なし。コスト表示の同一CSS宣言を共通化。配布用PNGは301 Bから280 Bに縮小。Card.css は124 B減、Card.tsx は58 B増、合計で87 B減（LF換算）。確認用PNGは配布対象外。ビルド後の圧縮量は未計測。

## 確認範囲

- Node の起動障害により描画コードとプロジェクトのPNG処理はV8で実行。圧縮には既存の fflate を使用。Playwright は環境の承認設定で実行できず、Chrome、Firefox、画面操作用の環境も起動できなかった。
- 個別PNGはブラウザーの直接撮影ではない。[フレーム調整3の静的なカード表示](2026-12-14-codex-card-frame3-worklog.md)の変更のない絵と文字を利用し、以前のマーク部分を枠・全面絵・背景色から復元した。今回のコンポーネントとCSSからバッジの順序、座標、間隔、画像の参照位置を読み、配布素材で再構成した。刻印例は前回と同じ見本用の「双究」。フォントは同梱の DotGothic16 と Silkscreen（SIL Open Font License）。実際のブラウザーとは文字の縁や影、色、位置の丸めに差が出る可能性がある。
- 3枚を目視し、単独時と併用時の配置、右上の柄、名前と効果文を確認。実機や戦闘中の操作、演出は未確認。テスト、シミュレーションは実施せず、開発サーバーの起動・停止なし。
- 元の .git は読み取り専用のため、今回分のみ `tmp/card-badge2-20261214.bundle` に保存。取り込み後はこの1コミットの取り消しで前回のバッジ版へ戻せる。push なし。
