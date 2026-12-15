# 残光剣士セラ　初期デッキ7種の出所と利用条件

2026年12月15日作成。オーナー確認用の試作。ゲームへの採用・一般公開の決定は未了。

## 参照したもの

- プロジェクトのセラの立ち絵 `art/source/standing_hd/default.png`。顔、髪の配色、リボン、衣装、小物の基準に使用。
- 正式採用版セラv3の `art/source/actors/heroes/default/battle.png`。原本は `6bc0a2e8` の [セラ試作3](../../../../docs/agent-log/2026-12-15-codex-sera-animation3-worklog.md)。体形と動きの印象を参照。シートの切り出し・左右反転・コマの転用は行っていない。
- [採用時の記録](../../../../docs/agent-log/2026-12-15-codex-animation-adopt-worklog.md) と本ディレクトリの [制作情報](production.json) に版と照合用の情報がある。

## 新しく生成したもの

OpenAIの組み込み画像生成を使用。上の2点をこの順で参照し、[生成指示](prompts.json) の `common` と各 `illustrations` の文を改行で連結した。1種につき1枚、背景を含む独立した絵として生成。CLIや外部の画像素材集は使用していない。

- `original/` に生成時のPNG原本7枚。各1,448×1,086px。
- `pixel/` に同じファイル名で加工後のPNG7枚。各106×80px、パレット64色、不透明。
- キャラクターや参照元はプロジェクトにおける元の権利・利用条件を引き継ぐ。生成物は元デザインの権利と利用時のOpenAIサービス契約に従う。別途のオープンライセンスは付与していない。VRChatへの公開や素材単体の再配布に関する個別の許諾は未確認。

## 確認用の表示

カードの枠・コスト台座・マスク・種別プレート・宝石・紋章は同リポジトリの `src/Client/public/assets/cards/frames/` の既存画像。表示文は既存のカードカタログを使用。見本でのみクライアント同梱の DotGothic16、Silkscreen を使用した。両書体とも SIL Open Font License 1.1。ライセンス本文は各 `src/Client/node_modules/@fontsource/<書体名>/LICENSE`。書体ファイルは同梱しない。

画像の入出力には既存の `tools/art-pipeline/png.mjs`、減色には同 `lib/pixel.mjs` を利用した。今回の制作環境でのPNG圧縮・展開に限りfflate（MIT）を使用。新しい配布依存はない。移植先では `pixel/` と `production.json` のID対応を使える。カードの文字や枠は単体絵には焼き込んでいない。
