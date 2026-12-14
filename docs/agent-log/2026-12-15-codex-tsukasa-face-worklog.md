# 2026-12-15　歌言つかさの通常顔・眠り顔と全127コマの再制作（試作３）

[指示書](2026-12-15-codex-tsukasa-face-instruction.md) に沿い、[試作２](2026-12-15-codex-tsukasa-blink-worklog.md) の11区分と動作時間を引き継いだ。比較専用。現行ゲームへの取り込みなし。

## 比較用の2点

- [tsukasa-comparison-v3.gif](2026-12-15-tsukasa-face/tsukasa-comparison-v3.gif)　608×408、334フレーム、1周34.94秒、等速、無限ループ。1,363,558バイト。
- [tsukasa-sprites-v3.png](2026-12-15-tsukasa-face/tsukasa-sprites-v3.png)　2048×1408の透過PNG。1コマ128×128、16列×11行、止めを含む127コマ。115,309バイト。

計1,478,867バイト。配布容量の増加は0バイト。左はゲームの現行つかさ、右は試作３。背景は両側とも同じ森、同じ位置に128×128を整数2倍で表示。各区分に名称、番号と進行表示を付けた。

**静止させる眠り顔はPNGの2行目3列目。** 左上原点で (256, 128) から128×128。GIFの2.85〜4.25秒で1.4秒間確認できる。アイドル中の瞬きの閉眼にも同じ顔を使った。

## 制作方法と表情

- [試作１](2026-12-15-codex-striker-animation-worklog.md) の高解像度の全身原画A・B・Cから、ポーズごとに透過領域を分離し、色とアルファを面積加重で縮小。立ち絵とAの冒頭のポーズを参照して、OpenAI組み込み画像生成で新しい表情原画E・F（各1254×1254、透過、計13表情）を生成した。前回の完成シートは比較に使用。今回の全コマを原画から組み直した。
- 各ポーズに左右の目と口の位置を個別に合わせ、細いまつ毛や唇が残るように暗い色の占める割合も見て減色した。髪と衣装の配色、画面右の花飾りと交差ピンを維持した。反転は行っていない。人物の部品をコードで描き起こしていない。音符などの演出には前の試作の処理を使用。
- Eの左上は口を閉じた微笑み。縮小時に上下のドットが重ならないよう調整して、口角が少し上がる細い線にした。右上は閉じかけ。右下はまぶたを下ろし、中央が少し下がるまつ毛と短い水平の口にした眠り顔。左下はハートを胸元にためる時の穏やかな閉眼。
- アイドル中の頭・肩・胸はすべてA1の同一原画。呼吸による上下1pxと布の追従、瞬きに限定。眠りの区分では動く部分を横68〜79、縦63〜70の目と口周辺に限定した。
- Fの上段は構え・攻撃・防御。パンチの伸び切りで顔が急に前に出ないよう、A8の配置基準を横89から85へ寄せた。中段はハートのウインク、エールの呼びかけ、アンコールの歌唱。口を開けるのは戦技と奥義の発声部分だけ。下段は衝撃で目をつぶる顔、痛みで伏し目になる顔、力が抜ける顔。被弾はのけぞりから姿勢を戻し、ダウンは倒れ込む顔の角度にまぶたと口元を合わせた。

## コマ割り

PNGは各行を左から右へ読む。各行の残りは透明。開始秒は区分の表示開始、時間は動作1回分。現行の攻撃３は専用素材がないため攻撃１を再掲した。エールは現行のcast、アンコールはskillを使用した。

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

- 1行目は順に100、100、100、100、100、100、100、50、50、100、50、50、100、100ms。9〜11列目が瞬き。GIF冒頭は2周期。
- 2行目は開眼、閉じかけ、閉眼、開きかけ、開眼の順に50、50、1400、50、50ms。前後に350ms、250msの待機。
- 3〜10行目は各行内で等間隔。区分の頭に500ms、動作2回の間に待機1周期、終わりに450ms。11行目は600ms待機後に60msずつ12コマ再生し、最終姿勢をさらに1.5秒保持。

