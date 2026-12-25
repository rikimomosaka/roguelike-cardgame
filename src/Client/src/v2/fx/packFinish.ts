// src/Client/src/v2/fx/packFinish.ts
// カードパックの、いつもと違う袋をドットで打つ。いつもの主人公の袋（packPaint.ts の paintPackBack・paintPackFront）はそのまま使い、ここは替える分だけを持つ。
// 中身で地を替える: ユニバーサル = 夜空の箔と魔法陣（主人公は刷らない。真ん中にロゴが来る）、両方 = 主人公の箔と夜空の箔を斜めに継ぐ。
// 報酬の出所で仕上げを替える: 強敵 = 黒い封に金の箔押し・金の光・金の縁、ボス = 金の封に宝石と王冠・虹の箔。純粋関数だけ（刷るのは run/packFace.ts）。
import { BASE } from '../ui/heroThemes'
import { bayer } from '../ui/pixelArt'
import { MARKS } from './marks'
import {
  depth, foilAt, foilOf, FOOT, inks, metalOf, MID, mix, PACK, PACK_BAND, PACK_CREST, PACK_FOCUS, paintPackBack, RIDGE, shine, step, type PackLook,
} from './packPaint'
import { magicCircle, NIGHT, pack, put, TONE, type Field, type Tone } from './plot'

/** 袋の中身: hero = その主人公のプール、universal = ユニバーサルだけ、mixed = 両方。 */
export type PackContent = 'hero' | 'universal' | 'mixed'
/** 袋の仕上げ: plain = いつもの袋、elite = 強敵に勝った時、boss = ボスに勝った時。 */
export type PackFinish = 'plain' | 'elite' | 'boss'
export type PackDesign = { content: PackContent; finish: PackFinish }
export const PLAIN_PACK: PackDesign = { content: 'hero', finish: 'plain' }

/** ユニバーサルの袋の姿。主人公を選ぶ前の画面と同じ、だれの色でもない姿。 */
export const UNIVERSAL_LOOK: PackLook = BASE
/** ロゴを真ん中に置く袋（ユニバーサル・両方）の真ん中と、そこに描く魔法陣の半径。 */
export const PACK_HEART = { x: MID, y: 95, r: 51 } as const

const { w, h, seam } = PACK

