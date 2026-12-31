// src/Client/src/v2/battle/searchlightPaint.ts
// 標的の付いた人を照らす、サーチライト 1 本の絵（ドット）。上の灯りから足元へ広がる光の柱・床に落ちる楕円の光・柱の中をゆっくり落ちる塵。
// 色は 1 色（電球の白）だけで、薄さを決まった段に分け、段の境は網目で混ぜる（なめらかなぼかしにしない）。純粋関数だけ。
import { bayer } from '../ui/pixelArt'
import type { Painter } from '../fx/PaintLoop'

/** 光のドットの大きさ（舞台の px）。雨・位相の気配と同じ。 */
export const LIGHT_DOT = 2
/** 床の光のつぶれ（足元の魔法陣と同じ角度で見る）。 */
const FLAT = 0.28
/** 舞台の上の端より上から始める分（景色が動いても、光の根元が見えないように）。 */
const RISE = 24
/** 人の真上から、舞台の真ん中の側へ寄せる分（灯りは、上の真ん中寄りにある）。 */
const LEAN = 0.14
const LEAN_MAX = 72
/** 光の柱の、灯りの所の幅（足元の幅との割合）。 */
const NECK = 0.3

/** 薄さの段（0〜255）。床の光は、いちばん濃い 2 段。どの段でも、奥の景色が透けて見える。 */
const STEPS = [0, 38, 62, 86, 110, 140, 176] as const
const WARM = 0xbef4ff // #fff4be（場の札の「サーチライト」の字と同じ）を、画素の並び（ABGR）の順に。
const inks = STEPS.map(alpha => (alpha << 24 | WARM) >>> 0)
const DUST = (150 << 24 | 0xecfcff) >>> 0

/** 1 本の光の置き場所と形。left・top は舞台の px、ほかはドット。 */
export type Light = {
  left: number
  top: number
  width: number
  height: number
  /** 足元の光の真ん中と、横・縦の半径。 */
  foot: { x: number; y: number; rx: number; ry: number }
  /** 灯りの x と、柱の半分の幅。 */
  lamp: { x: number; half: number }
}

/** 人の足元（x・ground）と体の幅から、光の形を決める。 */
export function lightOf({ x, ground, bodyWidth }: { x: number; ground: number; bodyWidth: number }, stageWidth: number): Light {
  const rx = Math.round(Math.max(64, Math.min(150, bodyWidth * 0.62)) / LIGHT_DOT)
  const ry = Math.round(rx * FLAT)
  const lean = Math.round(Math.max(-LEAN_MAX, Math.min(LEAN_MAX, (stageWidth / 2 - x) * LEAN)) / LIGHT_DOT)
  const half = Math.round(rx * NECK)
  const west = Math.max(rx, half - lean) + 1
  const east = Math.max(rx, half + lean) + 1
  const down = Math.round((ground + RISE) / LIGHT_DOT)
  return {
    left: Math.round(x) - west * LIGHT_DOT, top: Math.round(ground) - down * LIGHT_DOT, width: west + east, height: down + ry + 1,
    foot: { x: west, y: down, rx, ry }, lamp: { x: west + lean, half },
  }
}

/** 光の強さ（0〜STEPS の最後）を、段の番号にする。間は網目で混ぜる。 */
const step = (level: number, x: number, y: number) => {
  const low = Math.floor(level)
  return Math.min(STEPS.length - 1, low + (level - low > bayer(x & 3, y & 3) ? 1 : 0))
}

/** 動かない所（柱と床の光）。 */
export function lightBase({ width, height, foot, lamp }: Light): Uint32Array {
  const out = new Uint32Array(width * height)
  for (let y = 0; y < height; y++) {
    // 0 = 灯り、1 = 足元。足元より下は、床の光だけ。
    const down = y / foot.y
    const middle = lamp.x + (foot.x - lamp.x) * down
    const half = lamp.half + (foot.rx - lamp.half) * down
    // 灯りに近いほど濃く、人の体の高さでは薄い（顔と数字を読みにくくしない）。
    const beam = 3.8 - 1.4 * Math.min(1, down * 1.2)
    for (let x = 0; x < width; x++) {
      const far = Math.abs(x + 0.5 - middle) / half
      const ground = Math.hypot((x + 0.5 - foot.x) / foot.rx, (y + 0.5 - foot.y) / foot.ry)
      let level = 0
      if (far <= 1 && y <= foot.y) level = beam * (far < 0.68 ? 1 : 1 - (far - 0.68) * 1.5)
      if (ground <= 1) level = Math.max(level, ground < 0.7 ? 5.8 : 5.8 - (ground - 0.7) * 6)
      if (level > 0) out[y * width + x] = inks[step(level, x, y)]
    }
  }
  return out
}

const MOTES = 11
/** 塵が、上から足元まで落ちる長さ。 */
const FALL_MS = 13000

/** 光の柱と、その中をゆっくり落ちる塵。柱は動かさない（振らない・点滅させない）。 */
export function lightPainter(light: Light): Painter {
  const base = lightBase(light)
  const { width, height, foot, lamp } = light
  return ({ out }, _t, ms) => {
    out.set(base)
    for (let i = 0; i < MOTES; i++) {
      // 決まった並び（乱数を使わない）: 止まった絵でも、毎回同じ所にある。
      const down = (i * 0.6180339 + ms / FALL_MS * (0.7 + i % 3 * 0.2)) % 1
      const across = (i * 0.7548777 % 1 * 2 - 1) * 0.72 + Math.sin(ms / 2600 + i * 1.7) * 0.08
      const y = Math.floor(down * foot.y)
      const x = Math.floor(lamp.x + (foot.x - lamp.x) * down + across * (lamp.half + (foot.rx - lamp.half) * down))
      if (x < 0 || x >= width || y >= height) continue
      out[y * width + x] = DUST
      // 近い塵は、縦に 2 ドット。
      if (i % 3 === 0 && y + 1 < height) out[(y + 1) * width + x] = DUST
    }
  }
}
