# 2026-12-15　歌言つかさの全身ポーズ再生成と戦闘アニメーション（試作４）

[指示書](2026-12-15-codex-tsukasa-fullbody-instruction.md) に沿い、表情と身体を一緒に描いた全身原画で全11区分・127コマを作り直した。[試作３](2026-12-15-codex-tsukasa-face-worklog.md) のコマ割り、動作時間と比較形式を維持した。試作専用で、本採用・ゲームへの追加は行っていない。

## 比較用のファイル

- [tsukasa-comparison-v4.gif](2026-12-15-tsukasa-fullbody/tsukasa-comparison-v4.gif)　608×408、336フレーム、等速で1周34.94秒、無限ループ。1,683,806バイト。
- [tsukasa-sprites-v4.png](2026-12-15-tsukasa-fullbody/tsukasa-sprites-v4.png)　4096×2816の透過PNG、16列×11行。1マス256×256、止めを含めて127コマ。372,328バイト。

2点合計2,056,134バイト。配布容量の増加は0バイト。GIFは左が現行のつかさ、右が試作４。森の背景、表示領域、接地位置、区分の開始・終了時刻を揃えた。番号と名称、下端の進行表示で区切りを示す。

**眠りの静止はGIFの2.85〜4.25秒。** PNGでは2行目3列目、左上を原点として (512, 256) から256×256を切り出す。1行目10列目のまばたきの閉眼と同じ絵。

## 全身生成とドット化

- OpenAI組み込み画像生成を使用。既存の立ち絵と戦闘原画を参照して最初に待機・防御の透過シートIを生成。Iを絵柄・頭身・衣装の基準としてP・S・Dを生成した。中断時点で4枚とも作業フォルダに保存済みだったため、再開後も同じ原画を使った。
- Iは開眼・半目・閉眼と身構えの6点。Pはパンチ・キック・跳び込み各4点。Sはハート・エール・アンコール各4点。Dはのけぞり、脱力、膝をつき頬を腕に預けるまでの9点。計39点がすべて表情を含んだ全身画。顔専用シートの生成、目や口の貼り込み、人物の部品のコード描画、左右反転は一切行っていない。画面右の前髪にある花と交差ピンを維持した。
- アルファ値を使ってつながった領域ごとに全身を切り分け、輪郭を整理し、面積とアルファ値で重みを付けて縮小。全区分の色を共通のパレットに統一した。まつ毛や唇の線の濃さと面積、瞳の白い反射、ピンの青緑を原画から拾い、明暗が平均化されて消えないようにした。顔付近の座標は縮小時の色の判定と位置合わせに使用。ポーズごとに全身の縮小率と画素を拾う位置を調整した。
- 現行と同じ128×128への縮小も比較した。表情を優先し、今回のPNGは1コマ256×256を選択。GIFでは左の128×128を整数2倍、右の256×256を等倍で表示した。待機冒頭の頭頂から靴底は左右とも148px、下端は各表示枠内のy=247。試作PNGを将来使う場合は切り出し幅と表示倍率の指定が必要。
- 待機は口を閉じた小さな微笑みから半目を経て、まつ毛の中央が下がり口が短く横に閉じた眠り顔へ移る。3枚の全身絵を位置合わせし、時間方向に色の変化を調べて動きの少ない部分の色を安定させた。呼吸は上体を2px（現行の原寸換算で1px）上下させ、リボンが少し遅れて戻る。頭・肩・胸の向きは変えていない。
- 攻撃と防御では目を開けて口を結び、ハートを送る動作ではウインク。開口した笑顔は戦技と奥義の発声時。被弾はのけぞりから膝を緩めて戻り、ダウンは手をついて横たわる。拳・靴・指先の位置に合わせ、光、軌跡、ハート、音符などの演出を調整した。

## コマ割り

PNGは各行を左から右に読む。余りのマスは透明。開始秒は区分冒頭の待機も含む。時間は動作1回分。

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

- 1行目は順に100、100、100、100、100、100、100、50、50、100、50、50、100、100ms。9〜11列目が瞬き。GIF冒頭は待機を2周期再生。
- 2行目は開眼、閉じかけ、閉眼、開きかけ、開眼の順に50、50、1400、50、50ms。前後に350msと250msの待機。
- 3〜10行目は各行内で等間隔。500msの待機、動作1回、待機1周期、動作1回、450msの待機。11行目は600ms待機後に60msずつ12コマ、最後の姿勢をさらに1.5秒保持する。
- 現行に専用の攻撃３がないため左の攻撃３には攻撃１を再掲。前回に合わせて左のエールはcast、アンコールはskillを使用。

