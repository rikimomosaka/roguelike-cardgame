# 2026-12-15　残光剣士セラの戦闘アニメーション試作３

[指示書](2026-12-15-codex-sera-animation3-instruction.md) に沿い、[試作２](2026-12-15-codex-sera-animation2-worklog.md) のうち、首と肩のつながり、被弾、ダウンを中心に修正した。比較用の画像は次の2点。ゲームには組み込んでいない。

- [sera-comparison-v3.gif](2026-12-15-sera-animation3/sera-comparison-v3.gif)　608×408、318フレーム、等速35.10秒、無限ループ。1,785,089バイト。
- [sera-sprites-v3.png](2026-12-15-sera-animation3/sera-sprites-v3.png)　2048×1408、透過インデックスカラー、128×128の16列×11行。168,627バイト。

合計1,953,716バイト。ゲーム配布容量の増加は0バイト。計測開始は日本時間02時29分24秒、画像の書き出しと再読込確認まで8分19秒。記録と引き渡しを含む所要時間は最終報告に記載。

## 肩から上が回って見えた原因と修正

試作２では、待機時に腰と手元をB1に固定しながら、上体をB1、A1、B2と別の立ち絵に切り替えていた。隣り合うA1からB2では、目の中心の推定位置が横72から75へ動く。2倍表示では6画素の横ずれで、同時に顔の向きと襟・肩の形も変わる。瞬きでもB3の上体全体に切り替わっていた。この待機が各動作の反復の間にも入るため、同じ急な回転が何度も見えていた。瞬歩の戻りにもA1が入っていた。

- **待機と閉眼**　B1を通して使い、呼吸では頭から肩・胸まで一緒に上下1画素だけ動かした。毛先は1コマ遅れて動き、脚と剣は固定。閉眼は位置を合わせたB3のまぶた周辺だけを使う。全11動作の入りと、ダウンを除く10動作の終わりはB1に統一した。
- **攻撃と移動**　横一閃と残光乱舞の途中で向きが大きく変わるC2、瞬歩の戻りのA1などを外し、進行方向を向いた全身の中間姿勢でつないだ。斬り上げの着地は目の高さが1コマで推定54行目から86行目に飛んでいた箇所を62行目から69行目に抑えた。防御と集中の本動作は維持し、共通待機への接続を確認した。
- **被弾**　400msのまま、顎を引いて後ろ足に体重を移し、膝を曲げて衝撃を受け、前へ重心を戻して起きる。試作２で目の位置が横63から81へ急に振れた切り返しを外し、新しい並びでは隣接コマの横移動を最大約5画素に抑えた。
- **ダウン**　被弾と同じ反応から片膝、手、肘の順に体重を預け、目を閉じて頬を前腕に乗せる。目元の推定高さは上から69、71、77、78、87、92、95、100、101、106、109、109画素。途中で目が開いて見えたD8のまぶたをD7に合わせ、最後の3姿勢では手前に落ちた剣をD11の位置に揃えた。

位置の目安は原画に指定した目元の領域を128×128の各コマに換算し、整数に丸めたもの。

## 生成とドット化

1. 試作２の原画A・B・Cと加工処理を再利用。新たにプロジェクトの立ち絵 `art/source/standing_hd/default.png` と試作２のBをこの順に参照し、OpenAI組み込み画像生成の透過指定で被弾・ダウン用の原画Dを1枚生成した。1254×1254、3列×4行の12姿勢。右向きのまま、銀髪と赤い毛先・リボン、目、赤い肩布、濃紺の衣装、剣の持ち手を基準画に合わせた。左右反転は使用していない。
2. アルファ値128以上の連結領域を基に切り出し、倒れた姿勢と離れた剣は同じコマに対応付けた。輪郭の半透明画素も含め、面積とアルファ値で加重して縮小。目元の陰影を残し、試作２と共通の色に減色して輪郭と孤立点を整理した。原画ごとに縮尺と足元を合わせ、待機では横中心64、接地位置123を基準に配置した。
3. 残像、光、火花、砂、被弾時の色を重ね、透過PNGに出力。比較GIFでは左右とも同じ森の背景、足元、整数2倍表示を使用。キャラクターの色を先に確保し、背景を減色した。動作の開始と終了を現行に合わせ、途中は左右のコマ切り替え時刻をそれぞれ保持した。変化のない区間は表示時間を合算し、等速を維持した。

