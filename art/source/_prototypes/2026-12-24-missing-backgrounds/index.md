# 不足背景　全11景

[番号・名前入り選択シート（PNG）](selection.png)　｜　[制作依頼書](../../../../docs/agent-log/2026-12-24-codex-missing-backgrounds.md)

選択シートには規格版を等倍で掲載。上の2段が休憩所・宝物室・イベント、下の段が各層のボス戦。各フォルダに生成時の原画と規格版を保存した。

| 番号 | 名前 | 場面 | 原画 | 規格版 |
|---|---|---|---|---|
| 01 | 休憩所 | 夜の野営で仲間とサモンが焚き火を囲む。 | [1536×1024](01-rest-camp/original.png) | [480×320](01-rest-camp/480x320.png) |
| 02 | 宝箱のマス | 中央の空いた石床に、ゲーム側で光る宝箱を置く。 | [1536×1024](02-treasure-room/original.png) | [480×320](02-treasure-room/480x320.png) |
| 03 | 分かれ道の道標 | 森の三つ又で古い道標に出会う。 | [1536×1024](03-crossroads-signpost/original.png) | [480×320](03-crossroads-signpost/480x320.png) |
| 04 | 呪われた鏡 | 朽ちた壁に立てかけた鏡だけが異界の光を映す。 | [1536×1024](04-cursed-mirror/original.png) | [480×320](04-cursed-mirror/480x320.png) |
| 05 | 行き倒れの荷運び | 街道の脇で力尽きた荷運びと、散らばった荷を見つける。 | [1536×1024](05-fallen-porter/original.png) | [480×320](05-fallen-porter/480x320.png) |
| 06 | 禁じられた書架 | 封じられた書架の前に、紫の光を放つ黒い本が浮かぶ。 | [1536×1024](06-forbidden-archive/original.png) | [480×320](06-forbidden-archive/480x320.png) |
| 07 | 賭博師の卓 | 顔の見えない賭博師と、ろうそくに照らされた賽と賭け駒を挟んで向き合う。 | [1536×1024](07-gamblers-table/original.png) | [480×320](07-gamblers-table/480x320.png) |
| 08 | 囁く宝箱 | 地下の小部屋で、口のような蓋の隙間から光が漏れる。 | [1536×1024](08-whispering-chest/original.png) | [480×320](08-whispering-chest/480x320.png) |
| 09 | 第1層ボス戦 | 森の奥で、巨木と一体になった石門を背に戦う。 | [1672×941](09-boss-forest/original.png) | [640×360](09-boss-forest/640x360.png) |
| 10 | 第2層ボス戦 | 青紫の水晶洞にそびえる玉座の前で戦う。 | [1672×941](10-boss-cave/original.png) | [640×360](10-boss-cave/640x360.png) |
| 11 | 第3層ボス戦 | 溶岩の滝に挟まれた黒曜石の大門の前で戦う。 | [1672×941](11-boss-hell/original.png) | [640×360](11-boss-hell/640x360.png) |

## 組み込み時の目安

- 01 は行動の窓を右に置く。焚き火の足元は規格版で左上からおよそ（179, 222）。周囲は最大8体を配置するための平地。
- 02〜08 は左4割を窓用に暗くした。02 の宝箱は別途重ねる想定。08 の光る箱は背景の一部。
- 07 は「札を描かない」という共通指定を優先し、賽と丸い賭け駒を卓上に置いた。
- 09〜11 は通常戦の森・洞窟・溶岩地帯に対応し、平地の奥端を上から約190pxにそろえた。

## 画像の仕様

内蔵の画像生成ツールで各景を個別に生成。原画は無加工で保存した。規格版は `tools/art-pipeline/pixelize.mjs` で面積平均による縮小と減色を行った不透明の96色パレットPNG。

| 番号 | 原画からの切り出し位置（左上を原点） | 幅×高さ |
|---|---|---|
| 01 | (27, 112) | 1368×912 |
| 02〜08 | (0, 0) | 1536×1024 |
| 09 | (4, 2) | 1664×936 |
| 10・11 | (20, 18) | 1632×918 |

<details>
<summary>画像生成プロンプト（全11景）</summary>

各景とも参照画像なし、背景は不透明。入力は冒頭、共通の画風、場面、構図（該当時）、共通の末尾の順。

### 冒頭（01〜08）

```text
Use case: stylized-concept. One original full-bleed LANDSCAPE 3:2 (1536x1024) pixel art environment background for a medieval fantasy Japanese RPG. Designed on a 480x320 pixel grid.
```

