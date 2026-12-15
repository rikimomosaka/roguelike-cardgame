# 初期デッキ用イラストの出所と利用条件

2026年12月15日。3人分の試作。組み込み・一般公開は保留。

## 参照元

[戦闘アニメーションの正式採用記録](../../../../docs/agent-log/2026-12-15-codex-animation-adopt-worklog.md) と、同じプロジェクトの以下の画像を参照した。ファイルの完全なパスとSHA-256は [production.json](production.json) の references に記録した。

| 主人公 | 立ち絵（art/source/standing_hd/） | 採用版 | 外見と体形の参照（src/Client/public/assets/actors/heroes/） |
|---|---|---|---|
| 転相拳士シオン | striker_shion.png | v1・d807aa3a | striker_shion/stand.png |
| 断絶鎌魔カイン | striker_cain.png | v1・d807aa3a | striker_cain/stand.png |
| 歌言つかさ | tsukasa_gentle.png | v7・e5693d73 | tutorial_tsukasa/stand.png |

## 生成と加工

OpenAIの組み込み画像生成で1点ずつ、背景を含めて独立に制作した。参照順は立ち絵、採用ドットの順。[prompts.json](prompts.json) の base、各人物の character、illustrations の該当文を改行で連結した。一部は初稿だけを入力に同じ生成機能で再調整し、edits にその指示と入力の照合用ハッシュを収録した。外部の素材集、戦闘コマの切り出しや転用、左右反転は使用していない。

- `original/` は最終生成結果そのもの。1,448×1,086pxのPNG原本22枚。
- `pixel/` は106×80px、不透明64色に変換した単体絵。22枚とも原本と同じファイル名。文字や枠の焼き込みはない。
- [pixelize.mjs](pixelize.mjs) はセラの試作と既存の `tools/art-pipeline/png.mjs`、`lib/pixel.mjs` を使用。制作環境ではV8上でPNG圧縮・展開にfflate（MIT）を用いた。ゲームの依存追加はない。

## 権利・移植

既存のキャラクター、カード文面、フレーム等はプロジェクトの元の権利関係・利用条件を維持する。新規生成画像は元デザインの権利と利用時のOpenAIサービス契約に従う。独自のオープンライセンスは設定していない。VRChatワールドでの公開や素材単体の再配布の個別許諾は未確認。移植時は `production.json` の hero と id を組にして単体PNGを参照できる。生成サービスやブラウザーを実行時に必要としない。

確認用の静的画像に限り、既存の `src/Client/public/assets/cards/frames/` 内の枠と紋章、マスク、種別、台座、宝石を使用。クライアント同梱の DotGothic16 と Silkscreen は SIL Open Font License 1.1。各本文は `src/Client/node_modules/@fontsource/{dotgothic16,silkscreen}/LICENSE`。フォントファイルや外部ライブラリは提出物に含めていない。