## 保存後の確認

透過PNGを読み戻してCRC、寸法、透明部分、全127コマと書き出し前の画像の一致を確認した。見切れと未使用マスの着色は0件。待機と眠りの半目・閉眼は同一。眠りの5コマで変化する部分は横125〜158、縦131〜155の範囲に収まる。全動作の始点とダウン以外の終点は共通の待機と一致した。

GIF全336フレームを復号し、表示時間とループ設定、区分ごとのキャラと背景を照合した。不一致0件、最短表示50ms。スマートフォン実機とゲーム内での再生は未確認。

現行つかさの10点と試作１〜３の計10点は親コミットとバイト単位で一致。ゲームロジック、カード数値、バランス、CPU、サーバー確定順序を含め、ゲーム実装の変更なし。テスト・シミュレーションは指示どおり未実行。開発サーバー5114・5173の操作なし。

## 出所・ライセンス

- [既存つかさの制作履歴](../art/characters/tutorial_tsukasa.md) と [試作１の記録](2026-12-15-codex-striker-animation-worklog.md) を参照。原画Iの入力順は `art/source/standing_hd/tsukasa_gentle.png`、試作１の戦闘原画A（作業用 `tmp/tsukasa-blink2/A.png`）。P・S・Dは今回のIを参照した。
- 比較左は `src/Client/public/assets/actors/heroes/tutorial_tsukasa/` の現行素材（ユーザー提供原画、既存PixelLabモーション等）。森は `src/Client/public/assets/backgrounds/battle/battle_forest.png`。現行の動作時間は `src/Client/src/presentation/generated/actor-assets.json` に基づく前回の設定を継承した。
- 既存画像はプロジェクトの元の利用条件、新規生成原画は元デザインの権利とOpenAIの利用サービス契約に従う。外部素材集の追加なし。VRChat公開や画像単体の再配布に関する個別許諾は未確認。透過PNGとコマ時間はWebや特定のエンジンに依存しない。比較用文字はDotGothic16・Silkscreen（SIL Open Font License 1.1）、制作時の圧縮・展開はfflate（MIT）。実行時の依存追加なし。
- 元の透過シート4枚と加工処理はローカルの `tmp/tsukasa-fullbody-working.zip`（7,735,041バイト）に保管。閲覧や取り込みには不要で、bundleに含めていない。

| 原画 | 寸法 | 生成ファイル | SHA-256 |
|---|---|---|---|
| I | 1254×1254 | exec-54c72cc2-b69b-4297-9444-4218c77dd18c.png | a57e40ea490cfd2bff113ca42ff750f80949edef1195835b1abed5a0b026b74a |
| P | 1448×1086 | exec-99a6d892-733c-40a3-927c-b0834cbffff9.png | 7cd9456a105fb5dc3cc9487839003f0a8036851e43245e2253811ee65d796b4c |
| S | 1448×1086 | exec-87e2339b-7f8d-41c5-98c9-2370229cdf5e.png | 21cda6fd199826864a1b4725475162b1670d976af000c1a0769658c2ec36ebbb |
| D | 1254×1254 | exec-52aaced6-90b5-4c82-9190-73b2c1ae5c37.png | de16bacafe3fbe3e8cfe234d4fcc99b83d5f9ddace54715e5d3d9772285ccb8e |

## 引き渡し

本体の `.git` は読み取り専用。試作３の `a43d50b128ffe598a6ac99f4dd2f7803bdd41ebb` を親に、別管理のGitで今回の画像2点と本記録だけを `tmp/tsukasa-fullbody-20261215.bundle` にまとめた。取り込みはリーダー担当。pushなし。日本時間07時33分31秒に開始、接続中断後07時57分08秒に再開、08時05分38秒に出力の再読込と照合が完了。引き渡しを含めた所要時間は最終報告に記載。

## 生成プロンプト

P・S・Dはそれぞれ共通部分の後に個別の指示を続けた。

### I

