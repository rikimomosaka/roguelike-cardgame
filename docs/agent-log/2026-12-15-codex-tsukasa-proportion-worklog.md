# 2026-12-15　歌言つかさの頭身調整と全身再生成（試作５）

[指示書](2026-12-15-codex-tsukasa-proportion-instruction.md) に沿って、[試作４](2026-12-15-codex-tsukasa-fullbody-worklog.md) の表情管理、ポーズの流れ、全11区分の構成と再生時間を引き継ぎ、39の全身ポーズを新しく生成して127コマを組み直した。比較専用。ゲームには組み込んでいない。

## 比較ファイル

- [tsukasa-comparison-v5.gif](2026-12-15-tsukasa-proportion/tsukasa-comparison-v5.gif)　608×408、336フレーム、等速、1周34.94秒の無限ループ。1,526,278バイト。
- [tsukasa-sprites-v5.png](2026-12-15-tsukasa-proportion/tsukasa-sprites-v5.png)　4096×2816、透過インデックスカラー、1コマ256×256。16列×11行に止めを含む127コマを収録。335,964バイト。

合計1,862,242バイト。配布容量の増加は0バイト。GIF左はゲームの現行つかさ、右は試作５。両側に同じ森の背景を使い、表示領域、足元、動作開始・終了時刻を揃えた。区分名、番号、進行表示を付けた。

**眠り顔の静止はGIFの2.85〜4.25秒。** PNGでは2行目3列目、左上原点 (512, 256) から256×256。待機の1行目10列目と同一。

## 頭身をどう合わせたか

[セラv3](2026-12-15-sera-animation3/sera-sprites-v3.png)、[シオン](2026-12-15-striker-animation/shion-sprites-v1.png)、[カイン](2026-12-15-striker-animation/cain-sprites-v1.png)、現行つかさ、[試作４](2026-12-15-tsukasa-fullbody/tsukasa-sprites-v4.png)、試作５の待機先頭を同じ縮尺で横に並べた。128×128の素材は整数2倍、256×256の素材は等倍。全員の足元の最下端が表示枠内の y=247 に来る。現行つかさ、試作４、試作５は跳ね毛を含む全高が148pxで一致する。

頭身の比較では髪の跳ね、後ろ髪、リボン、武器などの突出部分を外し、頭頂からあごまでを頭の高さ、頭頂から靴底までを身長として目盛り付きで読んだ。数値はポーズと髪型を含む見た目の概算。セラは頭の高さ約42px、シオンは約50px、カインはフード込みで約43px。セラのポニーテールとカインの装備を含む外接矩形は、人体比率の基準には使っていない。

| 待機の比較項目 | 試作４ | 試作５ |
|---|---:|---:|
| 表示全高（跳ね毛込み） | 148px | 148px |
| 頭の高さ（跳ね毛を除く） | 約49px | 約41px |
| あごから靴底まで | 約90px | 約99px |
| スカート中央の裾から靴底まで | 約37px | 約44px |
| 頭身（跳ね毛を除く） | 約2.9 | 約3.4 |

試作４は頭が大きく、胴と脚が短く見えた。立ち絵とセラの全身原画を参照した最初の案は顔が小さくなりすぎ、半目と閉眼の差も弱かった。そこで最初の案と試作４の間の比率を指定し、待機・防御を全身で再生成した。採用案は頭の高さがセラに近く、首、腰、膝、足首の位置を読み取れる。残り3枚はこの待機・防御の原画を共通の参照にした。

## 制作と動作の調整

- OpenAI組み込み画像生成で透過シートを5枚生成。比率検討用1枚を経て、待機・防御6点、攻撃12点、ハート・エール・アンコール12点、被弾・ダウン9点の計4枚を採用。すべて表情込みの全身ポーズ。別生成の目・口の貼り込み、人物部品のコード描画、左右反転は行っていない。前髪の画面右の花と交差ピン、脚のストラップ、腰リボンの向きを維持した。
- アルファ値から連続した領域を探し、1人ずつ切り分けた。全身を面積とアルファ値で重み付けして縮小し、輪郭を整理。頭の大きさ、目の位置、足の接地を基準にポーズごとの縮小率と配置を調整した。共通パレットに減色する際、まつ毛や口の線の濃さと被覆率、瞳の白い反射と髪飾りの青緑を原画から拾った。
- 待機は開眼、半目、閉眼の全身画を位置合わせし、変化の少ない場所の色を時間方向に安定させた。呼吸は上体の2pxの上下と布の追従。頭・肩・胸は回転しない。通常顔は口を閉じた微笑み。眠り顔は中央を少し下げたまぶたと短い水平の口。口を開けた笑顔はエールとアンコールの発声に限定した。
- パンチと跳び込みは伸ばした拳に光を合わせ、キックは膝上げから蹴り戻しまで軸足の靴底の左右端の移動を各1px以内に抑えた。ハートを指先から出し、ウインクを隠さない位置へ動かした。被弾時はのけぞり、ダウンは膝をつき、両手で支え、最後に腕に頬を預ける。光、軌跡、音符などは前回の演出処理を新しい姿勢に合わせた。

