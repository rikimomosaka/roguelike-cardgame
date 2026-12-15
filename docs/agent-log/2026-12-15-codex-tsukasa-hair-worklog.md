# 2026-12-15　歌言つかさの肌色とツーサイドアップの調整（試作６）

[指示書](2026-12-15-codex-tsukasa-hair-instruction.md) に従い、[試作５](2026-12-15-codex-tsukasa-proportion-worklog.md) の体形、表情の使い分け、11区分の構成と再生時間を保ちながら、全身ポーズを作り直した。比較専用で、ゲームへの採用は保留。

## 成果物

- [tsukasa-comparison-v6.gif](2026-12-15-tsukasa-hair/tsukasa-comparison-v6.gif)　608×408、336フレーム、等速で1周34.94秒の無限ループ。1,605,325バイト。
- [tsukasa-sprites-v6.png](2026-12-15-tsukasa-hair/tsukasa-sprites-v6.png)　4096×2816、透過インデックスカラー。16列×11行、各256×256に止めを含む127コマ。350,018バイト。

2点の合計は1,955,343バイト。ゲームの配布容量の増加は0バイト。GIFは左に現行つかさ、右に試作６を配置。両側で同じ森の背景、表示枠、足元、動作の開始・終了時刻を使用した。現行の128×128は整数2倍、試作６は等倍。見出し、区分番号と下端の進行表示で切り替わりが分かる。

**眠り顔で静止するにはPNGの2行目3列目を使う。** 左上を原点として (512, 256) から256×256。待機の1行目10列目と同じ絵で、GIFでは2.85〜4.25秒に1.4秒間保持する。

## 肌色とシルエット

- 立ち絵 `art/source/standing_hd/tsukasa_gentle.png` を参照。頬は `#FEF3EF`、脚は `#FEF2EE` に近い。試作５の待機先頭で頬や脚に多かった `#FFD7C5` をこの淡い色域に移し、影や頬も `#FBE4E2`、`#F6D5D6` などの薄いピンクに揃えた。待機先頭の顔下部（x=124〜150、y=138〜147）の最頻色は試作５の `#FFD7C5` から試作６の `#FEF2EE` に変わった。被弾とダウン開始時の全身の赤い点滅は外し、体の横の光で衝撃を示した。
- 襟足の短い髪を残し、両側の赤いリボンの結び目から外向きに膨らみ、下向きに返るピンクの毛束を分けた。画面右の前髪に花とミントの交差ピン、画面左に腰のリボンと脚のストラップを置く向きで統一。左右反転は使っていない。腕を高く上げる場面では毛束の一部が腕に隠れる。倒れた最後のポーズは初回の原画で右の毛先が切れていたため、終盤の3ポーズを縦に配置して再生成した。
- 待機の全高は現行・試作５・試作６ともに跳ね毛込み148px（y=100〜247）。跳ね毛を除いた頭頂からあごまで約41px、頭頂から靴底まで約140pxで、見た目は約3.4頭身。

## 全身原画からの加工

OpenAI組み込み画像生成で表情込みの透過全身シートを5枚生成。待機・防御6点、攻撃12点、スキル・戦技・奥義12点、被弾とダウン前半6点、ダウン終盤3点の全39ポーズを使用した。顔だけの生成、目や口の貼り込み、コードで描いた人物部品は使用していない。

アルファ値の連結領域で切り分け、目の位置、頭の大きさ、靴底を基準に全身の縮小率と配置を調整した。面積とアルファ値で重み付けして縮小し、共通パレットに減色。輪郭を整理し、原画の線の密度を使ってまつ毛、瞳の反射、口元、髪飾りを残した。拳や蹴り先の光、軌跡、音符、ハートなどの演出は前回の処理を新しい姿勢に合わせた。

