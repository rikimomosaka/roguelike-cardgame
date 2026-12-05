// イベントの背景を PixelLab で 480×320 のドット絵として生成する（2026-12-05）。1 イベント 1 枚（ほかのイベントの絵を借りない）。
// 結果は art-work/events/pl/<イベント ID>_s<seed>.png（art-work は git 管理外）。選んだものを
// art/source/backgrounds/events/<ID>.png に置き、横の <ID>.json に "mode": "native" を書いて build-assets.mjs backgrounds/events。
//   node tools/art-pipeline/gen-event-backgrounds.mjs [--seed N] [イベント ID ...]
// 指示文の決まりは docs/art/backgrounds-prompts.md（主役は中央からやや上、下 3 分の 1 は影、光源 2 つ、文字・枠なし）。
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'

const STYLE = 'src/Client/public/assets/backgrounds/battle/battle_forest.png::pixel art style, palette mood, level of detail and lighting to match'
const HEAD = 'Detailed pixel art game background, RPG scene.'
const TAIL = 'Slightly angled, asymmetric composition with the main subject slightly off center and a large dark object in one foreground corner for depth. The bottom third is shadowy ground. Two light sources with color contrast; lit areas contrast with deep shadow. Rich detail, crisp pixels, no noise. Full-bleed scene to all four edges, nothing transparent. No text, no letters, no UI, no buttons, no frame, no border, no vignette.'