## コマ割り

PNGは左から右へ読む。行末の余りは透明。開始秒は区分の表示開始で、時間は動作1回分。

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

- 1行目は順に100、100、100、100、100、100、100、50、50、100、50、50、100、100ms。9〜11列目で瞬き。GIF冒頭は2周期。
- 2行目は開眼、閉じかけ、閉眼、開きかけ、開眼の順に50、50、1400、50、50ms。前後に350ms、250msの待機。
- 3〜10行目は行内等間隔。各区分は500ms待機、動作、待機1周期、動作、450ms待機の順。11行目は600ms待機後、60msずつ12コマを再生して末尾をさらに1.5秒保持。
- 専用の攻撃３がない現行側は攻撃１を再掲。左の戦技はcast、奥義はskillを使用した。

## 確認した範囲

保存ファイルを読み戻し、PNGのCRC、透過、寸法、全127コマと書き出し前画像の一致を確認。試作４と比べ全127コマで差がある。未使用マスの着色、コマ端の見切れ、動作開始と共通待機の差、ダウン以外の終点と共通待機の差はいずれも0。眠りと待機の閉じかけ・閉眼・開きかけは互いに一致し、眠りの5コマの変化は横123〜156、縦125〜149の範囲内だった。

GIF全336フレームを復号。最短表示50ms、等速の時間配分と無限ループ設定を確認。現行キャラ、試作PNG、左右共通の背景を照合し、不一致0件。スマートフォン実機およびゲーム内での再生は未確認。

現行つかさ10点と過去の各試作14点は親コミットとバイト単位で一致した。既存素材、ゲームロジック、カード数値、バランス、CPU、サーバー確定順序の変更なし。テストとシミュレーションは指示どおり未実行。開発サーバー5114・5173の操作なし。

## 素材の出所と利用条件

- [既存つかさの制作履歴](../art/characters/tutorial_tsukasa.md)、[セラ試作３](2026-12-15-codex-sera-animation3-worklog.md)、[ストライカー試作１](2026-12-15-codex-striker-animation-worklog.md)、[つかさ試作４](2026-12-15-codex-tsukasa-fullbody-worklog.md) を参照。比率検討用の入力順は `art/source/standing_hd/tsukasa_gentle.png`、`tmp/sera3-working.zip` 内のA.png。採用した待機原画の入力順は今回の検討用画像、`tmp/tsukasa-fullbody4/I.png`。P・S・Dの入力は採用した待機原画。
- 左側は `src/Client/public/assets/actors/heroes/tutorial_tsukasa/` の現行画像（ユーザー提供原画、既存PixelLabモーション等）、森は `src/Client/public/assets/backgrounds/battle/battle_forest.png`。動作時間は `src/Client/src/presentation/generated/actor-assets.json` を基にした前回設定を継承した。
- 元画像はプロジェクトの既存の利用条件、新規生成物は元デザインの権利とOpenAIの利用サービス契約に従う。新しい外部素材集の使用なし。VRChat公開や画像単体の再配布に関する個別の許諾は未確認。PNGと上表は特定のエンジンやWebに依存しない。比較用文字はDotGothic16・Silkscreen（SIL Open Font License 1.1）、制作時の圧縮・展開にはfflate（MIT）を使用した。実行時依存の追加なし。
- 生成画像5枚と加工処理はローカルの `tmp/tsukasa-proportion-working.zip`（8,866,502バイト）に保存。閲覧・取り込み用のbundleには含めない。表のファイル名はZIP内の名称。

