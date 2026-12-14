# 2026-12-15　歌言つかさのまばたき・閉眼静止の改善（試作２）

[指示書](2026-12-15-codex-tsukasa-blink-instruction.md) に沿い、[試作１](2026-12-15-codex-striker-animation-worklog.md) のつかさの待機中の瞬きと「静の位相・眠り」の表情だけを調整した。試作専用でゲームへの組み込みは行っていない。

## 成果物

- [tsukasa-comparison-v2.gif](2026-12-15-tsukasa-blink/tsukasa-comparison-v2.gif)　608×408、334フレーム、1周34.94秒、無限ループ。1,372,259バイト。
- [tsukasa-sprites-v2.png](2026-12-15-tsukasa-blink/tsukasa-sprites-v2.png)　2048×1408、透過インデックスカラー、16列×11行、止めを含めて127コマ。115,962バイト。

2点で1,488,221バイト。ゲーム配布容量の増加は0バイト。GIFは左がゲームの現行つかさ、右が試作２。両方とも同じ森の背景で128×128を整数2倍表示した。区分名、進行表示、左右の動作開始・終了時刻は試作１と同じ。待機は2周期。攻撃から被弾までは各2回で、間に1周期の待機を挟む。ダウン終端はさらに1.5秒保持する。

**閉眼静止に使うコマは上から2行目、左から3列目。** 左上を原点に (256, 128) から128×128を切り出す。試作１の2列目は今回は閉じかけのコマ。GIFでは2.85秒から4.25秒まで1.4秒間、完成した閉眼顔を確認できる。

## 表情の調整

- 前回の閉眼静止には、被弾後にうつむくC4からまぶたと口元を転用していた。縮小すると閉じ線が平らになり、口元に力が入って見えた。顔の切り出し範囲に髪飾りの下端も入っていた。
- 立ち絵の穏やかな微笑みと前回の戦闘用A1の角度を参照し、OpenAI組み込み画像生成で顔4種をまとめた1254×1254の透過原画Dを1枚生成。左上は開眼の参照、右上は瞬きの途中、左下は弓なりの閉眼、右下は伏せたまぶた。戦闘サイズで比べ、右上を中間、左下を静止に採用した。頬には薄い赤みを残し、口は小さく両端が上がった形にした。
- 開眼と呼吸は前回のシートの画素をそのまま使用。中間・閉眼も同じA1を土台にし、左右のまぶた、頬、口を個別に位置合わせした。面積加重で縮小し、まつ毛と細い口の線は暗色の被覆率、頬は赤みを基準に減色した。変更は128×128のコマ内の横68〜79、縦63〜70に収めた。前髪の画面右の花と交差ピンは固定。キャラの手打ち部品、左右反転、頭や上体の差し替えは使用していない。
- 閉じる前後に50msずつ中間コマを追加。待機・閉眼静止の両方で同じ表情を使った。呼吸と瞬きの周期、閉眼を保持する時間、各区分の所要時間は維持した。

## コマ割り

PNGの各行を左から右へ読む。未使用のマスは透明。時間は1回分で、開始秒には区分冒頭の待機も含む。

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

- 1行目の表示時間は順に100、100、100、100、100、100、100、50、50、100、50、50、100、100ms。9〜11列目が閉じかけ、閉眼、開きかけで、計1.2秒の周期に収めた。
- 2行目は開眼、閉じかけ、閉眼、開きかけ、開眼の順に50、50、1400、50、50ms。
- 3〜11行目は等間隔。現行に専用の攻撃３がないため、左の攻撃３には攻撃１を再掲した。左の戦技「エール」は現行のcast、奥義「アンコール」はskillを使用した。

## 自己確認と範囲

保存データを読み戻し、PNGのCRCと寸法、透過、GIFの全334フレーム、等速の表示時間、最短表示50ms、ループ設定を確認。左右のキャラと背景の照合で不一致は0件。試作１と比較して、3〜11行目の108コマは全画素一致。待機と静止も瞬きの範囲外の変化は0件。両区分で使った中間・閉眼コマは互いに一致した。全動作の始点とダウン以外の終点は共通の待機と一致。

現行つかさの10点と3人の前回試作6点は前回コミットとバイト単位で一致した。ゲームロジック、カード数値、バランス、CPU、サーバー確定順序の変更なし。テスト・シミュレーションは指示どおり実行せず、開発サーバー5114・5173の操作も行っていない。スマートフォン実機およびゲーム内での再生は未確認。

