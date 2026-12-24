// src/Client/src/v2/fx/plot.ts
// 演出を「ドットの並び」へ直接打つための道具（点・円・輪・線・魔法陣）。色は宝石ごとの 4 段だけを使い、薄さは網目で出す。
// 座標はどれもドット。純粋関数だけ（canvas へ出すのは呼ぶ側）。
import { bayer, rgba, type Paint } from '../ui/pixelArt'

export type Field = { width: number; height: number; out: Uint32Array }

/** 色を、画素の並びへそのまま書ける数にする。 */
export const pack = (paint: Paint) => {
  const [r, g, b] = rgba(paint)
  return (255 << 24 | b << 16 | g << 8 | r) >>> 0
}

/** 明るい方から 4 段。 */
type Ramp = readonly [shine: number, light: number, body: number, deep: number]
const ramp = (...paints: readonly [Paint, Paint, Paint, Paint]): Ramp => paints.map(pack) as unknown as Ramp

export const TONE = {
  crystal: ramp('#F2FFFF', '#A6F3FF', '#3FC4F5', '#1D6FC4'),
  gold: ramp('#FFFDE8', '#FFE58A', '#FFB932', '#B5641B'),
  ruby: ramp('#FFF0F0', '#FFA0AC', '#F23D63', '#981A48'),
  leaf: ramp('#F4FFEE', '#A9F7BE', '#37C27F', '#157052'),
  violet: ramp('#FBF2FF', '#D8BFFF', '#9562F2', '#5230A6'),
  fire: ramp('#FFFBE0', '#FFD25E', '#FF7A2E', '#B3261E'),
  silver: ramp('#FFFFFF', '#E3EAFF', '#A9B7E6', '#5F6DAF'),
  poison: ramp('#F3FFD9', '#C6F26B', '#6FB53A', '#3B6B2C'),
  // 主人公ごとの色（ui/heroThemes.ts）。
  scarlet: ramp('#FFF6E8', '#FFB08A', '#FF4B33', '#A0142C'),
  rose: ramp('#FFF4FB', '#FFB9DF', '#FF5FAE', '#A62A80'),
  teal: ramp('#EFFFFC', '#9CF2E2', '#27BFB2', '#12666F'),
  amber: ramp('#FFF9E3', '#FFD07C', '#E98B2C', '#80401A'),
  azure: ramp('#F1F7FF', '#A8CBFF', '#3F7CF7', '#1C3AA6'),
  blood: ramp('#FFEDE2', '#F2957F', '#BE2A3B', '#540F2A'),
  wine: ramp('#FFEAF3', '#F08DB5', '#B52C68', '#521039'),
} as const satisfies Record<string, Ramp>
export type Tone = keyof typeof TONE

export const NIGHT = pack('#070A1C')

export function put({ width, height, out }: Field, x: number, y: number, color: number) {
  const i = Math.floor(x)
  const j = Math.floor(y)
  if (i < 0 || j < 0 || i >= width || j >= height) return
  out[j * width + i] = color
}

/** 網目で間引いて打つ（keep = 残す割合）。 */
export function sift(field: Field, x: number, y: number, color: number, keep: number) {
  const i = Math.floor(x)
  const j = Math.floor(y)
  if (keep < 1 && bayer(i & 3, j & 3) > keep) return
  put(field, i, j, color)
}

/** size × size の点。 */
export function speck(field: Field, x: number, y: number, size: number, color: number) {
  const left = Math.floor(x - (size - 1) / 2)
  const top = Math.floor(y - (size - 1) / 2)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) put(field, left + i, top + j, color)
}

export function disc(field: Field, cx: number, cy: number, rx: number, ry: number, color: number, keep = 1) {
  const top = Math.max(0, Math.floor(cy - ry))
  const bottom = Math.min(field.height - 1, Math.ceil(cy + ry))
  for (let y = top; y <= bottom; y++) {
    const dy = (y + 0.5 - cy) / Math.max(0.5, ry)
    if (Math.abs(dy) > 1) continue
    const half = Math.sqrt(1 - dy * dy) * rx
    const left = Math.max(0, Math.round(cx - half))
    const right = Math.min(field.width - 1, Math.round(cx + half) - 1)
    for (let x = left; x <= right; x++) sift(field, x, y, color, keep)
  }
}

export function line(field: Field, x0: number, y0: number, x1: number, y1: number, color: number, keep = 1) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))))
  for (let i = 0; i <= steps; i++) sift(field, x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, color, keep)
}

/** 輪。from〜to（ラジアン）だけを描くこともできる。 */
export function hoop(field: Field, cx: number, cy: number, rx: number, ry: number, color: number, { thick = 1, keep = 1, from = 0, to = Math.PI * 2 } = {}) {
  const around = Math.abs(to - from)
  for (let k = 0; k < thick; k++) {
    const ax = rx - k
    const ay = ry - (k * ry) / Math.max(1, rx)
    if (ax <= 0) return
    const steps = Math.max(8, Math.ceil(around * Math.max(ax, ay) * 1.25))
    for (let i = 0; i <= steps; i++) {
      const angle = from + (around * i) / steps
      sift(field, cx + Math.cos(angle) * ax, cy + Math.sin(angle) * ay, color, keep)
    }
  }
}

