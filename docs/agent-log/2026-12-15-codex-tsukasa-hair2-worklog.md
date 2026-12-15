# 2026-12-15　歌言つかさの髪型を現行の輪郭に合わせる（試作７）

[指示書](2026-12-15-codex-tsukasa-hair2-instruction.md) と[試作６の制作記録](2026-12-15-codex-tsukasa-hair-worklog.md) に基づく比較専用の試作。両側の結び髪は大半をリボンに隠し、耳の横から細い毛先だけがのぞくようにした。全身の高さと11区分の再生時間を維持した。

## 比較ファイル

- [tsukasa-comparison-v7.gif](2026-12-15-tsukasa-hair2/tsukasa-comparison-v7.gif)　608×408、336フレーム、等速、1周34.94秒の無限ループ。1,448,404バイト。
- [tsukasa-sprites-v7.png](2026-12-15-tsukasa-hair2/tsukasa-sprites-v7.png)　4096×2816、透過インデックスカラー。16列×11行、1コマ256×256、止めを含む127コマ。310,327バイト。

2点で1,758,731バイト。ゲームの配布容量は増減なし。GIFは左がゲームの現行つかさ、右が試作７。現行の128×128は整数2倍、試作７は等倍で、共通の森の背景と表示枠を使い、足元と各動作の開始・終了を揃えた。下部に動作名、番号、区分の進行表示を入れた。

**眠り顔で止める場合はPNGの2行目3列目を使用する。** 左上を原点に (512, 256) から256×256。1行目10列目と同一で、GIFでは2.85〜4.25秒の間に1.4秒間保持する。

## シルエットの調整

立ち絵の赤いリボンはこめかみの上から耳に沿って下がり、結んだピンクの髪はその陰に収まっている。現行の待機・攻撃でも横に独立した大きな毛束は見えない。試作６では両側の毛束を独立させた結果、待機時の頭幅が現行より23px広くなっていた。

| 比較項目 | 現行 | 試作６ | 試作７ |
|---|---:|---:|---:|
| 待機先頭の全高（跳ね毛込み） | 148px | 148px | 148px |
| 待機先頭の頭幅（リボン込み） | 58px | 81px | 58px |
| 眠りの閉眼時の頭幅 | 58px | 81px | 58px |
| 蹴りの膝上げ時の頭幅 | 58px | 79px | 59px |

頭幅は比較用256×256枠の不透明画素の左端から右端までを数えた。待機と閉眼はy=100〜148、膝上げは4行目4列目のy=95〜144。全高の範囲は待機時y=100〜247。頭頂からあごまで約41px、頭頂から靴底まで約140pxで見た目は約3.4頭身。現行はidleの先頭、stillの静止画、キック開始150ms後のattack_altの2コマ目を測定した。

最初の待機案は頭幅53pxで、立ち絵のリボン脇の毛先まで隠れた。次の案でリボンの下に細い毛先を残し、これを他の動作の基準にした。全身のドット化では各ポーズの縦の縮小率に対して横は0.90倍を共通に適用し、頭の横幅を現行の目安に合わせた。画面右の前髪の花と交差ピン、画面左に流れる腰リボンを維持し、左右反転は使っていない。

## 原画とドット化

OpenAI組み込み画像生成で、表情を含む透過全身ポーズシートを6枚生成。待機と攻撃は各1回調整した。採用した4枚は待機・防御6点、攻撃12点、スキル・戦技・奥義12点、被弾・ダウン9点の合計39ポーズ。目や口の別生成・貼り込み、コードによる人物部品の描画は行っていない。

