# 歌言つかさのピック画面　ポーズ5案

2026年12月18日（日本時間）　**選定待ち**。現行の原本・配布画像・ゲーム内表示はそのままです。

[選択表を原寸で開く](2026-12-17-tsukasa-pick-redo/choices.png)と、現行と01〜05を横に並べて見比べられます。各列の上がキャラクター選択枠、下が左下の選択済み欄です。採用する場合は **01〜05の番号** で指定できます。

![現行と5案のキャラクター選択枠・選択済み欄](2026-12-17-tsukasa-pick-redo/choices.png)

小さい欄でも顔の横に開いた手が見え、こちらに呼びかけているのが伝わる **01** を推します。目線と表情をいちばん大きく見せるなら **03** です。

| 番号 | ポーズ | 小さい枠での見え方 | 透過素材（480×640） |
|---|---|---|---|
| 現行 | 振り向きピース | 背中越しに振り向く採用済みの中央案 | [PNG](../../art/source/portraits_hd/tutorial_tsukasa_pick.png) ・ [WebP](../../src/Client/public/assets/portraits_hd/tutorial_tsukasa_pick.webp) |
| 01 | 大きく手を振る | 首を傾け、顔の横に右手を高く上げる | [PNG](2026-12-17-tsukasa-pick-redo/pick-01.png) ・ [WebP](2026-12-17-tsukasa-pick-redo/pick-01.webp) |
| 02 | 手を差し伸べる | 左肩を前に出し、画面右に手のひらを上向きに差し出す | [PNG](2026-12-17-tsukasa-pick-redo/pick-02.png) ・ [WebP](2026-12-17-tsukasa-pick-redo/pick-02.webp) |
| 03 | 身を乗り出す | 両手を背中に回し、顔を近づけてのぞき込む | [PNG](2026-12-17-tsukasa-pick-redo/pick-03.png) ・ [WebP](2026-12-17-tsukasa-pick-redo/pick-03.webp) |
| 04 | マイクで熱唱 | 胸を張り、目を閉じて歌う。片腕が画面左へ伸びる | [PNG](2026-12-17-tsukasa-pick-redo/pick-04.png) ・ [WebP](2026-12-17-tsukasa-pick-redo/pick-04.webp) |
| 05 | 両腕を広げてターン | ウインクと斜めに広げた両袖が目印。両手は画面外 | [PNG](2026-12-17-tsukasa-pick-redo/pick-05.png) ・ [WebP](2026-12-17-tsukasa-pick-redo/pick-05.webp) |

## 制作と確認

- 内蔵の `image_gen` で表情・髪・体・衣装をポーズごとに一緒に描きました。現行のピック絵と正面の顔絵を参照し、色白の肌、大きな赤リボン、リボンに隠れる短い結び髪、画面右の星と交差ピンを確認しました。左右反転、顔の貼り替え、H1〜H4の流用はありません。衣装のバッジや髪のハイライトには描き下ろしによる細かな違いがあります。
- 手元を拡大し、01の右手の親指が顔側にあること、02の上向きの左手の指の曲がり方、04のマイクを握る4本と親指の位置を確認しました。スカートをつまむ初稿は指の重なりが読みづらく、次稿も指先が枠の端にかかるため、05は両腕を広げて描き直しました。
- 透過の縁を整え、アルファ加重の面積平均で縮小しました。跳ね毛が選択枠の上の金線と重ならないよう5案とも画像全体を11px下げています。PNGとWebPは各組で復号後のアルファ値が全307,200画素で一致し、WebPは93,832〜100,224バイトです。
- **選択表は既存の[実画面（1920×1080）](2026-12-17-reward-ui-pick-hand/screen-current.png)への合成です。** サンドボックスでブラウザー起動とChrome操作が許可されず、候補のゲーム内再撮影はできませんでした。現行列は撮影済み画像のままです。新案は元の人物に隠れていた枠の背景を周囲の色と現行CSSから補い、復号した各WebPを両方の位置に配置しました。現行WebPでも同じ処理を行い、撮影済み画像とのRGB各成分の平均絶対差は0〜255の範囲で選択枠0.25、左下0.71でした。選択表1枚（1696×682）の計12か所は、それぞれ元の画面から等倍で切り出した画像と全画素一致しました。
- Clientの `node node_modules/typescript/bin/tsc -b --force` と `git diff --check` が通りました。指示どおりテストは実行していません。撮影準備用の5207・5218だけを終了し、開発サーバー5114（PID 355704）と5173（PID 262800）は開始時と同じプロセスで待ち受けています。

## 受け渡し

[差分bundle](../../tmp/tsukasa-pick-redo-20261217.bundle) に作業ブランチ `codex/tsukasa-pick-redo-20261217` を収録。基点は `1da64e9364244cc0a8281b18b9ead1d1c8055318`、素材10点と選択表は `813e1af3`、本報告も同梱しています。変更は `docs/agent-log/` 内だけです。

元の `.git` が読み取り専用のため、`tmp/tsukasa-pick-redo-20261217.git` に作業ブランチを作り、同じ作業フォルダを参照してコミットしました。元のリポジトリでは今回の追加ファイルが未追跡として見えます。`master` への直接コミット、push、ゲームへの反映はありません。

## 所要時間と使用量の増分

- 日本時間01時11分58秒から01時34分06秒の集計まで **22分08秒**。この後の報告保存、bundle作成と最終照合は集計外です。
- 週間使用率の表示は **33% → 34%（1ポイント増）**。アカウント全体の丸められた表示値です。
- このセッションの初回記録から **6,971,921トークン増**（14,742 → 6,986,663）。入力6,944,840（うちキャッシュ6,800,345）、出力27,081です。画像生成は7回、選択表への掲載は新作5点です。

