# つかさの待機とカインの「断頭」　2026年12月18日

**つかさは1.2秒ごとに揺れ、3.6秒に1回まばたきします。** カインの「断頭」は仮面と目を小さくし、大鎌が鎖を断つ瞬間を描き直しました。

- [つかさとシオンの待機を見る（等速ループGIF）](2026-12-18-tsukasa-blink2/tsukasa-shion-idle.gif)　7.2秒間につかさは2回、シオンは6回まばたきします。下の色付きの目盛りがまばたきの位置、白い線が再生位置です。
- [カインの基本カードを比べる（ラベル付きPNG）](2026-12-18-tsukasa-blink2/cain-beheading.png)　左から「攻撃の基本」、「断頭」新版、「防御の基本」、「断頭」旧版です。上から原画、配布用ドット絵、カード枠での見え方です。

## まばたきが目立った理由

[変更前の時間表](../../art/source/_archive/battle-anim4-20261218/tutorial_tsukasa/battle.json)では、つかさもシオンも1.2秒に1回まばたきしていました。つかさの9〜11コマ目は半閉じ50 ms、閉眼100 ms、半閉じ50 msで、**実データでは合計200 ms** でした。指示書の見積もりと中央の閉眼時間が50 ms違います。シオンは閉眼100 msの1コマです。つかさは目の変化が見える時間が倍あり、口を省いた顔では視線が目に集まるため、頻繁に感じられたと考えられます。

[つかさの待機行](../../art/source/actors/heroes/tutorial_tsukasa/battle.png)に従来の揺れを3回並べ、2回目の1,900〜2,100 msだけ元の半閉じ・閉眼・半閉じを使いました。連続する同じ絵を[表示時間表](../../art/source/actors/heroes/tutorial_tsukasa/battle.json)でまとめて、原本の16列に収めています。1回のまばたきの長さは維持し、回数を従来の3分の1にしました。

- つかさも他のキャラと同じ仕組みで再生します。つかさの待機は3回分の揺れと短い半閉じを一周に収めるため、各コマの表示時間を `frameMs` で指定しています。シオンとカインは従来の12コマ均等割りです。
- [演出軽減時のループ](../../src/Client/src/screens/battleScreen/HeroAtlasImage.tsx)は一律2.4秒だとつかさの揺れが0.8秒に速まるため、通常の再生時間の2倍にしました。軽減時の揺れは全員従来どおり2.4秒、つかさのまばたきは7.2秒に1回です。
- 待機の16コマはすべて旧素材と画素が一致します。P01、全動作での口の省略、半閉じ・閉眼時の眉の省略を維持しました。ほかの10動作は原本の全画素と時間表が一致しました。配布用の戦闘シートと立ち絵は変更なしで、[配布データ](../../src/Client/src/presentation/generated/actor-assets.json)の差分はつかさの待機だけです。

## カインの「断頭」

[攻撃の基本](../../art/source/_prototypes/2026-12-15-starter-card-art/original/universal_basic_attack__striker_cain.png)と[防御の基本](../../art/source/_prototypes/2026-12-15-starter-card-art/original/universal_basic_defense__striker_cain.png)の原画を参照しました。旧版では仮面と目が大きく、胴体や腕が小さく見えていました。新版では腰まで入る構図にし、白い三角の仮面、点状に光る目、赤い裏地のフード、革帯、手枷を参考絵に合わせました。日食を背に振り下ろす大鎌の刃と鎖の切れ目が六角形の枠に残るよう配置を調整しました。絵の中にカードや紙札は描いていません。

- [新しい原画](../../art/source/_prototypes/2026-12-18-cain-beheading/original/striker_basic_beheading.png)は組み込みの画像生成ツール `image_gen` の採用出力そのものです。初稿と構図調整の計2回で、原画は1,448×1,086 pxです。
- [初期デッキと同じドット化処理](../../art/source/_prototypes/2026-12-15-starter-card-art/pixelize.mjs)のカイン用配色と「攻撃の基本」と同じ輪郭補正を使い、[変換条件](../../art/source/cards/art/striker_basic_beheading.json)を保存しました。[採用ドット絵](../../art/source/cards/art/striker_basic_beheading.png)と[配布画像](../../src/Client/public/assets/cards/art/striker_basic_beheading.png)はともに106×80 px、64色、半透明なしで全画素が一致します。カードの効果や数値は変えていません。
- [旧版の原画](../../art/source/_prototypes/2026-12-15-starter-card-art/original/striker_basic_beheading.png)はそのまま残しました。[旧版のドット絵と設定](../../art/source/_archive/2026-12-18/cards/art/)および[つかさの旧シートと時間表](../../art/source/_archive/battle-anim4-20261218/tutorial_tsukasa/)を保管し、4ファイルのGitオブジェクトが作業開始時と一致することを確認しました。

## 自己確認と受け渡し