### 冒頭（09〜11）

```text
Use case: stylized-concept. One original full-bleed panoramic LANDSCAPE 16:9 (2048x1152) pixel art boss battlefield for a medieval fantasy Japanese RPG. Designed on a 640x360 pixel grid.
```

### 共通の画風

```text
Art direction: painstaking hand-placed 16-bit fantasy pixel art, crisp square pixel clusters and stepped silhouettes, selective checker dithering, limited 96-color palette, deep ink-indigo shadows, luminous selective highlights, strong layering and atmospheric distance. Clear shapes and quiet patches between details. No smooth digital painting, blur, 3D or photo.
```

### 01 休憩所

```text
Rest stop in a deep forest at night, a large level clearing beneath a canopy of dark blue-green oaks and an opening of starry indigo sky with distant blue hills glimpsed at upper left. One small folded canvas shelter far in the background on the far left. A single modest, vivid gold-orange campfire, a few burning logs in a low ring of stones, just left of center. Critical: base of fire precisely 37 percent across from the left, 69 percent down from the top. Flame occupies about 12 percent of picture height. View from a little above so we see ample flat earth. Broad warm oval of firelight on bare packed dirt from the middle to bottom. Allow space for eight sprites to be placed later: uninterrupted level ground across entire bottom half, ample clear floor in front of, behind and either side of the small fire, no logs or other props except the fire itself. RIGHT 40 percent is quiet deep navy shadow from the forest with no bright features. No people, no animals.
```

### 02 宝箱のマス

```text
An empty ancient stone treasure chamber viewed frontally. In the dim rear wall, a weathered, intricate, low relief of interlocking bronze laurel branches encircling a carved stone sun disc, barely visible, muted and unlit, set between heavy masonry pillars. Very subdued cool slate and petrol blue with old brass. Weak dusty light grazing across the floor from high on the right. A small glinting heap of gold coins solely at the extreme right edge of the frame. Essential: preserve the EMPTY central floor, a broad flat dark expanse of level paving stones covering the entire lower half, perfectly clear to add a separate glowing chest sprite in the game later. Nothing stands on this floor. No chest of any kind, no boxes, no plinth, no spotlight, no scattered coins across the floor, no people. Left 40 percent low-contrast shadowed stone, no focal point there.
```

### 03 分かれ道の道標

```text
A three-way fork of well-trodden ochre dirt trails in an ancient mossy woodland. Slightly elevated wide view. See the three paths distinctly at the junction: one enters from the bottom, one winding away toward a sunlit bend in the middle distance, one leading out at the right. On a little grassy island at 72 percent across stands an unmistakable aged wooden waypost with two weathered plank arrows pointing in different directions, their surfaces completely blank, splintered wood and patches of lichen, tiny fern tufts. Late afternoon slanting light catches the arrow edges and crowns of sunlit yellow-green leaves, receding layers of turquoise foliage. No figures or animals.
```

### 04 呪われた鏡

```text
A large, tall, antique oval full-length mirror leaning against a crumbling wall in a forgotten medieval chamber, its base on dusty flagstones. Frame centered at 72 percent across, entirely visible, slightly tilted, aged gold filigree of curling thorn vines, a few dry roots on the masonry. The surrounding room has dim warm umber, muted burgundy and dark plum tones. Within the mirror glass ONLY, a haunting cold mint-turquoise luminous landscape: a ghostly crescent over a winding river and dark submerged spires under swirling mist. Hard color boundary at the glass: no turquoise outside the mirror. Eerie and enticing. No people or ghosts.
```

### 05 行き倒れの荷運び

```text
A quiet encounter on a winding woodland road. In the RIGHT third of the frame, one exhausted adult medieval porter has collapsed by the roadside, slumped sideways on the ground against his tipped woven carrying basket, head drooping in the crook of his bent arm, boots stretched to the right. Small full-body figure in a rust-red hooded traveling cloak, brown trousers and boots, natural anatomy, alive but exhausted, no injury, no blood. Several cloth-wrapped parcels with rope ties, a rolled blanket and red apples have spilled beside him on the dirt. Frame the human and spilled cargo together entirely within the right half. Honey-colored late sunlight through high tree branches above right, long blue-green shadows, a distant pale winding road and hazy hills. No other figures.
```

### 06 禁じられた書架