- アルファ値から連続した領域を抽出し、1人ずつ分離。頭の大きさ、目の位置、足の接地を基準に倍率と位置を揃え、面積とアルファ値で重み付けして縮小。輪郭を整理し、まつ毛、瞳の白い反射、口の線、髪飾りの青緑が残るよう共通パレットに減色した。
- 試作６の色白の肌と薄いピンクの頬・影を引き継いだ。待機先頭の顔下部（x=124〜150、y=138〜147）の最頻色は両試作とも `#FEF2EE`、次に多い色は `#FBE4E2`。被弾時も全身の肌色を保ち、衝撃は体の横の光で示した。
- 最初の攻撃案ではキックで赤いストラップが反対の脚に移っていたため、軸足に固定するよう全身シートを再生成。膝を上げた2ポーズに残った余分な赤い線は、減色時に周囲の淡い肌の影色に揃えた。拳や蹴り先の光、軌跡、音符、ハートは前回の演出を新しいポーズに合わせて配置した。
- 開眼、半目、閉眼の全身画の位置を合わせ、変化の小さな部分は時間方向に色を安定させた。呼吸は上体の2pxの上下と布の追従。通常は口を閉じた微笑み。まばたきと眠りはまつ毛の中央が下がる閉じ方で、開口はエールとアンコールの発声に限定した。
- 被弾では肩を引いて上体をのけぞらせる。ダウンは膝をつき、両手で体を支えてから、腕に頬を預けて目を閉じる。

## コマ割り

PNGは左から右に再生し、各行の余りは透明。開始秒はGIFでの区分表示の開始、時間は動作1回分。

| PNG行 | GIF開始秒 | 動作 | 現行側 | コマ数 | 時間ms |
|---|---:|---|---|---:|---:|
| 1 | 0.00 | アイドル | idle | 14 | 1200 |
| 2 | 2.40 | 静の位相・眠り | still | 5 | 1600 |
| 3 | 4.60 | 攻撃１　パンチ | attack | 12 | 600 |
| 4 | 7.95 | 攻撃２　キック | attack_alt | 12 | 600 |
| 5 | 11.30 | 攻撃３　跳び込み | attack | 12 | 600 |
| 6 | 14.65 | 防御　身構え | guard | 12 | 720 |
| 7 | 18.24 | スキル　ハート | cast | 12 | 720 |
| 8 | 21.83 | 戦技　エール | cast | 12 | 720 |
| 9 | 25.42 | 奥義　アンコール | skill | 16 | 800 |
| 10 | 29.17 | 被弾 | hurt | 8 | 400 |
| 11 | 32.12 | ダウン | down | 12 | 720 |

- 1行目は100、100、100、100、100、100、100、50、50、100、50、50、100、100ms。冒頭は2周期。
- 2行目は開眼、閉じかけ、閉眼、開きかけ、開眼の順に50、50、1400、50、50ms。前後に350ms、250msの待機を入れた。
- 3〜10行目は行内等間隔。500ms待機、動作、待機1周期、動作、450ms待機の順に再生する。11行目は600ms待機後、60msずつ12コマを再生して最終コマをさらに1.5秒保持する。
- 現行側の攻撃３は専用素材がないため攻撃１を再掲。エールは現行のcast、アンコールはskillを用いた。

## 保存後の確認

PNGのCRC、寸法、透過、全127コマと出力前画像の一致を確認。試作６から全127コマが変わった。コマ端の着色、未使用マスの着色は0。全動作の先頭とダウン以外の末尾は共通の待機に一致。眠りの閉じかけ、閉眼、開きかけは待機の瞬きと同じで、眠りの5コマの変化はx=121〜152、y=125〜148の内側に収まった。光や軌跡による目元の上書きもなかった。

GIF全336フレームを復号し、最短表示50ms、合計34.94秒、無限ループを確認した。現行素材、試作PNG、左右共通の背景との照合は不一致0。スマートフォン実機およびゲーム内での再生は未確認。

親コミット `47b91571b022544adc8ad31293beb88c6d86cecc` と比較し、現行つかさ10点と過去の試作18点の一致をバイト単位で確認。既存素材・ゲームロジック・カード数値・バランス・CPU・サーバーの確定順序は変更していない。テスト、シミュレーション、開発サーバー5114・5173の操作、pushは行っていない。主作業ツリーの `.git` が読み取り専用のため、今回の2画像と本記録だけを前回の上に積み、`tmp/tsukasa-hair2-20261215.bundle` に分離する。

## 出所と利用条件

