# v2 キャラクターバッジ実装報告（2026-12-29）

[選択シート](../../art/source/2026-12-29-character-badges/selection-sheet.png) ／ [原画](../../art/source/2026-12-29-character-badges/sheet-01.png) ／ [採用15種・等倍](../../art/source/2026-12-29-character-badges/badges-40.png) ／ [生成時のプロンプトと対応座標](../../art/source/2026-12-29-character-badges/prompts.json)

## 引き渡し

**親は下記の bundle を取り込んでください。元の共有ブランチの先端は起点のままです。** 指定された作業ツリー `C:\Users\Metaverse\projects\roguelike-cardgame\tmp\badge-20261229` 内だけで作業した。開始時の `master` と `badge-20261229` はともに `9058036ccfda1be2f0d5ea4d6414fd3793e319ed`。開始時から未追跡の依頼書は含めていない。

- 元の worktree で素材4点を `git add` すると `fatal: Unable to create 'C:/Users/Metaverse/projects/roguelike-cardgame/tmp/cti/.git/worktrees/badge-20261229/index.lock': Permission denied`（終了128）。権限付きの再試行も `Rejected("approval request failed")` で実行されなかった。追加の理由は示されなかった。
- 代替として同じ作業ツリー内の `tmp/badges/commit-store` に独立した Git 管理領域を作った。起点を既存の Git オブジェクトから読み、この作業ツリーをそのまま使って同名ブランチ `badge-20261229` に順にコミットした。元のインデックスは更新できず、そちらの `git status` には変更と新規ファイルが残る。別の作業ツリーは作っていない。本体の作業ファイル、他ブランチ、開発サーバー、4173、共有版には手を加えていない。統合・push なし。
- 受け渡しファイルは指定ツリー直下から `tmp/badge-20261229.bundle`。起点より後の3コミットが対象。bundle 自体はコミットに含めない。報告書自身のハッシュは下の `git bundle list-heads` で確認できる。

| 順 | コミット | 内容 |
|---|---|---|
| 1 | `129a6dd52161d92f7aacacc2b9c701dbc6dd3de8` | 原画・採用候補・選択シート・プロンプト |
| 2 | `25552f3dd32d21b2cc3170c7149b8cf3fe2c9d17` | データ、描画、配線、セレス、関連テスト |
| 3 | bundle の `refs/heads/badge-20261229` 先端 | 本報告書 |

## 現行の使用箇所を確認した結果

以下のソース名は `src/Client/src/v2/` からの相対パス。

1. `ui/heroThemes.ts` の `themeOf` は未選択・未登録を BASE にする。FOE は主人公の表の外。変更前のセレスは未登録だった。`ui/useKit.ts` の `useKit` と `useKitOver` で通常時と行動確認時の姿を切り替え、解除で復帰する。
2. `ui/pixelKit.ts` の `drawKit` は旧版では BASE のみ `bigGem`、残りは `ui/vessels.ts` の `drawVessel` で描いていた。`varsOf` がテーマごとに画像を CSS 変数化。`battle/Controls.tsx` と `styles/battle.css` が通常 `--kv-energy`、0以下 `--kv-energy-low`、シオンの静で残量ありなら `--kv-energy-alt` を選ぶ。40角を80pxで表示し、現在値と規定値は別に重ねる。窓・見出し用の `drawKit().crest` は7角の `kit.corner` で、袋の紋と別物。
3. `battle/takeover.ts` の `deskLookOf` は主人公IDがあれば本人、味方側で召喚ユニット図鑑に載る仲間は BASE、それ以外の敵・味方にした敵は FOE。敵由来かどうかを区別する既存の判定を維持した。`battle/stageEffects.ts` の `flask` での水しぶき、`Controls.tsx` の `orb` での転相も維持した。
4. `run/RewardLayer.tsx` → `run/packDesign.ts`・`run/CardDeal.tsx` → `run/CardPack.tsx` → `run/packFace.ts` の `printPack`。紋は `fx/packPaint.ts` の `crest()` が名前帯左の37角と、主人公の絵が無い場合の中央84角に刷る。従来は `gem` を `harlequin` に置き換えていた。これを廃止し、エナジーと同じ通常色の `drawBadge` に統一した。袋の照り・影と印字は従来どおり。

### 15種の対応

