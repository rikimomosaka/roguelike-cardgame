# 会話の立ち絵（全身）

会話ウインドウ（`?dev=dialogue` の配置イメージ）で使う全身の立ち絵。ファイル名はキャラ ID。
戦闘スプライト・顔絵と同じ ChatGPT 原画（セラ `art-work/sera/concept/concept_02.png`、シオン `art-work/shion/concept_02.png`、1024×1536）から作った。

1. `tools/art-pipeline/key.mjs`（緑背景を透過）
2. `tools/art-pipeline/fit.mjs --w 200 --h 290 --margin 2`（全身が入るように縮小、足元揃え）
3. `tools/art-pipeline/quantize.mjs --colors 48`（顔絵と同じ色数）

画面では 2 倍（400×580）で表示する。プレイヤー側のキャラは右向きなので左に置き、右に置く時は左右反転する
（反転に耐えないキャラは差分を作る）。`src/Client/public/assets/standing/` に同じものを置いている。
