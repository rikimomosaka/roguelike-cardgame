# カイン「業招き」と「贄斬り」試作の制作記録と利用条件

2026年12月15日。オーナー確認前の素材。生成指示全文、参照順、元画像のSHA-256、配置と縮小の数値、各カードの判定は [production.json](production.json) に記録した。

## 元画像と権利関係

- [断絶鎌魔カインのデザイン](../../../../docs/art/characters/striker_cain.md) と [立ち絵](../../standing_hd/striker_cain.png) はプロジェクトの既存素材。立ち絵は既存の制作記録上、ユーザーによるChatGPT生成。[戦闘試作1](../../../../docs/agent-log/2026-12-15-codex-striker-animation-worklog.md) と [正式採用記録](../../../../docs/agent-log/2026-12-15-codex-animation-adopt-worklog.md) が動きと外見の基準。
- [reference/cain-B.png](reference/cain-B.png) はv1制作時にOpenAI画像生成で得た、演出の入る前の全身原画。ローカル作業用アーカイブから抽出し、上記記録のハッシュと照合した。新規ポーズの参照と、構えの移行に使用した。
- [全身9姿勢](original/cain.png)、[瘴気9種](original/miasma.png)、[贄斬り](original/striker_cain_ext_offering_slash.png) は今回のOpenAI組み込み画像生成の出力を無加工で保存。全身は立ち絵とBの順で参照。瘴気と祭壇は各々文章のみから生成した。外部の画像集は加えていない。
- 比較GIFの背景は [ゲーム内の森](../../../../src/Client/public/assets/backgrounds/battle/battle_forest.png)。現行のドットとカードの枠・装飾・文面を含め、既存素材の権利関係と条件を引き継ぐ。生成物には元デザインの権利と生成時のOpenAIサービス契約が適用される。独自のオープンライセンスは設定していない。VRChatでの公開や素材単体の再配布に関する個別の許諾は未確認。
- 確認用の文字は DotGothic16 と Silkscreen（SIL Open Font License 1.1）。圧縮・展開には fflate（MIT）を制作時に使用した。各ライセンス本文は `src/Client/node_modules/@fontsource/{dotgothic16,silkscreen}/LICENSE` と `src/Client/node_modules/fflate/LICENSE`。フォント、圧縮ライブラリ自体は同梱していない。

## 加工

1. 全身原画のアルファ値128以上の連結領域を目の座標で識別し、周囲1画素の半透明部分を含めて抽出した。v1と同じ面積平均、目の発光の保持、輪郭整理と共通パレットへの減色を使用。新規ポーズは0.233倍で縮小した。姿勢と仮面を一体で生成し、顔の移植や画像反転をしていない。
2. 台帳の `poseAndEyeX` は全身原画のコマと目元の横位置の組。v1は待機の0番。B5、B6は旧Bの5・6番を再度ドット化したもの。C1〜C9は今回の全身原画の左上から横順で、旧試作の被弾用Cとは別。各コマを下端123行で揃えた。
3. 瘴気の原画は3列×3行。1〜3は尾を引く流れ、4〜6は巻き込む渦、7〜9は身体の手前を囲む煙。台帳の `smokeLayers` をコマ順、記載順に合成した。各要素は原画番号、左、上、幅、高さ、輝度係数、背面限定の指定、回転角。番号は1始まり、座標は128px枠で左上原点。縮小時に各画素を5×5点で標本化し、被覆率30%以上を採用。明るさとハイライトに応じて11段階の紫系パレットに割り当てた。演出は透過PNGに合成済み。
4. [贄斬りの単体絵](pixel/striker_cain_ext_offering_slash.png) は [前回のドット化処理](../2026-12-15-card-adopt-decisions/pixelize.mjs) で、縮小幅96、左5、上1、強度0.82、カイン用の優先色を指定。人物のいない祭壇の専用絵で、アニメーションのコマは使っていない。面積平均・局所コントラスト補正後、106×80px・不透明64色のインデックスPNGにした。他10点は [前回台帳](../2026-12-15-card-adopt-decisions/production.json) の単体絵をそのまま使用。

## 持ち運びとコマ割り

[戦技シート](../../../../docs/agent-log/2026-12-15-cain-miasma/tactical.png) は512×512px、左上原点。128×128px、4列×4行を左から右、上から下に各50msで再生し、最終コマから待機へ戻す。エンジン固有の実行コード、フォント、Web技術、別の演出レイヤーは不要。将来採用する場合の対象は [v1の原本](../../actors/heroes/striker_cain/battle.png) の戦技だけ。0始まりのコマ i の左上は `(128 × (i % 4), 128 × floor(i / 4))`、原本での配置先は `(128 × i, 896)`。透過部分も含めて置き換える。配布用8列画像は重複除去でコマの参照番号が変わるため、原本と配布用の配置は区別する。今回はいずれも未変更。