| 原画 | 寸法 | 生成ファイル | SHA-256 |
|---|---|---|---|
| study.png | 1254×1254 | exec-45070a70-5a41-46cd-93b3-d558f52edee0.png | 1ef37a667ab5569e91f7bd08c8bdb2ee3c36d137facca985dddf34a04e9a9f55 |
| I.png | 1254×1254 | exec-2e038bdb-dc4d-4294-97b9-084456c1b103.png | c35b4c90c1c3906ff974834f52b871e62b493625f923d5440e9d0b7ad32e9e49 |
| P.png | 1448×1086 | exec-383f6575-1f14-47b9-bdf2-a90e3f021959.png | 1a36215cee96b6b032f676434e50f3f36be5fd5262f90789a32845edc8ac9a6a |
| S.png | 1448×1086 | exec-0c49bcce-8cb6-4a9c-99e3-2f2bfde3e894.png | 9da3d9690a46bf4306302da5f4f1b6dafc391909ace9e7737b739b8239060aab |
| D.png | 1254×1254 | exec-ce5fbc45-4d2f-4fcf-b21e-f30b65c9b371.png | f53888f4dcc4a743db8af9fef4cd64452246f2916de2acc9e36ad3436d0a3533 |

## 引き渡し

本体の `.git` は読み取り専用。前回の `f13b2d416e76bca490c504abca7db5a857c9b468` を親に、別管理のGitで比較画像2点とこの記録だけを `tmp/tsukasa-proportion-20261215.bundle` にまとめた。取り込みはリーダー担当。pushなし。開始は日本時間08時23分09秒。画像の再読込と照合まで8分37秒、引き渡しを含む所要時間は最終報告に記載。

## 生成プロンプト

P・S・Dは共通部分の直後に各シートの指示を続けた。

### 比率検討用 study.png

```text
Use case: identity-preserve. Create a transparent Japanese RPG full-body battle animation model sheet for our original idol fighter Tsukasa. Image 1 is the character and costume reference. Match her design exactly. Image 2 is her teammate from the SAME game. Use the first pose in Image 2 as a reference for body proportions and scale ONLY. Draw ONLY the pink-haired girl from Image 1. No weapons, cape, other people or accessories from Image 2.
Top priority: elegant athletic action game proportions, approximately 3.65 heads tall with a proportionally SMALL head, clear neck, slim longer torso and long graceful legs just like the tall, slender first figure in Image 2. Keep the proportions of image 1. From hair crown to chin is about 27 percent of total height. From skirt hem to toes is 36 percent. Distinct knees, calves and ankles. No oversized head, no stubby super-deformed characters.
Preserve her exact asymmetry, facing three quarters to SCREEN RIGHT, both eyes visible. Pink chin length bob, one small ahoge curl, two vivid red hair bows, tiny flower with crossed mint and gold pins in the bangs on SCREEN RIGHT ONLY. Red choker, cropped pink sailor top with large red chest bow, stars, puffy pink detached sleeves, mint pleated skirt with white frill, yellow butterfly and two badges, big red waist ribbon flowing to screen LEFT. Red strap on the screen-left thigh, white socks and mint sneakers with gold star. Beautiful precise Japanese anime cel shading. High contrast clean fine dark plum contours. No scenery, shadows on ground, props, effects, text, labels, gridlines or borders. Warm clear faces, expressive large sparkling magenta irises with white glints, distinct bold upper lashes and clear dark rose closed mouth line, readable at thumbnail size. Closed lips in EVERY pose.
SQUARE canvas with exactly SIX isolated FULL-BODY keys in THREE columns and TWO rows on clear transparent alpha. Fixed camera, same size, each character centered in its own cell, including hair curl, ribbons and both feet, clear margins, no overlap.
TOP ROW: A single stationary blink in three frames. Same light boxer stance in all THREE, gentle fists up near chest, weight balanced, legs apart, knees just barely flexed. Repeat the pose EXACTLY, locked to the same pixels including bangs, feet, hair, fists, shoulders and chest, vary only eyelids and mouth. No nods, tilt or turn.
1. Eyes fully open. A tiny gentle smile with lips SEALED TOGETHER like image 1.
2. Upper lids lowered halfway drowsily, half irises visible, closed lips flatten.
3. Peacefully sleeping, lashes fully lowered, eyelids rest LOW below eye center, dipping down gently in the middle like shallow saucers. Tiny flat closed neutral mouth. No smiling, no upside down U happy eyes.
BOTTOM ROW: guard sequence. Same tall silhouette. Eyes open, determined, lips pressed shut. 1. Knees bend a little, raise fists. 2. Pull forearms together beneath chin. 3. Cross both forearms in a strong X to guard chest, bend knees, plant feet. Entire face always visible.
```