開眼、半目、閉眼の全身画を位置合わせし、変化の小さな部分の色を時間方向に安定させた。呼吸は上体の2pxの上下と布の追従に限定。通常は口を閉じた微笑み。まばたきと眠りはまつ毛の中央を下げて口を閉じ、開口はエールとアンコールの発声に限った。被弾時は肩を引いてのけぞり、ダウンでは膝と両手をつき、最後は腕に頬を預けて閉眼する。

## コマ割り

PNGは左から右へ読む。未使用のマスは透明。開始秒は区分が表示される時点で、時間は動作1回分を示す。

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

- 1行目は100、100、100、100、100、100、100、50、50、100、50、50、100、100ms。冒頭で2周期再生する。
- 2行目は開眼、閉じかけ、閉眼、開きかけ、開眼の順に50、50、1400、50、50ms。前後に350ms、250msの待機を置いた。
- 3〜10行目は行内等間隔。500ms待機、動作、待機1周期、動作、450ms待機の順。11行目は600ms待機してから60msずつ12コマを再生し、最終コマをさらに1.5秒保持する。
- 現行側には専用の攻撃３がないため攻撃１を再掲。エールは現行のcast、アンコールはskillを使用した。

## 保存後の確認

PNGのCRC、寸法、透過、全127コマと出力前画像の一致を確認した。試作５との比較では全127コマに差がある。コマ端の着色、未使用マスの着色、各動作の先頭と共通待機との差、ダウンを除く各動作の末尾と共通待機との差はすべて0。眠りの閉じかけ・閉眼・開きかけは待機のまばたきと一致し、眠りの5コマで変化した範囲はx=120〜154、y=125〜149の内側に収まる。光と軌跡による目元の上書きや表示枠外への描画もなかった。

GIFを全336フレーム復号し、最短表示50ms、計34.94秒、無限ループを確認。現行画像と試作PNGの各コマ、左右共通の背景の照合で不一致0。スマートフォン実機とゲーム内での再生は未確認。

親コミット `a79311bf437d701b8774207d2f8ca73b8fb6ac25` と比較し、現行つかさ10点と過去の試作16点はバイト単位で一致。既存素材、ゲームロジック、カード数値、バランス、CPU、サーバーの確定順序は変更していない。テスト、シミュレーション、開発サーバー5114・5173の操作、pushは行っていない。主作業ツリーの `.git` が読み取り専用のため、今回の2画像と本記録のみを前回の上に積み、`tmp/tsukasa-hair-20261215.bundle` に分離する。

## 生成元と利用条件

- [現行つかさの制作履歴](../art/characters/tutorial_tsukasa.md) と[試作５の記録](2026-12-15-codex-tsukasa-proportion-worklog.md) を参照。Iの入力順は `art/source/standing_hd/tsukasa_gentle.png`、`tmp/tsukasa-proportion5/J.png`。他のシートの入力は下表に記載した。
- 比較左は `src/Client/public/assets/actors/heroes/tutorial_tsukasa/` の現行素材（ユーザー提供原画、既存PixelLabモーション等）、背景は `src/Client/public/assets/backgrounds/battle/battle_forest.png`。動作時間は `src/Client/src/presentation/generated/actor-assets.json` を基にした試作５の設定を継承した。
- 既存素材はプロジェクトの元の利用条件、新規生成物は元デザインの権利と利用したOpenAIサービスの契約に従う。VRChatでの公開や素材単体の再配布の個別許諾は未確認。新たな外部素材集やゲーム実行時の依存は追加していない。透過PNGと上記の時間表はWebや特定エンジンに依存せず、移植時も利用できる形式。比較用文字にはDotGothic16・Silkscreen（SIL Open Font License 1.1）、制作時の圧縮・展開にはfflate（MIT）を使用した。
- 原画5枚と加工処理・設定はローカルの `tmp/tsukasa-hair-working.zip`（10,496,676バイト）に保存。取り込み用bundleとゲームの配布物には含めない。