```text
Use case: identity-preserve. High-end Japanese RPG battle animation production: draw new FULL-BODY keys of Tsukasa, the original idol fighter in our project. A clean animation model sheet on pure transparent alpha. Image 1 is the owner's original character and gentle closed-mouth expression. Image 2 is the old battle art reference for her outfit, hair and stance. Redraw in a more face-readable, cuter compact 2.55 heads tall chibi style with a larger head and eyes. Reproduce her exact asymmetry. Both eyes visible, fixed view facing three quarters to SCREEN RIGHT in every pose. Petal pink short bob with one little ahoge at the top, big red bows, tiny flower and mint crossed pins on the bangs ON SCREEN RIGHT only. Pink cropped sailor top, fluffy detached pink sleeves, red chest bow and collar, mint pleated skirt with white frill, two badges and yellow butterfly, long red waist ribbon trailing screen left, red strap on the screen-left leg, white socks and aqua sneakers with gold star. Consistent proportions, silhouette, direction and color, no mirroring.
Style: gorgeous clear anime cel shading like a collectible JRPG miniature, definitive deep plum ink outlines, very clean lines, precise small shapes. Extremely important that the face looks perfect at thumbnail size. Warm bright ivory face, clean cheeks, large expressive detailed garnet-magenta jewel eyes, bold dark upper eyelashes, pale pink lower irises, distinct white catchlights. Delicate but CLEAR dark rose mouth line. Flat colors with crisp shadows and limited highlights. No sketch, no color bleeding. No grid, borders, ground, shadows on floor, glow, text, props, graphics, visual effects or labels. Fixed camera. Each cell contains the WHOLE figure including hair curl and both shoes, isolated by transparent space. No overlaps, no clipping.
SQUARE CANVAS with exactly SIX full-body sprites, 3 columns and 2 rows. Fit entire body centrally inside each cell with narrow clear margins.
ROW 1: a single stationary IDLE BLINK animation in three keys. Repeat IDENTICALLY the exact full body pose three times, SAME feet planted apart, SAME hands in light fists held near chest, SAME head angle, SAME bangs, shoulders, and chest. Use top left of Image 2 as stance reference only. Change ONLY eyelids and mouth between these three frames. No head motion, tilt or turning. All lips CLOSED, never draw open mouth, teeth or a laugh.
1. Eyes fully open, relaxed, very small gentle CLOSED LIP smile like image 1.
2. Upper lids halfway lowered looking drowsy, tiny relaxed horizontal closed lips.
3. Peacefully ASLEEP, eyes completely shut. Lowered lashes rest LOW and dip DOWN in the middle like shallow saucers. NOT upside-down U or happy smiling eyes. Neutral short horizontal sealed mouth, no smile.
ROW 2: guard animation, same heroine in three poses. Eyes OPEN focused, lips firmly closed. (1) bend knees slightly lower in ready stance, fists raised. (2) draw elbows together while bringing forearms in front of chest. (3) firm protective guard BOTH forearms crossed in a clear X before chest under chin, feet planted apart, knees bent, serious eyes. Keep the whole face visible.
```

### P・S・D 共通

```text
Use case: identity-preserve. Continue the reference sheet to produce a NEW full-body animation sheet of Tsukasa, the original idol fighter in our game. Image 1 is the style, design and scale master. Lock her exact identity. Use the exact same artist's line art, compact 2.55-head-tall proportions, large rounded head, big glossy magenta eyes with bold black upper lashes and white glints, clear small dark rose mouth, bright cream face, soft precise anime cel shading and deep plum outlines. Never mirror the poses. Her pink bob has big red bows, single ahoge, red flower with mint crossed pins on SCREEN RIGHT bangs ONLY, red choker and chest bow, detached pink sleeves, pink cropped sailor blouse, mint skirt with two badges and yellow bow, long red waist ribbon streaming to screen LEFT, red strap on SCREEN LEFT leg, white socks and mint sneakers with a star. Same colors, shape and costume in every pose. She faces toward SCREEN RIGHT with both eyes visible. Keep the expressions very clear even at thumbnail size. Fixed camera on white-free TRANSPARENT alpha canvas. Every cell is an isolated, completely visible FULL body with small transparent margins including head curl, fingers and shoes, never touching a neighbor or edges. No grid lines, text, floor shadows, effects, glow, props, trails, labels or background.
```

### P

