# 茨の聖杯と強敵戦の背景　全4景

[番号・名前入りの選択シート（PNG）](selection.png)　｜　[制作依頼書](../../../../docs/agent-log/2026-12-24-codex-thorn-elite-backgrounds.md)

選択シートは左上から右へ番号順に、規格版を等倍で掲載。各フォルダに原画と規格版を保存した。

| 番号 | 名前 | 場面 | 原画 | 規格版 |
|---|---|---|---|---|
| 01 | 茨の聖杯 | イベント。茨に覆われた石の祠で、赤い液をたたえた金の杯を見つける。 | [1536×1024](01-thorn-chalice/original.png) | [480×320](01-thorn-chalice/480x320.png) |
| 02 | 巨木の根の下 | 第1層 強敵戦。巨木の根が頭上を覆う深い森で戦う。 | [1672×941](02-elite-forest/original.png) | [640×360](02-elite-forest/640x360.png) |
| 03 | 紫水晶の裂け目 | 第2層 強敵戦。青い光が差す水晶洞の狭い裂け目で戦う。 | [1672×941](03-elite-cave/original.png) | [640×360](03-elite-cave/640x360.png) |
| 04 | 溶岩の狭谷 | 第3層 強敵戦。両側の岩壁から溶岩が流れ落ちる谷で戦う。 | [1672×941](04-elite-hell/original.png) | [640×360](04-elite-hell/640x360.png) |

## 構図と変換

- 01 は祠の内側から台座を望む構図。窓が重なる左4割を暗く空け、杯を右側に置いた。
- 02〜04 は各層の通常戦に合わせて平地の奥端を上から約190pxにそろえた。各景の名前は選択用の仮称。
- 内蔵の画像生成ツールで個別に制作した原画は無加工。規格版は `tools/art-pipeline/lib/pixel.mjs` の `sub`、`fitCover`、`quantize` を使い、以下の範囲から不透明の96色パレットPNGに変換した。

| 番号 | 原画上の左上座標（px） | 切り出し幅×高さ（px） |
|---|---|---|
| 01 | (0, 0) | 1536×1024 |
| 02 | (84, 3) | 1504×846 |
| 03 | (52, 4) | 1568×882 |
| 04 | (76, 2) | 1520×855 |

<details>
<summary>画像生成プロンプトと参照画像</summary>

### 01　茨の聖杯

参照画像は `src/Client/public/assets/v2/events/cursed_mirror.png`。

```text
Use case: stylized-concept. One beautiful full-bleed horizontal 3:2 pixel art fantasy JRPG event background, for a 480x320 game canvas. Attached mirror scene is a reference ONLY for pixel art technique and right-weighted composition with dark empty space on left. Paint a completely new environment and subject, no mirror.
The Thorn Chalice. Close three-quarter view inside a crumbling stone wayside shrine entirely overgrown with sinister living briars. At x=72%, y=46%, one exquisite large GOLDEN CHALICE standing upright on a short carved weathered stone pedestal, under a broken trefoil stone canopy with thick squat supporting pillars smothered in winding thorn vines. Looking slightly down so the bright elliptical pool of ruby-red liquid filling the cup to the brim is unmistakable. A wide hammered gold bowl, fluted delicate stem and broad foot, amber shadows and tiny straw-yellow edge glints. Cup about one third of picture height. Dark twisted burgundy brambles studded with very readable hooked thorns coil around the stone, their pointed shoots visibly reaching from both sides towards the rim, framing the gold silhouette without obscuring the liquid. Subtle reflected crimson on nearby thorns and stone. Cool slant of pale moonlight from a crack over the altar catches the masonry and a few moss-green leaves. Deep petrol blue and dusky teal recesses. Eerie, hushed, a precious temptation.
LEFT 40 percent is a continuous very dark shadowed stretch of the shrine interior with faint low-contrast masonry, no highlights, no objects of interest, no panel. All focus and lighting contained at right. Deliberate SNES-style hand pixel clusters with hard stepped edges, gorgeous limited palette, rich midtones like reference. No smooth painting. No people, animals, mirrors, buildings in a clearing, doors, text, letters, runes, logo, cards, paper, signs, UI, frames, watermark or borders.
```

### 02　巨木の根の下

参照画像は `src/Client/public/assets/backgrounds/battle/battle_forest.png`。