| 原画 | 寸法 | 参照順 | SHA-256 |
|---|---|---|---|
| I.png | 1254×1254 | 立ち絵、試作５の待機・防御 | ba194a020d5b2aac700deb902339b78d97198e0c25f69441b18e4d1f3ffbd418 |
| P.png | 1448×1086 | I | a8a9475f76e902bc07e589773675db9f311b61cd721011b5e17b804fb37bb168 |
| S.png | 1448×1086 | I | 4e3556ad4676b7157ce1bf266133c7f7147c8db0d95925c3e7a2290549f3cf29 |
| D.png | 1254×1254 | I（先頭6ポーズを使用） | 9014805b4013626c19eda0288a9be182ba060ed6d1a8af772f7980a78d01ca2e |
| L.png | 1024×1536 | I、D | c155865e83a39cc64173d42c9ee3e0105401376bc11e71143f840d57c04cc374 |

## 生成時の指示全文

全5回とも透過背景を指定。各見出しの英字は上表の原画に対応する。

### I　exec-76b5040c-494d-4d0d-89d9-42f91fa2ff06.png

```text
Use case: identity-preserve. Redraw this full-body animation sheet for our original game character Tsukasa. Image 1 is the original character design and fair complexion. Image 2 is the six-key sheet to update. Match the EXACT same poses, expression choreography, beautiful Japanese anime cel shading, 3.4 heads tall proportions, leg length, face design, small hands, sailor crop top with detached pink sleeves, red chest bow and stars, aqua skirt, badges, white frills, yellow butterfly, long red waist ribbon streaming left, red strap on screen left thigh, white socks and mint sneakers as Image 2. Draw the whole character anew in each cell, correct the hair and skin.
PRIORITY hair silhouette: Tsukasa has TWO DISTINCT SHORT PINK PONYTAILS tied up on both sides above the ears with scarlet ribbon bows (Japanese ツーサイドアップ / ハーフツイン, short half-up twintails). Leave some bob-length hair down at the nape. On EACH side, a thick separate tuft of LIGHT PINK HAIR visibly sprouts out from its red ribbon knot, flicking outward then curling down with several pointed tips, ending near the jaw. Make the puffy pink ponytails VERY CLEAR at thumbnail size, with a wedge of transparent negative space under each between tuft and loose hair. Both tails must stick outside the bows and beyond the silhouette of the head, including the FAR SCREEN RIGHT pink tail. Keep both pink ponytails AND the two red bows visible in EVERY pose. Bows sit at the BASE of the ponytails, must not cover them. No plain bob, no long pigtails. Keep her small curled ahoge, pink bangs and tiny red flower and mint crossed pins ONLY on the screen RIGHT fringe. Never mirror.
PRIORITY skin: very fair luminous porcelain ivory skin like the original illustration, almost white, very pale soft pink shadows, very subtle blush, NO orange, brown or tanned tones anywhere on face, hands, midriff, or legs. Distinct fine dark plum outlines. Brilliant magenta eyes, bright white glints, strong dark upper lashes, clear dark rose lip line.
Exactly SIX separate full-body figures facing 3/4 towards SCREEN RIGHT in THREE columns TWO rows on TRANSPARENT alpha square canvas. No outlines around cells, no effects, no text, no shadows on ground, no cropping or overlap, leave narrow clear space around every full body. Camera and head angle locked.
TOP ROW is a blink. First three figures must have the EXACT SAME pose including shoulders, feet and head, raised fists held in a light fighting stance. Only the eyelids and closed lips change. 1. Eyes wide open with tiny gentle sealed lip smile. 2. Sleepy half closed eyelids, half the irises still visible. 3. Eyes peacefully shut in sleep: dark lowered lashes dip DOWN at centers like shallow saucers. Tiny horizontal closed mouth. Not smiling, no happy arch eyes.
BOTTOM ROW three full-body bracing poses with serious open eyes and firmly closed lips. 1. Knees bent, fists raised. 2. Bring fists together below chin. 3. Cross forearms in a strong X before chest. Feet planted, body lowering slightly. Entire face visible in each.
```

### P　exec-14d5e61f-4ec9-44d2-8a85-b1be0894c4cb.png

