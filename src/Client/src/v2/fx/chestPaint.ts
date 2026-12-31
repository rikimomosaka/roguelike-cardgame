// src/Client/src/v2/fx/chestPaint.ts
// 宝箱を、ドットで打つ。中の物がよいほど、開くまでに何度も跳ね、すき間からもれる光の色が変わっていく。
// 純粋関数だけ（いつ何を鳴らすか・どこに置くかは run/Chest.tsx）。
import type { ChestDesign } from '../../presentation/actScenery'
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

const IRON = inks('#191824', '#35313a', '#545568', '#808391', '#adb7bd', '#e4ebd9')
const BRONZE = inks('#271820', '#582821', '#934528', '#ba6534', '#dd9155', '#f8c481')
const MOSS = inks('#152326', '#274331', '#477335', '#82953e', '#afc650')
const CORD = inks('#341223', '#811629', '#c72b27', '#fc6741', '#ffbf86')
const QUARTZ = inks('#161531', '#302b5a', '#394d99', '#378fba', '#74d9dc', '#d5fff7')
const CINDER = inks('#211527', '#4d1d29', '#ac351e', '#eb622d', '#ffb247')
const HALF = 35
/** 箱の前の面の上の端と、ふたの下の端。 */
const RIM = CHEST.footY - 34
const LID_ROWS = 31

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

/** 丸いふたと前板。端を斜めに落として、右の小口を暗くする。 */
function skin(design: ChestDesign, x: number, v: number, plank: number, light: number): number {
  const d = Math.abs(x)
  const side = d >= 30 ? (x < 0 ? 0.3 : -1.7) : (x < 0 ? 0.2 : -0.3)
  if (design === 'shrine') {
    if (d >= 29) return at(CORD, (d === 29 || d === 34 ? 3 : 1) + side)
    if (d >= 17 && d < 22) return at(CORD, d === 17 || d === 21 ? 0 : (v + x + 80) % 4 === 0 ? 4 : 2)
    const warp = (Math.floor((x + 40) / 4) + Math.floor(v / 3)) % 2 === 0
    return at(WOOD, (warp ? [4, 3, 1][v % 3] : [2, 3, 3, 1][(x + 40) % 4]) + light + side)
  }
  if (design === 'cave') {
    const facet = (d + Math.floor(v / 2)) % 13
    if (d >= 24 && d <= 27) return at(GOLD, d - 23 + side)
    return at(QUARTZ, (facet < 2 ? 3 : facet < 8 ? 2 : 1) + side + light * 0.62)
  }
  if (design === 'hell') {
    const ridge = (d + v) % 11
    const crack = Math.abs(d - (16 + Math.floor(v / 3) + [2, 1, 0, -1, 0, 1][v % 6]))
    if (crack <= 1) return at(CINDER, crack === 0 ? 3 : 1)
    return at(IRON, side + (ridge === 0 ? 2 : ridge < 5 ? 1 : 0) + light * 0.6)
  }
  const band = d >= 24 ? d - 24 : d - 13
  if (band >= 0 && band < 7) {
    if (band === 0 || band === 6) return NIGHT
    const metal = design === 'forest' ? IRON : GOLD
    const stud = Math.abs(v % 13 - 6) + Math.abs(band - 3)
    if (stud <= 1) return at(metal, v % 13 <= 6 ? 5 : 0)
    const bevel = x < 0 ? 6 - band : band
    return at(metal, [0, 4, 3, 2.7, 2.3, 1][bevel] + light + side)
  }
  const row = v % plank
  if (row === plank - 1) return WOOD[0]
  const streak = grain(Math.floor((x + 42) / 6), v)
  return at(WOOD, (row === 0 ? 4 : row === 1 ? 3 : 2.6) + side + light + (streak - 0.5) * 1.7)
}

type Plot = (x: number, y: number, color: number) => void