### 待機・防御 I.png

```text
Use case: identity-preserve. Redraw the reference as a finished full-body battle animation sheet of our project character Tsukasa. The KEY change is the PROPORTIONS. Image 1 has too small a head and long a body. Image 2 has too large a head and short a body. Use exactly the midpoint between those two proportions. Target a compact Japanese RPG action sprite with the main head from crown to chin occupying about 28 percent of the standing height. Head should be a little wider than shoulders. Compared to image 1, increase size of the entire head by 23%, especially her eyes and face, retain defined neck, torso, legs and pose. Legs from skirt hem down must remain at least one third of the full height, with well defined knees, calves, ankles. Legs slightly bent at rest in a combat stance. Follow the pose and body of IMAGE 1 and the beautiful clear high contrast anime line art and expressive jewel eyes of IMAGE 2. Make the full girl equally large in each cell. Do not give her the tiny short body of image 2.
Retain pink bob, both big red bows, one little hair curl, tiny flower with mint crossed pins on SCREEN RIGHT bangs only. Red choker. Pink sailor crop top, red chest ribbon and stars, puffy detached pink sleeves. Aqua skirt, white frills, two badges, yellow waist bow. Big red ribbon trailing to screen LEFT, red strap on leg at screen LEFT, white socks and aqua sneakers. Clean dark ink outlines, beautiful anime cel shading. Deep magenta irises, crisp bold dark lashes, white catchlights. Make her lips a slightly thicker dark rose line so still visible when small. Mouth remains closed in every frame.
Exactly SIX separate full-body figures facing 3/4 towards SCREEN RIGHT in THREE columns TWO rows on TRANSPARENT alpha square canvas. No outlines around cells, no effects, no text, no shadows on ground, no cropping or overlap, leave narrow clear space around every full body. Camera and head angle locked.
TOP ROW is a blink. First three figures must have the EXACT SAME pose including shoulders, feet and head, raised fists held in a light fighting stance. Only the eyelids and closed lips change. 1. Eyes wide open with tiny gentle sealed lip smile. 2. Sleepy half closed eyelids, half the irises still visible. 3. Eyes peacefully shut in sleep: dark lowered lashes dip DOWN at centers like shallow saucers. Tiny horizontal closed mouth. Not smiling, no happy arch eyes.
BOTTOM ROW three full-body bracing poses with serious open eyes and firmly closed lips. 1. Knees bent, fists raised. 2. Bring fists together below chin. 3. Cross forearms in a strong X before chest. Feet planted, body lowering slightly. Entire face visible in each.
```

### P・S・D 共通

```text
Use case: identity-preserve. Continue the animation sheet for Tsukasa, the original pink-haired idol fighter in our Japanese RPG. Use image 1 as the exact design, face, body proportions and illustration master. Draw NEW isolated full-body animation poses of this exact heroine. Lock the athletic 3.5 heads tall proportions even during movement. Maintain her slim body, long arms, well defined knees, long graceful legs with calves and ankles, small hands and compact head. Keep the head diameter constant, exactly like the reference. Do NOT enlarge the head or shorten legs. Keep her facing 3/4 toward SCREEN RIGHT with both eyes visible, never mirror. Her pink bob has two big red bows, one small ahoge, red flower with mint crossed pins on SCREEN RIGHT bangs ONLY, red choker and chest bow, detached pink sleeves, pink cropped sailor blouse, mint skirt with two badges, yellow waist bow, white frill, long red waist ribbon streaming screen LEFT. Red strap on SCREEN LEFT leg, white socks and aqua sneakers with gold star. Same artist's beautiful high contrast anime cel shading, vivid colors, crisp dark plum outlines, sparkling magenta eyes with bold dark upper lashes and white glints, very clear dark rose lips. Expressions must read clearly at thumbnail size. Camera locked. Pure TRANSPARENT alpha. Every cell includes the WHOLE character from top of hair curl to BOTH feet, no touching, keep generous clear separation. No shadows on ground, grid lines, text, borders, background, scenery, props, trails or light effects.
```

### 攻撃 P.png