```text
Use case: identity-preserve. Continue image 1 as the exact face, style, body and costume reference. Draw NEW isolated full-body animation poses of our original Japanese RPG character Tsukasa. Lock her proportions throughout, 3.4 heads tall, long legs with defined knees, arms, small hands, keep the head the same diameter in all poses. Both eyes visible, slight three quarter facing SCREEN RIGHT, nearly front so both side ponytails show. PRIORITY hair silhouette: Tsukasa has TWO DISTINCT SHORT PINK PONYTAILS tied up on both sides above the ears with scarlet ribbon bows (Japanese ツーサイドアップ / ハーフツイン, short half-up twintails). Leave some bob-length hair down at the nape. On EACH side, a thick separate tuft of LIGHT PINK HAIR visibly sprouts out from its red ribbon knot, flicking outward then curling down with several pointed tips, ending near the jaw. Make the puffy pink ponytails VERY CLEAR at thumbnail size, with a wedge of transparent negative space under each between tuft and loose hair. Both tails must stick outside the bows and beyond the silhouette of the head, including the FAR SCREEN RIGHT pink tail. Keep both pink ponytails AND the two red bows visible in EVERY pose. Bows sit at the BASE of the ponytails, must not cover them. No plain bob, no long pigtails. Keep her small curled ahoge, pink bangs and tiny red flower and mint crossed pins ONLY on the screen RIGHT fringe. Never mirror.
PRIORITY skin: very fair luminous porcelain ivory skin like the original illustration, almost white, very pale soft pink shadows, very subtle blush, NO orange, brown or tanned tones anywhere on face, hands, midriff, or legs. Distinct fine dark plum outlines. Brilliant magenta eyes, bright white glints, strong dark upper lashes, clear dark rose lip line.
Keep the red choker, red chest ribbon with stars, detached pink sleeves, sailor crop top, mint skirt with two badges, yellow waist bow, white frill, long red waist ribbon trailing screen left. Red strap on SCREEN LEFT leg, white socks and mint sneakers with gold star. Beautiful high contrast clean anime cel shading. All faces clear at thumbnail size. Pure TRANSPARENT alpha. Fixed camera. Fit WHOLE figure centered in each cell, all tips of hair, fingers, toes and ribbon tails, no clipping or touching neighbors. No text, grid lines, effects, scenery, floor shadows, props or motion trails. BOTH fluffy pink pigtails visible outside their red bows even during movement.
Exactly 12 dynamic combat full bodies in FOUR columns and THREE rows on a wide landscape sheet. Each row animates one attack to the right. Serious, determined open eyes, slightly knitted eyebrows and firmly CLOSED lips in ALL frames. Exaggerate anticipation, extension and follow-through. Leave a transparent gap between each, and ensure they all face right.
Row 1 straight punch: 1. fighter leans low, both fists held by chin, bends knees. 2. weight shifts back, one arm winds back other fist raised. 3. steps out, thrusting screen-right pink sleeved fist halfway out. 4. fully extended straight punch to right, leaning forward with rear heel lifted, free fist protecting chest.
Row 2 kick: 1. weight rocking onto screen-left leg, hips back, fists high. 2. Raise screen-right knee tightly to waist, balancing. 3. snap that leg out into horizontal forward kick, keep fists up. 4. very high diagonal kick to upper right, leg straight, torso leaning slightly back.
Row 3 aerial dash: 1. DEEP crouch preparing jump, folded knees, fists held low. 2. spring off floor vertically, one fist rising, trailing foot on tiptoe. 3. in mid air drive knee up, one fist above head, hair and ribbons trailing. 4. powerful flying punch almost horizontal pointing RIGHT, elbow straight with closed fist, both feet well off ground swept back behind, skirt fluttering. Clear silhouettes.
```

### S　exec-2aab5d6e-d287-4ba0-b2a2-b94045e4b1be.png

