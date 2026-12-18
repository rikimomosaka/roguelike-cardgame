# カイン「断頭」構図の描き直し　2026年12月18日

**肩越しに振り返ったカインが、大鎌を片手で横に振り抜く瞬間を描きました。** [比較画像を開く（PNG）](2026-12-18-cain-beheading2/comparison.png)

比較画像は左から「攻撃の基本」、新しい「断頭」、「防御の基本」です。上段は原画、中段は配布用ドット絵の5倍表示、下段はゲームの枠とマスクを重ねたイラスト部分の4倍表示です。

## 構図の意図

[「断頭」の効果](../../src/Core/Data/Cards/striker_basic_beheading.json)は敵単体への終撃で、除外の数だけ追加のアタックが乗ります。蓄えた力を一振りで放つように、腰を沈めて肩をひねり、画面右手前から左へ首の高さを一気に払う構図にしました。外套と手枷の鎖は逆方向に流し、青い月明かりを背に赤い刃の軌跡を際立たせています。絵の中にカードや紙札は描いていません。

原画の参照に使ったのは[攻撃の基本](../../art/source/_prototypes/2026-12-15-starter-card-art/original/universal_basic_attack__striker_cain.png)と[防御の基本](../../art/source/_prototypes/2026-12-15-starter-card-art/original/universal_basic_defense__striker_cain.png)です。初版と今朝の描き直し版はどちらも生成の入力に使っていません。手前に伸ばした腕と肩で奥行きを出し、白い仮面は左奥に小さく置きました。目の光は点に絞り、フードの折り目、深紅の裏地、革帯、手枷の鋲は基本カードと同じ線の密度を目安に描いています。

初稿は引きすぎて縮小時に目がつぶれ、寄せた案は「攻撃の基本」と構えが似ていました。肩越しに視点を移した後、奥の手に残った余分な柄を消し、手袋の指を直しました。配布版では六角形の枠内に仮面と刃の光が両方残る位置を選びました。

## 素材と自己確認

- [新しい原画](../../art/source/_prototypes/2026-12-18-cain-beheading2/original/striker_basic_beheading.png)は組み込みの画像生成ツール `image_gen` の最終出力をそのまま保存した1,448 × 1,086 pxのPNGです。生成は調整込みで5回です。
- [初期デッキ用のドット化処理](../../art/source/_prototypes/2026-12-15-starter-card-art/pixelize.mjs)をカインの配色で使い、[変換条件](../../art/source/cards/art/striker_basic_beheading.json)を記録しました。[採用画像](../../art/source/cards/art/striker_basic_beheading.png)と[配布画像](../../src/Client/public/assets/cards/art/striker_basic_beheading.png)は同一のインデックスカラーPNGです。106 × 80 px、64色、全8,480画素が不透明で、記録した条件から作り直した画像とも全画素が一致しました。
- [初版の原画](../../art/source/_prototypes/2026-12-15-starter-card-art/original/striker_basic_beheading.png)、[今朝の原画](../../art/source/_prototypes/2026-12-18-cain-beheading/original/striker_basic_beheading.png)、[初版のドット絵と設定](../../art/source/_archive/2026-12-18/cards/art/)はそのまま残しました。[今朝のドット絵と設定](../../art/source/_archive/cain-beheading2-20261218/cards/art/)も別途保管し、変更前のGitオブジェクトと一致することを確認しました。
- 素材ビルドは `node tools/art-pipeline/build-assets.mjs cards/art --only striker_basic_beheading` で1件に限定しました。カードの効果、数値、共通の素材一覧に変更はありません。枠内の見え方は[既存のプレビュー](../../tools/art-pipeline/card-art-preview.mjs)で確認しました。実戦画面での確認は行っていません。
- `src/Client` の `node node_modules/typescript/bin/tsc -b --force` と `git diff --cached --check` は通りました。指示どおりテストは実行していません。開発サーバーは5114（PID 78756）、5173（PID 63992）とも作業開始時と同じプロセスで稼働しています。

## 受け渡し

[取り込み用bundle](../../tmp/cain-beheading2-20261218.bundle) は `df8ace95ca05832560c430d5ad2cd671fef1f60e` を基点とする差分です。作業ブランチ `codex/cain-beheading2-20261218` に、原画・配布素材・比較画像と旧版保管のコミット `beda9395`、本報告の計2コミットを収録しています。

