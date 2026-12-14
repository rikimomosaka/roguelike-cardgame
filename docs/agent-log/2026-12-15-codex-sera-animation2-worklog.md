# 2026-12-15　残光剣士セラの戦闘アニメーション試作２

[指示書](2026-12-15-codex-sera-animation2-instruction.md) に基づき、前回の試作 `6b4f6a52` を残したまま別フォルダに保存。計測開始は指示書を読んだ直後の02時11分04秒（日本時間）。画像の書き出し・再読込確認まで10分30秒。引き渡しを含む所要時間は最終報告を参照。

## 成果物

- [sera-comparison-v2.gif](2026-12-15-sera-animation2/sera-comparison-v2.gif)　608×408、341フレーム、等速35.10秒で繰り返し、1,953,592バイト。
- [sera-sprites-v2.png](2026-12-15-sera-animation2/sera-sprites-v2.png)　2048×1408、透過インデックスカラー、176,362バイト。

画像2点は合計2,129,954バイト。配布データへの追加は0バイト。既存のキャラ素材、前回試作、ゲームのロジック、数値、CPU、サーバーの確定順序には手を加えていない。

## 制作方法

1. 既存の `art/source/standing_hd/default.png` をデザイン参照として、OpenAI組み込み画像生成で透過のポーズシートを3枚生成。各1254×1254、4列×4段で計48ポーズ。Aは攻撃と瞬歩、Bは待機・防御・集中・被弾・ダウン、Cは攻撃の中間姿勢・空中姿勢・着地。BとCにはAも参照として渡した。キャラクター本体はすべて今回の生成画に由来し、前回の手打ちのキャラクター部品は使用していない。左右反転なし。
2. アルファ値128以上の連結領域から1体ずつ抽出し、境界の半透明画素も含めて面積加重で縮小。目の位置は原画ごとに指定し、まつ毛の暗部と赤い虹彩の色を残す。共通の色候補に減色し、孤立点と輪郭の途切れを整理。髪の明部と濃紺の服を区別し、赤いリボンやマントを維持した。
3. 1マス128×128、足元123行、待機時の横中心64。身長と体積を見ながら原画別に縮尺を補正し、踏み込み・跳躍・着地に応じて各コマの位置を設定。待機中は腰と足を基準に下半身を固定。閉眼はB3の生成画を使用。コードで加えた視覚演出は斬撃の光、残像、砂、火花、被弾色など。キャラクターの動きには姿勢の異なる生成画を順に使用した。
4. 比較用の枠、背景のレイアウト、GIFの符号化処理には前回の制作ツールを再利用。左は現行・右は試作２で、同じ背景と足元、同じ整数2倍表示（256×256）。現行の通常速度に合わせて開始・終了を同期し、コマが切り替わる時刻を左右それぞれ保持した。GIF内のキャラ色をパレットに優先収録して背景を減色。ゲームのカットインや画面移動は比較対象外。

## コマと時間

PNGは16列×11行、各行で左から右へ再生。空きマスは透明。全127コマに待機姿勢の再利用と止めを含む。GIFの区分開始時刻は前後の待機を含み、動作時間は1回分。アイドルは2周期、攻撃から被弾までは各2回、間に1周期のアイドルを挟んだ。ダウンは最後の姿勢でさらに1.5秒静止し、GIFのループ時だけ待機に戻る。