/** 光の星（四方へ尖る）。 */
export function star(field: Field, cx: number, cy: number, reach: number, width: number, tone: Tone, turn = 0, arms = 4) {
  const [shine, light, body] = TONE[tone]
  for (const [scale, color] of [[1, body], [0.74, light], [0.48, shine]] as const) {
    for (let arm = 0; arm < arms; arm++) {
      const angle = turn + (arm / arms) * Math.PI * 2
      const length = reach * scale * (arms > 4 && arm % 2 ? 0.6 : 1)
      const steps = Math.ceil(length * 1.6)
      for (let i = 0; i <= steps; i++) {
        const u = i / steps
        const half = width * scale * (1 - u) ** 1.5
        const x = cx + Math.cos(angle) * length * u
        const y = cy + Math.sin(angle) * length * u
        for (let k = -half; k <= half; k += 0.7) put(field, x - Math.sin(angle) * k, y + Math.cos(angle) * k, color)
      }
    }
  }
}

/** 魔法陣の縁に刻む、意味の無い印（5×5）。 */
const RUNES = [
  '..#...###.#.#.#..#....#..', '#...#.#.#...#...#.#.#...#', '###..#....###....#..###..', '..#..##.##..#....#...###.',
  '#.#.##.#.####..#....##...', '.###.#...##.#.##...#.###.', '#####..#...###...#..#####', '.#.#.#####.#.#.#...#.#.#.',
].map(rows => [...rows].flatMap((cell, i) => cell === '#' ? [[(i % 5) - 2, Math.floor(i / 5) - 2] as const] : []))

type CircleOptions = {
  tone: Tone
  /** 回った角度。 */
  turn: number
  /** 縦のつぶれ（1 = 正面、0.3 = 床に描いた輪）。 */
  flat?: number
  /** 描けた割合（0〜1）。外の輪から順に現れる。 */
  drawn?: number
  keep?: number
  /** 真ん中の星（角の数と、いくつ先の角へ線を引くか）。 */
  star?: readonly [points: number, skip: number]
}

/** 魔法陣: 二重の輪・印の輪・星・小さな輪。 */
export function magicCircle(field: Field, cx: number, cy: number, r: number, { tone, turn, flat = 1, drawn = 1, keep = 1, star: [tips, over] = [6, 2] }: CircleOptions) {
  const [shine, light, body, deep] = TONE[tone]
  const at = (angle: number, radius: number): readonly [number, number] => [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius * flat]
  const part = (from: number, to: number) => Math.max(0, Math.min(1, (drawn - from) / (to - from)))
  const sweep = part(0, 0.45)
  const start = -Math.PI / 2
  const band = Math.max(8, r * 0.17)
  if (sweep > 0) {
    hoop(field, cx, cy, r, r * flat, light, { thick: 2, keep, from: start, to: start + sweep * Math.PI * 2 })
    hoop(field, cx, cy, r - 3, (r - 3) * flat, deep, { keep, from: start, to: start + sweep * Math.PI * 2 })
    hoop(field, cx, cy, r - band, (r - band) * flat, body, { thick: 1, keep, from: start, to: start - sweep * Math.PI * 2 })
  }
  const runes = Math.round(Math.PI * 2 * r / 13)
  const shown = part(0.15, 0.6) * runes
  for (let i = 0; i < shown; i++) {
    const [x, y] = at(start + turn * 0.6 + (i / runes) * Math.PI * 2, r - band / 2 - 1)
    if (flat < 0.7) {
      speck(field, x, y, i % 3 ? 1 : 2, i % 2 ? body : light)
      continue
    }
    for (const [dx, dy] of RUNES[(i * 5 + 3) % RUNES.length]) sift(field, x + dx, y + dy, i % 4 ? body : light, keep)
  }
  const lines = part(0.4, 1)
  if (lines > 0) {
    const inner = r - band - 1
    for (const [main, points, skip, spin, color] of [[true, tips, over, -turn, body], [false, 4, 1, turn * 1.4, deep]] as const) {
      const size = main ? inner : inner * 0.72
      for (let i = 0; i < points; i++) {
        const [ax, ay] = at(start + spin + (i / points) * Math.PI * 2, size)
        const [bx, by] = at(start + spin + ((i + skip) / points) * Math.PI * 2, size)
        line(field, ax, ay, ax + (bx - ax) * lines, ay + (by - ay) * lines, color, keep)
      }
      if (main && lines >= 1) {
        for (let i = 0; i < points; i++) {
          const [x, y] = at(start + spin + (i / points) * Math.PI * 2, size)
          disc(field, x, y, 3, Math.max(1.5, 3 * flat), deep)
          speck(field, x, y, 2, shine)
        }
      }
    }
    hoop(field, cx, cy, inner * 0.42 * lines, inner * 0.42 * flat * lines, light, { keep })
  }
}
