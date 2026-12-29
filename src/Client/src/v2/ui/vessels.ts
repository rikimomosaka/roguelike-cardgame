// src/Client/src/v2/ui/vessels.ts
// エナジーの器（40×40 ドット）。主人公ごとに形が違う: 炎・二色の玉・三日月・ハート・六角の鋲・盾・竪琴・薬瓶など。敵向けは、とげの輪（thorn）。
// 形は「内側か」を答える式で決め、縁からの深さと光の向き（左上）で塗り分ける。純粋関数だけ。
import type { Gem, Metal, VesselShape } from './heroThemes'
import { bayer, bitmap, dot, type Bitmap, type Paint } from './pixelArt'

const INK: Paint = '#070A1C'

type Form = {
  /** u は右、v は下。どちらも −1〜1。 */
  inside: (u: number, v: number) => boolean
  /** もう 1 つの色で塗る所。 */
  second?: (u: number, v: number) => boolean
  /** 縁の金属の色で、上から引く細い線（1 ドット）。 */
  lines?: readonly { u: number; from: number; to: number }[]
}

const round = (u: number, v: number, cx: number, cy: number, r: number) => (u - cx) ** 2 + (v - cy) ** 2 <= r * r

/** 点を順につないだ形の内側か。 */
const within = (points: readonly (readonly [number, number])[]) => (u: number, v: number) => {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i]
    const [bx, by] = points[j]
    if ((ay > v) !== (by > v) && u < (bx - ax) * (v - ay) / (by - ay) + ax) inside = !inside
  }
  return inside
}

const FORMS: Readonly<Record<Exclude<VesselShape, 'gem'>, Form>> = {
  // 先が右へ流れる炎。両脇に、背の違う炎が 1 つずつ分かれる。
  flame: {
    inside: within([
      [0.2, -1], [0.34, -0.74], [0.38, -0.46], [0.52, -0.3], [0.64, -0.6], [0.82, -0.26], [0.92, 0.1], [0.88, 0.46], [0.66, 0.78], [0.34, 0.95],
      [-0.04, 0.99], [-0.42, 0.9], [-0.74, 0.66], [-0.9, 0.3], [-0.88, -0.08], [-0.78, -0.42], [-0.58, -0.12], [-0.46, -0.36], [-0.2, -0.6], [0.04, -0.78],
    ]),
  },
  // 静（青）と動（赤）が巡る玉。
  orb: {
    inside: (u, v) => round(u, v, 0, 0, 0.97),
    second: (u, v) => {
      const x = u * 0.94 + v * 0.34
      const y = v * 0.94 - u * 0.34
      if (round(x, y, 0, -0.46, 0.46)) return true
      return !round(x, y, 0, 0.46, 0.46) && x < 0
    },
  },
  // 暗い月に、血の色の三日月。
  moon: {
    inside: (u, v) => round(u, v, 0, 0, 0.97),
    second: (u, v) => round(u, v, 0.36, -0.2, 0.74),
  },
  heart: {
    inside: (u, v) => {
      const x = u * 1.16
      const y = 0.2 - v * 1.14
      return (x * x + y * y - 1) ** 3 - x * x * y ** 3 <= 0
    },
  },
  // 銀の縁の円い盾に、三つに裂けた風の渦。
  gale: {
    inside: (u, v) => round(u, v, 0, 0, 0.97),
    second: (u, v) => {
      const far = Math.hypot(u, v)
      const turn = Math.atan2(v, u) / (Math.PI * 2) * 3 + far * 1.35
      return far > 0.8 || (far > 0.2 && turn - Math.floor(turn) < 0.3)
    },
  },
  // 六角の鋲。
  hex: {
    inside: (u, v) => Math.abs(v) <= 0.86 && Math.abs(u) * 0.866 + Math.abs(v) * 0.5 <= 0.86,
    second: (u, v) => !round(u, v, 0, 0, 0.6),
  },
  shield: {
    inside: (u, v) => v > -0.94 + 0.12 * Math.cos(u * Math.PI) && Math.abs(u) < (v < 0 ? 0.88 : 0.88 * Math.sqrt(Math.max(0, 1 - (v / 0.98) ** 2.1))),
    second: (u, v) => Math.abs(u) < 0.13 || Math.abs(v + 0.28) < 0.13,
  },
  // 宝石を抱いた、こうもりの羽。
  bat: {
    inside: (u, v) => {
      if ((u / 0.54) ** 2 + ((v - 0.1) / 0.84) ** 2 <= 1) return true
      // 羽: 先は上の角へ伸び、下の縁は 2 つの弧でえぐれる。
      const wide = Math.abs(u) - 0.24
      return wide > 0 && wide < 0.76 && v > -0.24 - 0.72 * (wide / 0.76) ** 0.7 && v < 0.56 - wide * 0.7 - 0.26 * Math.abs(Math.sin(wide / 0.38 * Math.PI))
    },
    second: (u, v) => (u / 0.54) ** 2 + ((v - 0.1) / 0.84) ** 2 > 1,
  },
  // 竪琴の胴と、2 本の腕、弦を張る横木。
  harp: {
    inside: (u, v) => {
      if (round(u, v, 0, 0.3, 0.68)) return true
      const up = 0.14 - v
      const arm = 0.6 + 0.24 * Math.sin(up * 2.6)
      return (up > 0 && up < 1.12 && Math.abs(Math.abs(u) - arm) < 0.14) || (Math.abs(v + 0.7) < 0.11 && Math.abs(u) < 0.8)
    },
    second: (u, v) => v < 0.14 && !round(u, v, 0, 0.3, 0.68),
    lines: [-0.33, -0.12, 0.12, 0.33].map(u => ({ u, from: -0.6, to: 0.3 - Math.sqrt(0.68 ** 2 - u * u) })),
  },
  leaf: {
    inside: (u, v) => {
      const x = (u - v) * 0.707
      const y = (u + v) * 0.707
      return round(x, y, 0, -0.62, 1.26) && round(x, y, 0, 0.62, 1.26)
    },
    second: (u, v) => Math.abs((u + v) * 0.707) < 0.05,
  },
  // 四つに塗り分けた菱形。
  harlequin: {
    inside: (u, v) => Math.abs(u) + Math.abs(v) * 0.94 <= 0.98,
    second: (u, v) => (u < 0) !== (v < 0),
  },
  // 丸底の薬瓶。下の半分に、薬が入っている。
  flask: {
    inside: (u, v) => round(u, v, 0, 0.3, 0.68) || (Math.abs(u) < 0.24 && v > -0.94 && v < 0) || (Math.abs(u) < 0.36 && v > -0.98 && v < -0.78),
    second: (u, v) => v > 0.16 + 0.05 * Math.sin(u * 9),
  },
  // 敵の器: 黒い石の玉を、8 本のとげの輪が囲む。
  thorn: {
    inside: (u, v) => Math.hypot(u, v) <= 0.72 + 0.26 * Math.abs(Math.cos(Math.atan2(v, u) * 4)) ** 5,
    second: (u, v) => Math.hypot(u, v) < 0.47,
  },
}

