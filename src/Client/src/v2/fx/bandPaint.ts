// src/Client/src/v2/fx/bandPaint.ts
// 名乗りの後ろの絵を 1 こま分だけ打つ計算: 斜めの帯の中を走る光の筋（戦技・ボス）と、中心から広がる光の筋（レジェンダリー）。
// 奥義の、画面いっぱいの地は blazePaint.ts。
// 座標はどれもドット。斜めの縁は、ドットの段で作る。
import { bayer } from '../ui/pixelArt'
import { plotMark, type Mark } from './marks'
import { disc, NIGHT, star, TONE, sift, type Field, type Tone } from './plot'

export type Band = {
  /** 真ん中の列での、帯の中心の高さ。 */
  y: number
  /** 帯の太さの半分。 */
  half: number
  /** 左端から右端までに上がる高さ。 */
  slant: number
  /** 字の後ろ（真ん中の列と、幅の半分）。ここだけ地と筋を夜に沈めて、字を読みやすくする。 */
  calm?: { at: number; half: number }
}

/** その列での、帯の中心（ドットの段になる）。 */
export const bandCenter = ({ y, slant }: Band, x: number, width: number): number => Math.round(y - (x / width - 0.5) * slant)

/** 開いて、とどまる（0〜1）。 */
export const bandOpen = (t: number): number => t < 0.13 ? 1 - (1 - t / 0.13) ** 3 : 1

/** 終わりに、ほどけていく端の幅。 */
const FRAY = 26
/** 終わりは、右の端から左へ走り去る（細くして閉じると、斜めの線だけが残って見える）。帯があるのは、この列まで。 */
export const bandEnd = (t: number, width: number): number => t <= 0.88 ? Infinity : (width + FRAY) * Math.max(0, 1 - (t - 0.88) / 0.12) - FRAY

/** 番号ごとに決まる、ばらけた数（0〜1）。 */
export const wild = (n: number) => {
  const value = Math.sin(n * 91.7 + 47.3) * 43758.5453
  return value - Math.floor(value)
}

/** 筋が暗くなり切るまでの幅。 */
const CALM_EDGE = 14

/** t = 名乗り全体の進み（0〜1）、ms = 始まってからの時間（筋が流れる）。 */
export function paintBand(field: Field, band: Band, { tone, t, ms }: { tone: Tone; t: number; ms: number }) {
  const { width, height, out } = field
  const [shine, light, body, deep] = TONE[tone]
  const [, gold, goldBody] = TONE.gold
  const half = Math.round(band.half * bandOpen(t))
  if (half < 1) return
  const end = bandEnd(t, width)
  for (let x = 0; x < width && x <= end + FRAY; x++) {
    const middle = bandCenter(band, x, width)
    const veil = band.calm ? Math.max(0, Math.min(1, (band.calm.half + CALM_EDGE - Math.abs(x - band.calm.at)) / CALM_EDGE)) : 0
    for (let offset = -half; offset <= half; offset++) {
      const y = middle + offset
      if (y < 0 || y >= height || x > end + bayer(x & 3, y & 3) * FRAY) continue
      const depth = half - Math.abs(offset)
      let color: number
      if (depth === 0 || depth === 3) color = NIGHT
      else if (depth === 1) color = gold
      else if (depth === 2) color = goldBody
      else {
        const near = 1 - Math.abs(offset) / half
        color = bayer(x & 3, y & 3) < near * (0.9 - veil * 0.66) ? deep : NIGHT
        // 1 段ごとに、速さと長さの違う筋が右から左へ流れる。
        const lane = offset + 400
        const density = wild(lane)
        if (density > 0.34) {
          const cycle = 90 + Math.floor(wild(lane * 3) * 170)
          const length = 14 + wild(lane * 5) * 60
          const at = (x + ms * (0.22 + density * 0.5) + wild(lane * 7) * 600) % cycle
          if (at < length) {
            if (veil > bayer(x & 3, y & 3)) color = density > 0.72 ? deep : color
            else color = at < 3 || density > 0.93 ? shine : density > 0.72 ? light : body
          }
        }
      }
      out[y * width + x] = color
    }
  }
}

/** 帯の縁（offset = 真ん中から何ドット下か）を、右の端から左の端まで、階段の角の並びにする。座標は px。 */
function bandEdge(band: Band, width: number, dot: number, offset: number): string[] {
  const at = (x: number) => (bandCenter(band, x, width) + offset) * dot
  let last = at(width - 1)
  const points = [`${width * dot}px ${last}px`]
  for (let x = width - 2; x >= 0; x--) {
    const now = at(x)
    if (now === last) continue
    points.push(`${(x + 1) * dot}px ${last}px`, `${(x + 1) * dot}px ${now}px`)
    last = now
  }
  points.push(`0px ${last}px`)
  return points
}