```text
Exactly 12 dynamic combat full bodies in FOUR columns and THREE rows on a wide landscape sheet. Each row animates one attack to the right. Serious, determined open eyes, slightly knitted eyebrows and firmly CLOSED lips in ALL frames. Exaggerate anticipation, extension and follow-through. Leave a transparent gap between each, and ensure they all face right.
Row 1 straight punch: 1. fighter leans low, both fists held by chin, bends knees. 2. weight shifts back, one arm winds back other fist raised. 3. steps out, thrusting screen-right pink sleeved fist halfway out. 4. fully extended straight punch to right, leaning forward with rear heel lifted, free fist protecting chest.
Row 2 kick: 1. weight rocking onto screen-left leg, hips back, fists high. 2. Raise screen-right knee tightly to waist, balancing. 3. snap that leg out into horizontal forward kick, keep fists up. 4. very high diagonal kick to upper right, leg straight, torso leaning slightly back.
Row 3 aerial dash: 1. DEEP crouch preparing jump, folded knees, fists held low. 2. spring off floor vertically, one fist rising, trailing foot on tiptoe. 3. in mid air drive knee up, one fist above head, hair and ribbons trailing. 4. powerful flying punch almost horizontal pointing RIGHT, elbow straight with closed fist, both feet well off ground swept back behind, skirt fluttering. Clear silhouettes.
```

### スキル・戦技・奥義 S.png

```text
Exactly TWELVE full-body keyframes of idol magic on a wide landscape sheet in FOUR columns and THREE rows. Distinct dynamic acting, directions left to right, keep both feet planted apart except for jumps. No actual particles, hearts or glows on the sheet.
ROW 1: heart skill with lips CLOSED the whole time. 1. soft gentle closed-lip smile brings both open hands to chest. 2. gently joins fingers in front of heart, looks down, mouth closed. 3. hold hands as a small heart sign in front of chest with dreamy lowered eyelashes. 4. pushes that heart sign forward towards screen right, winks adorably at audience, closed little smile.
ROW 2: cheer. 1. eyes open, mouth closed, fists by cheeks, knees bent in anticipation. 2. calls an open-mouthed cheer with sparkling eyes, raising one fist. 3. joyful jump with right side pink sleeve and fist punching up to sky, one heel kicked back, both eyes open, open smile. 4. lands lower on bent knees arms out, big happy open eyes, smile.
ROW 3: ultimate idol song. 1. bowed a little head down hands together over heart, quiet closed eyes, closed lips. 2. lyrical arms extended out diagonally sideways to either side like open wings, facing up a little, sparkling eyes and open singing lips. 3. midair joyous spinning hop facing three quarters right, skirt and ribbons flare out, arms raised high in a V, both eyes open, singing joyfully. 4. grand finale landing one index finger pointing up right and other arm out, happy open eyes and big open singing smile. Perfect readable faces, celebratory gestures.
```

### 被弾・ダウン D.png

```text
Exactly NINE full-body keys. THREE columns by THREE rows, evenly spaced. Square sheet. Hit reaction, then tired collapse animation. All poses are fully dressed and face SCREEN RIGHT, right cheek visible. Only controlled expressive acting. The girl always has a tiny CLOSED frowning mouth, no joy or smiles anywhere in this sheet. Keep face in natural alignment to the body, both eyes visible, neck relaxed.
Top row: 1. flinch at impact from right, pulls shoulders up recoils slightly toward left, arms raised loosely, winces. 2. clear stronger recoil, stagger leans back toward left, eyes pressed shut in pain, arms thrown slightly forward, knees bend, keep neck natural. 3. sags forward, eyes half open looking down, fists lowered, slumped shoulders, knees buckling.
Middle row: 1. goes down on ONE knee, hands reaching to floor, eyes lowered. 2. both knees on ground facing right, body sags and tilts forward, arms loose. 3. both palms on floor to right, supporting tired body on hands and knees, head droops, both eyelids droop shut.
Bottom row: 1. legs fold toward left, leaning down to right propped on one elbow, head close to ground. 2. lies along the ground feet to left, head at right still just raised, arms folded under chin. 3. completely lying flat asleep on her side horizontally, full legs and both sneakers visible to left, side of head resting softly on hands at right, cheek on her sleeve, face gently turned toward viewer with BOTH eyelids lowered, relaxed closed lips. Bottom row is a progression of lying down, head near the floor. Fit all horizontal bodies within cells, leave ample clear space between.
```