```text
Use case: identity-preserve. Continue image 1 as the exact face, style, body and costume reference. Draw NEW isolated full-body animation poses of our original Japanese RPG character Tsukasa. Lock her proportions throughout, 3.4 heads tall, long legs with defined knees, arms, small hands, keep the head the same diameter in all poses. Both eyes visible, slight three quarter facing SCREEN RIGHT, nearly front so both side ponytails show. PRIORITY hair silhouette: Tsukasa has TWO DISTINCT SHORT PINK PONYTAILS tied up on both sides above the ears with scarlet ribbon bows (Japanese ツーサイドアップ / ハーフツイン, short half-up twintails). Leave some bob-length hair down at the nape. On EACH side, a thick separate tuft of LIGHT PINK HAIR visibly sprouts out from its red ribbon knot, flicking outward then curling down with several pointed tips, ending near the jaw. Make the puffy pink ponytails VERY CLEAR at thumbnail size, with a wedge of transparent negative space under each between tuft and loose hair. Both tails must stick outside the bows and beyond the silhouette of the head, including the FAR SCREEN RIGHT pink tail. Keep both pink ponytails AND the two red bows visible in EVERY pose. Bows sit at the BASE of the ponytails, must not cover them. No plain bob, no long pigtails. Keep her small curled ahoge, pink bangs and tiny red flower and mint crossed pins ONLY on the screen RIGHT fringe. Never mirror.
PRIORITY skin: very fair luminous porcelain ivory skin like the original illustration, almost white, very pale soft pink shadows, very subtle blush, NO orange, brown or tanned tones anywhere on face, hands, midriff, or legs. Distinct fine dark plum outlines. Brilliant magenta eyes, bright white glints, strong dark upper lashes, clear dark rose lip line.
Keep the red choker, red chest ribbon with stars, detached pink sleeves, sailor crop top, mint skirt with two badges, yellow waist bow, white frill, long red waist ribbon trailing screen left. Red strap on SCREEN LEFT leg, white socks and mint sneakers with gold star. Beautiful high contrast clean anime cel shading. All faces clear at thumbnail size. Pure TRANSPARENT alpha. Fixed camera. Fit WHOLE figure centered in each cell, all tips of hair, fingers, toes and ribbon tails, no clipping or touching neighbors. No text, grid lines, effects, scenery, floor shadows, props or motion trails. BOTH fluffy pink pigtails visible outside their red bows even during movement.
Exactly TWELVE full-body keyframes of idol magic on a wide landscape sheet in FOUR columns and THREE rows. Distinct dynamic acting, directions left to right, keep both feet planted apart except for jumps. No actual particles, hearts or glows on the sheet.
ROW 1: heart skill with lips CLOSED the whole time. 1. soft gentle closed-lip smile brings both open hands to chest. 2. gently joins fingers in front of heart, looks down, mouth closed. 3. hold hands as a small heart sign in front of chest with dreamy lowered eyelashes. 4. pushes that heart sign forward towards screen right, winks adorably at audience, closed little smile.
ROW 2: cheer. 1. eyes open, mouth closed, fists by cheeks, knees bent in anticipation. 2. calls an open-mouthed cheer with sparkling eyes, raising one fist. 3. joyful jump with right side pink sleeve and fist punching up to sky, one heel kicked back, both eyes open, open smile. 4. lands lower on bent knees arms out, big happy open eyes, smile.
ROW 3: ultimate idol song. 1. bowed a little head down hands together over heart, quiet closed eyes, closed lips. 2. lyrical arms extended out diagonally sideways to either side like open wings, facing up a little, sparkling eyes and open singing lips. 3. midair joyous spinning hop facing three quarters right, skirt and ribbons flare out, arms raised high in a V, both eyes open, singing joyfully. 4. grand finale landing one index finger pointing up right and other arm out, happy open eyes and big open singing smile. Perfect readable faces, celebratory gestures.
```

### D　exec-f5865b5c-6cc7-46c2-ae5e-acd2a554ef0f.png

