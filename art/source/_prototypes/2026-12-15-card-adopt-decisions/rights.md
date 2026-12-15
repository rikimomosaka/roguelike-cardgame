# 札を描かないカード原画の出所と利用条件

2026年12月15日　The Karmic Summoner　確認用試作

## 出所と制作

[生成指示と参照順](prompts.json) ／ [制作台帳とSHA-256](production.json) ／ [精査した旧作](inventory.json) ／ [比較6件の採用一覧](adoption.json)

- OpenAI の組み込み画像生成で、1点ずつ構図、ポーズ、光の動き、背景を指定した。カードを見せていた位置に技の結果を描き、紙札、金属札、札状の光や破片を出さない条件を入れた。原画は生成出力とバイト単位で照合し、選んだ出力を無加工で `original/` に保存した。戦闘コマの切り抜き、左右反転、部品をコードで描いて組み立てる作画は行っていない。
- [戦闘アニメーションの採用記録](../../../../docs/agent-log/2026-12-15-codex-animation-adopt-worklog.md)と従来のカード試作に合わせた。カイン、セラ、シオン、ユノはプロジェクトの `art/source/standing_hd/<id>.png` と `src/Client/public/assets/actors/heroes/<id>/stand.png` を外見の参照に使用した。ダイア・ウルフとシックスゴーストは同プロジェクトの `assets/actors/enemies/<id>/stand.png` を参照。クラス汎用2点は人物を指定せず文章のみで生成した。参照10ファイルの寸法とハッシュは台帳参照。
- 「終焉の断頭台」は最初の構図で鎌が上端と重なったため、同じ立ち絵・ドットから顔を大きくし、鎌を顔の下に移した別構図を生成した。台帳は提出した20点に対応する。既存原本、配布ファイル、過去の試作は保持している。

## 加工と再出力

[ドット化スクリプト](pixelize.mjs)は[前回の処理](../2026-12-15-character-card-art/pixelize.mjs)とリポジトリ内の `tools/art-pipeline/png.mjs`、`tools/art-pipeline/lib/pixel.mjs` を使用する。生成した単体絵の中央と周辺で標本の幅を変え、面積平均、色の占有率によるハイライト補正、四近傍とのコントラスト補正を行い、最大5色を優先し不透明64色に減色した。配色の指定が `hero`、実際の敵が `actor`。汎用2点と敵2点には共通の暗色・淡金を指定するため配色キー `monster` を使った。縮小幅、左端、上端、補正強度は台帳の `sampling` を参照。

`pixel/` に枠なしの通常106×80pxを19点、全面112×157pxを1点保存した。製作時はV8で同じ処理を実行し、PNG圧縮・展開には fflate（MIT）を使用した。Node用の再出力はリポジトリ直下から次のコマンドで `tmp/card-adopt-decisions/rebuilt/pixel/` に限定される。圧縮方式により同じ画素でファイルのハッシュが異なる場合がある。

```sh
node art/source/_prototypes/2026-12-15-card-adopt-decisions/pixelize.mjs
```

## 権利と移植

- 元のキャラクターデザイン、ドット、カード枠、文面には従来の権利関係と利用条件が適用される。生成物は生成時のOpenAIサービス契約と参照元の条件に従う。新たなオープンライセンスは付与していない。VRChatでの公開や素材単体の再配布に関する個別の許諾は未確認。
- 確認シートにはプロジェクトの枠・装飾と DotGothic16、Silkscreen（SIL Open Font License 1.1）を使用。ライセンス本文は `src/Client/node_modules/@fontsource/{dotgothic16,silkscreen}/LICENSE`。フォントや圧縮ライブラリは同梱していない。
- 単体PNGはブラウザー・画像生成サービスへの実行時依存がない。移植時も `id`、`actor`、`full` で絵と表示範囲を区別できる。採用一覧が優先で、「奔流の構え」の今回の絵は採用しない。ほか19点もオーナーの承認待ち。全ファイルの一括取り込みはしない。
