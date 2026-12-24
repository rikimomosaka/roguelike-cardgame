// src/Client/src/v2/fx/packPaint.ts
// カードパックを、ドットで打つ。袋の地は主人公の色の箔、真ん中の紋は主人公の印。中身がよいかどうかは、袋からは分からない。
// 上の端を横に引くと、引いた所まで裂けてめくれ、口から光がもれる。純粋関数だけ（開け方は run/CardDeal.tsx、描く時は run/CardPack.tsx）。
import { bayer, type Paint } from '../ui/pixelArt'
import { MARKS, type Mark } from './marks'
import { NIGHT, pack, TONE, type Field, type Tone } from './plot'

/** 絵の大きさ（ドット）と、その中の袋。まわりは、めくれた端と光のための余白。 */
export const PACK = { width: 104, height: 136, left: 18, top: 26, w: 68, h: 98 } as const
/** 裂ける線（袋の上の端から）。 */
const SEAM = 14
const MID = PACK.w / 2

const inks = (...paints: Paint[]) => paints.map(pack)
/** 暗い方から明るい方へ。 */
const GOLD = inks('#3D1F0C', '#7D4A17', '#C08428', '#EEBB48', '#FFE596', '#FFFDEA')
/** 口からのぞく、札の縁。 */
const PAPER = inks('#8D7FA8', '#E9E2F6')

const channel = (color: number, shift: number) => (color >>> shift) & 255
/** 2 つの色の間。 */
const mix = (a: number, b: number, t: number) => [0, 8, 16].reduce((made, shift) => made | Math.round(channel(a, shift) + (channel(b, shift) - channel(a, shift)) * t) << shift, 255 << 24) >>> 0
/** 箔の 7 段（暗い方から）。 */
const foils = new Map<Tone, readonly number[]>()
function foilOf(tone: Tone): readonly number[] {
  const known = foils.get(tone)
  if (known) return known
  const [shine, light, body, deep] = TONE[tone]
  const made = [mix(NIGHT, deep, 0.18), mix(NIGHT, deep, 0.52), mix(NIGHT, deep, 0.86), mix(deep, body, 0.45), body, light, shine]
  foils.set(tone, made)
  return made
}

export type PackPose = {
  tone: Tone
  accent: Tone
  mark: Mark
  /** 裂けた割合（0〜1）と、どちらの端から裂いているか。 */
  tear: number
  from: 'left' | 'right'
  /** 口からもれる光（0〜1）。 */
  glow: number
  /** 裂き終わった後、切れ端が飛んで袋が散っていく割合（0〜1）。 */
  gone: number
  /** 照りが斜めに走る位置（0〜1。外では出さない）。 */
  sheen: number
}

/** 印を 4 倍にして、角をならす（1 ドットずつの点のままでは、まわりの細かさと合わない）。 */
function smooth(rows: readonly string[]): readonly boolean[][] {
  let cells = rows.map(row => [...row].map(cell => cell === '#'))
  for (let k = 0; k < 2; k++) {
    const at = (x: number, y: number) => cells[y]?.[x] ?? false
    cells = Array.from({ length: cells.length * 2 }, (_, j) => Array.from({ length: cells[0].length * 2 }, (_, i) => {
      const [x, y] = [i >> 1, j >> 1]
      // 近い方の縦と横の隣が同じで、向かいとは違う時だけ、隣に合わせる。
      const beside = at(x + (i & 1 ? 1 : -1), y)
      const above = at(x, y + (j & 1 ? 1 : -1))
      return beside === above && beside !== at(x - (i & 1 ? 1 : -1), y) && above !== at(x, y - (j & 1 ? 1 : -1)) ? beside : at(x, y)
    }))
  }
  return cells
}
const emblems = new Map<Mark, readonly boolean[][]>()
function emblemOf(mark: Mark): readonly boolean[][] {
  const known = emblems.get(mark)
  if (known) return known
  const made = smooth(MARKS[mark])
  emblems.set(mark, made)
  return made
}

/** 裂け目のぎざぎざ。 */
const JAG = [0, 1, 0, -1, 0, 2, 1, 0, -1, 1, 0, 1, -1, 0, 1, 2, 0]
/** 封の上の端・下の端の刻み。 */
const TEETH = [0, 1, 2, 1]
/** 封の近くに寄るしわ（始まる x・傾き・長さ）。 */
const CREASES = [[7, 0.4, 13], [16, 0.16, 9], [27, -0.1, 12], [41, 0.12, 10], [51, -0.22, 14], [60, -0.42, 11]] as const
/** 紋の下に並ぶ、レアリティの 4 つの宝石。 */
const GEMS = ['silver', 'crystal', 'violet', 'gold'] as const satisfies readonly Tone[]