```text
Use case: identity-preserve. Continue image 1 as the exact face, style, body and costume reference. Draw NEW isolated full-body animation poses of our original Japanese RPG character Tsukasa. Lock her proportions throughout, 3.4 heads tall, long legs with defined knees, arms, small hands, keep the head the same diameter in all poses. Both eyes visible, slight three quarter facing SCREEN RIGHT, nearly front so both side ponytails show. PRIORITY hair silhouette: Tsukasa has TWO DISTINCT SHORT PINK PONYTAILS tied up on both sides above the ears with scarlet ribbon bows (Japanese ツーサイドアップ / ハーフツイン, short half-up twintails). Leave some bob-length hair down at the nape. On EACH side, a thick separate tuft of LIGHT PINK HAIR visibly sprouts out from its red ribbon knot, flicking outward then curling down with several pointed tips, ending near the jaw. Make the puffy pink ponytails VERY CLEAR at thumbnail size, with a wedge of transparent negative space under each between tuft and loose hair. Both tails must stick outside the bows and beyond the silhouette of the head, including the FAR SCREEN RIGHT pink tail. Keep both pink ponytails AND the two red bows visible in EVERY pose. Bows sit at the BASE of the ponytails, must not cover them. No plain bob, no long pigtails. Keep her small curled ahoge, pink bangs and tiny red flower and mint crossed pins ONLY on the screen RIGHT fringe. Never mirror.
PRIORITY skin: very fair luminous porcelain ivory skin like the original illustration, almost white, very pale soft pink shadows, very subtle blush, NO orange, brown or tanned tones anywhere on face, hands, midriff, or legs. Distinct fine dark plum outlines. Brilliant magenta eyes, bright white glints, strong dark upper lashes, clear dark rose lip line.
Keep the red choker, red chest ribbon with stars, detached pink sleeves, sailor crop top, mint skirt with two badges, yellow waist bow, white frill, long red waist ribbon trailing screen left. Red strap on SCREEN LEFT leg, white socks and mint sneakers with gold star. Beautiful high contrast clean anime cel shading. All faces clear at thumbnail size. Pure TRANSPARENT alpha. Fixed camera. Fit WHOLE figure centered in each cell, all tips of hair, fingers, toes and ribbon tails, no clipping or touching neighbors. No text, grid lines, effects, scenery, floor shadows, props or motion trails. BOTH fluffy pink pigtails visible outside their red bows even during movement.
Exactly NINE full-body keys. THREE columns by THREE rows, evenly spaced. Square sheet. Hit reaction, then tired collapse animation. All poses are fully dressed and face SCREEN RIGHT, right cheek visible. Only controlled expressive acting. The girl always has a tiny CLOSED frowning mouth, no joy or smiles anywhere in this sheet. Keep face in natural alignment to the body, both eyes visible, neck relaxed.
Top row: 1. flinch at impact from right, pulls shoulders up recoils slightly toward left, arms raised loosely, winces. 2. clear stronger recoil, stagger leans back toward left, eyes pressed shut in pain, arms thrown slightly forward, knees bend, keep neck natural. 3. sags forward, eyes half open looking down, fists lowered, slumped shoulders, knees buckling.
Middle row: 1. goes down on ONE knee, hands reaching to floor, eyes lowered. 2. both knees on ground facing right, body sags and tilts forward, arms loose. 3. both palms on floor to right, supporting tired body on hands and knees, head droops, both eyelids droop shut.
Bottom row: 1. legs fold toward left, leaning down to right propped on one elbow, head close to ground. 2. lies along the ground feet to left, head at right still just raised, arms folded under chin. 3. completely lying flat asleep on her side horizontally, full legs and both sneakers visible to left, side of head resting softly on hands at right, cheek on her sleeve, face gently turned toward viewer with BOTH eyelids lowered, relaxed closed lips. Bottom row is a progression of lying down, head near the floor. Fit all horizontal bodies within cells, leave ample clear space between.
```