```text
A forbidden library alcove. On the right at x=72%, an imposing carved oak bookcase full of aged volumes, locked behind two heavy, clearly legible iron chains crisscrossing diagonally over the books and a single brass padlock. In front of it, ONE black leather-bound volume floating freely in midair, slightly open with its blank cream pages fanned, lit from inside with spectral purple light. A few small violet motes and a lilac pool of light on the floor directly underneath make its levitation clear. Dusty aubergine shadows, brass book corners, gothic tracery, a sense of dangerous curiosity. No writing on any book or page, no people.
```

### 07 賭博師の卓

```text
An invitation to gamble in a dim medieval inn. Viewed by a seated player. On the RIGHT, the far side of a small round oak table, a single mysterious seated gambler in a midnight plum hood with worn golden trim, the entire face concealed in featureless deep shadow, no visible eyes. The figure, table and action all centered at x=72%. Two distinctly cubic ivory dice with dark pips and small stacks of ROUND colored clay betting counters catch the golden light of a melting wax candle in a brass saucer. A worn faded wine-red cloth on the tabletop. Warm amber highlights against dim blue rafters and shadowed beams. No other figures, no hands in foreground. No paper, no rectangular gaming pieces.
```

### 08 囁く宝箱

```text
A tiny subterranean stone chamber, worn low arch and damp blue-green masonry. On the RIGHT at 72 percent of the image width, a squat, old, richly detailed dark wooden treasure chest bound with tarnished brass bands and a clasp, in three-quarter view. The lid is barely open, a long curved narrow gap glowing like a sly whispering mouth with brilliant amber-gold light trickling out. A wisp of golden breath curls up from one corner. Reflected light on a few escaped coins on flagstones by the chest, fine moss in cracks. The box is the one compelling focus, spans about a third of the image. Suggest a mouth ONLY by the shape of the slit. No actual lips, teeth, tongue or eyes, no figures.
```

### 09 第1層ボス戦

```text
In the heart of a primeval emerald forest: a monumental, ancient round-arched stone gate, its carved lintel entwined with two colossal living trees, curtains of ivy hanging from the crown and a dimly luminous green passage beyond. Dappled slanting sunbeams high in the mist, distant blue-green trunks in layers, tiny gold flecks among leaves. Mossy dark teal shadows, fresh yellow-green highlights. The empty arena is a broad, even, lightly mottled olive-brown packed earth clearing shaded by the canopy.
```

### 10 第2層ボス戦

```text
Deep inside a monumental crystalline cavern. An enormous unoccupied dark stone throne on a distant low dais, with a high fan of jagged violet crystal spires rising behind it like a crown. Stalactites overhead, lateral rock arches receding through indigo mist, turquoise-blue geodes on the far left and luminous amethysts on the far right. Creeping cold light, solemn and still. The empty arena is a wide expanse of level subtly cracked matte mauve-purple rock in shadow.
```

### 11 第3層ボス戦

```text
A volcanic citadel at the bottom of the abyss. In the distance a colossal sealed double gate of black iron, pointed arch flanked by serrated obsidian buttresses, heavy chains, and a brilliant thin vertical slit of molten gold at the center. Narrow cataracts of molten lava high on the far side walls, smoldering red smoke against deep crimson-black basalt, ominous ember glow behind architecture. The empty arena is a broad cool dark wine-black flat volcanic floor with subtle texture. No lava, flames or glowing cracks on the arena itself.
```

### 構図（03〜08）

```text
Composition: leave the entire LEFT 40 percent very dark, subdued and low-contrast, a natural continuation of the environment in deep shadow, with no points of light or objects of interest. No hard vertical divide. Keep the focal subject on the RIGHT, comfortably inside the frame and within the middle 70 percent vertically.
```

### 構図（09〜11）

```text
Strict side-view turn-based battle stage layout: straight-on panoramic view. The ground starts on a level horizontal line exactly 52 percent down from the TOP of the image. The entire bottom 48 percent is continuous EMPTY flat walkable land, spanning the full width, low contrast, slightly darker toward bottom edge. No obstacles, foreground framing, ledges, steep perspective, pathways or special effects on this floor. All architecture, steps, rocks and scenery confined to the upper half, the great landmark far behind the arena and centered horizontally. No characters, monsters or creatures.
```

### 共通の末尾

```text
Only the scene itself, edge to edge. No text, lettering, numbers, runes, logos, signatures, watermarks, cards, playing cards, paper tags, UI, borders, panels or vignettes.
```

</details>