## 見比べ方とコマの配置

左が現行、右が試作３。GIFの開始秒は区分の先頭で、動作時間は1回分。アイドルは2周期。攻撃から被弾までは各2回、その間に待機を1周期入れた。ダウンは最後の姿勢をさらに1.5秒保持し、GIFが先頭に戻るときだけ立ち姿に戻る。現行に専用の攻撃３がないため左は攻撃１を再掲し、戦技と奥義も現行共通の `skill` を使った。カットインと画面移動は含めていない。

PNGは各行を左から右に読む。止めと共通姿勢を含めて127コマ、空きマスは透明。**閉眼静止は2行2列目**。左上を原点に (128, 128) から128×128を保持する。

| PNG行 | GIF開始秒 | 動作 | 左の現行素材 | 右のコマ数 | 1コマのms | 動作のms |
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

原画は左上から行ごとに数え、A・B・Cは1〜16、Dは1〜12。rise、air、settleはB1の呼吸、closedはB1の閉眼。以下はエフェクトを重ねる前の順番。

```text
idle    B1 B1 rise air air air settle B1 closed B1 B1 B1
still   B1 closed B1
cut     B1 C16 A2 C15 C15 C3 A3 C8 C8 C1 B4 B1
cleave  B1 B4 A5 A6 A6 C6 C7 C4 A7 A7 C16 B1
lift    B1 C16 A9 A9 C9 A10 A11 C10 C10 A10 B4 B1
guard   B1 B4 B5 B6 B6 B7 B7 B6 B5 B8 B4 B1
cast    B1 B4 B5 B10 B9 B9 B9 B10 B10 B5 B4 B1
step    B1 C16 C15 A9 A13 A14 A14 A15 A15 A16 A16 A14 C15 C15 C16 B1
dance   B1 C16 A9 A10 C10 C11 C7 C4 C12 A13 A14 A12 A3 A3 B8 B1
hurt    B1 D2 D3 D3 D4 D5 D1 B1
down    B1 D2 D3 D4 D6 D7 D8 D9 D10 D11 D12 D12
```

## 出所と利用条件