- [現行つかさの制作履歴](../art/characters/tutorial_tsukasa.md) と[試作５の記録](2026-12-15-codex-tsukasa-proportion-worklog.md) を参照。立ち絵は `art/source/standing_hd/tsukasa_gentle.png`、試作５の待機原画は `tmp/tsukasa-proportion5/J.png`。原画の入力順は下表に記載した。
- 現行の比較画像は `src/Client/public/assets/actors/heroes/tutorial_tsukasa/`（ユーザー提供原画、既存PixelLabモーション等）、背景は `src/Client/public/assets/backgrounds/battle/battle_forest.png`。時間設定は `src/Client/src/presentation/generated/actor-assets.json` を基にした前回の値を継承した。
- 既存素材はプロジェクトの元の利用条件、新しい生成物は元デザインの権利と利用したOpenAIサービスの契約に従う。VRChat公開と画像単体の再配布に必要な個別の許諾は未確認。新しい外部素材集は使っていない。透過PNGと時間表はWebや特定エンジンに依存しない。比較用文字はDotGothic16・Silkscreen（SIL Open Font License 1.1）、制作時の圧縮・展開はfflate（MIT）。ゲーム実行時の依存追加なし。
- 原画6枚と加工処理・設定はローカルの `tmp/tsukasa-hair2-working.zip`（10,547,702バイト）に保存。取り込み用bundleとゲームの配布物には含めない。加工処理の待機と攻撃の記号IとPには、それぞれ修正版のJとQを読み込む。

| 原画 | 寸法 | 参照順 | 用途 | SHA-256 |
|---|---|---|---|---|
| I.png | 1254×1254 | 立ち絵、現行idle、試作５の待機原画 | 待機の初案 | 299d6aa041e03b6bb38d31cec6d0a98cff66e8990368e3f5ff78f7e6b8c644c4 |
| J.png | 1254×1254 | 立ち絵、I | 待機・防御 | 354e23b98b889b0e77a8fd020addf1127432b06aa63ff115cbd535cee7468bf6 |
| P.png | 1448×1086 | J | 攻撃の初案 | fe9d330c5aba6586330ca085780d47ddb74cd53fa0765017157140c8d91ba43c |
| Q.png | 1448×1086 | P | 攻撃3種 | 11d6466d9e720b1e2a6f14e9e57651a558f0a6cb37b5553a954ab31fa49a25a9 |
| S.png | 1448×1086 | J | ハート・エール・アンコール | b5cffe8a9182372455935484ea80fe2fad0bc09bf5179a1b0d79f6ade7afb63b |
| D.png | 1536×1024 | J | 被弾・ダウン | bb77ec0388d2382d3b83f9a68206069d92b7e1f11f56dacdbc7901e98abfb8dd |

## 生成時の指示全文

全6回とも透過背景を指定。各見出しの英字は上表の原画に対応する。

### I　exec-bf7ddc79-0ff6-4992-b731-7117f6e017d0.png