## 自己確認

保存した画像を再読込して、PNGのCRC、透過、寸法、未使用マス、コマ端の見切れを確認。試作２の同じ位置と全127コマで差があった。待機と眠りの閉じかけ・閉眼・開きかけの各コマは一致。全動作の始点とダウン以外の終点は共通の待機と一致した。GIF全334フレームを復号し、左右の動作と背景の照合で不一致0件。最短表示は50ms。スマートフォン実機およびゲーム内の再生は未確認。

現行つかさ10点、試作１の6点、試作２の2点は前回コミットとバイト単位で一致。ゲームロジック、カード数値、バランス、CPU、サーバー確定順序の変更なし。指示に従いテスト・シミュレーションは未実行。開発サーバー5114・5173の操作なし。

## 出所と利用条件

- [つかさの制作履歴](../art/characters/tutorial_tsukasa.md) と [試作１の生成記録](2026-12-15-codex-striker-animation-worklog.md) を参照。今回の入力はプロジェクトの立ち絵 `art/source/standing_hd/tsukasa_gentle.png`、試作１のつかさ全身原画A（作業用の `tmp/tsukasa-blink2/A.png`）の順。A・B・Cもプロジェクトのつかさをもとにした生成原画。
- 現行比較用は `src/Client/public/assets/actors/heroes/tutorial_tsukasa/`（ユーザー提供原画、既存PixelLabモーション等）。背景は `src/Client/public/assets/backgrounds/battle/battle_forest.png`、動作時間は `src/Client/src/presentation/generated/actor-assets.json`。各素材はプロジェクトの利用条件を引き継ぐ。
- 新規原画は元デザインの権利とOpenAIの利用サービス契約に従う。外部素材集の追加なし。VRChat公開・画像単体の再配布について個別の許諾確認は行っていない。PNGと上表の時間情報はWebや特定エンジンに依存しない。比較ラベルにはDotGothic16とSilkscreen（SIL Open Font License 1.1）、制作時の圧縮・展開にはfflate（MIT）を使用。実行時依存の追加なし。
- 原画Eは `exec-de28ba6d-ca92-46b5-b6d8-60c7e6c8d5c6.png`。SHA-256は `71ca248e782c3914cb7197406159b34f17eaf8a0599bb1075a8d49a8ba0756b2`。
- 原画Fは `exec-3f0c1316-2252-4b0f-bd62-5ebeef302f2d.png`。SHA-256は `0a5c4a359e1e4554c84660f61092cc047373b5a3f7c919cd469041511d5ad2fb`。
- A・B・C・E・Fの原画と加工処理はローカルの `tmp/tsukasa-face-working.zip`（9,626,709バイト）に保管。閲覧には不要。bundleには含めない。

## 引き渡し

本体の `.git` は読み取り専用。試作２の `fcd80255fe803f50ae652b02e91b6580ae2f32ef` を親に、別管理のGitで比較画像2点と本記録だけを `tmp/tsukasa-face-20261215.bundle` にまとめた。取り込みはリーダー担当。pushなし。計測開始は日本時間07時12分16秒。最終画像の再読込と照合まで13分30秒。引き渡しを含む所要時間は最終報告に記載。

## 生成プロンプト

### 原画E