- 本作のオリジナルキャラクターの[設定と既存素材の制作記録](../art/characters/striker_sera.md)、[試作２の原画A・B・Cの生成条件とプロンプト](2026-12-15-codex-sera-animation2-worklog.md#画像生成プロンプト)を参照。現行側の画像は `src/Client/public/assets/actors/heroes/default/`（既存のChatGPT原画、PixelLabモーション等）、再生時間は `src/Client/src/presentation/generated/actor-assets.json`。背景は `src/Client/public/assets/backgrounds/battle/battle_forest.png`。これらは既存のプロジェクト素材の利用条件を引き継ぐ。
- 原画Dは既存デザインを基にしたOpenAIの生成出力。元デザインの権利と利用サービスの契約条件に従う。外部の画像や素材集の新規利用はない。VRChatでの公開や素材単体の再配布について個別の許諾確認は行っていない。透過PNGに特定のエンジンやWeb用コードへの依存はなく、ゲームへの依存ライブラリ追加もない。
- 比較用の文字はDotGothic16とSilkscreen（各 `@fontsource` パッケージのSIL Open Font License 1.1）。制作時の圧縮・展開はfflate（MIT）。
- 原画Dの生成ファイルは `exec-52d6afbc-3a6f-4270-b963-a9d0ec058aa8.png`。SHA-256は `7f3f53b6c385322c4bf1c547518c32d792ac5643c98cae9f178944c9e37203ac`。原画A〜Dと加工処理は作業用の `tmp/sera3-working.zip`（8,139,261バイト）に保管。引き渡し対象外で、GIF・PNGの閲覧には不要。

## 確認範囲と引き渡し

- 保存後のGIFを全318フレーム復号し、無限ループ、35.10秒、最短表示50msを確認。時間に沿って左の現行画像、右のPNG、共通背景の対応画素を照合し、不一致は0件。PNGの寸法とCRC、全コマの枠内への収まり、全動作の開始とダウン以外の終了が待機と画素単位で一致することも確認した。
- 原画の違いで髪の束、服の細部、剣の見かけの長さには多少の差が残る。スマートフォン実機とゲーム内では未確認。指示によりテストとシミュレーションは実行せず、開発サーバーも操作していない。
- 現行セラの戦闘用画像と試作１・２の画像は試作２コミットとバイト単位で一致。ゲームロジック、カード数値、バランス、CPU、サーバー側の確定順序は変更していない。
- 本体の `.git` は読み取り専用。試作２の `c30e9aafbb579a83e8614a228651c2635e4e5b88` を親として、別管理のGitで画像2点と本記録だけを `tmp/sera-animation3-20261215.bundle` にまとめた。リーダー取り込み用。pushなし。

## 原画Dの生成プロンプト

```text
Use case: identity-preserve. Generate a new animation pose sheet for the original Japanese anime RPG heroine Sera. Image 1 is the character model. Image 2 is the exact companion atlas: match the coloring, proportions and three-quarter facing SCREEN RIGHT orientation of the upper left figure. Make exactly TWELVE isolated full-body keyframes on a square transparent canvas, FOUR rows of THREE equal cells. No gutters drawn, no background, no labels, no frames, no ground, shadows or graphic effects. Leave space between each figure, nothing touching or cropped. Every pose shows Sera's whole body, her boots, sword tip and entire long ponytail. Clean dark outlines and cel-shaded detail. This is for extracting separate game sprites. Keep same head size and costume. Preserve the same young adult chibi 3.5 head tall proportions, silver high ponytail flowing to left with red tips and prominent red bow, red eyes, navy tunic and flared coat with red piping, boots, black gloves, short scarlet shoulder cape. One slim silver sword with red inlay held LOW at her side in her RIGHT hand like the reference.
Movement: natural, understated flinch and collapse from fatigue, no injury or blood. Across ALL frames her chin is gently tucked, her face points towards screen right, never tilts to the sky. Shoulders, head, neck and chest stay in comfortable alignment as a single unit, no neck bend or twisting. Same left foot forward in every standing pose.
ROW ONE: STANDING HIT REACTION with sword held down-right and the same wide planted feet as image 2 cell one. (1) beginning to flinch, knees soft, shoulders tense and eyes narrowed facing right. (2) eyes tightly closed and brow pinched, whole torso pushed slightly backward towards screen left by impact, knees bending, hair floats forward a little. (3) deepest recoil, weight on rear foot with bent knees, pelvis sinks, shoulders only slightly back, head does not turn or tip back, eyes squeezed shut in pain. NO dramatic arch.
ROW TWO: (1) aftershock, knees bent, shoulders easing forward again and eyes still shut. (2) leans slightly forward, eyes half open, breathing out as she recovers balance, sword pointing down right. (3) strained pose sinking onto one knee, blade low and out in front, supporting herself with her free hand, eyes closed.
ROW THREE: progressively collapsing toward the right. (1) one knee on floor and other leg buckling, torso leaning forward, eyes closed. (2) both knees on floor, one hand bracing on ground, same profile. (3) elbows bending, chest nearer floor, eyes closed, hair draping, sword flat on ground in foreground.
ROW FOUR: three distinct phases of falling gently onto her side. All are HORIZONTAL poses with boots on the LEFT and head on the RIGHT. (1) lying on hip and supporting herself on one elbow, head aligned with sloping spine, eyes shut. (2) almost down, cheek just above her bent forearm, looking relaxed, eyes shut. (3) a natural exhausted resting pose curled on her side with bent knees, cheek visibly cushioned on her black-gloved forearm on the floor, gentle closed eyelids, tiny neutral mouth, relaxed brow, a bit of fringe over her face, long hair pooled on ground behind the shoulders. In these last three, sword is lying safely flat on floor separately BELOW her body away from face. No smiles, no exaggerated grimaces. Every head visible in a natural anatomically connected position. All poses strictly facing right.
```