<details>
<summary>生成指示全文と参照画像</summary>

画像1は[正面の顔絵](../../art/source/portraits_hd/tutorial_tsukasa.png)、画像2は[現行ピック](../../art/source/portraits_hd/tutorial_tsukasa_pick.png)です。各回とも透過背景を指定し、共通文の後ろに該当するポーズの文を続けました。

**共通文**

```text
Use case: identity-preserve. Redraw the supplied game character 歌言つかさ in one entirely new pose for the party selection portrait. Single isolated figure, genuine transparent background. Image 1 is the precise reference for her front costume, colors, scale and character design. Image 2 is the reference for illustration finish, face quality and rear costume details only. Draw the entire face, expression, body and costume together in the new pose.
Keep the same stylized proportions and a large, expressive face. Pale porcelain skin, blush, large sparkling raspberry-magenta anime eyes with dark wine lashes, small bright smile, soft glossy candy pink short bob with inward curled tips and one curved ahoge. Two oversized vivid red side ribbon bows with fine white piping. Very short tied tufts tucked almost entirely under these bows, compact rounded hair silhouette. The tiny red star and crossed yellow and aqua hairpins stay on SCREEN RIGHT. Never mirror. Match the white sailor collar, thin aqua straps, red choker, pink top, red chest bow and two gold stars, detached pink puff sleeves with little bows and white cuffs, aqua pleated layered skirt over white ruffle with pink inset, big red bow at back waist, yellow and turquoise decorations on viewer's right hip and two round badges on viewer's left. Match the references' refined Japanese anime game art with thin precise colored linework, luminous multi-tone cel shading and satin highlights. Clear at tiny sizes.
Tall 3:4 canvas. Tight eye-level portrait from ahoge to skirt hem or upper thigh, filling frame right down to bottom. Keep hair, bows and important hands entirely inside with narrow transparent breathing room. Face in upper third. Prioritize readable gesture and beautiful, anatomically correct hands with natural wrists, one thumb and four fingers per hand. No peace sign. No lettering, effects, floating accents, border, shadow, scenery, backdrop or white outline.
```

**01　大きく手を振る**

```text
Pose: A big high welcome wave. Front three-quarter view, tilting her head and shoulders happily towards screen right as she steps forward. Her RIGHT arm on screen LEFT bends up and out into a big wave with the open palm beside her head, fingers reaching just to crown height, separated from the ribbon silhouette. Show the right palm facing us, thumb on the side toward her face, then index, middle, ring and little finger in a gentle fan. Her other arm swings behind her back, hand hidden. Both shining eyes open looking directly at the player, joyous open smile, a tiny upper fang. Keep the large head and wave the focus.
```

**02　手を差し伸べる**

```text
Pose: She invites the player to join the adventure. Three-quarter step toward us, torso twisted diagonally with her LEFT shoulder coming forward at screen RIGHT and hips off to the left. Her left forearm reaches out toward us, offering one elegant upturned open hand in the foreground at lower screen right (at chest level), as if offering to lead us by the hand. A gently cupped palm seen from above at a three-quarter angle, fingers softly bent, naturally grouped but distinguishable, thumb on the anatomically correct side. Modest foreshortening, hand no bigger than her face. Her far arm sweeps behind her waist, far hand fully occluded. Face aimed at us, head tipped slightly toward her extended arm, gentle open smile and both eyes sparkling with anticipation.
```

**03　身を乗り出す**

```text
Pose: Close, inquisitive and very sweet. She leans way forward from the waist towards the viewer, head tipped to screen LEFT as she peeks up into our eyes. Her shoulders are drawn back, both pink sleeves sweep backward and BOTH hands are clasped out of sight behind her back. Elbows back. Dynamic foreshortening with her face closer, bigger than usual, broad ribbon silhouette spanning almost the entire width, waist and skirt swept to screen RIGHT. Give her a tender playful closed-mouth catlike smile, warm pink cheeks and both eyes wide and bright. No hands visible.
```

**04　マイクで熱唱**

```text
Pose: Singing a soaring note into a handheld microphone on stage, jubilant and radiant. Strong three-quarter side view looking up toward screen LEFT, chin lifted, chest up, back arching, fluttering skirt. Both eyes smiling closed with curved lashes, mouth open in joyful song. Her near hand at screen RIGHT holds a slim charcoal microphone with a silver round mesh head and a single pink ring tilted up just below her lips. Natural compact grip with four fingers wrapping the handle, thumb opposite. Wrist and puffy sleeve sweeping across her chest. Her far arm stretches out beyond the LEFT side of frame, far hand off canvas. No microphone stand, no cable. Full character cutout on transparency.
```

**05　両腕を広げてターン**

```text
Pose: Arms thrown WIDE in a joyful spinning dance as if welcoming the player with a big hug. Her arms sweep up and out so far to either side that BOTH hands and wrists extend well OUT OF FRAME to the left and right, cropped through the pink puff sleeves at the two sides, no hands or fingers visible. One sleeve higher than the other in a strong diagonal through her shoulders. Waist twisted, hips to screen LEFT, aqua skirt fanned wide to screen RIGHT mid-spin with sweeping red tails, ribbons bouncing, a few strands of short pink hair fluttering. Look straight at us, one eye winking and the other sparkling wide, cheerful open smile with a tiny fang. Large head full of energy, dynamic body, showing the front of her costume. Keep her skirt modest and fully covering. No microphone.
```

</details>