/** 帯の内側（金の縁の中）だけを見せる、切り抜く形。 */
export const bandWindow = (band: Band, width: number, dot: number): string =>
  `polygon(${[...bandEdge(band, width, dot, 4 - band.half).reverse(), ...bandEdge(band, width, dot, band.half - 3)].join(', ')})`

/** 帯の中を、印が右から左へ流れる。字の後ろ（calm）では暗く沈む。t = 帯の進み（帯の無い所へは打たない）。 */
export function paintDrift(field: Field, band: Band, { mark, tone, t, ms, count = 20 }: { mark: Mark; tone: Tone; t: number; ms: number; count?: number }) {
  const { width } = field
  const half = band.half * bandOpen(t) - 5
  if (half < 4) return
  const end = bandEnd(t, width)
  const [shine, light, body, deep] = TONE[tone]
  for (let i = 0; i < count; i++) {
    const size = 1 + Math.floor(wild(i * 3) * 2.6)
    const span = width + 40
    const x = width + 20 - ((ms * (0.1 + size * 0.07) + wild(i * 7) * span) % span)
    if (x > end) continue
    const offset = (wild(i * 11) * 2 - 1) * half + Math.sin(ms / 240 + i) * 2
    if (Math.abs(offset) > half - size * 2) continue
    const calm = band.calm && Math.abs(x - band.calm.at) < band.calm.half + size * 3
    plotMark(field, mark, x, bandCenter(band, Math.max(0, Math.min(width - 1, x)), width) + offset, size, calm ? deep : size > 2 ? shine : size > 1 ? light : body)
  }
}

/** 光が 1 点へ吸い込まれ、最後に星になって弾ける（奥義の溜め）。t は 0〜1。 */
export function paintCharge(field: Field, cx: number, cy: number, reach: number, { tone, t }: { tone: Tone; t: number }) {
  const [shine, light, body, deep] = TONE[tone]
  for (let i = 0; i < 46; i++) {
    const angle = wild(i) * Math.PI * 2
    const start = wild(i * 5) * 0.5
    const p = (t - start) / 0.5
    if (p <= 0 || p >= 1) continue
    const far = reach * (0.55 + wild(i * 9) * 0.6)
    const from = far * (1 - p * p)
    const to = far * (1 - Math.min(1, p * 1.16) ** 2)
    const steps = Math.max(1, Math.ceil(from - to))
    for (let k = 0; k <= steps; k++) {
      const r = to + ((from - to) * k) / steps
      const color = r < reach * 0.2 ? shine : r < reach * 0.5 ? light : body
      sift(field, cx + Math.cos(angle) * r, cy + Math.sin(angle) * r, color, 1 - (k / steps) * 0.6)
      if (i % 3 === 0) sift(field, cx + Math.cos(angle) * r + 1, cy + Math.sin(angle) * r, color, 1 - (k / steps) * 0.6)
    }
  }
  const swell = t < 0.86 ? t / 0.86 : 0
  if (swell > 0) {
    disc(field, cx, cy, 2 + swell * 15, 2 + swell * 15, deep, 0.4)
    disc(field, cx, cy, 1 + swell * 10, 1 + swell * 10, body, 0.7)
    disc(field, cx, cy, swell * 6, swell * 6, shine)
  } else {
    const open = (t - 0.86) / 0.14
    star(field, cx, cy, reach * (0.4 + open * 0.9), 5 * (1 - open) + 1, tone, Math.PI / 4, 8)
  }
}

const RAYS = 18

/** 中心から広がる光の筋。遠いほど網目が粗くなって消え、ゆっくり回る。 */
export function paintRays(field: Field, cx: number, cy: number, reach: number, { tone, t, ms }: { tone: Tone; t: number; ms: number }) {
  const { width, height, out } = field
  const [, light, body, deep] = TONE[tone]
  const far = reach * Math.min(1, t * 5)
  const turn = ms * 0.00022
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - cx
      const dy = y - cy
      const distance = Math.hypot(dx, dy)
      if (distance > far) continue
      const slice = (Math.atan2(dy, dx) / (Math.PI * 2) + turn + 1) * RAYS
      const edge = Math.abs(slice % 1 - 0.5) * 2
      // 筋は 1 本おきに太さが違う。
      const wide = Math.floor(slice) % 2 === 0 ? 0.46 : 0.26
      if (edge > wide) continue
      const keep = (1 - distance / reach) * (edge < wide * 0.45 ? 1 : 0.7)
      if (bayer(x & 3, y & 3) >= keep) continue
      out[y * width + x] = distance < reach * 0.32 ? light : distance < reach * 0.62 ? body : deep
    }
  }
}