/** 箔の明るさ（段。0〜6）。左上から光が当たり、真ん中がふくらんで見える。 */
function gloss(x: number, y: number): number {
  const u = (x + 0.5 - MID) / MID
  const v = y / PACK.h
  let level = 2.1 + 1.5 * Math.cos(u * 1.7 + 0.62) - v * 0.7
  // 箔に映り込む、斜めの筋。
  level += 0.55 * Math.sin((x * 0.9 + y) * 0.17) + 0.3 * Math.sin((x * 0.5 - y) * 0.11 + 2)
  for (const base of [SEAM + 1, PACK.h - SEAM - 1]) {
    const away = base < MID ? y - base : base - y
    if (away < 0) continue
    for (const [from, lean, length] of CREASES) {
      if (away > length) continue
      const off = x - (from + lean * away)
      const fade = 1 - away / length
      if (off >= 0 && off < 1) level += 1.7 * fade
      else if (off >= 1 && off < 2.4) level -= 1.5 * fade
    }
  }
  return level
}

/** 真ん中の紋（金の輪の中の、主人公の印）。範囲の外は 0。 */
function medal(x: number, y: number, foil: readonly number[], { mark, accent }: PackPose): number {
  const dx = x + 0.5 - MID
  const dy = y + 0.5 - 45
  const r = Math.hypot(dx, dy)
  if (r > 21) return 0
  if (r > 20) return NIGHT
  if (r > 16) {
    const lit = (-dx * 0.6 - dy * 0.8) / r
    return GOLD[Math.max(0, Math.min(5, Math.round((r > 19 ? 2.2 : r > 17.2 ? 3.4 : 1.6) + lit * 1.7)))]
  }
  if (r > 15) return NIGHT
  const emblem = emblemOf(mark)
  const cell = (px: number, py: number) => emblem[py - 45 + emblem.length / 2]?.[px - MID + emblem[0].length / 2] ?? false
  if (cell(x, y)) {
    // 印は、左上が明るい。
    const [shine, light, body] = TONE[accent]
    return !cell(x - 1, y) || !cell(x, y - 1) ? shine : !cell(x + 1, y) || !cell(x, y + 1) ? body : light
  }
  if (cell(x - 1, y) || cell(x + 1, y) || cell(x, y - 1) || cell(x, y + 1) || cell(x - 1, y - 1)) return NIGHT
  // 印の後ろで、放射の光がうっすら立つ。
  const arm = Math.floor((Math.atan2(dy, dx) / (Math.PI * 2) + 1) * 16) % 2
  return bayer(x & 3, y & 3) < (arm ? 0.62 : 0.16) * (1 - r / 19) ? foil[4] : foil[bayer(y & 3, x & 3) < 0.4 ? 1 : 0]
}

/** 金の細い枠と、角の菱形・下の宝石。範囲の外は 0。 */
function trim(x: number, y: number): number {
  const side = Math.min(x, PACK.w - 1 - x)
  const top = y - (SEAM + 5)
  const bottom = PACK.h - SEAM - 6 - y
  const edge = Math.min(side - 6, top, bottom)
  const corner = Math.abs(side - 6) + Math.min(Math.abs(top), Math.abs(bottom))
  if (corner <= 3) return corner === 3 ? NIGHT : GOLD[corner === 0 ? 5 : corner === 1 ? 4 : 2]
  if (edge === 0) return GOLD[x < MID ? 4 : 3]
  if (edge === 1) return GOLD[1]
  for (const [i, tone] of GEMS.entries()) {
    const off = Math.abs(x - (MID - 15 + i * 10)) + Math.abs(y - 72)
    if (off > 4) continue
    const [shine, light, body, deep] = TONE[tone]
    return off === 4 ? NIGHT : x < MID - 15 + i * 10 && y < 72 ? (off < 2 ? shine : light) : y > 72 ? deep : body
  }
  return 0
}

/** 袋の 1 点の色。袋の外は 0。 */
function skin(x: number, y: number, foil: readonly number[], pose: PackPose): number {
  if (y < 2 - TEETH[(x + 2) & 3] || y >= PACK.h - 2 + TEETH[x & 3]) return 0
  // ふくらんだ分、横が少しだけ引っ込む。
  const puff = Math.round(1.7 * Math.sin(Math.PI * Math.max(0, Math.min(1, (y - SEAM) / (PACK.h - SEAM * 2)))))
  const side = Math.min(x, PACK.w - 1 - x) - puff
  if (side < 0) return 0
  if (side === 0 || y < 3 - TEETH[(x + 2) & 3] || y >= PACK.h - 3 + TEETH[x & 3]) return NIGHT
  const glint = pose.sheen > 0 && pose.sheen < 1 ? Math.abs(x + y * 0.55 - (pose.sheen * 170 - 26)) : 99
  const shade = (level: number) => {
    const lit = level + (glint < 3 ? 3 : glint < 7 ? 1.5 : 0)
    const step = Math.floor(lit)
    return foil[Math.max(0, Math.min(6, step + (bayer(x & 3, y & 3) < lit - step ? 1 : 0)))]
  }
  // 上下の封: 縦の刻みで押してある。
  const seal = y < SEAM - 1 || y > PACK.h - SEAM
  if (seal) return shade(gloss(x, y) * 0.62 + [2.2, 0.9, -0.4][x % 3] - (y === 5 || y === 9 || y === PACK.h - 6 || y === PACK.h - 10 ? 1 : 0))
  if (y === SEAM - 1 || y === PACK.h - SEAM) return foil[0]
  return medal(x, y, foil, pose) || trim(x, y) || shade(gloss(x, y))
}