```text
Exactly 12 dynamic combat full bodies in FOUR columns and THREE rows on a wide landscape sheet. Each row animates one attack to the right. Serious, determined open eyes, slightly knitted eyebrows and firmly CLOSED lips in ALL frames. Exaggerate anticipation, extension and follow-through. Leave a transparent gap between each, and ensure they all face right.
Row 1 straight punch: 1. fighter leans low, both fists held by chin, bends knees. 2. weight shifts back, one arm winds back other fist raised. 3. steps out, thrusting screen-right pink sleeved fist halfway out. 4. fully extended straight punch to right, leaning forward with rear heel lifted, free fist protecting chest.
Row 2 kick: 1. weight rocking onto screen-left leg, hips back, fists high. 2. Raise screen-right knee tightly to waist, balancing. 3. snap that leg out into horizontal forward kick, keep fists up. 4. very high diagonal kick to upper right, leg straight, torso leaning slightly back.
Row 3 aerial dash: 1. DEEP crouch preparing jump, folded knees, fists held low. 2. spring off floor vertically, one fist rising, trailing foot on tiptoe. 3. in mid air drive knee up, one fist above head, hair and ribbons trailing. 4. powerful flying punch almost horizontal pointing RIGHT, elbow straight with closed fist, both feet well off ground swept back behind, skirt fluttering. Clear silhouettes.
```

### S

```text
Exactly TWELVE full-body keyframes of idol magic on a wide landscape sheet in FOUR columns and THREE rows. Distinct dynamic acting, directions left to right, keep both feet planted apart except for jumps. No actual particles, hearts or glows on the sheet.
ROW 1: heart skill with lips CLOSED the whole time. 1. soft gentle closed-lip smile brings both open hands to chest. 2. gently joins fingers in front of heart, looks down, mouth closed. 3. hold hands as a small heart sign in front of chest with dreamy lowered eyelashes. 4. pushes that heart sign forward towards screen right, winks adorably at audience, closed little smile.
ROW 2: cheer. 1. eyes open, mouth closed, fists by cheeks, knees bent in anticipation. 2. calls an open-mouthed cheer with sparkling eyes, raising one fist. 3. joyful jump with right side pink sleeve and fist punching up to sky, one heel kicked back, both eyes open, open smile. 4. lands lower on bent knees arms out, big happy open eyes, smile.
ROW 3: ultimate idol song. 1. bowed a little head down hands together over heart, quiet closed eyes, closed lips. 2. lyrical arms extended out diagonally sideways to either side like open wings, facing up a little, sparkling eyes and open singing lips. 3. midair joyous spinning hop facing three quarters right, skirt and ribbons flare out, arms raised high in a V, both eyes open, singing joyfully. 4. grand finale landing one index finger pointing up right and other arm out, happy open eyes and big open singing smile. Perfect readable faces, celebratory gestures.
```

### D

```text
Exactly NINE full-body keys. THREE columns by THREE rows, evenly spaced. Square sheet. Hit reaction, then tired collapse animation. All poses are fully dressed and face SCREEN RIGHT, right cheek visible. Only controlled expressive acting. The girl always has a tiny CLOSED frowning mouth, no joy or smiles anywhere in this sheet. Keep face in natural alignment to the body, both eyes visible, neck relaxed.
Top row: 1. flinch at impact from right, pulls shoulders up recoils slightly toward left, arms raised loosely, winces. 2. clear stronger recoil, stagger leans back toward left, eyes pressed shut in pain, arms thrown slightly forward, knees bend, keep neck natural. 3. sags forward, eyes half open looking down, fists lowered, slumped shoulders, knees buckling.
Middle row: 1. goes down on ONE knee, hands reaching to floor, eyes lowered. 2. both knees on ground facing right, body sags and tilts forward, arms loose. 3. both palms on floor to right, supporting tired body on hands and knees, head droops, both eyelids droop shut.
Bottom row: 1. legs fold toward left, leaning down to right propped on one elbow, head close to ground. 2. lies along the ground feet to left, head at right still just raised, arms folded under chin. 3. completely lying flat asleep on her side horizontally, full legs and both sneakers visible to left, side of head resting softly on hands at right, cheek on her sleeve, face gently turned toward viewer with BOTH eyelids lowered, relaxed closed lips. Bottom row is a progression of lying down, head near the floor. Fit all horizontal bodies within cells, leave ample clear space between.
```
