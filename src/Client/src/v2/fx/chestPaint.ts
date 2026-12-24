// src/Client/src/v2/fx/chestPaint.ts
// 宝箱を、ドットで打つ。中の物がよいほど、開くまでに何度も跳ね、すき間からもれる光の色が変わっていく。
// 純粋関数だけ（いつ何を鳴らすか・どこに置くかは run/Chest.tsx）。
import { bayer, type Paint } from '../ui/pixelArt'
import { LUCK_TONE, type Luck } from './luck'
import { pack, TONE, type Field, type Tone } from './plot'

/** 絵の大きさ（ドット）と、箱の足元の真ん中。 */
export const CHEST = { width: 104, height: 96, footX: 52, footY: 88 } as const

const inks = (...paints: Paint[]) => paints.map(pack)
const NIGHT = pack('#0b0814')
/** 暗い方から明るい方へ。 */
const WOOD = inks('#2b1310', '#43201a', '#653022', '#8a4a2c', '#b06a3a', '#d49353')
const GOLD = inks('#3d1f0c', '#7d4a17', '#c08428', '#eebb48', '#ffe596', '#fffdea')
const VELVET = inks('#2c0916', '#4f1026', '#7d1d38', '#b23a52')

const HALF = 32
/** 箱の前の面の上の端と、ふたの下の端。 */
const RIM = CHEST.footY - 34
const LID_ROWS = 26

export type ChestPose = {
  /** ふたの開き（0〜1）。 */
  open: number
  /** すき間からもれる光（0〜1）。 */
  leak: number
  tone: Tone
  /** 傾き（ドット。上の端がこれだけ横へずれる）。 */
  lean: number
  /** 跳ねている高さ（ドット）。 */
  hop: number
}

const at = (ramp: readonly number[], index: number) => ramp[Math.max(0, Math.min(ramp.length - 1, Math.round(index)))]
/** くり返しても同じになる乱れ（木目・金貨の並び）。 */
const grain = (x: number, y: number) => {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
  return n - Math.floor(n)
}

/** 金具の帯（縦）。帯の左端からの位置を返す。帯の外は -1。 */
function strap(x: number): number {
  for (const [left, width] of [[-HALF, 6], [-15, 5], [11, 5], [HALF - 6, 6]] as const) if (x >= left && x < left + width) return (x - left) / (width - 1)
  return -1
}

/** 箱の前の面・ふたの表の、木と金具の色。x は真ん中から、v は上の端からの行。 */
function skin(x: number, v: number, plank: number, light: number): number {
  const side = x < -26 ? 0.7 : x > 24 ? -1 : 0
  const band = strap(x)
  if (band >= 0) {
    // 帯には鋲を打つ。
    const rivet = v % 11 === 5 || v % 11 === 6
    return at(GOLD, (band < 0.2 ? 4 : band < 0.7 ? 3 : 1.6) + side * 0.6 + light * 0.5 + (rivet && band > 0.2 && band < 0.7 ? 1.4 : 0))
  }
  const row = v % plank
  if (row === plank - 1) return at(WOOD, 0.4)
  return at(WOOD, (row === 0 ? 4 : 2.8) + side + light + (grain(Math.floor(x / 3), v) > 0.8 ? -0.9 : grain(x, v * 3) > 0.94 ? 0.9 : 0))
}