## 出所・利用条件

- [歌言つかさの原画・既存モーションの記録](../art/characters/tutorial_tsukasa.md) と [試作１の生成条件・権利関係](2026-12-15-codex-striker-animation-worklog.md) を参照。新規生成の入力はプロジェクトの `art/source/standing_hd/tsukasa_gentle.png` と前回の `tsukasa-A.png`（作業用アーカイブ内）の順。表情を合成する元は [前回の透過PNG](2026-12-15-striker-animation/tsukasa-sprites-v1.png)。
- 既存のキャラデザインと立ち絵はプロジェクトの利用条件、新規原画は元デザインの権利とOpenAIの利用サービス契約に従う。新たな外部画像や素材集の使用なし。VRChatでの公開や画像単体の再配布について個別の許諾確認は行っていない。PNGとコマ時間の情報に特定のエンジンやWeb用コードへの依存はない。
- 現行画像は `src/Client/public/assets/actors/heroes/tutorial_tsukasa/`（ユーザー提供原画・既存PixelLabモーション等）、背景は `src/Client/public/assets/backgrounds/battle/battle_forest.png`、時間は `src/Client/src/presentation/generated/actor-assets.json`。既存プロジェクトの利用条件を引き継ぐ。比較ラベルはDotGothic16とSilkscreen（SIL Open Font License 1.1）、制作時の圧縮と展開はfflate（MIT）。実行時の依存追加なし。
- 原画Dは `exec-2e7447de-d07b-4dba-955d-e06d7b28876d.png`。SHA-256は `1048dffbe8381fd5017fd1b955cb588a3aeb2fd6d24faf2407f6b15c56caa01c`。作業用のDと加工処理はローカルの `tmp/tsukasa-blink-working.zip`（1,936,879バイト）に保管。閲覧には不要で、bundleには含めない。

## 引き渡し

本体の `.git` は読み取り専用。前回の `d807aa3ab87da2bd35f921d70e0b1daef205a45a` を親に、別管理のGitで画像2点とこの記録だけを `tmp/tsukasa-blink-20261215.bundle` にまとめた。取り込みはリーダー担当。push・本採用なし。計測開始は日本時間06時57分16秒。画像の再読込と変更範囲の確認まで5分20秒、引き渡しを含む所要時間は最終報告に記載。

## 原画Dの生成プロンプト

```text
Use case: identity-preserve. Produce a square, transparent production expression sheet for the original Japanese anime RPG idol Tsukasa, with exactly FOUR large matching head closeups in an equal 2 by 2 grid. No text, no frames or background. Image 1 shows the original character and the sweet gentle smile for identity. Image 2 shows the exact animation model: use ONLY its very first figure (top left) for angle, pose of head, hair silhouette, eye placement and chibi proportions. Keep the same upright orientation facing slightly SCREEN RIGHT with both eyes seen, NO extra head tilt, no rotation or nod of head. Respect the asymmetric crossed pins and small flower over the EYE ON THE RIGHT SIDE OF THE IMAGE, her short light pink bob, cowlick, large red hair bows, rose violet irises. Each head fills its cell at identical scale and angle and in the same lighting. Head including chin only. Precise, clear cel shading with strong crisp ink, distinct dark plum lashes and coral cheek blush, no shadows across eyes. This sheet is specifically for isolating tiny eyes and mouth expressions for a blink in pixel art. Very cute, sweet, peaceful, relaxed character. No tired, sad or strained expression.
Top left: bright eyes open matching the top-left source sprite, cheerful small open happy mouth.
Top right: mid-blink, eyelids lowered halfway (both jewel-pink irises still partly visible), little happy smile.
Bottom left: BOTH EYES FULLY CLOSED WITH HAPPY UPWARD ARCHES like two neat thick rounded inverted U curves, softly lifted rosy cheeks, tiny sweet closed curved U smile, relaxed bliss. Extra kawaii. No open mouth.
Bottom right: BOTH EYES FULLY CLOSED for a peaceful long hold, darker soft curved lashes, blush, petite curvy catlike smiling mouth, content and cute even when asleep. No frown, no open mouth, no sweat or symbols. Do not change pose or angle of head, only facial expression.
```