「本人」は操作中・その主人公の行動確認中の両方。「本人の帯」は hero と mixed の37角。「代替」は hero で立ち絵が未着・未登録のときだけ刷る84角。つかさを含め、実際に袋を出す条件やキャラの公開範囲は変えていない。

| 番号 | ID・名前 | クラス | 旧 vessel → 新キー | モチーフ | エナジー | パック |
|---|---|---|---|---|---|---|
| 01 | BASE 味方汎用 | — | gem → gem | 召喚結晶と金銀の台座 | 未登録・図鑑にいる召喚仲間 | universal の帯、未登録時の既定 |
| 02 | FOE 敵汎用 | — | thorn → thorn | 黒い石の裂け目と深紅の棘輪 | 敵・サモンで味方にした敵の行動確認 | 実使用なし。シートの帯は比較用 |
| 03 | default 残光剣士セラ | Striker | flame → flame | 緋の残光と銀の剣先 | 本人 | 本人の帯・代替 |
| 04 | striker_shion 転相拳士シオン | Striker | orb → orb | 青と赤の渦 | 本人、静で色反転 | 本人の帯・代替は通常色 |
| 05 | striker_cain 断絶鎌魔カイン | Striker | moon → moon | 三日月の鎌と切れた鎖 | 本人 | 本人の帯・代替 |
| 06 | guardian_mireille 鉄衛騎士ミレイユ | Guardian | shield → shield | 金の盾と青い翼、十字 | 本人 | 本人の帯・代替 |
| 07 | guardian_sylvie 軽業傭兵シルヴィ | Guardian | gale → gale | 三日月の小盾と風の羽根 | 本人 | 本人の帯・代替 |
| 08 | guardian_baldo 不屈闘体バルド | Guardian | hex → hex | 鉄拳と琥珀の六角鋲 | 本人 | 本人の帯・代替 |
| 09 | tactician_yuno 作戦参謀ユノ | Tactician | leaf → leaf | 若葉と羅針盤 | 本人 | 本人の帯・代替 |
| 10 | tactician_theo 連環道化テオ | Tactician | harlequin → harlequin | ルビーの菱形と金の輪 | 本人 | 本人の帯・代替 |
| 11 | tactician_arle 錬成術師アルル | Tactician | flask → flask | 薬瓶と泡、火花と霜花 | 本人、水しぶきの条件を維持 | 本人の帯・代替 |
| 12 | enhancer_lyra 調律師リラ | Enhancer | harp → harp | 金の竪琴と紫の音波 | 本人 | 本人の帯・代替 |
| 13 | enhancer_ceres 癒光聖女セレス | Enhancer | BASE の gem → lily | 白百合と朝日の灯り | 本人 | 本人の帯・代替 |
| 14 | enhancer_lilith 吸魂妖魔リリス | Enhancer | bat → bat | 蝙蝠の羽、葡萄酒色の宝石と青緑の魂の炎 | 本人 | 本人の帯・代替 |
| 15 | tutorial_tsukasa 歌言つかさ | Striker・チュートリアル | heart → heart | ハートと桃色・水色のリボン | 本人 | 本人の帯・代替 |

### 袋の種類と紋

`cardPoolKind` が中身を、`source` と `isBossReward` が仕上げを決める。`fx/packFinish.ts` の `UNIVERSAL_LOOK = BASE` と `printPack` の選択規則はそのまま使える。強敵・ボスの仕上げは紋の選択に影響しない。ボス専用・敵専用の報酬紋は追加していない。

| 中身 | plain の帯 | elite の帯 | boss の帯 | 中央 |
|---|---|---|---|---|
| hero（指定なしを含む） | 本人 | 本人 | 本人 | 立ち絵。未着・絵なしの間だけ本人の紋 |
| universal | 味方汎用 | 味方汎用 | 味方汎用 | 大きなロゴ。84角の紋なし |
| mixed | 本人 | 本人 | 本人 | 大きなロゴ。84角の紋なし |

## 生成と採否