/** 箱を 1 つ打つ。 */
export function paintChest(field: Field, { open, leak, tone, lean, hop }: ChestPose) {
  const { footX, footY } = CHEST
  const [shine, light, body, deep] = TONE[tone]
  const plot = (x: number, y: number, color: number) => {
    const i = footX + x + Math.round((lean * (footY - y)) / 34)
    const j = y - hop
    if (i >= 0 && j >= 0 && i < field.width && j < field.height) field.out[j * field.width + i] = color
  }
  const veil = (x: number, y: number, color: number, keep: number) => { if (bayer((footX + x) & 3, y & 3) < keep) plot(x, y, color) }

  // 床の影（跳ねている間は小さい）。
  const wide = 40 - hop
  for (let y = -3; y <= 3; y++) for (let x = -wide; x <= wide; x++) {
    if ((x / wide) ** 2 + (y / 3.4) ** 2 <= 1 && bayer((footX + x) & 3, y & 3) < 0.6) field.out[Math.min(field.height - 1, footY + y) * field.width + footX + x] = NIGHT
  }

  const lifting = Math.min(1, open / 0.45)
  const inside = Math.max(0, (open - 0.45) / 0.55)
  const lidRows = Math.round(LID_ROWS - 13 * lifting)
  const lidBottom = Math.round(RIM - 13 * lifting)

  // ---- 開いた後ろに立つ、ふたの裏（天鵞絨の張り）
  if (inside > 0) {
    const rows = Math.round(9 + 21 * inside)
    const bottom = RIM - 8
    for (let v = 0; v <= rows; v++) {
      const y = bottom - v
      const u = v / rows
      const half = Math.round((HALF + 1) - 7 * Math.max(0, (u - 0.62) / 0.38) ** 2)
      for (let x = -half - 1; x <= half + 1; x++) {
        const edge = Math.min(half - Math.abs(x), rows - v)
        const paint = Math.abs(x) > half || v === rows ? NIGHT
          : edge < 1 ? at(GOLD, 4) : edge < 3 ? at(GOLD, x > 12 ? 1.6 : 2.8) : edge < 4 ? at(GOLD, 0.4)
            // 菱形の刺し縫い。下から照らされるので、下ほど明るい。
            : at(VELVET, (1 - u) * 2.6 + ((x + v) % 8 === 0 || (x - v + 800) % 8 === 0 ? -0.9 : 0.3))
        plot(x, y, paint)
      }
    }
  }

  // ---- 口の中（闇 → 光と、金貨の山）
  if (open > 0) {
    for (let y = lidBottom - (inside > 0 ? 0 : 1); y < RIM + 2; y++) {
      for (let x = -HALF + 1; x < HALF; x++) {
        if (inside > 0 && y < RIM - 8) continue
        plot(x, y, NIGHT)
        const rise = RIM + 3 - Math.cos((x / HALF) * 1.5) * (4 + 8 * open) + Math.round(grain(Math.floor(x / 4), 3) * 2)
        if (y >= rise) {
          // 金貨の山: 3 ドットごとに、縁と面を打つ。
          const u = (x + (y & 1 ? 2 : 0) + 100) % 4
          plot(x, y, at(GOLD, u === 0 ? 1.4 : u === 1 ? 4.6 : u === 2 ? 3.4 : 2.6))
        }
        veil(x, y, y < rise ? light : shine, open * leak * (0.7 - (RIM - y) * 0.03))
      }
    }
  }

  // ---- 箱の前の面
  for (let y = RIM; y < footY; y++) {
    const v = y - RIM
    const cut = v > 32 ? 1 : 0
    for (let x = -HALF - 1; x <= HALF; x++) {
      if (x < -HALF + cut || x >= HALF - cut) { plot(x, y, NIGHT); continue }
      const band = v < 4 ? [4.4, 3.4, 2.4, 1][v] : v > 29 ? [3.6, 2.8, 1.8, 0.8][v - 30] : -1
      plot(x, y, band >= 0 ? at(GOLD, band + (x < -24 ? 0.6 : x > 22 ? -0.8 : 0)) : skin(x, v, 10, 0.3 - v * 0.04))
    }
  }
  for (let x = -HALF; x < HALF; x++) plot(x, footY, NIGHT)

  // ---- ふた（閉じている間と、持ち上がる途中）
  if (inside <= 0) {
    for (let v = 0; v < lidRows; v++) {
      const y = lidBottom - lidRows + v
      const u = v / (lidRows - 1)
      const half = Math.round(HALF + 2 - 9 * Math.max(0, 1 - u / 0.34) ** 2)
      const from = Math.round(u * (LID_ROWS - 1))
      for (let x = -half - 1; x <= half; x++) {
        if (x < -half || x >= half || v === 0) { plot(x, y, NIGHT); continue }
        const rim = lidRows - 1 - v
        const paint = rim < 4 ? at(GOLD, [1, 2.4, 3.6, 4.6][rim] + (x < -24 ? 0.4 : x > 22 ? -0.8 : 0))
          : v === 1 ? at(GOLD, 4.4) : v === 2 ? at(GOLD, 2.4)
            : skin(x, from, 8, u < 0.16 ? 1 : u < 0.4 ? 0.9 : 0.4 - u * 0.9)
        plot(x, y, paint)
      }
    }
  }

  // ---- 留め金と、宝石の錠（中の物の色で光る）
  const lock = RIM + (open > 0 ? 2 : -3)
  for (let v = 0; v < (open > 0 ? 10 : 15); v++) {
    for (let x = -7; x < 7; x++) {
      const side = Math.min(x + 7, 6 - x)
      const depth = Math.min(side, v, (open > 0 ? 9 : 14) - v)
      if (side + v < 1 || side + ((open > 0 ? 9 : 14) - v) < 1) continue
      plot(x, lock + v, depth === 0 ? NIGHT : depth === 1 ? at(GOLD, x < 0 ? 4.6 : 2) : at(GOLD, 3 - v * 0.08))
    }
  }
  if (open <= 0) {
    for (let v = 0; v < 9; v++) {
      const reach = v < 5 ? v : 8 - v
      for (let x = -reach - 1; x <= reach; x++) {
        const edge = x === -reach - 1 || x === reach
        plot(x, lock + 3 + v, edge ? NIGHT : leak < 0.05 ? deep : v < 3 && x < 0 ? shine : x < 0 ? light : v > 5 ? deep : body)
      }
    }
  } else {
    for (let v = 0; v < 4; v++) for (let x = -1; x < 1; x++) plot(x, lock + 3 + v, NIGHT)
  }

  // ---- もれる光
  if (leak > 0 && open <= 0) {
    for (let x = -HALF - 1; x <= HALF; x++) {
      if (Math.abs(x) < 7) continue
      plot(x, RIM, leak > 0.3 ? shine : light)
      veil(x, RIM - 1, light, leak * 1.4)
      for (let k = 1; k < 16 * leak + 3; k++) {
        const fade = leak * (1 - k / (16 * leak + 3))
        veil(x, RIM - 1 - k, k < 4 ? light : body, fade * 0.8)
        veil(x, RIM + k, k < 4 ? light : body, fade)
      }
    }
    // 横の角から、外へ抜ける筋。
    for (const side of [-1, 1]) {
      for (let k = 0; k < 20 * leak; k++) {
        const reach = Math.max(0, Math.round((20 * leak - k) * 0.16))
        for (let j = -reach; j <= reach; j++) veil(side * (HALF + 2 + k), RIM - Math.round(k * 0.24) + j, k < 6 ? shine : light, 1 - k / (20 * leak + 1))
      }
    }
  }
  if (open > 0) {
    // 口から立つ光。上ほど広がって薄い。
    for (let k = 0; k < 44; k++) {
      const y = lidBottom - 2 - k
      const half = HALF - 6 + k * 0.4
      for (let x = Math.ceil(-half); x < half; x++) veil(x, y, k < 10 ? shine : k < 24 ? light : body, (1 - k / 44) * 0.5 * leak * (0.6 + 0.4 * Math.cos((x / half) * 1.5)))
    }
  }
}

