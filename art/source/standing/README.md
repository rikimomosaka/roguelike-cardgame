# 会話の立ち絵（全身）

> 2026-12-02〜、会話と奥義のカットインは原画をなめらかに縮小した `art/source/standing_hd/`（`tools/art-pipeline/standing-hd.mjs`）を優先して出す。
> このフォルダのドット絵は、きれいな絵が無い表情（つかさの表情差分）で使う。

会話ウインドウ（`?dev=dialogue` の配置イメージ）で使う全身の立ち絵。ファイル名はキャラ ID。
戦闘スプライト・顔絵と同じ ChatGPT 原画（セラ `art-work/sera/concept/concept_02.png`、シオン `art-work/shion/concept_02.png`、1024×1536）から作った。

1. `tools/art-pipeline/key.mjs`（緑背景を透過）
2. `tools/art-pipeline/fit.mjs --w 200 --h 290 --margin 2`（全身が入るように縮小、足元揃え）。
   キャラ同士で頭の大きさがそろうように縮尺を合わせる（シオンは原画の頭が大きいので `--max-h 243`、縮尺 0.163。セラは 0.215）
3. `tools/art-pipeline/quantize.mjs --colors 48`（顔絵と同じ色数）

画面では 3 倍（600×870）で表示し、足元の高さをそろえる（下半身は画面の外へ出てよい）。プレイヤー側のキャラは右向きなので左に置き、右に置く時は左右反転する
（反転に耐えないキャラは差分を作る）。`src/Client/public/assets/standing/` に同じものを置いている。

## 歌言つかさ（チュートリアル役、2026-12-01）

原画 `art-work/tsukasa/concept_X.png`（1024×1536、緑背景、正面向き）。画面中央に出す。

1. `key.mjs` → `fit.mjs --w 200 --h 290 --margin 2 --max-h 270`（顔の幅がセラとそろう縮尺 0.204）→ `quantize.mjs --colors 48` で `tsukasa.png`（表情差分の元）。
2. 表情差分は `node tools/art-pipeline/tsukasa-expressions.mjs` で `tsukasa.png` の目と口を描き替えて作る（`tsukasa_<表情>.png`）。
   通常 normal（口を開けた元気な顔＝元の絵）・にっこり smile（^ ^）・微笑み gentle（口を閉じた笑み）・驚き surprise（小さい o の口）・
   困り trouble（半目＋波の口）・ぷんすか angry（＞＜＋への字）・ウインク wink（右目 ^）。
   目・口の座標はこの絵に合わせてある（顔が少し傾いているので右目の線も傾ける）。元の絵を作り直したら座標も見直す。
   画素の確認には `tools/art-pipeline/zoom.mjs`（拡大＋格子）を使う。
