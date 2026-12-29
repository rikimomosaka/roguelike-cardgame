// src/Client/src/v2/fx/omenPaint.ts
// 裏向きの札の、めくる前とめくる途中の光を、ドットで打つ（出すのは run/CardDeal.tsx。いつ光るかは run/packShow.ts）。
// aura = 札のまわりに立つ気配（閉じた袋の先バレにも、同じ気配を大きなドットで使う）。blade = 真横を向いて止まった札からあふれる光。純粋関数だけ。
// エピックとレジェンダリーの気配は同じ色にする（見分けがつくのは、めくれる直前）。
import { RAINBOW } from './luck'
import { put, sift, speck, TONE, type Field } from './plot'

/** 気配のために、札のまわりに取る余白（ドット）。 */
export const AURA_PAD = 16

const wild = (n: number) => {
  const value = Math.sin(n * 91.7 + 4.1) * 43758.5453
  return value - Math.floor(value)
}

/** 札の縁から外へ立つ、炎のような気配。w × h = 札の大きさ（ドット）。field は、まわりに AURA_PAD だけ広い。 */
export function paintOmen(field: Field, { w, h, ms }: { w: number; h: number; ms: number }) {
  const [shine, light, body, deep] = TONE.violet
  const pulse = 0.86 + 0.14 * Math.sin(ms / 260)
  /** 縁の、その場所の炎の高さ。上は高く、横は上へ流れ、下は低い。 */
  const top = (x: number) => (9.4 + 3.4 * Math.sin(x * 0.42 + ms / 150) + 2.8 * Math.sin(x * 0.93 - ms / 110)) * pulse
  const side = (y: number, seed: number) => (4.6 + 2 * Math.sin((y + ms * 0.045) * 0.44 + seed) + 1.6 * Math.sin((y + ms * 0.07) * 0.21 + seed * 2)) * pulse
  const low = (x: number) => (2.6 + 1.2 * Math.sin(x * 0.5 - ms / 190)) * pulse
  for (let y = 0; y < field.height; y++) {
    const v = y - AURA_PAD
    for (let x = 0; x < field.width; x++) {
      const u = x - AURA_PAD
      const dx = u < 0 ? -u : u >= w ? u - w + 1 : 0
      const up = v < 0 ? -v : 0
      const down = v >= h ? v - h + 1 : 0
      const away = Math.hypot(dx, up || down)
      if (away === 0) continue
      const tall = up > 0 ? (dx > 0 ? 4 + (top(u) - 4) * Math.max(0, 1 - dx / 7) : top(u)) : down > 0 ? low(u) : side(v, u < 0 ? 0 : 2.4)
      const t = away / Math.max(1, tall)
      if (t >= 1) continue
      sift(field, x, y, away <= 1 ? shine : t < 0.36 ? light : t < 0.72 ? body : deep, 1.24 - t * 0.8)
    }
  }
  // 札のまわりを昇る、光の粒。
  for (let i = 0; i < 9; i++) {
    const span = 900 + wild(i) * 900
    const turn = Math.floor(ms / span + wild(i * 3))
    const p = (ms / span + wild(i * 3)) % 1
    const x = AURA_PAD - 8 + wild(i * 7 + turn) * (w + 16)
    const y = AURA_PAD + h * (0.9 - p) - 6
    if (p < 0.9) speck(field, x + Math.sin(p * 6 + i) * 2, y, p < 0.5 && i % 3 === 0 ? 2 : 1, p < 0.4 ? shine : light)
  }
}

/** 真横を向いた札からあふれる光。t = ためた割合（0〜1）。grand = 最高の札（紫から金に変わり、終わりに虹がにじむ）。 */
export function paintBlade(field: Field, { t, h, grand }: { t: number; h: number; grand: boolean }) {
  const cx = field.width / 2
  const cy = field.height / 2
  const golden = grand && t > 0.42
  const [shine, light, body] = TONE[golden ? 'gold' : 'violet']
  const grow = Math.min(1, t * 5)
  const half = (h / 2) * grow + t * 9
  const wide = 2 + 11 * t ** 1.6
  for (let y = Math.floor(cy - half); y <= cy + half; y++) {
    const v = Math.abs(y + 0.5 - cy) / half
    const reach = wide * Math.sqrt(Math.max(0, 1 - v * v)) + (v < 0.94 ? 1 : 0)
    for (let x = Math.floor(cx - reach); x <= cx + reach; x++) {
      const off = Math.abs(x + 0.5 - cx)
      const u = off / Math.max(1, reach)
      if (off < 1.5) put(field, x, y, shine)
      else sift(field, x, y, u < 0.34 ? shine : u < 0.62 ? light : grand && t > 0.72 ? TONE[RAINBOW[Math.floor((y + 400) / 9) % 6]][2] : body, 1.15 - u)
    }
  }
  // まわりから吸い込まれる光の筋。終わりへ近づくほど、速く短くなる。
  const drawn = 1 - t
  for (let i = 0; i < 22; i++) {
    const angle = wild(i * 5) * Math.PI * 2
    const phase = (wild(i * 11) + t * 2.4) % 1
    const from = (field.width / 2 - 2) * (1 - phase) * (0.35 + 0.65 * drawn) + 5
    const length = 3 + 7 * phase
    const flat = Math.sin(angle) * 0.9
    for (let k = 0; k < length; k++) {
      sift(field, cx + Math.cos(angle) * (from + k), cy + flat * (from + k) * 1.25, k < 2 ? shine : k < length * 0.6 ? light : body, 1 - k / length * 0.6)
    }
  }
}