/** 袋の中（上下の封を除いた所）の、全部のドット。 */
function eachBody(visit: (x: number, y: number, at: number) => void) {
  for (let y = seam; y < FOOT; y++) for (let x = 0; x < w; x++) if (depth(x, y) >= 2) visit(x, y, y * w + x)
}
/** 上下の封の、全部のドット（fromEnd = 袋の端から何行目か）。 */
function eachSeal(visit: (x: number, y: number, at: number, fromEnd: number) => void) {
  for (let y = 0; y < h; y++) {
    const fromEnd = Math.min(y, h - 1 - y)
    if (fromEnd >= seam - 1) continue
    for (let x = 0; x < w; x++) if (depth(x, y) >= 2) visit(x, y, y * w + x, fromEnd)
  }
}
/** 色から、その段の番号を引く表。 */
const levelsOf = (ramp: readonly number[]) => new Map(ramp.map((color, level) => [color, level]))
/** 場所ごとに決まる、でたらめな数（0〜1）。 */
function noise(x: number, y: number): number {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

// ---------------------------------------------------------------- 金と宝石

/** 箔押しの金の 6 段（暗い方から）。主人公の金属の色とは別に、どの袋でも同じ金。 */
const GOLD = [mix(NIGHT, pack('#6E3D12'), 0.6), ...inks('#6E3D12', '#B8741C', '#F0AE2A', '#FFDF6B', '#FFF9D0')]
const PEARL = inks('#FFFFFF', '#C9DAFF')

/** 金の爪で留めた、菱形の宝石（half = 真ん中から角まで）。 */
function jewel(field: Field, cx: number, cy: number, half: number, tone: Tone) {
  const [glint, light, body, deep] = TONE[tone]
  for (let dy = -half - 2; dy <= half + 2; dy++) {
    for (let dx = -half - 2; dx <= half + 2; dx++) {
      const d = Math.abs(dx) + Math.abs(dy)
      if (d > half + 2) continue
      const color = d === half + 2 ? NIGHT : d === half + 1 ? GOLD[dx + dy < 0 ? 5 : 3] : dx + dy < -half * 0.4 ? light : dx + dy > half * 0.5 ? deep : body
      put(field, cx + dx, cy + dy, color)
    }
  }
  put(field, cx - Math.ceil(half / 3), cy - Math.ceil(half / 3), glint)
}

/** 宝石の色。金や琥珀の色の主人公は、金の爪と見分けが付くように、差し色を使う。 */
const jewelOf = ({ tone, accent }: PackLook): Tone => tone === 'gold' || tone === 'amber' ? accent : tone

/** 王冠（o 縁、L B M D 金の 4 段、R S 宝石）。 */
const CROWN = [
  '.........o.........',
  '..o.....oRo.....o..',
  '.oSo....oLo....oSo.',
  '.oLo...oLBLo...oLo.',
  'oLBLo..oLBLo..oLBLo',
  'oLBBLooLBBBLooLBBLo',
  'oLBBBLLBBBBBLLBBBLo',
  'oMBBBBBBBBBBBBBBBMo',
  'oDMMMMMMMMMMMMMMMDo',
  'oLRLLLSLLLRLLLSLLLo',
  'oDDDDDDDDDDDDDDDDDo',
  '.ooooooooooooooooo.',
] as const
const CROWN_INK: Readonly<Record<string, number>> = { o: NIGHT, L: GOLD[5], B: GOLD[4], M: GOLD[3], D: GOLD[2], R: TONE.ruby[2], S: TONE.azure[1] }

function crown(field: Field, cx: number, top: number) {
  CROWN.forEach((row, j) => [...row].forEach((cell, i) => {
    if (cell !== '.') put(field, cx - (row.length - 1) / 2 + i, top + j, CROWN_INK[cell])
  }))
}

// ---------------------------------------------------------------- 夜空の箔（ユニバーサル）

/** 夜空の箔の 7 段（暗い方から）。 */
const SKY = inks('#090D2A', '#111747', '#19276A', '#243C98', '#3A62CC', '#6C9CF0', '#B4DCFF')
const STARS = inks('#FFFFFF', '#FFE9A8', '#A9CCFF')

/** 夜空の箔の 1 ドット: 真ん中の魔法陣のあたりが明るく、端は夜の色へ沈む。淡い光が 12 本。 */
function skyAt(x: number, y: number): number {
  const dx = x + 0.5 - PACK_HEART.x
  const dy = y + 0.5 - PACK_HEART.y
  const r = Math.hypot(dx, dy)
  const ray = ((Math.atan2(dy, dx) / (Math.PI * 2) + 1) * 12 + 0.25) % 1 < 0.5 ? 0.34 : -0.34
  return step(SKY, x, y, 4.3 - r / 21 + ray * Math.min(1, r / 30))
}

/** where の所を、夜空の箔にして、星を散らす。 */
function paintNight(field: Field, where: (x: number, y: number) => boolean) {
  eachBody((x, y, at) => { if (where(x, y)) field.out[at] = skyAt(x, y) })
  const free = (x: number, y: number) => y > seam && y < FOOT - 1 && depth(x, y) >= 3 && where(x, y)
  for (let cy = 0; cy * 8 < h; cy++) {
    for (let cx = 0; cx * 8 < w; cx++) {
      const roll = noise(cx, cy)
      if (roll > 0.44) continue
      const x = cx * 8 + 1 + Math.floor(noise(cx + 31, cy) * 6)
      const y = cy * 8 + 1 + Math.floor(noise(cx, cy + 57) * 6)
      if (!free(x, y)) continue
      put(field, x, y, STARS[Math.floor(noise(cx + 7, cy + 3) * STARS.length)])
      // 大きな星は、十字に。
      if (roll < 0.1) for (const [i, j] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (free(i, j)) put(field, i, j, STARS[2])
    }
  }
}

/** 両方入りの袋の、継ぎ目からの距離（ドット。正 = 右下の、夜空の側）。継ぎ目は、右上から左下へ走る。 */
const fromJoin = (x: number, y: number) => ((x + 0.5 - PACK_HEART.x) * 0.8 + (y + 0.5 - PACK_HEART.y)) / Math.hypot(0.8, 1)

// ---------------------------------------------------------------- 豪華な仕上げ

/** 光の筋の、明るい方か（packPaint.ts の箔と同じ 14 本）。真ん中の近くは、筋が無い。 */
function lit(x: number, y: number): boolean {
  const dx = x + 0.5 - PACK_FOCUS.x
  const dy = y + 0.5 - PACK_FOCUS.y
  return Math.hypot(dx, dy) > 22 && ((Math.atan2(dy, dx) / (Math.PI * 2) + 1) * 14 + 0.25) % 1 < 0.5
}

/** 虹の箔の色の並び。 */
const HUES: readonly Tone[] = ['ruby', 'fire', 'gold', 'leaf', 'crystal', 'azure', 'violet']
const RAINBOW = HUES.map(foilOf)
/** 虹の箔: 真ん中のまわりを 1 周する間に、色がひと巡りする。外へ行くほど、少しずつずれる。色の境は、網目で混ぜる。 */
function hueAt(x: number, y: number): readonly number[] {
  const dx = x + 0.5 - PACK_FOCUS.x
  const dy = y + 0.5 - PACK_FOCUS.y
  const turn = ((Math.atan2(dy, dx) / (Math.PI * 2) + 1 + Math.hypot(dx, dy) / 170) % 1) * HUES.length
  const base = Math.floor(turn)
  return RAINBOW[(base + (bayer(x & 3, y & 3) < turn - base ? 1 : 0)) % HUES.length]
}

/** 強敵の封: 黒い漆の地に、金の箔押し（2 本の線と、菱形の並び）。真ん中に宝石を 1 つ。 */
function paintStampedSeal(field: Field, look: PackLook) {
  const [top, bottom] = inks(...look.kit.night)
  const lacquer = [mix(NIGHT, bottom, 0.5), bottom, mix(bottom, top, 0.5), top]
  eachSeal((x, y, at, fromEnd) => {
    const glow = Math.cos(((x + 0.5 - MID) / MID) * 1.8 + 0.6)
    const d = Math.abs(((x - MID) % 12 + 18) % 12 - 6) + Math.abs(fromEnd - 10)
    const stamped = fromEnd === 2 || fromEnd === 18 || (fromEnd > 4 && fromEnd < 16 && (d === 5 || d <= 1))
    field.out[at] = stamped ? step(GOLD, x, y, 3.4 + glow * 1.2) : step(lacquer, x, y, 1.4 + glow)
  })
  for (const y of [10, h - 11]) jewel(field, MID, y, 4, jewelOf(look))
}

/** ボスの封: 磨いた金に、真珠の粒の線。上の封に王冠、下の封に大きな宝石。両脇にも宝石を並べる。 */
function paintJewelSeal(field: Field) {
  eachSeal((x, y, at, fromEnd) => {
    const glow = Math.cos(((x + 0.5 - MID) / MID) * 1.8 + 0.6)
    if (fromEnd === 2 || fromEnd === 18) field.out[at] = x % 3 === 1 ? PEARL[0] : x % 3 === 2 ? PEARL[1] : GOLD[1]
    else field.out[at] = step(GOLD, x, y, 3 + glow * 1.3 + RIDGE[x % 4] * 0.5)
  })
  crown(field, MID, 4)
  jewel(field, MID, h - 11, 4, 'ruby')
  for (const y of [10, h - 11]) {
    for (const side of [-1, 1]) {
      jewel(field, MID + side * 24, y, 3, 'azure')
      jewel(field, MID + side * 44, y, 2, 'leaf')
    }
  }
}

/** 豪華な仕上げの地: 箔の光を金に（ボスは、箔を虹に）、顔の後ろの輪を金に、封を替える。 */
function paintLuxury(field: Field, look: PackLook, finish: PackFinish) {
  const foil = levelsOf(foilOf(look.tone))
  // 金の色の主人公は、金を重ねても変わらないので、白金にする。
  const stamp = foilOf(look.tone === 'gold' || look.tone === 'amber' ? 'silver' : 'gold')
  const metal = levelsOf(metalOf(look.kit))
  eachBody((x, y, at) => {
    const level = foil.get(field.out[at])
    if (level !== undefined) {
      if (finish === 'boss') field.out[at] = hueAt(x, y)[level]
      else if (lit(x, y)) field.out[at] = stamp[level]
      return
    }
    const r = Math.hypot(x + 0.5 - PACK_FOCUS.x, y + 0.5 - PACK_FOCUS.y)
    const ring = r >= 41 && r <= 51 ? metal.get(field.out[at]) : undefined
    if (ring !== undefined) field.out[at] = GOLD[ring]
  })
  if (finish === 'boss') paintJewelSeal(field)
  else paintStampedSeal(field, look)
}

// ---------------------------------------------------------------- 袋ごとの地と、縁の飾り

/** 袋の地（主人公の絵とロゴは、この上に刷る）。look = その主人公の姿（ユニバーサルの袋では、使わない）。 */
export function paintPackGround(field: Field, look: PackLook, { content, finish }: PackDesign) {
  const own = content === 'universal' ? UNIVERSAL_LOOK : look
  paintPackBack(field, own)
  if (content === 'universal') paintNight(field, () => true)
  if (content === 'mixed') {
    // 主人公の側は、顔の後ろの輪を外して、箔だけにする（真ん中には、ロゴと魔法陣が来る）。
    const foil = foilOf(look.tone)
    const rows = MARKS[look.mark]
    eachBody((x, y, at) => { if (fromJoin(x, y) <= 0) field.out[at] = foilAt(foil, rows, x, y) })
    paintNight(field, (x, y) => fromJoin(x, y) > 0)
    eachBody((x, y, at) => {
      const far = fromJoin(x, y)
      if (far > -1 && far <= 1) field.out[at] = GOLD[far > 0 ? 2 : 4]
    })
    // 下の封は、ユニバーサルの袋と同じ銀。
    const [from, to] = [levelsOf(metalOf(look.kit)), metalOf(UNIVERSAL_LOOK.kit)]
    eachSeal((_x, y, at) => {
      const level = y > FOOT ? from.get(field.out[at]) : undefined
      if (level !== undefined) field.out[at] = to[level]
    })
  }
  if (finish !== 'plain') paintLuxury(field, own, finish)
  if (content !== 'hero') magicCircle(field, PACK_HEART.x, PACK_HEART.y, PACK_HEART.r, { tone: 'gold', turn: 0.3, star: [6, 2] })
}

/** 豪華な袋の、縁の飾り（絵の手前。帯・照り・しわの下に入れる）: 両脇の金の細い縁と、上の 2 つの角の宝石。 */
export function paintPackTrim(field: Field, look: PackLook, { content, finish }: PackDesign) {
  if (finish === 'plain') return
  eachBody((x, y, at) => {
    const inside = depth(x, y)
    if (inside === 2) field.out[at] = step(GOLD, x, y, 4.2 + 0.8 * Math.sin(y / 9))
    else if (inside === 3) field.out[at] = GOLD[2]
  })
  const half = finish === 'boss' ? 3 : 2
  const tone = finish === 'boss' ? 'ruby' : jewelOf(content === 'universal' ? UNIVERSAL_LOOK : look)
  for (const x of [half + 8, w - 1 - (half + 8)]) jewel(field, x, seam + half + 7, half, tone)
}

/** 豪華な袋の、名前の帯の縁（帯を打った後に重ねる）。紋の右からを、金にする。 */
export function paintPackBandTrim(field: Field, { finish }: PackDesign) {
  if (finish === 'plain') return
  for (let y = PACK_BAND.top; y <= PACK_BAND.bottom; y++) {
    const edge = Math.min(y - PACK_BAND.top, PACK_BAND.bottom - y)
    if (edge !== 1 && edge !== 2) continue
    for (let x = PACK_CREST.left + PACK_CREST.size + 2; x < w; x++) {
      if (depth(x, y) >= 2) field.out[y * w + x] = edge === 1 ? step(GOLD, x, y, 4.4 + 0.6 * Math.cos(x / 14)) : GOLD[2]
    }
  }
}

/** 口からもれる光と、開けた時の火花の色。 */
export const packTone = (look: PackLook, { content, finish }: PackDesign): Tone => finish === 'boss' ? 'gold' : content === 'universal' ? UNIVERSAL_LOOK.tone : look.tone

// ---------------------------------------------------------------- 待っている間

/** 豪華な袋の上で、ときどきまたたく光（ms = 袋が出てから。強敵 3 つ、ボス 6 つ）。袋の形には、重ねる側が合わせる。 */
export function paintGlints(field: Field, ms: number, finish: PackFinish) {
  const count = finish === 'boss' ? 6 : finish === 'elite' ? 3 : 0
  for (let k = 0; k < count; k++) {
    const period = 1500 + k * 260
    const at = ms + k * 470
    const t = (at % period) / 520
    if (t >= 1) continue
    const cycle = Math.floor(at / period)
    const x = PACK.left + 8 + Math.floor(noise(k * 7 + 1, cycle) * (w - 16))
    const y = PACK.top + 6 + Math.floor(noise(cycle, k * 13 + 5) * (h - 12))
    const reach = 1 + Math.round(5 * Math.sin(Math.PI * t))
    for (let i = -reach; i <= reach; i++) {
      const color = shine(Math.abs(i) * 2 < reach ? 1 : 0.7)
      put(field, x + i, y, color)
      put(field, x, y + i, color)
    }
    if (reach > 3) for (const [i, j] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) put(field, x + i, y + j, shine(0.7))
  }
}