- 素材ビルドを `actors/heroes --only tutorial_tsukasa` と `cards/art --only striker_basic_beheading` に限定して実行しました。GIFを復号し、10 ms刻みで両者の原本と照合しました。全76フレーム、最短50 ms、総時間7,200 ms、無限ループで、両者の不透明画素に位置・色の差はありませんでした。カード枠は既存のプレビューツールで合成しました。実戦画面での確認はしていません。
- Clientの `node node_modules/typescript/bin/tsc -b --force` と `git diff --cached --check` が通りました。指示どおりテストは実行していません。[表示定義のテスト](../../src/Client/src/screens/battleScreen/actorVisualManifest.test.ts)は待機の期待値だけ更新しました。既存の攻撃・防御・詠唱・ダウン・被弾・戦技の期待コマ数は、作業前からつかさの採用データと異なっています。今回は対象外のため残しています。
- 開発サーバーは5114（PID 78756）、5173（PID 63992）とも開始時と同じプロセスで稼働しています。
- [取り込み用bundle](../../tmp/tsukasa-blink2-20261218.bundle) の基点は `6e7fa43828854489a9f4a03869b2bfd120392940` です。作業ブランチ `codex/tsukasa-blink2-20261218` に待機とGIF（`7488e6c2`）、断頭と比較画像（`8091d547`）、本報告の3コミットを収録しています。
- 元の `.git` が読み取り専用のため、`tmp/tsukasa-blink2-20261218.git` に作業用のGit管理領域を作り、同じ作業フォルダを参照しました。元のリポジトリからは変更が未コミットとして見えます。masterへの直接コミット、pushはしていません。

## 所要時間と使用量の増分

- 日本時間の08時05分04秒から08時17分15秒の集計まで **12分11秒**。本報告のファイル保存、最終bundle作成と取り込み照合は集計外です。
- アカウント全体の週間使用率は **36.0% → 36.0%（表示上の増分0.0ポイント）** でした。丸められた表示値のため、今回単独の消費率は判別できません。
- このセッションの初回記録から08時17分10秒の記録まで **3,430,720トークン増**（15,152 → 3,445,872）。入力3,408,441（うちキャッシュ3,304,159）、出力22,279です。画像生成は2回です。

<details>
<summary>「断頭」の画像生成に使った指示文（原文）</summary>

初稿の参照順は「攻撃の基本」「防御の基本」です。

```text
Use case: illustration-story. Create one new full-bleed landscape 4:3 fantasy game illustration for the finishing attack 断頭. The two attached illustrations are the approved references for this same original character Cain. Image 1 is the reference for character proportions, scythe and drawing style. Image 2 shows the exact mask, shackles and costume. Draw a genuinely new dramatic action pose from the same series, no layout elements.
Cain delivers one tremendous descending executioner's cut. Three-quarter view, his body pitching forward into the blow, tattered cape whipping high to the left, arms driving the weapon down. Show the whole torso including belt and hips. Both dark gloved hands spaced apart gripping ONE long straight scythe haft on a steep diagonal from upper left to lower right. Its massive curved steel blade sweeps through the lower right foreground in a decisive white-hot vermilion crescent, cleaving a single taut iron chain with a few broken links and sparks flying apart. The silhouette and blade should read clearly at thumbnail size. Behind him, a black solar eclipse with a fiery orange rim shines through distant dark ruined stone arches and smoky garnet sky. Strong orange rim light on the deep plum fabric, cooler shadows. Keep the background simple.
Keep the scale and proportions of Image 1. Place the small tilted head left of center in the upper middle, separate from the weapon. The actual visible plain pale ivory triangular mask is roughly 14 percent of the picture width, its tapered tip pointing down. Just two SMALL dark circular eyeholes with tiny ember-red glowing cores, exactly as in reference 1. No mouth, no other markings. Angular ragged deep charcoal-plum hood with scarlet lining, leather buckled chest straps, iron wrist cuffs. Broad shoulders, long limbs. Match the references' crisp ink contours, density of lines, angular cel-shaded shapes, restrained painterly shadow transitions. No giant close-up face, no oversized eyes, no chibi, no excessive tiny detail, no gore, no other person. Absolutely no cards, paper, rectangles, text, symbols, border, UI, watermark or collage.
```

採用版の参照順は初稿、「攻撃の基本」です。

```text
Use case: precise-object-edit. Recompose image 1, a 4:3 landscape fantasy illustration, for legibility at tiny thumbnail size. Image 2 is the approved character and face scale reference ONLY. Preserve image 1's hand-drawn anime style, sharp clean ink lines, plum-crimson palette, ragged cloak, buckles, high-left to low-right scythe blow with two gloved hands, black solar eclipse, arched ruins and dramatic lighting. Keep a single borderless scene.
Important targeted adjustment: pull the key action INSIDE the central 70% of image 1. The top and bottom 20% will be cropped by the game. Have Cain leaning forward, his head just left of center with his eyes at 37% from the top, the same mask size and brightness as in image 2. The pale angular mask should be about 14 to 15 percent of total canvas width, tilted down. Keep it plain and pointed with two small sharply defined dark round holes each lit with a vivid orange-yellow pinpoint glow as in image 2, no mouth. Keep his long arms, broad strong shoulders, and normal proportions. No chibi. Move the sweep of the scythe UP, so its blade slices across the lower third of the canvas well clear of the bottom edge. Let the white-hot curved blade edge snap the chain at 65% across and 68% down the canvas, with two iron chain ends flying apart from the bright impact. Leave the bottom fifth for robe and drifting sparks. Make the blade a clean wide curved shape; avoid tangles, doubled blades or extra weapons. No text, no borders, no graphic overlays, no cards, no pieces of paper.
```

</details>