| PNG行 | 開始秒 | 動作 | 左の現行素材 | 右のコマ数 | 1コマのms | 動作のms |
|---|---:|---|---|---:|---|---:|
| 1 | 0.00 | アイドル | idle | 12 | 100 | 1200 |
| 2 | 2.40 | 静の位相・眠り | still | 3 | 100・1400・100 | 1600 |
| 3 | 4.60 | 攻撃１　横一閃 | attack | 12 | 50 | 600 |
| 4 | 7.95 | 攻撃２　振り下ろし | attack_alt | 12 | 50 | 600 |
| 5 | 11.30 | 攻撃３　斬り上げ | attack | 12 | 50 | 600 |
| 6 | 14.65 | 防御　受け流し | guard | 12 | 60 | 720 |
| 7 | 18.24 | スキル　集中 | cast | 12 | 60 | 720 |
| 8 | 21.83 | 戦技　瞬歩 | skill | 16 | 50 | 800 |
| 9 | 25.58 | 奥義　残光乱舞 | skill | 16 | 50 | 800 |
| 10 | 29.33 | 被弾 | hurt | 8 | 50 | 400 |
| 11 | 32.28 | ダウン | down | 12 | 60 | 720 |

- **閉眼静止**は上から2行目、左から2コマ目。左上原点で (128, 128) から128×128をそのまま保持できる。比較用には1.4秒静止させた。
- 攻撃3の対応素材が現行にないため、左は攻撃1を再掲。戦技と奥義は現行共通の `skill` を左に使用。右の「瞬歩」は踏み切りから滑り込むまでの姿勢を分け、「残光乱舞」は斬り上げ、空中からの振り下ろし、着地からの横一閃をつないだ。動作名の補足は比較用。被弾も収録した。
- アイドルから入る全行の先頭とダウン以外の全行の末尾で、共通の待機画に画素単位で一致することを確認した。

### 原画の使用順

各原画を左上から横に1〜16と数える。B1windはB1にA1のポニーテールの動きを合わせた中間コマ。以下は光や移動を重ねる前のポーズの順番。

```text
idle    B1 B1wind A1 B2 B2 A1 B1wind B1 B3 B1 B1 B1
still   B1 B3 B1
cut     B1 C16 A2 C2 C2 C3 A3 C8 A4 C1 B4 B1
cleave  B1 B4 A5 C5 A6 C6 C7 C4 A7 A7 C16 B1
lift    B1 C16 A9 A8 C9 A10 A11 C10 C10 B7 B4 B1
guard   B1 B4 B5 B6 B6 B7 B7 B6 B5 B8 B4 B1
cast    B1 B4 B5 B10 B9 B9 B9 B10 B10 B5 B4 B1
step    B1 C16 C15 A13 A13 C14 A14 A15 A16 A16 C15 C13 C15 C16 A1 B1
dance   B1 A9 A8 A10 C10 C11 C7 C4 C12 A13 C2 A12 A3 A3 B8 B1
hurt    B1 B11 B12 B12 B11 B13 C16 B1
down    B1 B11 B12 B11 B13 B14 B14 B15 B15 B16 B16 B16
```

## 確認・制限・引き渡し

- 保存後のGIF全341フレームを再度復号し、表示時間、無限ループ、左の現行素材と右のPNGの色・位置、共通背景を照合。キャラ画素の不一致0件。PNGのCRCと寸法、全コマの枠内への収まりも確認した。前回試作のGIFとPNG、現行戦闘用セラのPNGは前回コミットとバイト単位で一致。
- 生成画のため、髪の束、服の細部、剣の見かけの長さにはポーズごとの差がある。スマートフォン実機での再生やゲーム内での動作は未確認。テストとシミュレーションは指示どおり実行せず、開発サーバーの操作も行っていない。
- 本体の `.git` が読み取り専用のため、別管理のGitで画像2点と本記録のみを1コミットにまとめ、`tmp/sera-animation2-20261215.bundle` に保存。取り込みはリーダー担当。pushなし。本採用なし。

## 出所と利用条件