// ---------------------------------------------------------------- 開くまでの拍

/** 1 度跳ねて震える長さ。よい物ほど、何度も跳ねて、光の色が上がる。 */
export const CHEST_STEP_MS = 520
const LID_MS = 240

/** 開くまでの拍: 段ごとの始まり、息を止める所、開く所、中の物を見せ終わる所。 */
export function chestBeats(luck: Luck) {
  const steps = Array.from({ length: luck + 1 }, (_, i) => i * CHEST_STEP_MS)
  const hold = steps.length * CHEST_STEP_MS
  const open = hold + 180 + luck * 110
  return { steps, hold, open, shown: open + 820 }
}

/** 開け始めてから ms たった時の姿。 */
export function chestPose(ms: number, luck: Luck): ChestPose {
  const { hold, open } = chestBeats(luck)
  const best = LUCK_TONE[luck]
  if (ms >= open) {
    const t = Math.min(1, (ms - open) / LID_MS)
    // 勢いよく開いて、少し戻る。
    const swing = t < 1 ? 1 - (1 - t) ** 3 : 1
    return { open: Math.max(0.05, swing), leak: 1, tone: best, lean: 0, hop: 0 }
  }
  // 開く前に、光が 1 度すっと細くなる（息を止める）。
  if (ms >= hold) return { open: 0, leak: Math.max(0.1, 0.6 - (ms - hold) / 160), tone: best, lean: 0, hop: 0 }
  const step = Math.floor(ms / CHEST_STEP_MS)
  const u = (ms % CHEST_STEP_MS) / CHEST_STEP_MS
  const hop = u < 0.34 ? Math.round(Math.sin((u / 0.34) * Math.PI) * (5 + step * 2)) : 0
  const lean = u < 0.34 ? 0 : Math.sin(u * 46) * (1 - u) * (2.6 + step * 1.4)
  return { open: 0, leak: Math.min(1, 0.4 + step * 0.18 + (u < 0.2 ? 0.2 : 0)), tone: LUCK_TONE[step], lean, hop }
}

/** 開ける前。ときどき、中から押されて小さく揺れる。 */
export function chestIdle(ms: number): ChestPose {
  const u = (ms % 2600) / 2600
  const nudge = u > 0.8 ? Math.sin((u - 0.8) * 180) * (1 - u) * 9 : 0
  return { open: 0, leak: 0.16 + Math.max(0, Math.sin(ms / 420)) * 0.12, tone: 'silver', lean: nudge, hop: 0 }
}
