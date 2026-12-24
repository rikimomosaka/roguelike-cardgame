// src/Client/src/v2/world/lights.ts
// 絵の画素から、光の計算に使う物を作る: 灯り（焚き火・ランタン・水晶・月…）の場所と色、面の向き、奥行き、光っている所。
// 純粋関数だけ。絵 1 枚につき 1 回だけ計算する。

export type Pixels = { width: number; height: number; data: Uint8ClampedArray }
export type Lamp = {
  x: number
  y: number
  /** 光の届く遠さ（絵のドット）。 */
  r: number
  color: readonly [number, number, number]
  /** 強さ（0〜1）。 */
  power: number
  /** 火のように揺れるか（そうでない物は、ゆっくり脈打つ）。 */
  fire: boolean
}

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value)
const smooth = (from: number, to: number, value: number) => {
  const t = clamp01((value - from) / (to - from))
  return t * t * (3 - 2 * t)
}

/** 明るさ（0〜1）。 */
export function lumaOf({ width, height, data }: Pixels): Float32Array {
  const out = new Float32Array(width * height)
  for (let i = 0; i < out.length; i++) out[i] = (data[i * 4] * 0.2126 + data[i * 4 + 1] * 0.7152 + data[i * 4 + 2] * 0.0722) / 255
  return out
}

const meanOf = (luma: Float32Array) => Math.max(0.01, luma.reduce((sum, value) => sum + value, 0) / luma.length)

/** 暗い絵ほど大きくなる、明るさの倍率（1〜2.6）。 */
export const gainOf = (luma: Float32Array): number => Math.min(2.6, Math.max(1, 0.19 / meanOf(luma)))

/** 灯りとにじみの強さの倍率。夜や屋内の絵は 1 で、昼の絵ほど小さい（空や雲の明るさは灯りではないので、光らせず、描いてあるまま見せる）。 */
export const nightOf = (luma: Float32Array): number => Math.min(1, (0.25 / meanOf(luma)) ** 2)

/** 四角い平均でぼかす（縦横に分けて、足し引きで進める）。 */
export function blur(values: Float32Array, width: number, height: number, radius: number): Float32Array {
  const pass = (source: Float32Array, length: number, lines: number, step: number, jump: number) => {
    const out = new Float32Array(source.length)
    for (let line = 0; line < lines; line++) {
      const start = line * jump
      let sum = 0
      let count = 0
      for (let i = 0; i < Math.min(length, radius); i++) {
        sum += source[start + i * step]
        count++
      }
      for (let i = 0; i < length; i++) {
        if (i + radius < length) {
          sum += source[start + (i + radius) * step]
          count++
        }
        if (i - radius - 1 >= 0) {
          sum -= source[start + (i - radius - 1) * step]
          count--
        }
        out[start + i * step] = sum / count
      }
    }
    return out
  }
  return pass(pass(values, width, height, 1, width), height, width, width, 1)
}

/** 光を放っている画素の強さ（0〜1）。周りより明るく、色のある所。 */
export function glowOf(pixels: Pixels, luma: Float32Array): Float32Array {
  const { width, height, data } = pixels
  const around = blur(luma, width, height, 26)
  const out = new Float32Array(luma.length)
  for (let i = 0; i < out.length; i++) {
    const r = data[i * 4] / 255
    const g = data[i * 4 + 1] / 255
    const b = data[i * 4 + 2] / 255
    const top = Math.max(r, g, b)
    const tint = top <= 0 ? 0 : (top - Math.min(r, g, b)) / top
    out[i] = smooth(0.58, 0.92, top) * smooth(0.12, 0.34, luma[i] - around[i] * 0.85) * (0.55 + 0.45 * smooth(0.15, 0.5, tint))
  }
  return out
}

const CELL = 10
const MAX_LAMPS = 9

/** 光っている画素の集まりから、灯りを明るい順に見つける。 */
export function findLamps(pixels: Pixels, glow: Float32Array): Lamp[] {
  const { width, height, data } = pixels
  const columns = Math.ceil(width / CELL)
  const rows = Math.ceil(height / CELL)
  const cells = new Float32Array(columns * rows)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) cells[Math.floor(y / CELL) * columns + Math.floor(x / CELL)] += glow[y * width + x]
  }
  const lamps: Lamp[] = []
  while (lamps.length < MAX_LAMPS) {
    let best = -1
    let most = 5
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] > most) {
        most = cells[i]
        best = i
      }
    }
    if (best < 0) break
    const column = best % columns
    const row = Math.floor(best / columns)
    // まわりの升目までを 1 つの灯りにまとめる。
    const reach = 3
    let total = 0
    let sx = 0
    let sy = 0
    const color = [0, 0, 0]
    for (let y = Math.max(0, (row - reach) * CELL); y < Math.min(height, (row + reach + 1) * CELL); y++) {
      for (let x = Math.max(0, (column - reach) * CELL); x < Math.min(width, (column + reach + 1) * CELL); x++) {
        const value = glow[y * width + x]
        if (value <= 0) continue
        total += value
        sx += x * value
        sy += y * value
        for (let c = 0; c < 3; c++) color[c] += data[(y * width + x) * 4 + c] * value
      }
    }
    for (let y = Math.max(0, row - reach); y <= Math.min(rows - 1, row + reach); y++) {
      for (let x = Math.max(0, column - reach); x <= Math.min(columns - 1, column + reach); x++) cells[y * columns + x] = 0
    }
    const peak = Math.max(...color, 1)
    // 白っぽい灯りにも、元の色味を少し強めて残す。
    const rgb = color.map(value => Math.pow(value / peak, 1.5)) as [number, number, number]
    lamps.push({
      x: sx / total, y: sy / total, r: Math.min(170, 46 + Math.sqrt(total) * 7), color: rgb,
      power: clamp01(0.3 + total / 130), fire: rgb[0] > rgb[2] * 1.35,
    })
  }
  return lamps
}

/**
 * 光の計算に使う面の情報を、1 画素 4 つの数に詰める。
 *   R・G = 面の向き（0.5 = 正面）、B = 奥行き（0 = 遠い、1 = 近い）、A = 光っている強さ。
 */
export function formOf(pixels: Pixels, luma: Float32Array, glow: Float32Array, vanish: readonly [number, number]): Uint8Array {
  const { width, height } = pixels
  const relief = blur(luma, width, height, 1)
  const mass = blur(luma, width, height, 9)
  const out = new Uint8Array(width * height * 4)
  const at = (x: number, y: number) => relief[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))]
  const vx = vanish[0] * width
  const vy = vanish[1] * height
  const far = Math.hypot(Math.max(vx, width - vx), Math.max(vy, height - vy))
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const nx = (at(x - 1, y) - at(x + 1, y)) * 3.2
      const ny = (at(x, y - 1) - at(x, y + 1)) * 3.2
      const away = smooth(0.06, 0.9, Math.hypot(x - vx, (y - vy) * 1.25) / far)
      out[i * 4] = 127.5 + 127.5 * Math.max(-1, Math.min(1, nx))
      out[i * 4 + 1] = 127.5 + 127.5 * Math.max(-1, Math.min(1, ny))
      out[i * 4 + 2] = 255 * clamp01(away * 0.86 + (1 - Math.min(1, mass[i] * 2.4)) * 0.14)
      out[i * 4 + 3] = 255 * glow[i]
    }
  }
  return out
}