/** 縁から数えた深さ（0 = いちばん外の 1 ドット、外は −1）。 */
function depths(size: number, inside: Form['inside']): Int8Array {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < size && y < size && inside((x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1)
  const out = new Int8Array(size * size).fill(-1)
  for (let i = 0; i < out.length; i++) if (at(i % size, Math.floor(i / size))) out[i] = 99
  for (let depth = 0; depth < size / 2; depth++) {
    const edge: number[] = []
    for (let i = 0; i < out.length; i++) {
      if (out[i] !== 99) continue
      const x = i % size
      const y = Math.floor(i / size)
      const near = (dx: number, dy: number) => {
        const nx = x + dx
        const ny = y + dy
        return nx < 0 || ny < 0 || nx >= size || ny >= size ? -1 : out[ny * size + nx]
      }
      const open = (value: number) => value !== 99
      if (open(near(-1, 0)) || open(near(1, 0)) || open(near(0, -1)) || open(near(0, 1))) edge.push(i)
    }
    if (edge.length === 0) break
    for (const i of edge) out[i] = depth
  }
  return out
}

export function drawVessel(shape: Exclude<VesselShape, 'gem'>, { gem, second, metal }: { gem: Gem; second: Gem; metal: Metal }, size = 40): Bitmap {
  const form = FORMS[shape]
  const map = depths(size, form.inside)
  const made = bitmap(size, size)
  const depthAt = (x: number, y: number) => x < 0 || y < 0 || x >= size || y >= size ? -1 : map[y * size + x]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const depth = depthAt(x, y)
      if (depth < 0) continue
      // 面の向き: 深くなる方と逆が、外向き。左上から光が当たる。
      const nx = depthAt(x - 1, y) - depthAt(x + 1, y)
      const ny = depthAt(x, y - 1) - depthAt(x, y + 1)
      const lit = nx + ny * 1.15
      let paint: Paint
      if (depth === 0) paint = INK
      else if (depth === 1) paint = lit > 0 ? metal.dark : lit < 0 ? metal.bright : metal.light
      else if (depth === 2) paint = lit > 0 ? metal.deep : metal.mid
      else {
        const u = (x + 0.5) / size * 2 - 1
        const v = (y + 0.5) / size * 2 - 1
        const face = form.second?.(u, v) ? second : gem
        // 縁の近くは立ち上がった面、中は、上から下へ沈む面。
        if (depth <= 4) paint = lit < 0 ? face.light : lit > 0 ? face.deep : face.body
        else paint = (v + 1) / 2 > 0.5 + bayer(x & 3, y & 3) * 0.55 ? face.deep : (v + 1) / 2 < bayer(x & 3, y & 3) * 0.46 ? face.light : face.body
      }
      dot(made, x, y, paint)
    }
  }
  const cell = (value: number) => Math.floor((value + 1) / 2 * size)
  for (const { u, from, to } of form.lines ?? []) for (let y = cell(from); y <= cell(to); y++) dot(made, cell(u), y, metal.bright)
  // 左上の、強い照り。
  for (const [x, y] of [[12, 11], [13, 10], [14, 9], [12, 12], [13, 11], [11, 13]] as const) if (depthAt(x, y) > 3) dot(made, x, y, gem.shine)
  return made
}