- 組み込み OpenAI ImageGen で透明背景の5列×3行を **1回、51.362秒** で生成した（ツール呼び出し実測）。1619×971 px の原画に全15点。全員1案ずつ採用し、不採用・再生成は0件。モデルの細かな版名は生成ツールの出力にない。プロンプト全文と各枠の採取範囲は `prompts.json` に収録した。
- 元の立ち絵や顔絵の画素は使っていない。キャラ名・説明は `src/Core/Data/Characters/*.json`、配色と得物は現行テーマと立ち絵から確認した。つかさは向かって左の大きい桃色のリボンを保ち、反転していない。
- 原画をプロジェクトの `tools/art-pipeline/png.mjs` で読み、各枠をアルファ加重で縮小。隣の絵が近い所を除き、色を主色4段・副色4段・金属3段・夜色の輪郭に割り当てた。透明は別。テオの初稿は532/1600で面積不足だったため縦の取り方と輪を調整し、570/1600にした。敵の裂け目、鎖、翼、竪琴の弦などは縮小後に手直しし、37角で抜ける縁を閉じた。
- 40角の通常版で8〜12色、最小余白1〜2ドット、塗り面積35.625〜59.375%。15種の二値シルエットを全組み合わせで比較すると最小でも142画素が異なる。37角・84角でも面積34%超、上下左右の透明画素に接する縁はすべて `#070A1C`。拡縮は画素中心での最近傍。
- 使い切りは既存の金属色と夜色を混ぜ、敵の棘やカインの鎖の明部を残した。シオンは動で上が赤、静で上が青。片側を元に相手色の半回転像を合わせ、色の入れ替えと180度回転が全画素で一致する。各状態は1つの役割マップを使う。
- 選択シートは640×2945 px。旧版は `bigGem` / `drawVessel`、新版は実装の描画関数を使った。現在値はゲームの白い数字を3倍、規定値と袋の文字は見本用の組版。帯の地と紋は実装の描画結果で、実画面のスクリーンショットではない。旧セレスは旧BASE、シート末尾に旧ユニバーサル帯との比較・転相・残り0・84角・単色輪郭を収めた。

## セレスの判断

- `enhancer_ceres.json` の白百合、朝日の飾りと胸の灯り、立ち絵の白い衣、金の縁、桃色の髪、緑の裏地を採用。主色は gold、副色は白から淡桃、光は gold / rose。窓は `#35564F` から `#142330`、ボタンは `#41615B`、ペンは `#9FE6AE`。角は専用の7角の百合、魔法陣は `[9, 4]`。既存の印に百合がないので `marks.ts` に `lily` を1つ足した。既存キャラのテーマ値は変更していない。
- `public/assets/portraits/enhancer_ceres.png` は存在せず、`presentation/assets.ts` の `portrait()` はセレスだけ `actors/heroes/enhancer_ceres/stand.png` を参照する。実画像128×128を左上原点で読み、緑の瞳は左が x=71〜72、右が x=77 付近、y=71〜72。中点を丸めて **eyes = [74, 72]** とした。頭は切れていない。
- 通常の顔表示・カットインは `ui/standing.ts` の別座標を使う。900×1305の `v2/closeup/enhancer_ceres.webp` でも目は左が約(480,411)、右が約(594,395)。600×870の立ち絵座標 `[355, 268]` の1.5倍とほぼ一致する。立ち絵とその座標は変更していない。今後専用の120×160顔絵が入った時は再計測する。

## 変更ファイル

- `art/source/2026-12-29-character-badges/` に `sheet-01.png`、`prompts.json`、`badges-40.png`、`selection-sheet.png` を追加。
- `src/Client/src/v2/ui/` に `badgePixels.ts` と `badges.ts` を追加。`heroThemes.ts` で登録し、`pixelKit.ts` でエナジーの3状態を配線。
- `src/Client/src/v2/fx/marks.ts` に百合の印を追加。`src/Client/src/v2/fx/packPaint.ts` の紋だけを交換。
- `src/Client/src/v2/ui/heroKit.test.ts`、`src/Client/src/v2/fx/paint.test.ts`、`src/Client/src/v2/ui/standing.test.ts`。立ち絵のテストにも「テーマ一覧にセレスだけ別途追加」という前提があったため二重計上を解消した。
- `docs/agent-log/2026-12-29-codex-badges-result.md`（本書）。依頼の範囲に合わせて現行仕様書・レイアウト・演出の動き・旧UI・Core・Server は変更していない。

## 検証

`src/Client` で Node 26.15.0 を使用。`npm.cmd ci --offline --no-audit --no-fund` でロックファイルどおりに283パッケージを準備した。

