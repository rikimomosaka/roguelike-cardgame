# 残りの固定イラストの出所と利用条件

2026年12月15日　The Karmic Summoner　採用判断用の試作

[全233定義の判定](inventory.json) ／ [生成指示と参照順](prompts.json) ／ [制作台帳](production.json) ／ [比較表と注意事項](../../../../docs/agent-log/2026-12-15-codex-card-remake-rest-worklog.md)

## 原画

OpenAI の組み込み画像生成で、カードごとに主役、光や動き、背景、画面内の位置を指定して1点ずつ生成した。提出67点の生成ファイル名と入力全文は生成指示に、構図の狙いは制作台帳の `composition` に記録した。生成出力と照合した無加工の原画が `original/`、枠と文字を重ねる前のドット絵が `pixel/`。既存の戦闘コマの切り抜き、左右反転、手打ちの図形を原画にする方法は使っていない。

- 65点は文章のみで生成した。共有では持ち主を映さず、クラス汎用・共通・クラス伝説では特定の人物を連想させる専用意匠を避けた。カースも含めて絵の中にカード、紙札、金属札、札状の光を出さないよう指定し、結果を目視した。
- 基本攻防の共通絵の参考2点だけ、[採用記録](../../../../docs/agent-log/2026-12-15-codex-animation-adopt-worklog.md)に従い、プロジェクトのセラの立ち絵 `art/source/standing_hd/default.png`、採用ドット `src/Client/public/assets/actors/heroes/default/stand.png` の順で外見を参照した。立ち姿をそのまま使わず、攻撃と防御で姿勢を変えた。参照元の寸法とSHA-256は制作台帳にある。

## 加工と再出力

[前回の処理](../2026-12-15-card-adopt-decisions/pixelize.mjs)とプロジェクトの `tools/art-pipeline/png.mjs` および `tools/art-pipeline/lib/pixel.mjs` を利用した。中央と周辺で標本の幅を変え、面積平均、ハイライトと四近傍のコントラストの補正、優先色を含めた64色への減色を行った。制作台帳の `sampling` は幅、左端、上端、補正強度を示す。`hero` は減色用の配色キーであり、人物や所属の判定には用いない。`monster` は暗色と淡金を優先する中立配色、`default` はセラ用。通常は106×80px、`full` が真のときは全面112×157px。いずれも不透明。

制作にはV8と fflate（MIT）を使用した。リポジトリ直下で次のコマンドを実行すると、同じ縮小・減色処理で `tmp/card-remake-rest/rebuilt/pixel/` に再出力できる。圧縮器により同じ画素でもPNGのバイト列が異なる場合がある。

```sh
node art/source/_prototypes/2026-12-15-card-remake-rest/pixelize.mjs
```

## 権利と移植

- キャラクター、枠、装飾、文面、既存イラストには従来の権利関係と利用条件が適用される。生成物は生成時のOpenAIサービス契約と参照素材の条件に従う。新たなオープンライセンスは付与していない。VRChatでの公開や素材単体の再配布について個別の許諾は未確認。
- 確認シートだけにプロジェクトの装飾と DotGothic16、Silkscreen（SIL Open Font License 1.1）を使用した。ライセンス本文は `src/Client/node_modules/@fontsource/{dotgothic16,silkscreen}/LICENSE`。フォントと圧縮ライブラリは同梱していない。
- 単体PNGの表示に画像生成サービス、React、ブラウザー、加工ツールへの実行時依存はない。移植時はIDと全面フラグで切り分け、キャラクター専用差分を維持する。全件未組み込み。`reference` が真の8点は共通絵を維持するための参考案で、一括差し替えに含めない。特につかさ初期6種の専用絵はつかさのランだけで使い、他のランは既存の共通絵を保つ。