```text
Use case: identity-preserve. Transparent anime RPG animation sheet for our original character Tsukasa. Image 1 is the authoritative original design for the hair, bows and colors. Image 2 shows the compact silhouette in the current game. Image 3 is the pose and proportions reference. Redraw the six full-body poses of image 3 with the compact ribbon-covered hairstyle of images 1 and 2. Keep the exact matching slim 3.4 heads tall proportions, face, camera angle, long legs with defined knees, sailor crop top, red choker, chest bow and star, detached pink sleeves, mint pleated skirt with two badges and yellow bow, white frills, waist ribbon trailing screen left, red strap on SCREEN LEFT thigh, socks, mint sneakers and gold star. Match the clean anime cel shading of image 3.
HAIR is critical. Like the original, one compact round chin-length pink bob silhouette with large red satin ribbon bows draped vertically down each side of the head, close against the bob. Each bow sits at the upper temple, the big folded loop runs down over the ear and a short forked ribbon end falls to the jawline. A tiny section of hair is tied on each side, but the tied locks are almost ENTIRELY CONCEALED under the red ribbons. Only a few slender pointed pink tips barely peek from UNDER the ribbons, flush with the bob. The ribbons themselves form the outermost contour. The whole head including bows is narrow, about 1.38 times as wide as crown-to-chin height. Absolutely NO bulky pigtails, NO projecting side bunches, no sideways wings, no detached ponytail shapes, no horizontal pink protrusions. Keep the single curled ahoge on the crown, pink bangs and the tiny red flower with crossed mint and yellow pins on SCREEN RIGHT fringe ONLY. Never mirror.
Skin is very fair luminous porcelain ivory almost white, delicate pale rosy pink shadows and subtle blush on face, hands, waist and legs. No tanning, peach or orange shading. Crisp dark plum outlines, magenta irises with white sparkles, expressive dark lashes and clear fine dark rose lips.
Exactly SIX separate full-body figures facing 3/4 towards SCREEN RIGHT in THREE columns TWO rows on TRANSPARENT alpha square canvas. No outlines around cells, no effects, no text, no shadows on ground, no cropping or overlap, leave narrow clear space around every full body. Camera and head angle locked.
TOP ROW is a blink. First three figures must have the EXACT SAME pose including shoulders, feet and head, raised fists held in a light fighting stance. Only the eyelids and closed lips change. 1. Eyes wide open with tiny gentle sealed lip smile. 2. Sleepy half closed eyelids, half the irises still visible. 3. Eyes peacefully shut in sleep: dark lowered lashes dip DOWN at centers like shallow saucers. Tiny horizontal closed mouth. Not smiling, no happy arch eyes.
BOTTOM ROW three full-body bracing poses with serious open eyes and firmly closed lips. 1. Knees bent, fists raised. 2. Bring fists together below chin. 3. Cross forearms in a strong X before chest. Feet planted, body lowering slightly. Entire face visible in each.
```

### J　exec-65baf8df-c038-4736-a735-61a5c1b585c8.png

```text
Use case: identity-preserve. Make one very precise change to the six full-body anime game animation drawings in image 2 for our original character Tsukasa. Image 1 is her original hair reference. Reproduce image 2 with the same transparent background, same 3 columns and 2 rows, same full-body proportions, identical faces, eye shapes, expressions, gestures, outfit, feet and spacing. Change ONLY the hair near the sides of the red bows so the profile matches image 1 even better: make the overall width including wisps about 8% wider than image 2.
The dominant silhouette is a compact round pink bob tucked under large red satin bows. Preserve a slim little tuft of pink hair under each ribbon: e.g. on SCREEN LEFT let 2 or 3 narrow pointed pink tips just peek from BEHIND the red bow at ear level, very near the head curving downward along the cheek silhouette. On SCREEN RIGHT the tuft barely grazes the outer edge of the ribbon. These small locks are tied under the bows and 85% concealed. Match image 1 exactly for these little wisps. Hair and bows form ONE continuous rounded compact outline. No lateral bunches, no detached curls, no prominent ponytails. Each bow starts high at the temple; its folded loop drapes down over the ear, with a narrow white stripe and forked red tail. One curled ahoge. Keep the tiny red flower with mint and gold crossed pins on screen RIGHT fringe only. Do not mirror.
Skin is very fair luminous porcelain ivory almost white, delicate pale rosy pink shadows and subtle blush on face, hands, waist and legs. No tanning, peach or orange shading. Crisp dark plum outlines, magenta irises with white sparkles, expressive dark lashes and clear fine dark rose lips.
TOP ROW must be the same pose repeated with first a sealed gentle smile and open eyes, then half-closed eyes, then peacefully closed eyes with lowered sleeping lashes. BOTTOM ROW keep the 3 guard poses and resolute eyes with firmly closed lips. Fixed camera, entire bodies fully in frame including every shoe. No text, grid, shadows, particles or objects.
```

### P　exec-c9b30f63-b72e-4692-a767-3acd582bad8e.png