/** 袋を 1 つ打つ。 */
export function paintPack(field: Field, pose: PackPose) {
  const { left, top, w, h } = PACK
  const foil = foilOf(pose.tone)
  const [shine, light, body] = TONE[pose.accent]
  const flip = pose.from === 'right'
  const plot = (x: number, y: number, color: number, keep = 1) => {
    const i = Math.round(left + x)
    const j = Math.round(top + y)
    if (!color || i < 0 || j < 0 || i >= field.width || j >= field.height) return
    if (keep < 1 && bayer(i & 3, j & 3) >= keep) return
    field.out[j * field.width + i] = color
  }
  /** 裂いた端から数えた列（右から裂く時は、裏返して考える）。 */
  const along = (x: number) => flip ? w - 1 - x : x
  const front = pose.tear * w
  const seamAt = (x: number) => SEAM - 1 + JAG[x % JAG.length]
  const sink = pose.gone * 16
  const keep = 1 - pose.gone

  // ---- 口の中（後ろの面と、札の縁）と、もれる光
  if (pose.tear > 0) {
    for (let x = 2; x < w - 2; x++) {
      const gap = front - along(x)
      if (gap <= 0) continue
      const rim = seamAt(x)
      const wide = Math.min(1, gap / 9)
      for (let k = 0; k < Math.round(3 * wide); k++) plot(x, rim - k + sink, k === 2 ? foil[3] : foil[0], keep)
      if (wide > 0.6 && x > 6 && x < w - 7) for (let k = 0; k < 2; k++) plot(x, rim - k + sink, PAPER[k], keep)
      // 光は口から上へ立ち、裂いている先ほど強い。
      const reach = (10 + 26 * pose.glow) * wide * (0.66 + 0.34 * Math.sin((x / w) * Math.PI))
      for (let k = 1; k < reach; k++) plot(x, rim - k + sink, k < reach * 0.28 ? shine : k < reach * 0.6 ? light : body, (1 - k / reach) * (0.34 + 0.6 * pose.glow))
    }
  }

  // ---- 袋（裂けた所は、線から下だけ）
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const torn = along(x) < front
      if (torn ? y < seamAt(x) : pose.gone > 0 && y < seamAt(x)) continue
      // 裂けた縁は、箔の裏の白い筋が出る。
      plot(x, y + sink, torn && y < seamAt(x) + 1 ? foil[6] : skin(x, y, foil, pose), keep)
    }
  }

  // ---- 切れ端（裂けた所ほど、めくれ上がる）
  if (pose.tear > 0) {
    const turn = flip ? -1 : 1
    for (let x = 0; x < w; x++) {
      const gap = front - along(x)
      if (gap <= 0) continue
      const lift = Math.min(15, (gap / 11) ** 1.7) + pose.gone * 26 - pose.gone ** 2 * 18
      const slide = Math.min(6, gap * 0.08) + pose.gone * 34
      for (let y = 0; y <= seamAt(x); y++) {
        const color = y === seamAt(x) ? foil[6] : skin(x, y, foil, pose)
        // めくれた分だけ、裏へ回って暗くなる。
        plot(x + slide * turn, y - lift, color && gap > 26 && y < SEAM - 2 && (x + y) % 3 === 0 ? foil[1] : color, 1 - pose.gone * 1.2)
      }
    }
    // 裂いている先の、火花。
    if (pose.tear < 1) {
      const tip = flip ? w - front : front
      for (let k = -4; k <= 4; k++) {
        plot(tip + k, SEAM - 1, Math.abs(k) < 2 ? shine : light, 1 - Math.abs(k) * 0.14)
        plot(tip, SEAM - 1 + k, Math.abs(k) < 2 ? shine : light, 1 - Math.abs(k) * 0.14)
      }
    }
  }
}

// ---------------------------------------------------------------- 待っている間

/** 照りが 1 度走ってから、次に走るまで。 */
const SHEEN_MS = 3400
/** 何もしていない時の照りの位置。走っていない間は 0。 */
export function idleSheen(ms: number): number {
  const t = (ms % SHEEN_MS) / 900
  return t < 1 ? t : 0
}