```text
Use case: stylized-concept. Create ONE original full-bleed, wide horizontal 16:9 pixel art JRPG battle background, same game as the attached normal battle scene. The reference image is the strict visual reference for pixel scale, style, camera framing and floor height. Draw an entirely new location deeper into that environment for a dangerous elite encounter. One shade darker, richer colors, closer and more constricted. Hand-placed square pixel clusters, crisp stepped edges, limited palette with luminous accents, readable silhouettes and layered atmospheric depth as in the reference. No smooth illustration, no 3D. Empty environment only, NO characters, monsters, objects for collection, letters, signs, logos, UI, text, cards, borders, symbols, writing or watermarks.
Layout is essential: match the attached battle floor EXACTLY. A nearly straight horizontal seam across the whole frame at y=53% of the picture height (190 in a 640x360 game canvas). ALL the scenery and light sources fit in the upper 53%. The bottom 47% of the image, almost the entire lower half, is one continuous flat, unobstructed dim combat floor reaching from far left edge to far right, subtle low-contrast granular pixel texture, slightly lighter across the middle and grading to very dark in front. Nothing protrudes onto it, no foreground framing, no paths, steps or platforms. Level side-on panoramic view.
Layer 1, forest. A tight hollow beneath enormous interlocking roots in the deep emerald heart of an old forest. Two heavy, mossy trunk bases lean inward, one massive twisted root sweeps from high left across overhead to the right, hung with little vine strands. A slim, irregular opening just off center reveals receding layers of blue-green tree silhouettes in a veil of rich jade mist, mint filtered canopy light. Deep green fern fronds, tiny gold firefly pinpricks and a few yellow-green moss highlights on ridges above the floor line. Intimate and tense. No architecture, no shrine. Flat combat floor of dark umber earth flecked with olive, matching the reference.
```

### 03　紫水晶の裂け目

参照画像は `src/Client/public/assets/backgrounds/battle/battle_cave.png`。

```text
Use case: stylized-concept. Create ONE original full-bleed, wide horizontal 16:9 pixel art JRPG battle background, same game as the attached normal battle scene. The reference image is the strict visual reference for pixel scale, style, camera framing and floor height. Draw an entirely new location deeper into that environment for a dangerous elite encounter. One shade darker, richer colors, closer and more constricted. Hand-placed square pixel clusters, crisp stepped edges, limited palette with luminous accents, readable silhouettes and layered atmospheric depth as in the reference. No smooth illustration, no 3D. Empty environment only, NO characters, monsters, objects for collection, letters, signs, logos, UI, text, cards, borders, symbols, writing or watermarks.
Layout is essential: match the attached battle floor EXACTLY. A nearly straight horizontal seam across the whole frame at y=53% of the picture height (190 in a 640x360 game canvas). ALL the scenery and light sources fit in the upper 53%. The bottom 47% of the image, almost the entire lower half, is one continuous flat, unobstructed dim combat floor reaching from far left edge to far right, subtle low-contrast granular pixel texture, slightly lighter across the middle and grading to very dark in front. Nothing protrudes onto it, no foreground framing, no paths, steps or platforms. Level side-on panoramic view.
Layer 2, crystal cave. A cramped fissure between towering walls of dark indigo rock deep inside the crystal cavern. A long wedge of violet crystals thrusts diagonally from a high shelf on the right, echoing a smaller cluster of icy cobalt crystals at the left. Dark sharp silhouettes of interlocking stalactites above, stepped rock ledges, just a slim jagged cleft at center-left leading back to distant ultramarine luminous haze and scattered crystal pinlights. Few, deliberately placed crisp bright periwinkle edges on deep saturated blue and amethyst facets. A cold ominous stillness. No gate, throne, architecture or giant central crystal. Flat continuous combat floor of dim plum-grey cave stone as in reference.
```

### 04　溶岩の狭谷

参照画像は `src/Client/public/assets/backgrounds/battle/battle_hell.png`。

```text
Use case: stylized-concept. Create ONE original full-bleed, wide horizontal 16:9 pixel art JRPG battle background, same game as the attached normal battle scene. The reference image is the strict visual reference for pixel scale, style, camera framing and floor height. Draw an entirely new location deeper into that environment for a dangerous elite encounter. One shade darker, richer colors, closer and more constricted. Hand-placed square pixel clusters, crisp stepped edges, limited palette with luminous accents, readable silhouettes and layered atmospheric depth as in the reference. No smooth illustration, no 3D. Empty environment only, NO characters, monsters, objects for collection, letters, signs, logos, UI, text, cards, borders, symbols, writing or watermarks.
Layout is essential: match the attached battle floor EXACTLY. A nearly straight horizontal seam across the whole frame at y=53% of the picture height (190 in a 640x360 game canvas). ALL the scenery and light sources fit in the upper 53%. The bottom 47% of the image, almost the entire lower half, is one continuous flat, unobstructed dim combat floor reaching from far left edge to far right, subtle low-contrast granular pixel texture, slightly lighter across the middle and grading to very dark in front. Nothing protrudes onto it, no foreground framing, no paths, steps or platforms. Level side-on panoramic view.
Layer 3, volcanic underworld. A suffocating, narrow volcanic throat at the roots of the lava falls. Angular walls of stacked, fractured black columnar basalt loom inward on both sides. A few thin vertical rivulets of searing orange lava thread down between the columns above the rear edge; a brighter molten cascade left of center disappears behind sharp dark ridges. A narrow central glimpse of distant blood-red smoke with sparse sparks. Deep garnet shadows, near-black obsidian, a few hot amber highlights on the edges of the rocks. Oppressive heat and danger. No architecture, no gates, no buildings. Flat unbroken combat floor of dull wine-black scorched stone with sparse muted dark rust glints like reference; NO glowing lava on the floor.
```

</details>