```text
Use case: identity-preserve. Continue image 1 as the precise face, hairstyle, costume and proportions master for a new set of full-body animation poses of our original Japanese RPG character Tsukasa. Beautiful clean cel shaded anime art, clear facial details. Keep 3.4 heads tall proportions, slim torso and arms, defined knees, calves and ankles, small hands, head held at the same diameter. Camera locked, slight three quarter facing SCREEN RIGHT with both eyes visible.
The dominant silhouette is a compact round pink bob tucked under large red satin bows. Preserve a slim little tuft of pink hair under each ribbon: e.g. on SCREEN LEFT let 2 or 3 narrow pointed pink tips just peek from BEHIND the red bow at ear level, very near the head curving downward along the cheek silhouette. On SCREEN RIGHT the tuft barely grazes the outer edge of the ribbon. These small locks are tied under the bows and 85% concealed. Follow this very discreet silhouette in every pose, even in movement. Hair and bows form ONE continuous rounded compact outline. No lateral bunches, no detached curls, no prominent ponytails. Each bow starts high at the temple; its folded loop drapes down over the ear, with a narrow white stripe and forked red tail. One curled ahoge. Keep the tiny red flower with mint and gold crossed pins on screen RIGHT fringe only. Do not mirror.
Skin is very fair luminous porcelain ivory almost white, delicate pale rosy pink shadows and subtle blush on face, hands, waist and legs. No tanning, peach or orange shading. Crisp dark plum outlines, magenta irises with white sparkles, expressive dark lashes and clear fine dark rose lips.
Match the red choker, red chest bow with gold star, detached pink sleeves, sailor crop top, mint pleated skirt with two little badges, yellow bow and white frill, red waist ribbon streaming SCREEN LEFT, red strap on SCREEN LEFT thigh, white socks and mint sneakers with gold star. Keep the asymmetry exactly. Pure TRANSPARENT alpha background. Clear separation between figures, margins on all sides, fit every hair tip, ribbon end, hand and both shoes. No grid lines, shadows on ground, words, scenery, objects, motion trails, sparkles or particle effects. Each cell only contains one complete character.
Exactly 12 dynamic combat full bodies in FOUR columns and THREE rows on a wide landscape sheet. Each row animates one attack to the right. Serious, determined open eyes, slightly knitted eyebrows and firmly CLOSED lips in ALL frames. Exaggerate anticipation, extension and follow-through. Leave a transparent gap between each, and ensure they all face right.
Row 1 straight punch: 1. fighter leans low, both fists held by chin, bends knees. 2. weight shifts back, one arm winds back other fist raised. 3. steps out, thrusting screen-right pink sleeved fist halfway out. 4. fully extended straight punch to right, leaning forward with rear heel lifted, free fist protecting chest.
Row 2 kick: 1. weight rocking onto screen-left leg, hips back, fists high. 2. Raise screen-right knee tightly to waist, balancing. 3. snap that leg out into horizontal forward kick, keep fists up. 4. very high diagonal kick to upper right, leg straight, torso leaning slightly back.
Row 3 aerial dash: 1. DEEP crouch preparing jump, folded knees, fists held low. 2. spring off floor vertically, one fist rising, trailing foot on tiptoe. 3. in mid air drive knee up, one fist above head, hair and ribbons trailing. 4. powerful flying punch almost horizontal pointing RIGHT, elbow straight with closed fist, both feet well off ground swept back behind, skirt fluttering. Clear silhouettes.
```

### Q　exec-da8c8f9c-80fe-4bae-a25b-cd7af16e7bc8.png

```text
Use case: precise-object-edit. Image 1 is the edit target, a transparent 4-column by 3-row full-body sprite sheet of our RPG character Tsukasa. Retain every single figure and pose just as they are, change exactly ONE detail: the placement of her thin RED THIGH BAND must be consistent. It always goes on the leg which is on the viewer's LEFT in the first row. Follow that same leg, with the little PINK ankle bow and yellow star on the shoe.
Crucial fix for ROW TWO: in all the kicks, the straight planted vertical supporting leg that carries the weight, with the foot on the ground, has the red thigh band just above its knee. The leg raised toward screen RIGHT is always PLAIN with NO band on it. Fix the last 2 kicks of row 2 especially: put the red band just above the knee of the vertical standing leg, remove it completely from the horizontal extended or raised leg. ROW THREE, the band goes around the leg trailing behind to the left.
Do not change anything else. Keep all poses, the exact compact pink bob with ribbons covering the little side locks, screen right tiny flower and crossed hairpins, very pale porcelain ivory complexion and light blush, eyes, firmly closed lips, outfit, direction, hairstyle, camera and spacing. Clear anime cel shading. Keep top margin so each figure shows the whole curl and hair tip. ALL 12 full-body poses, wide landscape 4 columns 3 rows, transparent alpha background. No grid, labels, shadows or effects.
```