const EVENTS = {
  // 錬金術師の工房: 煙の立ちこめる工房で、錬金術師が瓶を並べている。
  alchemist_workshop: 'Inside a cluttered alchemist workshop in a stone cellar. A long wooden workbench crowded with glass flasks and bottles of glowing green and amber liquid, a bubbling copper still with coiled tubes, a small furnace with orange embers, shelves of jars and dried herbs hanging from the beams. Thin colored smoke drifts under the ceiling. Behind the bench stands a hooded old alchemist in a stained apron, face in shadow, arranging bottles. Dark brown and teal palette with warm orange fire and green potion glow. Curious, slightly smoky mood. Only the alchemist, no other characters.',
  // 盗賊の待ち伏せ: 茂みから刃物を持った男が現れた。
  bandit_ambush: 'A narrow forest road at dusk blocked by a fallen log. From the thick bushes at the roadside a masked bandit in a ragged dark cloak steps out holding a curved knife that glints, another shadowy figure half hidden behind a tree. A dropped lantern on the road gives warm light, cold blue twilight between the trunks. Dark green and brown palette with a warm lantern glow and cold steel highlights. Tense, threatening mood. Only the bandits, no animals.',
  // 分かれ道の道標: 三つに分かれた道の真ん中に、古い道標が立っている。触れると微かに温かい。
  crossroads_signpost: 'A lonely crossroads on a misty moor where a dirt road splits into three paths leading into different distances: one toward dark woods, one toward far hills, one down into fog. In the middle stands an old weathered wooden signpost with three blank worn boards, faintly glowing with a soft warm amber light at its base. Tall dry grass, a few standing stones, a pale sunset sky behind low clouds. Muted grey-green and violet palette with warm amber glow. Quiet, uncertain mood. No characters, no animals.',
  // 呪われた鏡: 埃をかぶった姿見が、こちらとは違う顔で微笑んでいる。
  cursed_mirror: 'A forgotten chamber draped with torn dusty sheets over old furniture. In the middle stands a tall ornate standing mirror with a tarnished silver frame, its glass glowing with an eerie pale violet light and a faint blurred smiling silhouette inside the reflection. Cobwebs, a cracked tiled floor, a single candle burning on a small table beside it. Dark grey and deep purple palette with violet mirror glow and a small warm candle flame. Uncanny, tempting mood. No characters outside the mirror, no animals.',
  // 賭博師の卓: 道端の卓で、片目の男がサイコロを転がしている。
  gamblers_table: 'A roadside gambling table at night under a crooked wooden awning beside an old stone wall. On the worn table lie dice, a leather dice cup, playing chips and small piles of coins, lit by a hanging oil lantern. Behind the table sits a one-eyed gambler with an eyepatch and a wide-brimmed hat, grinning, one hand rolling dice. Barrels and a crate beside the table, a dark road and starry sky behind. Dark blue and brown palette with warm lantern orange and glints of gold. Sly, inviting mood. Only the gambler, no other characters.',
  // 古の修練場: 打ち捨てられた修練場に、使い込まれた木人と的が残っている。
  training_ground: 'An abandoned old training yard surrounded by a broken wooden palisade at the foot of a hill. Worn wooden training dummies with deep cuts and dents, straw archery targets bristling with old arrows, a weapon rack with wooden practice swords, a hard-trodden dirt floor with weeds growing through. Late afternoon sun slants across the yard, long shadows, dust in the light, a torn faded banner on a pole. Earthy brown and ochre palette with warm sunlight and cool blue shadows. Quiet, disciplined mood. No characters, no animals.',
  // 囁く宝箱: 通路の奥に、鍵のかかっていない宝箱。蓋の隙間から金色の光と囁き。
  whispering_chest: 'A dead-end stone dungeon corridor. On a low stone step sits an old iron-bound wooden treasure chest with its lid slightly ajar, bright golden light and a thin curl of purple mist spilling out of the gap, a few gold coins scattered on the floor in front of it. Cracked flagstones, old chains on the wall, a dim blue torch far behind. Dark stone grey and deep blue palette with strong golden glow and a hint of violet. Tempting, uneasy mood. No characters, no animals.',
  // 禁じられた書架: 鎖で封じられた書架。一冊だけ鎖の外れた黒い本が開いている。
  forbidden_archive: 'A sealed section deep inside an old library vault. A tall dark bookshelf wrapped in heavy iron chains and padlocks, with one broken chain hanging loose. On a stone lectern in front of it lies a single open black book whose pages give off a cold violet glow, faint glowing glyph-like motes rising from it. An ordinary shelf of plain brown books to the side lit by a small warm candle. Dust, an iron gate half open. Dark brown and black palette with violet glow and warm candlelight. Forbidden, hushed mood. No characters, no animals.',
  // 悪夢の寝台: 打ち捨てられた小屋に、不自然なほど整えられた寝台が一つ。
  nightmare_bed: 'Inside a ruined abandoned room with a collapsed ceiling corner, peeling walls and dead leaves on the floor. In the middle stands one single unnaturally neat bed with clean white sheets, a smooth pillow and a folded blanket, lit by a shaft of pale moonlight from a broken window. A small bedside table with a faintly glowing violet candle, dark shapes like shadowy hands creeping along the far wall. Dark blue-grey palette with cold moonlight and a sickly violet glow. Inviting but deeply unsettling mood. No characters, no animals.',
  // 行き倒れの荷運び: 道端に荷運びが座り込んでいる。背の大きな荷は、鎖で体に括り付けられている。
  fallen_porter: 'A dusty mountain roadside in the evening. An exhausted porter in worn travel clothes sits slumped against a milestone, an enormous bundle of crates and sacks strapped to the back with heavy iron chains, head lowered so the face is hidden by a hood. A walking staff lies on the ground, a small dying campfire beside the road, rocky slopes and a winding road fading into orange dusk haze. Dusty brown and grey palette with warm sunset orange and a faint cold violet glint on the chains. Weary, pitiful mood. Only the porter, no other characters, no animals.',
  // 茨の聖杯: 茨に覆われた台座に、赤い液体をたたえた杯。茨はゆっくりと蠢いている。
  thorn_chalice: 'A small roofless ruined chapel overgrown with thick dark thorny brambles. On a stone pedestal in the middle stands an ornate golden chalice filled with glowing crimson liquid, thorn vines coiling around the pedestal and curling toward the cup, a few dark red roses among the thorns. A beam of pale light falls through the broken roof onto the chalice, fallen stone blocks around. Dark green and grey palette with crimson glow and pale silver light. Sacred yet dangerous mood. No characters, no animals.',
}

const args = process.argv.slice(2)
const seedIndex = args.indexOf('--seed')
const seed = seedIndex >= 0 ? args.splice(seedIndex, 2)[1] : '1'
fs.mkdirSync('art-work/events/pl', { recursive: true })
for (const [id, desc] of Object.entries(EVENTS)) {
  if (args.length && !args.includes(id)) continue
  const out = `art-work/events/pl/${id}_s${seed}.png`
  if (fs.existsSync(out)) { console.log('skip', id); continue }
  try {
    execFileSync('node', ['tools/art-pipeline/pixellab.mjs', 'gen2', '--bg', '--w', '480', '--h', '320', '--colors', '64', '--seed', seed,
      '--style', STYLE, '--desc', `${HEAD} ${desc} ${TAIL}`, '--out', out], { stdio: 'pipe' })
    console.log('ok', id)
  } catch (error) {
    console.log('FAILED', id, String(error.stderr ?? error.message).slice(0, 300))
  }
}
console.log('done')