### L　exec-00412228-b830-448a-9d67-5829af80fc63.png

```text
Use case: identity-preserve. Continue image 1 as the exact face, style, body and costume reference. Draw NEW isolated full-body animation poses of our original Japanese RPG character Tsukasa. Lock her proportions throughout, 3.4 heads tall, long legs with defined knees, arms, small hands, keep the head the same diameter in all poses. Both eyes visible, slight three quarter facing SCREEN RIGHT, nearly front so both side ponytails show. PRIORITY hair silhouette: Tsukasa has TWO DISTINCT SHORT PINK PONYTAILS tied up on both sides above the ears with scarlet ribbon bows (Japanese ツーサイドアップ / ハーフツイン, short half-up twintails). Leave some bob-length hair down at the nape. On EACH side, a thick separate tuft of LIGHT PINK HAIR visibly sprouts out from its red ribbon knot, flicking outward then curling down with several pointed tips, ending near the jaw. Make the puffy pink ponytails VERY CLEAR at thumbnail size, with a wedge of transparent negative space under each between tuft and loose hair. Both tails must stick outside the bows and beyond the silhouette of the head, including the FAR SCREEN RIGHT pink tail. Keep both pink ponytails AND the two red bows visible in EVERY pose. Bows sit at the BASE of the ponytails, must not cover them. No plain bob, no long pigtails. Keep her small curled ahoge, pink bangs and tiny red flower and mint crossed pins ONLY on the screen RIGHT fringe. Never mirror.
PRIORITY skin: very fair luminous porcelain ivory skin like the original illustration, almost white, very pale soft pink shadows, very subtle blush, NO orange, brown or tanned tones anywhere on face, hands, midriff, or legs. Distinct fine dark plum outlines. Brilliant magenta eyes, bright white glints, strong dark upper lashes, clear dark rose lip line.
Keep the red choker, red chest ribbon with stars, detached pink sleeves, sailor crop top, mint skirt with two badges, yellow waist bow, white frill, long red waist ribbon trailing screen left. Red strap on SCREEN LEFT leg, white socks and mint sneakers with gold star. Beautiful high contrast clean anime cel shading. All faces clear at thumbnail size. Pure TRANSPARENT alpha. Fixed camera. Fit WHOLE figure centered in each cell, all tips of hair, fingers, toes and ribbon tails, no clipping or touching neighbors. No text, grid lines, effects, scenery, floor shadows, props or motion trails. BOTH fluffy pink pigtails visible outside their red bows even during movement.
Image 2 is our rough sheet for the hurt and down animation. We need to redo ONLY the final bottom row of image 2. In that reference the last figure has its pink hair tip cut off, please keep spacious margins on the output. Exactly THREE complete illustrations, one above another on a PORTRAIT sheet, ONE column, THREE rows of horizontal lying-down poses. All 3 full bodies must have plenty of transparent space all around, especially on RIGHT after hair tip. Each body spans only 78 percent of the canvas width. The three poses form a slow, gentle exhausted collapse. Keep relaxed closed mouth, facing viewer and turned 3/4 right slightly. Each pose feet toward LEFT and head toward RIGHT. Keep the same natural jointed legs, full size feet, and 3.4-heads-tall proportions, no super-deformed. Both feet in shot, skirt, chest bow, red ribbons, red leg strap on foreground thigh, flower hairclip only on screen right.
1. lying on her side with her legs folded towards the left, leaning down to right propped on one elbow, head close to ground, drowsy magenta eyes half open.
2. lies along the ground feet to left, head at right still just raised, arms folded under chin, eyelids drooping weakly.
3. completely lying flat asleep on her side horizontally, full legs and BOTH sneakers visible to left, side of head resting softly on hands at right, cheek on her sleeve, face gently turned toward viewer with BOTH eyelids gently closed, curved downward, relaxed closed lips. KEEP THE ENTIRE HAIR SILHOUETTE, both tufts visible outside ribbons, including the rightmost ponytail. No cropping, no effects.
```