```text
Use case: identity-preserve. Make an expression animation model sheet on a SQUARE TRANSPARENT canvas for our project's original Japanese anime RPG character Tsukasa. Image 1 is her gentle expression and character design reference. Image 2 is the original battle pose sheet: use ONLY the FIRST frame top left as reference for the angle, size and the character's distinctive CHIBI face proportions. Do NOT reproduce the smile from image 2. Each cell is an isolated full head closeup only, including chin and bangs, neck up. No bodies or hands. Same head size, same fixed camera, same large chibi eyes, same orientation facing slightly toward SCREEN RIGHT with BOTH eyes visible in every view. Short light pink bob, magenta jewel irises with bright white glints, red ribbons on both sides, tiny flower and crossed hairpins on bangs ABOVE SCREEN RIGHT EYE. Never mirror. Keep the precise face angle very consistent, no head tilting, no nods. Clear dark plum eyelashes and fine but readable dark mouth line. Detailed Japanese anime cel shading. Warm ivory skin with just a light touch of peach on cheeks. No labels, grid lines, extra objects, text or effects. Fill each cell with a large head. Exactly 4 close-ups arranged evenly in TWO rows of TWO columns. This is a quiet eyelid blink sequence. In EVERY panel, lips are gently SEALED together. Never show teeth or inside the mouth.
Top left: BOTH EYES OPEN, large alert violet-pink eyes like image 1, closed lips forming just a slight gentle smile, a single very small shallow curved line. Soft and welcoming.
Top right: MID BLINK, upper eyelids halfway down with half the irises still visible, relaxed calm expression, same closed lips flattening.
Bottom left: ASLEEP. Eyes fully shut, lids lowered over eyes. Both lashes relaxed, nearly horizontal lines which DIP in the center like shallow saucers, slightly upturned at outer ends. Tiny NEUTRAL flat closed mouth, relaxed. No grin.
Bottom right: Deeply asleep and peaceful. Both lids FULLY lowered, long dark lash line resting at BOTTOM of eye dipping slightly in middle. Neutral, tiny horizontal stroke for mouth. No smiling, no laughing, no upside-down U shapes in either resting face. Looks naturally cute and completely at peace.
```

### 原画F

```text
Use case: identity-preserve. Make an expression animation model sheet on a SQUARE TRANSPARENT canvas for our project's original Japanese anime RPG character Tsukasa. Image 1 is her gentle expression and character design reference. Image 2 is the original battle pose sheet: use ONLY the FIRST frame top left as reference for the angle, size and the character's distinctive CHIBI face proportions. Do NOT reproduce the smile from image 2. Each cell is an isolated full head closeup only, including chin and bangs, neck up. No bodies or hands. Same head size, same fixed camera, same large chibi eyes, same orientation facing slightly toward SCREEN RIGHT with BOTH eyes visible in every view. Short light pink bob, magenta jewel irises with bright white glints, red ribbons on both sides, tiny flower and crossed hairpins on bangs ABOVE SCREEN RIGHT EYE. Never mirror. Keep the precise face angle very consistent, no head tilting, no nods. Clear dark plum eyelashes and fine but readable dark mouth line. Detailed Japanese anime cel shading. Warm ivory skin with just a light touch of peach on cheeks. No labels, grid lines, extra objects, text or effects. Fill each cell with a large head. Exactly nine closeups, THREE rows of THREE columns: acting keys based on the gentle closed lips model. Each expression must be distinct. Keep the mouth CLOSED in ALL panels except the two clearly marked cheers.
Top row, combat expressions: (1) determined, open eyes, alert gaze screen right, lips a fine flat line, (2) forceful attack, slightly narrowed intense gaze with furrowed eyebrows and firmly pressed lips, (3) bracing to guard, knitted brows, both eyes open, mouth firmly closed.
Middle row: (1) soft affectionate look, gentle wink one eye closed, dainty smile with the lips together. (2) CHEER with both eyes open and mouth open in a bright encouraging call. (3) CHEER singing a note with small open singing mouth, expressive sparkling eyes.
Bottom row: (1) startled flinch from impact, eyes squeezed shut with tense eyelids and a tiny strained frown, (2) hurt, fatigued, eyes half open looking down and lips drawn tight, (3) exhausted, eyes very gently shut as if ASLEEP with a slight downward sag in the center of the closed eyelids, mouth closed and motionless. No laughter. No tears or shading over the face.
```