- セラは本プロジェクトのオリジナルキャラクター。[キャラクター設定と既存素材の生成記録](../art/characters/striker_sera.md) を参照。現行側は `src/Client/public/assets/actors/heroes/default/`（既存のChatGPT原画・PixelLabモーション等）、時間は `src/Client/src/presentation/generated/actor-assets.json`。森の背景は `src/Client/public/assets/backgrounds/battle/battle_forest.png`。いずれも既存のプロジェクト素材の利用条件に従う。
- 新規原画は本プロジェクトの立ち絵を基に作ったOpenAIの生成出力。元デザインの権利と利用中のサービスの契約条件に従う。新規の外部画像・素材集なし。VRChat公開や素材単体の再配布に関する個別の許諾確認までは行っていない。透過PNGは特定のエンジンや実行環境に依存しない。
- DotGothic16とSilkscreenは各 `@fontsource` パッケージのSIL Open Font License 1.1、開発時の圧縮・展開に使ったfflateはMIT。新規ランタイム依存なし。
- 作業用の原画3枚と加工処理はローカルの `tmp/sera2-working.zip`（6,229,593バイト、引き渡し対象外）に集約。成果物の読み込みにこのファイルは不要。

## 画像生成プロンプト

各回とも組み込み画像生成で透過指定。以下の共通文の直後に各回の文を連結した。

```text
Use case: identity-preserve. Production animation key art of the very same original JRPG character Sera from the attached character-design reference. Draw one SQUARE high resolution 4 by 4 animation pose atlas. Exactly 16 separate full-body drawings, four equal columns times four equal rows, transparent alpha. The grid is invisible. Each entire figure including hair tips and thin sword fits inside its own square, with clear transparent gutters. Center each drawing individually, strictly no overlapping between cells, consistent head size across the page. No labels, no lettering, no cell lines, no shadows, no motion marks, no ground, no special effects.
Match this reference exactly in design, anime facial proportions, clean dark outlines, cel-shaded Japanese anime coloring. 3.5-head-tall SD proportions like the original. She always looks and acts towards SCREEN RIGHT, in the same 3/4 side view. Keep her beautiful determined face, detailed sharp red-orange eyes, long side bangs, silver-white high ponytail streaming to the left with scarlet-colored tips and a large red ribbon on the visible side, small red shoulder cape, belted deep navy coat with red piping and split tails, pleated navy skirt, black gloves and dark knee boots. ONE slim straight silver sword with thin red inlay and tiny gold guard, gripped in her right hand (near the viewer). Her other hand is empty. No scabbard. Do not flip. Strong appealing silhouettes, deliberate varied hand-drawn action poses, solid anatomy, visible boots and entire face. No changes to character from cell to cell.
```

### A　`exec-d9cef1b5-0037-4b24-9aa1-ec2e925081db.png`

```text
Key animation for ACTIONS. Every cell a different pose, same character.
Row 1: (1) standing exactly as reference, blade slopes down to the right. (2) bends knees, winds up with hand at back hip. (3) committed wide lunging step right, sword sweeping straight forward horizontally to right. (4) low wide follow-through, sword extended forward and slightly down right, hair and cape trailing.
Row 2: (1) raising sword above shoulder, blade pointing up left behind her. (2) arms high over forehead, blade held overhead, preparing a downward cut. (3) driving forward, strong descending diagonal cut to the lower right, torso forward. (4) deep crouch facing right, blade tip near ground out to the right.
Row 3: (1) coiled low before rising. (2) forward rising slash diagonally up right from below. (3) springing upwards with sword reaching high up right in one hand, one knee raised. (4) airborne fast forward leaping slash, blade stretched out right.
Row 4: (1) very low sprinter's starting pose with blade stretched behind to left. (2) full speed low forward running stride, chest almost horizontal, ponytail flying, sword trailing behind. (3) different opposite stride in midair, extreme dash right with both legs separated and sword trailing. (4) braking in a low slide on front bent leg, sword extends behind, dust-free.
Keep even spacing and high contrast; style like the reference throughout, clean and sharp.
```

### B　`exec-18069d26-6b25-4735-bb25-2a5407fba2fb.png`