元の `.git` はサンドボックス内で読み取り専用のため、同じ作業フォルダを参照する `tmp/cain-beheading2-20261218.git` に作業ブランチを作りました。元のリポジトリからは未コミットの変更として見えます。masterへの直接コミットやpushはしていません。

## 所要時間と使用量の増分

- 日本時間の09時14分03秒から09時22分47秒の集計まで約 **8分44秒** です。報告の保存と最終bundleの作成・取り込み照合は集計外です。
- 週間使用率の表示は **36.0% → 36.0%（増分0.0ポイント）** でした。表示の丸めがあるため、今回単独の消費率は判別できません。
- セッションの初回記録から09時22分27秒の記録まで **2,882,927トークン増**（15,131 → 2,898,058）です。入力2,867,766（うちキャッシュ2,784,218）、出力15,161でした。

<details>
<summary>画像生成の指示文と参照順（全5回）</summary>

### 1　初稿。「攻撃の基本」「防御の基本」の順に参照。

```text
Use case: identity-preserve. Redraw the original masked executioner Cain from these two approved illustrations in a completely NEW scene and pose for his finishing move 断頭. Image 1 (attack) sets the scale of his mask, palette, weapon construction and precise ink and cel painting style. Image 2 (guard) clarifies the hood, shackles and glowing eyes. Output ONE full bleed 4:3 landscape illustration in this series, no layout, no letters.
Catch the split second AFTER Cain has lunged hard to screen LEFT and spun his entire weight into a single swift, neck-high horizontal reaping cut. Low, slightly canted camera looking past the sweeping blade. Strong side-on three-quarter profile facing left, long athletic adult build, torso hinged low, shoulders twisting, one leading knee and waist visible. Show this from farther back than the attack illustration. The small head is just right of center, eyes 36% down the picture. His black plum hood, torn cape and strips of rich crimson lining whip far off to screen RIGHT in the wind of the spin. Two long muscular arms in dark sleeves, black leather gloves gripping the same straight scythe shaft with both hands spaced apart, heavy iron wrist cuffs trailing short broken chains, leather strap across his chest and brown belt.
The scythe is the hero of this picture. Foreshortened riveted gunmetal socket at the LEFT, a single huge elegant hooked crescent of dark polished steel slicing across the foreground at mid-height, with a brilliant razor-thin orange-white cutting edge and one sweeping vermilion afterimage that flashes across the width like a streak of calligraphy. Keep that arc sweeping just BELOW the mask, well above the bottom quarter. Sparse flying embers and flecks of dark ash pulled into its wake. Keep the silhouette very clear. Behind the blade, blue-white moonlight breaks between a few tall ruined gothic pillars on a midnight blue battlement. Cool rim light on the trailing hood, fierce reflected red edge light from below. Dramatic, controlled, lethal.
Match the exact identity in the references. A small plain angular ivory triangular mask tapering to a long point under a low projecting hood. Only 12–14% of image width for the visible mask. Two small round black eye holes with tiny bright red-orange pin lights, the far eye foreshortened. No mouth, no nose or markings. Broad shoulders and long limbs. Match the clean fine black contours, economical angular shadow shapes, faceted painterly highlights and restrained line density of image 1. Clear at thumbnail size with face, hands and cutting edge all in the middle 65% of the image. No close-up, no oversized head or eyes, no chibi, no thick cartoon outlines, no fussy ornament, no second weapon, no victim, no gore, no playing cards or paper of any kind, no text, symbols, UI, frame, borders or watermark.
```

### 2　画角の調整。初稿と「攻撃の基本」の順に参照。

```text
Use case: identity-preserve. Reframe the first illustration as a closer, more powerful action shot. Use image 2 for exact character proportions, scale of face and eyes in the canvas, crisp Japanese fantasy cel painting and value contrast. One full-bleed landscape 4:3 illustration only.
Key change: DOLLY IN on the character in image 1, from a knee shot to a tight belt-up action shot. The whole character is about twice as close, mask now the SAME apparent size as in image 2. Keep his mature wide shoulders, long powerful arms and natural anatomy, absolutely no chibi. The eye lights are getting lost when printed small: turn his head a little toward the viewer while facing LEFT, with BOTH small black sockets clearly visible and two intense orange-red points, on the plain elongated triangular ivory mask. Place eyes at 55% across and 36% down the canvas. Keep deep shadows in the hood and bright scarlet lining.
Keep image 1's low lunging horizontal execution cut to the LEFT, fighting stance, torso tilted forward, tattered cape whipping away to the right, clear cold blue rim light and moonlit ruins. Gloved forward fist with iron shackle and short trailing chain in the left third, rear arm pulling back on the right. Keep the haft rigid and perfectly straight. The huge single scythe blade should sweep in a dynamic shallow arc from its riveted mount on the LEFT across the lower chest, ending on the RIGHT, orange-white edge just 65% down the image so it is well clear of the bottom edge. Give the wrist, metal, cloth folds and blade stronger clear planes of reflected red and lilac light as in image 2. Clean and simple. Let the outer cape and arms extend out of frame. No ground or feet. No face details besides the two small round sockets. No extra weapons, cards, paper, blood, lettering, text, frame, logos or layout.
```

