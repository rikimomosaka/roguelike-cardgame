#!/usr/bin/env node
// UI v2「ドットファンタジー」だけで使う背景を作る（2026-12-24〜）。
//   node tools/art-pipeline/v2-places.mjs            … 原画（art/source/v2/）から、表示用（src/Client/public/assets/v2/）を作る（表示用が原画より新しい物は飛ばす。--all で全部）
//   node tools/art-pipeline/v2-places.mjs --adopt    … 下の表で採用した試作の原画を、先に art/source/v2/ へ写す（もうある物は写さない）
//
// 1 枚の絵は、1 つの場面だけで使う（イベントの絵を、ほかの画面へ使い回さない）。どの画面がどの絵を使うかは src/Client/src/v2/world/places.ts と heroPlaces.ts。
//   places/<名前>.png   … 画面・場面ごとの絵。480×320・96 色・不透明
//   showcase/<ID>.png   … 紹介の画面に出る、主人公ごとの絵。480×320・96 色・不透明（ID はキャラクターの ID）
//   events/<ID>.png     … この画面だけの、イベントの絵。480×320・96 色・不透明（ID はイベントの ID。差し替えた絵は、後ろに _2。森の祠は v2-event-backgrounds.mjs が作る）
//   fields/<名前>.png   … 戦いの絵。640×360・96 色・不透明
// 絵を差し替える時は、前の絵が端末に残っていても取り違えないよう、名前も変える。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkSpec, fitCover, quantize, sub } from './lib/pixel.mjs'
import { readPng, writePng } from './png.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const source = path.join(root, 'art/source/v2')
const target = path.join(root, 'src/Client/public/assets/v2')
const SPEC = { places: { w: 480, h: 320 }, showcase: { w: 480, h: 320 }, events: { w: 480, h: 320 }, fields: { w: 640, h: 360 } }
const COLORS = 96

const SCENES = 'art/source/_prototypes/2026-12-24-scene-backgrounds'
const HEROES = 'art/source/_prototypes/2026-12-24-char-backgrounds'
const MISSING = 'art/source/_prototypes/2026-12-24-missing-backgrounds'
const ELITES = 'art/source/_prototypes/2026-12-24-thorn-elite-backgrounds'
const CODEX = 'art/source/_prototypes/2026-12-27-codex-floor'
/** 採用した絵（表示用の名前 → 試作の原画の置き場所）。 */
const ADOPTED = {
  places: {
    glacier: `${SCENES}/06-glacier`, bakery: `${SCENES}/03-bakery`, observatory: `${SCENES}/14-observatory`, dyehouse: `${SCENES}/04-dyehouse`,
    clockworks: `${SCENES}/15-clockworks`, spice_market: `${SCENES}/02-spice-exchange`,
    stone_spires: `${SCENES}/09-karst`, reef: `${SCENES}/08-reef`, canyon: `${SCENES}/10-badlands`,
    sky_isles: `${SCENES}/20-sky-isles`, storm_plain: `${SCENES}/19-storm`,
    airship: `${SCENES}/11-airship`, windmills: `${SCENES}/05-windmills`, flower_road: `${HEROES}/tsukasa`,
    night_camp: `${MISSING}/01-rest-camp`, treasure_room: `${MISSING}/02-treasure-room`,
    // 図鑑（2026-12-27〜）。見ている姿が床に立って見えるよう、床の輪のある資料室を描いた。前の fossils（骨の丘）は、どの画面も使わなくなったので表示用から外した（原画は 2026-12-24-scene-backgrounds/18-fossils に残してある）。
    fossil_hall: `${CODEX}/01-fossil-hall`,
  },
  showcase: {
    default: `${HEROES}/sera`, striker_shion: `${HEROES}/shion`, striker_cain: `${HEROES}/cain`,
    guardian_mireille: `${HEROES}/mireille`, guardian_sylvie: `${HEROES}/sylvie`, guardian_baldo: `${HEROES}/baldo`,
    tactician_yuno: `${HEROES}/yuno`, tactician_theo: `${HEROES}/theo`, tactician_arle: `${HEROES}/arle`,
    enhancer_lyra: `${HEROES}/lyra`, enhancer_ceres: `${HEROES}/ceres`, enhancer_lilith: `${HEROES}/lilith`,
  },
  events: {
    crossroads_signpost: `${MISSING}/03-crossroads-signpost`, cursed_mirror: `${MISSING}/04-cursed-mirror`, fallen_porter: `${MISSING}/05-fallen-porter`,
    forbidden_archive: `${MISSING}/06-forbidden-archive`, gamblers_table: `${MISSING}/07-gamblers-table`, whispering_chest: `${MISSING}/08-whispering-chest`,
    thorn_chalice_2: `${ELITES}/01-thorn-chalice`,
  },
  fields: {
    gate_of_trees: `${MISSING}/09-boss-forest`, crystal_throne: `${MISSING}/10-boss-cave`, molten_gate: `${MISSING}/11-boss-hell`,
    root_hollow: `${ELITES}/02-elite-forest`, amethyst_rift: `${ELITES}/03-elite-cave`, lava_gorge: `${ELITES}/04-elite-hell`,
  },
}
/** 原画の一部だけを使う絵（x・y・幅・高さ）。火の足元や地面の高さが、決めた所に来るように切る。書いていない絵は、真ん中を大きく切る。 */
const CROPS = {
  'places/night_camp': [27, 112, 1368, 912],
  // 原画は 600×320（床の輪の真ん中が (300, 270)）。図鑑の姿の足元（絵の (186, 270) あたり）に輪が来るよう、右寄りの 480 を使う。
  'places/fossil_hall': [114, 0, 480, 320],
  'fields/gate_of_trees': [4, 2, 1664, 936], 'fields/crystal_throne': [20, 18, 1632, 918], 'fields/molten_gate': [20, 18, 1632, 918],
  'fields/root_hollow': [84, 3, 1504, 846], 'fields/amethyst_rift': [52, 4, 1568, 882], 'fields/lava_gorge': [76, 2, 1520, 855],
}

if (process.argv.includes('--adopt')) {
  for (const [kind, pictures] of Object.entries(ADOPTED)) {
    for (const [name, from] of Object.entries(pictures)) {
      const file = path.join(source, kind, `${name}.png`)
      if (fs.existsSync(file)) continue
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.copyFileSync(path.join(root, from, 'original.png'), file)
      console.log(`採用 ${kind}/${name} ← ${from}`)
    }
  }
}

for (const [kind, { w, h }] of Object.entries(SPEC)) {
  const folder = path.join(source, kind)
  if (!fs.existsSync(folder)) continue
  for (const name of fs.readdirSync(folder).filter(each => each.endsWith('.png')).sort()) {
    const from = path.join(folder, name)
    const file = path.join(target, kind, name)
    if (!process.argv.includes('--all') && fs.existsSync(file) && fs.statSync(file).mtimeMs > fs.statSync(from).mtimeMs) continue
    const original = readPng(from)
    const crop = CROPS[`${kind}/${name.slice(0, -4)}`]
    const made = fitCover(crop ? sub(original, ...crop) : original, w, h)
    quantize(made, COLORS)
    const troubles = checkSpec(made, { w, h, colors: COLORS })
    if (troubles.length) throw new Error(`${kind}/${name}: ${troubles.join(', ')}`)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    writePng(file, made, { palette: true })
    console.log(`${path.relative(root, file).replaceAll('\\', '/')} ${Math.round(fs.statSync(file).size / 1024)} KB`)
  }
}