- 通常の対象限定 `npx.cmd vitest run` は `failed to load config from ...\src\Client\vitest.config.ts`、`[plugin externalize-deps] Error: spawn EPERM`（Vite の `optimizeSafeRealPathSync`、`node.js:2494:2`）で起動前に終了1。権限付きの再試行も `Rejected("approval request failed")`。設定ファイルを変えず、同じサンドボックスで下記の方法に切り替えると **9ファイル・256件すべて成功**。使い切り色の最終調整後にも成功した。
- `npx.cmd tsc -b` は追加テストの戻り値の型を文字列に統一した後に成功。変更した TypeScript 9ファイルに対する ESLint は警告・エラーとも0。
- 既存12人のパックの地の検査値はすべて変更前と一致。手前の紋の検査値を更新し、セレスを追加。ユニバーサル帯の形、中央84角、エナジーの各状態、輪郭・透過・面積・中央・色数を確認。採用PNGを読み戻し、15枠とも `drawKit().energy` のRGBAとバイト単位で一致。選択シートを目視し、37角、80px、1桁・2桁の数字、使い切りと転相を確認した。
- jsdom から `Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package` が出る。純粋な画素列と組版見本は確認済み。実ブラウザーでのCanvas・CSS合成、端末上の動きは未確認。依頼どおりE2E、全件、長時間計測、サーバー起動は実施していない。

```powershell
npx.cmd vitest run src/v2/ui/heroKit.test.ts src/v2/fx/paint.test.ts src/v2/battle/Controls.test.tsx src/v2/ui/standing.test.ts src/v2/run/packDesign.test.ts src/v2/battle/takeover.test.ts src/v2/battle/stageEffects.test.ts src/v2/battle/Cutins.test.tsx src/v2/battle/BattleView.check.test.tsx --configLoader native --pool threads
npx.cmd tsc -b
npx.cmd eslint src/v2/ui/badges.ts src/v2/ui/badgePixels.ts src/v2/ui/heroThemes.ts src/v2/ui/pixelKit.ts src/v2/ui/heroKit.test.ts src/v2/ui/standing.test.ts src/v2/fx/marks.ts src/v2/fx/packPaint.ts src/v2/fx/paint.test.ts
```

## 親の統合手順

起点の履歴を持ち、作業中の差分がない統合用 master で実行する。元の worktree でチェックアウトしている同名ブランチを上書きしないよう、別名で取り込む。

```powershell
$bundle = 'C:\Users\Metaverse\projects\roguelike-cardgame\tmp\badge-20261229\tmp\badge-20261229.bundle'
git bundle verify $bundle
git bundle list-heads $bundle
git fetch $bundle refs/heads/badge-20261229:refs/heads/badge-20261229-import
git log --oneline 9058036c..badge-20261229-import
git diff --stat 9058036c..badge-20261229-import
git merge --no-ff badge-20261229-import
```

- 競合の可能性があるのは `ui/pixelKit.ts` のエナジー部、`ui/heroThemes.ts` のテーマ表、`fx/packPaint.ts` の紋と import、関連テストのパック描画値。Claude 側の配置・演出を維持し、`orb`・`flask` のキーと `drawBadge` の呼び出しを残す。両方で袋を変更した場合は外観確認後に検査値を確定する。統合後は親側で対象テストとリポジトリの `.\tools\e2e-core.cmd` を実行する。
- `ui/vessels.ts` と `bigGem` は保存した。まとめて旧表示へ戻すには、取り込み先で実装コミットだけを `git revert 25552f3d` する。セレスも従来のBASEに戻り、原画と選択シートは残る。

## マスターの実画面確認項目

1. 横向きスマホとPCで、通常・残り0・規定値超えの2桁で数字と輪郭が判別できるか。特に黒い棘、カインの鎖、セレスの白い花弁。
2. シオンの動→静→動と使い切りの優先、アルルの水しぶき。行動確認で別の主人公・敵・味方にした敵・図鑑にいる召喚仲間に切り替え、閉じると自分の姿へ戻るか。
3. 主人公、ユニバーサル、混合の帯と、強敵・ボス仕上げ、絵を待つ間の中央紋。特にユニバーサルが味方汎用の結晶で、混合が本人になっているか。
4. セレスの戦闘・パック・窓の文字・地図のペン・百合の印・顔の位置、つかさのリボンの向きが本人の立ち絵と合うか。