### 3　肩越しの構図。2回目の出力を参照。

```text
Use case: identity-preserve. Illustrate the next move in the action sequence in this reference. An entirely NEW pose and NEW camera angle of this original character. One borderless 4:3 landscape painting. Retain this exact illustrator's style, costume, angular plum-black and scarlet fabric and moonlit blue stone setting.
Rather than holding the weapon across his chest, Cain has SPUN AROUND, his BACK partially toward us. Camera looks past his nearest shoulder at the moment he completes a vicious level scythe slash to the LEFT. The striking silhouette of a masked executioner seen in three-quarter rear view, leaning into the lunge. His hooded head is turned back over his near shoulder looking LEFT down the line of the cut, sharply outlined by cold blue light. Place the MASK left of center at 40% of the width, eyes 37% down, at the same scale as the reference, with its two small round glowing ember eyes visible, white pointed chin, no mouth. His shoulders and the scarlet tattered cloak explode to the upper RIGHT. Mature, long-limbed proportions. Fit his whole torso, bent arm and waist. Black gloves, riveted wrist irons, a few trailing chain links.
Drive the picture with a bold diagonal. One gloved hand pulls the haft in across the body in extreme foreshortening. The massive crescent blade of the scythe swings toward the camera from the RIGHT foreground and carves a single brilliant, slightly tilted, horizontal slash across the ENTIRE picture, cleanly just under the face, cutting the image in two. Large dark steel blade with a riveted mount at the right, a razor edge of hot pale gold, red-hot curving light trail extending beyond the blade tip to the left. Let the slash rise to the left edge, scattering a few red sparks. Keep this streak near 60% image height. Show force and speed, an unmistakable finishing cut. Keep image simple with broad planes of shadow and light and crisp thin ink contours. No idle stance. No frontal pose. No chibi or exaggerated eyes. No cards, no lettering, no paper, no blood, no other characters, no borders, no UI.
```

### 4　奥の手と柄の修正。3回目の出力を参照。

```text
Use case: precise-object-edit. Correct a continuity error in this existing 4:3 illustration. Preserve the dramatic composition, drawing, style, pose and placement exactly. This is a ONE-HANDED scythe swing. The near large gloved hand grips the weapon exactly as shown. ONLY edit the small distant hand and the sky immediately under it at the far right: remove the stray short diagonal rod between the far hand and near hand. Fill that gap with uninterrupted moonlit blue sky. The distant arm is thrown back for balance, its small black gloved hand EMPTY with fingers relaxed and slightly spread. Retain the shackle and short curving chain streaming from that far wrist.
Keep everything else untouched, especially the existing pointed white mask, both tiny red lights in small black sockets, adult body proportions, strong shoulder and forearm, near hand with its horizontal grip, giant red crescent blade slashing across the foreground, flaring crimson cloak, blue moon, ruined arches, dynamic foreshortening, colors, crisp ink and cel-shaded lighting. No additional props, no cards, no paper, no text, no UI. One full bleed landscape 4:3 scene.
```

### 5　手袋の修正と最終仕上げ。4回目の出力を参照。

```text
Use case: precise-object-edit. Make ONE localized anatomy correction to this illustration. The tiny open black gloved hand stretched out in the blue sky on the far right is missing its little finger. Give this distant hand five clearly visible digits naturally spread in silhouette (thumb on left plus four fingers including the little finger on the right). Keep this hand small, elegant and empty. Show the chain securely linked to the metal wrist cuff. Maintain its position and scale.
Preserve the entire rest of the existing artwork as is, including the huge foreground hand gripping the weapon, the two little glowing eyes, the pointed ivory mask, the billowing torn cape, the huge scythe blade, sparks, lighting, colors, style, composition and all proportions. No additional changes. No text, paper, cards or UI. Keep full bleed 4:3 landscape format.
```

</details>