### S　exec-7762b0df-7e47-4f5b-a867-2403639896f6.png

```text
Use case: identity-preserve. Continue image 1 as the precise face, hairstyle, costume and proportions master for a new set of full-body animation poses of our original Japanese RPG character Tsukasa. Beautiful clean cel shaded anime art, clear facial details. Keep 3.4 heads tall proportions, slim torso and arms, defined knees, calves and ankles, small hands, head held at the same diameter. Camera locked, slight three quarter facing SCREEN RIGHT with both eyes visible.
The dominant silhouette is a compact round pink bob tucked under large red satin bows. Preserve a slim little tuft of pink hair under each ribbon: e.g. on SCREEN LEFT let 2 or 3 narrow pointed pink tips just peek from BEHIND the red bow at ear level, very near the head curving downward along the cheek silhouette. On SCREEN RIGHT the tuft barely grazes the outer edge of the ribbon. These small locks are tied under the bows and 85% concealed. Follow this very discreet silhouette in every pose, even in movement. Hair and bows form ONE continuous rounded compact outline. No lateral bunches, no detached curls, no prominent ponytails. Each bow starts high at the temple; its folded loop drapes down over the ear, with a narrow white stripe and forked red tail. One curled ahoge. Keep the tiny red flower with mint and gold crossed pins on screen RIGHT fringe only. Do not mirror.
Skin is very fair luminous porcelain ivory almost white, delicate pale rosy pink shadows and subtle blush on face, hands, waist and legs. No tanning, peach or orange shading. Crisp dark plum outlines, magenta irises with white sparkles, expressive dark lashes and clear fine dark rose lips.
Match the red choker, red chest bow with gold star, detached pink sleeves, sailor crop top, mint pleated skirt with two little badges, yellow bow and white frill, red waist ribbon streaming SCREEN LEFT, red strap on SCREEN LEFT thigh, white socks and mint sneakers with gold star. Keep the asymmetry exactly. Pure TRANSPARENT alpha background. Clear separation between figures, margins on all sides, fit every hair tip, ribbon end, hand and both shoes. No grid lines, shadows on ground, words, scenery, objects, motion trails, sparkles or particle effects. Each cell only contains one complete character.
Exactly TWELVE full-body keyframes of idol magic on a wide landscape sheet in FOUR columns and THREE rows. Distinct dynamic acting, directions left to right, keep both feet planted apart except for jumps. No actual particles, hearts or glows on the sheet.
ROW 1: heart skill with lips CLOSED the whole time. 1. soft gentle closed-lip smile brings both open hands to chest. 2. gently joins fingers in front of heart, looks down, mouth closed. 3. hold hands as a small heart sign in front of chest with dreamy lowered eyelashes. 4. pushes that heart sign forward towards screen right, winks adorably at audience, closed little smile.
ROW 2: cheer. 1. eyes open, mouth closed, fists by cheeks, knees bent in anticipation. 2. calls an open-mouthed cheer with sparkling eyes, raising one fist. 3. joyful jump with right side pink sleeve and fist punching up to sky, one heel kicked back, both eyes open, open smile. 4. lands lower on bent knees arms out, big happy open eyes, smile.
ROW 3: ultimate idol song. 1. bowed a little head down hands together over heart, quiet closed eyes, closed lips. 2. lyrical arms extended out diagonally sideways to either side like open wings, facing up a little, sparkling eyes and open singing lips. 3. midair joyous spinning hop facing three quarters right, skirt and ribbons flare out, arms raised high in a V, both eyes open, singing joyfully. 4. grand finale landing one index finger pointing up right and other arm out, happy open eyes and big open singing smile. Perfect readable faces, celebratory gestures.
```

