// src/Client/src/v2/battle/comboGlow.ts
// 5 つからのコンボの見た目: 虹の流れる字と、字の形に沿って広がるオーラ。ドットの並びへ打つだけの純粋関数（出すのは Combo.tsx）。
// 字の縁は夜色のまま残すので、明るい景色でも暗い景色でも、オーラの上でも読める。
import { NIGHT, pack, put, type Field } from '../fx/plot'
import { bayer, mixPaint, type Paint } from '../ui/pixelArt'
import type { TextDots } from '../ui/pixelDigits'

/** 字の 1 まとまりを置く所（舞台の px。left・top は左上、dot は 1 ドットの大きさ）。 */
export type Spot = { dots: TextDots; dot: number; left: number; top: number }

/** 虹の色の並び（宝石の色）。となりの色との間を 8 段で混ぜ、色ごとに、明るい方から 4 段を持つ。 */
const STOPS: readonly Paint[] = ['#FF5C7C', '#FF9A3C', '#FFE052', '#62E48C', '#52CEFF', '#B487FF']
const BETWEEN = 8
const HUES = STOPS.flatMap((from, index) => Array.from({ length: BETWEEN }, (_, step) => {
  const paint = mixPaint(from, STOPS[(index + 1) % STOPS.length], step / BETWEEN)
  return [mixPaint(paint, '#FFFFFF', 0.74), mixPaint(paint, '#FFFFFF', 0.32), paint, mixPaint(paint, '#2A1160', 0.36)].map(pack)
}))
/** 虹が 1 周する長さ（舞台の px）と時間。 */
const SPAN = 190
const LAP = 1500
/** 字の行ごとの明るさ（縁を含む 11 行。上ほど明るい）。 */
const SHADE = [0, 0, 0, 1, 1, 2, 2, 2, 3, 3, 3]

const fraction = (value: number) => value - Math.floor(value)
/** 舞台の上の 1 点の色。右下へ行くほど次の色になり、時間が進むと、色が右へ流れる。 */
const hueAt = (x: number, y: number, ms: number) => HUES[Math.floor(fraction((x + y * 0.6) / SPAN - ms / LAP) * HUES.length)]

/** 字を虹色で打つ（field は、字と同じ大きさ）。ときどき、白い光が右へ走る。 */
export function paintRainbow(field: Field, { dots: { cells, width }, dot, left, top }: Spot, ms: number) {
  cells.forEach((cell, i) => {
    if (cell === 0) return
    const column = i % width
    const row = Math.floor(i / width)
    const x = left + column * dot
    const y = top + row * dot
    const shine = ms > 0 && fraction((x + y * 0.5 - ms * 0.42) / 760) < 0.045
    field.out[i] = cell === 1 ? NIGHT : hueAt(x, y, ms)[shine ? 0 : SHADE[row]]
  })
}

/** オーラの 1 ドット（舞台の px）と、字のまわりに取る幅（ドット）。オーラは、この幅の外へは出ない。 */
export const GLOW_DOT = 3
export const GLOW_MARGIN = 17
export type GlowShape = { width: number; height: number; /** 字の形からの遠さ（ドット。0 = 字の上）。 */ far: Float32Array }

/** 字の形から、どれだけ離れているか。2 回なめるだけの、おおよその距離。 */
function distances(solid: Uint8Array, width: number, height: number): Float32Array {
  const far = Float32Array.from(solid, on => on ? 0 : 1e3)
  const nearer = (x: number, y: number, ways: readonly (readonly [number, number, number])[]) => {
    for (const [dx, dy, step] of ways) {
      const i = x + dx
      const j = y + dy
      if (i >= 0 && i < width && j >= 0 && j < height) far[y * width + x] = Math.min(far[y * width + x], far[j * width + i] + step)
    }
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) nearer(x, y, [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.4], [1, -1, 1.4]])
  for (let y = height - 1; y >= 0; y--) for (let x = width - 1; x >= 0; x--) nearer(x, y, [[1, 0, 1], [0, 1, 1], [1, 1, 1.4], [-1, 1, 1.4]])
  return far
}

/** 字の並び（全体の大きさ width × height）から、オーラを打つ canvas の大きさと、字の形からの遠さを求める。 */
export function glowShape(spots: readonly Spot[], width: number, height: number): GlowShape {
  const across = Math.ceil(width / GLOW_DOT) + GLOW_MARGIN * 2
  const down = Math.ceil(height / GLOW_DOT) + GLOW_MARGIN * 2
  const solid = new Uint8Array(across * down)
  for (let y = 0; y < down; y++) {
    for (let x = 0; x < across; x++) {
      for (const { dots, dot, left, top } of spots) {
        const column = Math.floor(((x + 0.5 - GLOW_MARGIN) * GLOW_DOT - left) / dot)
        const row = Math.floor(((y + 0.5 - GLOW_MARGIN) * GLOW_DOT - top) / dot)
        if (column >= 0 && row >= 0 && column < dots.width && row < dots.height && dots.cells[row * dots.width + column]) solid[y * across + x] = 1
      }
    }
  }
  return { width: across, height: down, far: distances(solid, across, down) }
}

/** 決まった並びの、0〜1 の数。 */
const dice = (a: number, b: number) => fraction(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453)

type Glow = {
  /** 強さ（0〜1。段が上がるほど、広く、濃い）。 */
  power: number
  ms: number
  /** つながった瞬間のふくらみ（1 → 0）。 */
  pop: number
}

/** 字の形に沿ったオーラ。ゆっくり脈を打ち、外へ波が広がり、光の粒が昇る。 */
export function paintGlow(field: Field, { width, height, far }: GlowShape, { power, ms, pop }: Glow) {
  const beat = 0.94 + 0.06 * Math.sin(ms / 230)
  const reach = (GLOW_MARGIN - 1) * Math.min(1, (0.5 + power * 0.42) * beat * (1 + pop * 0.5))
  for (let i = 0; i < far.length; i++) {
    const d = far[i]
    if (d === 0 || d >= reach) continue
    const x = i % width
    const y = Math.floor(i / width)
    const near = 1 - d / reach
    const wave = fraction(d / 7 - ms / 520) > 0.7 ? 0.3 * near : 0
    if (bayer(x & 3, y & 3) >= near ** 1.3 * (0.5 + power * 0.42) + wave) continue
    const [shine, light, body, deep] = hueAt(x * GLOW_DOT, y * GLOW_DOT, ms)
    field.out[i] = near > 0.86 ? shine : near > 0.62 ? light : near > 0.3 ? body : deep
  }
  const count = 4 + Math.round(power * 8)
  for (let k = 0; k < count; k++) {
    const life = ms / (880 + (k % 4) * 210) + k * 0.381
    const t = fraction(life)
    const x = GLOW_MARGIN * 0.5 + dice(k, Math.floor(life)) * (width - GLOW_MARGIN)
    const y = height * (0.7 - t * 0.5)
    const [shine, light] = hueAt(x * GLOW_DOT, y * GLOW_DOT, ms)
    put(field, x, y, shine)
    if (t > 0.18 && t < 0.62) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(field, x + dx, y + dy, light)
  }
}