```text
Image 1 is the exact original design and resting stance, Image 2 is the companion action atlas, match its artwork very closely. Make a NEW sheet with ONLY these new poses for the same girl. These are the support and recovery animations. Keep the hair, clothing, sword length, pose scale and lighting consistent and precise. Important: retain clear margins on every cell, all toes and limbs must be inside the page.
Row 1, four matching idle frames: (1) alert idle stance as image 1, sword pointing down right, eyes open. (2) same standing pose breathing in, fuller chest, hair and coat blowing back slightly. (3) exact same idle pose but BOTH EYES GENTLY CLOSED (meditation), sword down right. (4) eyes open, knees slightly bent, lifting weapon to waist height pointing to screen right.
Row 2: (1) defensive step back, both hands gripping sword at mid chest and blade sloping up towards right. (2) full blocking stance knees bent, both hands together, sword nearly vertical just in front of face, blade tip up and to right. (3) lower crouching defensive parry, arms held out sword pointing up to screen right, ponytail billowing. (4) settling back into stance with sword horizontal and close to body.
Row 3: (1) concentrating, stands upright, gently closes eyes, holds sword straight UP in front in both hands. (2) same pose with eyes open, full raised blade vertical to right of face and windswept hair. (3) chest recoils slightly backwards, arms away from body, eyes shut, sword down. (4) staggers backwards with shoulders tilted back and eyes closed, ponytail swinging and knees buckling, sword down.
Row 4, collapse sequence: (1) bends at the waist wincing, eyes closed, hand to chest, sword droops. (2) down on one knee resting on sword with head bowed and eyes shut. (3) collapses on both knees, leaning far forward, arms touching floor. (4) lying completely horizontal on her side on the ground, head on ground on the right, eyes closed, boots on left, sword on ground alongside. Calm, no injuries or blood.
Do NOT draw strokes or effects. No cut-off characters, no missing swords.
```

### C　`exec-c3707981-1630-425f-b656-3a5ba261ca3e.png`

```text
Image 1: exact character design, image 2: reference atlas for style. Create a NEW 16 drawing animation breakdown sheet. It will fill the gaps between the keyframes from that atlas. Draw NEW dramatic in-between poses. Make every action legible, varied blade angle and stance. Keep camera at same height. Clear silhouette without motion lines, no text, no clipped hair, toes or sword.
Row 1: (1) bends knees halfway from resting stance, right hand pulled back to hip with sword almost horizontal at waist, tip to right. (2) Coiled for a spinning slash, torso twisted away from camera, head looking to right, sword drawn back behind her body toward screen left. (3) mid-swing facing right, feet wide, arm passing in front of torso, sword tip pointing toward screen right with dramatic foreshortening. (4) follow-through sword diagonal down right, hair flaring up with momentum, rear heel raised.
Row 2: four keyframes of a fast overhead slash. (1) lifting sword arm up behind her, forearm bent. (2) sword arm way above her forehead, sword pointing STRAIGHT UP, leaping forward into the cut. (3) aerial diving cut in progress, sword extending DIAGONALLY UP-RIGHT from raised hand, aggressive forward lean. (4) descending swift one-handed horizontal slash chest high, wide step, long blade reaching right.
Row 3: Air combo. (1) pushing off with one knee rising and the sword still swept downwards to the right. (2) soaring, legs tucked, ponytail blown down left, sword swung up. (3) in mid air, at apex of jump both feet bent off the ground, sword raised high, cape flaring horizontally. (4) landing in a very low crouch, both feet apart, with sword low and pointing right, ponytail sweeping sharply up from landing.
Row 4: Footwork. (1) One foot lifting as she moves right, sword hand trailing behind to left. (2) long running step, front knee lifting, stretched rear leg, weapon pointed backwards. (3) stepping back into guarded stance, rear foot braced and sword angled down and away, hair sweeping forwards. (4) recovering to her ready pose, sword down right, knees slightly bent, hair flowing to left and cape settling.
```