### D　exec-c3547747-323b-4cf2-840e-9d524cd48c07.png

```text
Use case: identity-preserve. Continue image 1 as the precise face, hairstyle, costume and proportions master for a new set of full-body animation poses of our original Japanese RPG character Tsukasa. Beautiful clean cel shaded anime art, clear facial details. Keep 3.4 heads tall proportions, slim torso and arms, defined knees, calves and ankles, small hands, head held at the same diameter. Camera locked, slight three quarter facing SCREEN RIGHT with both eyes visible.
The dominant silhouette is a compact round pink bob tucked under large red satin bows. Preserve a slim little tuft of pink hair under each ribbon: e.g. on SCREEN LEFT let 2 or 3 narrow pointed pink tips just peek from BEHIND the red bow at ear level, very near the head curving downward along the cheek silhouette. On SCREEN RIGHT the tuft barely grazes the outer edge of the ribbon. These small locks are tied under the bows and 85% concealed. Follow this very discreet silhouette in every pose, even in movement. Hair and bows form ONE continuous rounded compact outline. No lateral bunches, no detached curls, no prominent ponytails. Each bow starts high at the temple; its folded loop drapes down over the ear, with a narrow white stripe and forked red tail. One curled ahoge. Keep the tiny red flower with mint and gold crossed pins on screen RIGHT fringe only. Do not mirror.
Skin is very fair luminous porcelain ivory almost white, delicate pale rosy pink shadows and subtle blush on face, hands, waist and legs. No tanning, peach or orange shading. Crisp dark plum outlines, magenta irises with white sparkles, expressive dark lashes and clear fine dark rose lips.
Match the red choker, red chest bow with gold star, detached pink sleeves, sailor crop top, mint pleated skirt with two little badges, yellow bow and white frill, red waist ribbon streaming SCREEN LEFT, red strap on SCREEN LEFT thigh, white socks and mint sneakers with gold star. Keep the asymmetry exactly. Pure TRANSPARENT alpha background. Clear separation between figures, margins on all sides, fit every hair tip, ribbon end, hand and both shoes. No grid lines, shadows on ground, words, scenery, objects, motion trails, sparkles or particle effects. Each cell only contains one complete character.
Exactly NINE full-body keys. THREE columns by THREE rows, evenly spaced. Landscape sheet, wider than tall, to give room for the lying poses. Hit reaction, then tired collapse animation. All poses are fully dressed and face SCREEN RIGHT, right cheek visible. Only controlled expressive acting. The girl always has a tiny CLOSED frowning mouth, no joy or smiles anywhere in this sheet. Keep face in natural alignment to the body, both eyes visible, neck relaxed.
Top row: 1. flinch at impact from right, pulls shoulders up recoils slightly toward left, arms raised loosely, winces. 2. clear stronger recoil, stagger leans back toward left, eyes pressed shut in pain, arms thrown slightly forward, knees bend, keep neck natural. 3. sags forward, eyes half open looking down, fists lowered, slumped shoulders, knees buckling.
Middle row: 1. goes down on ONE knee, hands reaching to floor, eyes lowered. 2. both knees on ground facing right, body sags and tilts forward, arms loose. 3. both palms on floor to right, supporting tired body on hands and knees, head droops, both eyelids droop shut.
Bottom row: 1. legs fold toward left, leaning down to right propped on one elbow, head close to ground. 2. lies along the ground feet to left, head at right still just raised, arms folded under chin. 3. completely lying flat asleep on her side horizontally, full legs and both sneakers visible to left, side of head resting softly on hands at right, cheek on her sleeve, face gently turned toward viewer with BOTH eyelids lowered, relaxed closed lips. Bottom row is a progression of lying down, head near the floor. Keep the bottom row bodies slightly smaller if necessary so they fit, with a wide margin on the left and right of each. The last head and first shoe MUST NOT touch a canvas edge.
```
