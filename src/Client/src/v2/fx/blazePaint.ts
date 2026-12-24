// src/Client/src/v2/fx/blazePaint.ts
// 奥義の名乗りの地を 1 こま分だけ打つ計算: 画面いっぱいの、主人公の色の集中線。
// 主人公の体から弾けて広がり、終わりは同じ所から丸く開いて、戦場へ戻る（帯や線を残さない）。座標はどれもドット。
import { bayer } from '../ui/pixelArt'
import { wild } from './bandPaint'
import { plotMark, type Mark } from './marks'
import { NIGHT, TONE, type Field, type Tone } from './plot'

type Spot = { x: number; y: number }
export type Blaze = {
  /** 線が集まる所（顔の後ろ）。 */
  focus: Spot
  /** 字の後ろ（真ん中と、半分の大きさ）。ここは夜に沈めて、字を読みやすくする。 */
  calm: Spot & { rx: number; ry: number }
  /** 弾けて広がり、終わりに開く所（主人公の体）。 */
  from: Spot
}
type Look = { tone: Tone; accent: Tone; mark: Mark }

/** 線の数。 */
const SLICES = 120
/** 広がり切る所と、開き始める所（進み 0〜1）。 */
const SPREAD = 0.08
const OPEN_AT = 0.86
/** 広がる縁・開く縁の、光の太さ。 */
const RIM = 9
/** 飛んでくる印の数。 */
const MARK_COUNT = 18

const clamp = (value: number) => Math.max(0, Math.min(1, value))

/** 画面の大きさと置き方が決まったら 1 度だけ作る（画素ごとの向きと遠さを、先に計っておく）。返すのは、1 こまを打つ関数。t は 0〜1。 */
export function blazePainter(width: number, height: number, { focus, calm, from }: Blaze, { tone, accent, mark }: Look): (field: Field, t: number, ms: number) => void {
  const cells = width * height
  /** この遠さで、夜に沈み切る。 */
  const span = height * 1.05
  const reach = Math.hypot(Math.max(from.x, width - from.x), Math.max(from.y, height - from.y)) + 1
  const far = new Float32Array(cells)
  const gap = new Float32Array(cells)
  const side = new Float32Array(cells)
  const veil = new Float32Array(cells)
  const sieve = new Float32Array(cells)
  const slice = new Uint8Array(cells)
  for (let i = 0; i < cells; i++) {
    const x = i % width
    const y = Math.floor(i / width)
    const dx = x + 0.5 - focus.x
    const dy = y + 0.5 - focus.y
    const turn = (Math.atan2(dy, dx) / (Math.PI * 2) + 1) * SLICES
    far[i] = Math.hypot(dx, dy) / span
    gap[i] = Math.hypot(x + 0.5 - from.x, y + 0.5 - from.y)
    slice[i] = Math.floor(turn) % SLICES
    side[i] = Math.abs(turn % 1 - 0.5) * 2
    // 字のある所は全部沈め、まわりへは、ゆっくり溶けていく（暗い丸が浮いて見えないように）。
    veil[i] = clamp((2.1 - Math.hypot((x - calm.x) / calm.rx, (y - calm.y) / calm.ry)) / 1.1)
    sieve[i] = bayer(x, y)
  }
  const [shine, light, body, deep] = TONE[tone]
  const [markShine, markLight, markBody, markDeep] = TONE[accent]
  // 線ごとの、このこまの姿。
  const inner = new Float32Array(SLICES)
  const wide = new Float32Array(SLICES)
  const head = new Float32Array(SLICES)
  const long = new Float32Array(SLICES)

  return (field, t, ms) => {
    const { out } = field
    const edge = t < SPREAD ? (1 - (1 - t / SPREAD) ** 2) * reach : Infinity
    const hole = t > OPEN_AT ? ((t - OPEN_AT) / (1 - OPEN_AT)) ** 1.5 * reach : -Infinity
    const beat = Math.floor(ms / 80)
    for (let s = 0; s < SLICES; s++) {
      // 外から内へ尖る、暗い線。内の端が、細かく震える。
      inner[s] = 0.36 + wild(s * 5 + beat * 31) * 0.4
      wide[s] = 0.2 + wild(s * 3) * 0.7
      // 内から外へ走る、光の筋。
      const cycle = 1.1 + wild(s * 11) * 0.8
      head[s] = (ms * (0.0011 + wild(s * 7) * 0.0012) + wild(s * 13) * cycle) % cycle
      long[s] = wild(s * 17) > 0.42 ? 0.14 + wild(s * 19) * 0.3 : 0
    }
    for (let i = 0; i < cells; i++) {
      const rim = Math.min(edge - gap[i], gap[i] - hole)
      if (rim < 0) continue
      const mesh = sieve[i]
      if (rim < 2) { out[i] = shine; continue }
      if (rim < 5) { out[i] = light; continue }
      if (rim < RIM && mesh < 0.6) { out[i] = body; continue }
      const d = far[i]
      const s = slice[i]
      // 地: 顔の後ろが一番明るく、外へ行くほど夜に沈む。
      let color = d < 0.42 ? (mesh < (0.42 - d) / 0.14 ? light : body) : d < 0.74 ? (mesh < (d - 0.46) / 0.28 ? deep : body) : mesh < (d - 0.7) / 0.6 ? NIGHT : deep
      if (veil[i] > mesh) color = mesh < (1 - veil[i]) * 0.55 ? deep : NIGHT
      else {
        if (side[i] < wide[s] * clamp((d - inner[s]) / 0.34)) color = NIGHT
        const lag = head[s] - d
        if (lag >= 0 && lag < long[s] && side[i] < 0.44) color = lag < long[s] * 0.3 ? shine : lag < long[s] * 0.65 ? light : body
      }
      out[i] = color
    }
    // 主人公の印が、奥から手前へ飛んでくる。
    for (let k = 0; k < MARK_COUNT; k++) {
      const cycle = 1.3
      const d = (ms * (0.0006 + wild(k * 3) * 0.0007) + wild(k * 7) * cycle) % cycle
      if (d < 0.3) continue
      const angle = wild(k * 23) * Math.PI * 2
      const x = Math.round(focus.x + Math.cos(angle) * d * span)
      const y = Math.round(focus.y + Math.sin(angle) * d * span)
      if (x < 0 || y < 0 || x >= width || y >= height) continue
      const size = 1 + Math.floor(d * 2.6)
      const at = gap[y * width + x]
      if (at + size * 6 > edge || at - size * 6 < hole) continue
      plotMark(field, mark, x, y, size, veil[y * width + x] > 0.2 ? markDeep : size > 3 ? markShine : size > 2 ? markLight : markBody)
    }
  }
}