/** 箱を 1 つ打つ。 */
export function paintChest(field: Field, pose: ChestPose, design: ChestDesign = 'basic', shell?: Uint32Array | null) {
  const { open, leak, tone, lean, hop } = pose
  const city = design === 'kyoshoku' ? shell : null
  const metal = design === 'forest' || design === 'cave' ? IRON : design === 'hell' ? BRONZE : GOLD
  const lidHeight = { basic: LID_ROWS, forest: 28, cave: 24, hell: 29, shrine: 20, kyoshoku: 30 }[design]
  const { footX, footY } = CHEST
  const [shine, light, body] = TONE[tone]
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

  // 縁を受ける左右の鋳金の脚。床に触れる行は変えない。
  if (!city) for (const sign of [-1, 1]) {
    for (let v = 0; v <= 9; v++) {
      const width = v < 5 ? 7 - Math.floor(v / 2) : 5 + Math.floor((v - 5) / 2)
      for (let x = -width; x <= width; x++) {
        const edge = Math.abs(x) === width || v === 9
        plot(sign * 26 + x, footY - 9 + v, edge ? NIGHT : at(metal, (v === 6 ? 4 : v < 5 ? 1 : 2) - x * 0.23))
      }
    }
  }

  const lifting = Math.min(1, open / 0.45)
  const inside = Math.max(0, (open - 0.45) / 0.55)
  const lidRows = Math.round(lidHeight - (lidHeight - 12) * lifting)
  const lidBottom = Math.round(RIM - 13 * lifting)

  // ---- 開いた後ろに立つ、ふたの裏（天鵞絨の張り）
  if (inside > 0) {
    const rows = Math.round(9 + (lidHeight - 10) * inside)
    const bottom = RIM - 8
    for (let v = 0; v <= rows; v++) {
      const y = bottom - v
      const u = v / rows
      const half = Math.round((HALF + 1) - 7 * Math.max(0, (u - 0.62) / 0.38) ** 2)
      for (let x = -half - 1; x <= half + 1; x++) {
        const edge = Math.min(half - Math.abs(x), rows - v)
        const paint = Math.abs(x) > half || v === rows ? NIGHT
          : edge < 1 ? at(metal, 4) : edge < 3 ? at(metal, x > 12 ? 1.6 : 2.8) : edge < 4 ? at(GOLD, 0.4)
            : city ? at(QUARTZ, edge === 5 || Math.abs(x) === 26 ? 4 : (1 - u) * 2)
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

  const lid = { lidHeight, lidRows, lidBottom, inside }
  if (city) paintCityShell(plot, city, lid, pose)
  else paintShell(plot, design, metal, lid, pose)

  // ---- もれる光
  if (leak > 0 && open <= 0) {
    for (let x = -HALF - 1; x <= HALF; x++) {
      if (Math.abs(x) <= 10) continue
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

type Lid = { lidHeight: number; lidRows: number; lidBottom: number; inside: number }

/** 外装は閉じた状態で足元が (52,88)、継ぎ目が y=54。錠は解錠時に前板へ下りる。 */
function paintCityShell(plot: Plot, pixels: Uint32Array, { lidHeight, lidRows, lidBottom, inside }: Lid, { tone, open, leak }: ChestPose) {
  const { width, footX, footY } = CHEST
  const row = (src: number, y: number) => {
    for (let x = 0; x < width; x++) {
      const color = pixels[src * width + x]
      if (color) plot(x - footX, y, color)
    }
  }
  for (let y = RIM; y <= footY; y++) row(y, y)
  if (inside <= 0) {
    for (let v = 0; v < lidRows; v++) {
      row(RIM - lidHeight + Math.floor(v * lidHeight / lidRows), lidBottom - lidRows + v)
    }
  }
  if (open > 0) {
    for (let y = RIM + 1; y <= RIM + 21; y++) {
      for (let x = -10; x < 10; x++) plot(x, y, pixels[(y - 10) * width + footX + x])
    }
  }
  // 錠の芯にも既存の銀・水晶・紫・金の順で光が入る。
  if (leak > 0.3) for (let y = -5; y <= 5; y++) {
    for (let x = -5; x <= 5; x++) {
      if (Math.abs(x) + Math.abs(y) <= 5) plot(x, RIM + (open > 0 ? 11 : 1) + y, TONE[tone][x + y < 0 ? 0 : 2])
    }
  }
}

function paintShell(plot: Plot, design: ChestDesign, metal: number[], { lidHeight, lidRows, lidBottom, inside }: Lid, { tone, open, leak }: ChestPose) {
  const { footY } = CHEST
  const [shine, light, body, deep] = TONE[tone]
  // ---- 箱の前の面
  for (let y = RIM; y <= footY - 6; y++) {
    const v = y - RIM
    const cut = v < 5 || v > 23 ? -2 : 0
    for (let x = -HALF + cut - 1; x <= HALF - cut; x++) {
      if (x < -HALF + cut || x >= HALF - cut) { plot(x, y, NIGHT); continue }
      const band = v < 4 ? [4.4, 3.4, 2.4, 1][v] : v >= 24 ? [4, 3, 2, 1, 0][v - 24] : -1
      plot(x, y, band >= 0 ? at(metal, band + (x < -24 ? 0.6 : x > 22 ? -0.8 : 0)) : skin(design, x, v, 10, 0.3 - v * 0.04))
    }
  }
  for (let x = -HALF - 2; x < HALF + 2; x++) plot(x, footY - 5, NIGHT)

  // ---- ふた（閉じている間と、持ち上がる途中）
  if (inside <= 0) {
    for (let v = 0; v < lidRows; v++) {
      const y = lidBottom - lidRows + v
      const u = v / (lidRows - 1)
      const slope = design === 'shrine' ? Math.max(0, 5 - v)
        : design === 'cave' ? Math.max(0, 14 - v) : design === 'hell' ? Math.max(0, 11 - v * 2)
          : 13 * Math.max(0, 1 - u / 0.52) ** 2
      const half = Math.round(HALF + 2 - slope)
      const from = Math.round(u * (LID_ROWS - 1))
      for (let x = -half - 1; x <= half; x++) {
        if (x < -half || x >= half || v === 0) { plot(x, y, NIGHT); continue }
        const rim = lidRows - 1 - v
        const paint = rim < 4 ? at(metal, [1, 2.4, 3.6, 4.6][rim] + (x < -24 ? 0.4 : x > 22 ? -0.8 : 0))
          : v === 1 ? at(metal, 4.4) : v === 2 ? at(metal, 2.4)
            : skin(design, x, from, 8, u < 0.21 ? 1.2 : u < 0.32 ? 1.8 : 0.8 - u * 2)
        plot(x, y, paint)
      }
    }
  }

  // 口の上下は空けておき、光の段階が装飾に埋もれないようにする。
  const crown = inside > 0 ? RIM - 8 - Math.round(9 + (lidHeight - 10) * inside) : lidBottom - lidRows
  for (const sign of [-1, 1]) {
    if (design === 'forest') {
      // 苔の房と垂れ下がる蔓。開くと房はふたと一緒に奥へ動く。
      for (let i = 0; i < 28; i++) {
        const x = sign * (i + 3)
        const y = crown + Math.max(0, i - 18) - Math.round(grain(i >> 1, sign) * 4)
        const length = 5 + Math.round(grain(i >> 1, 3) * 5) + (i === 24 || i === 20 ? 6 : 0)
        for (let j = 0; j < length; j++) {
          plot(x, y + j, j === 0 || j === length - 1 ? NIGHT : at(MOSS, 4 - j / 2 + grain(i, j)))
        }
      }
      for (let v = 0; v < 13; v++) {
        plot(sign * 36, 58 + v, MOSS[2])
        plot(sign * (37 + (v % 4 === 0 ? 1 : 0)), 58 + v, MOSS[v % 4])
      }
    } else if (design === 'shrine') {
      // 組紐の結び目と、金の房。
      for (let v = 0; v < 22; v++) {
        const width = v < 9 ? 5 - Math.abs(v - 4) : v < 13 ? 1 : 2 + Math.floor((v - 13) / 3)
        for (let x = -width; x <= width; x++) {
          const ink = v === 13 || v === 14 ? GOLD : CORD
          plot(sign * 19 + x, RIM + 1 + v, Math.abs(x) === width ? NIGHT : at(ink, 3 - (x & 1) - x / 3))
        }
      }
      if (inside <= 0) for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) {
        plot(sign * i, lidBottom - 7 - Math.round(i * i / 160) + j, at(CORD, (i + j) % 4))
      }
    } else if (design === 'hell' || design === 'cave') {
      // 水晶の群晶、または外へ曲がる角。胴にも一対を受ける。
      const ice = design === 'cave'
      for (const [base, x0, size] of [[crown + 12, 21, ice ? 22 : 18], [crown + 17, 30, ice ? 17 : 26], [79, 29, ice ? 17 : 21]]) {
        for (let v = 0; v <= size; v++) {
          const t = v / size
          const mid = x0 + Math.round(ice ? 5 * t : 10 * t * t)
          const radius = Math.round(ice ? Math.min(6, (size - v) * 0.7) : 7 * (1 - t))
          for (let x = -radius; x <= radius; x++) {
            const face = x < 0 ? 3 : 1
            const shade = ice ? face + (t > 0.68 ? 1 : 0) + (x === -1 ? 1 : 0) : face - 1 + (v % 6 === 0 ? 1 : 0)
            plot(sign * mid + x, base - v, Math.abs(x) === radius || v === 0 ? NIGHT : at(ice ? QUARTZ : BRONZE, shade))
          }
        }
      }
    }
  }

  // 錠の盾板。磨いた縁と下の影を分け、中央に黒い鍵穴を抜く。
  const closed = open === 0
  const height = closed ? 23 : 13
  for (let v = 0; v <= height; v++) {
    const y = RIM + (closed ? -10 : 1) + v
    const radius = Math.min(10, 5 + v, 3 + height - v)
    for (let x = -radius; x <= radius; x++) {
      const edge = Math.min(radius - Math.abs(x), v, height - v)
      const bevel = v < 5 || (x < 0 && v < height - 4)
      const depth = Math.abs(x) + Math.abs(v - 10)
      let color = edge === 0 ? NIGHT : edge === 1 ? at(GOLD, bevel ? 5 : 1)
        : edge === 2 ? GOLD[2] : at(GOLD, 3.4 - v / height - x * 0.09)
      if (closed && depth <= 8) {
        color = depth === 8 ? NIGHT : depth === 7 ? GOLD[4]
          : leak < 0.05 ? deep : x + v < 7 ? shine : x < 0 ? light : v < 11 ? body : deep
      }
      const key = v - (closed ? 9 : 5)
      if (x * x + key * key <= 5 || (key >= 0 && key <= 5 && Math.abs(x) <= 1)) color = NIGHT
      plot(x, y, color)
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
