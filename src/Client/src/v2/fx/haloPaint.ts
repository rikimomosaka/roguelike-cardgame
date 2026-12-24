// src/Client/src/v2/fx/haloPaint.ts
// よい物の後ろで回る光の筋を、ドットで打つ（Rays.tsx が出す）。純粋関数だけ。
import { bayer } from '../ui/pixelArt'
import { TONE, type Field, type Tone } from './plot'

const ARMS = 12

type HaloOptions = {
  /** 筋の色（順に使う）。 */
  tones: readonly Tone[]
  /** 回った角度（ラジアン）。 */
  turn: number
  /** 筋の濃さ（0〜1）。 */
  power: number
}

/** 真ん中から広がる光の筋。遠いほど、網目がまばらになって消える。 */
export function paintHalo(field: Field, cx: number, cy: number, reach: number, { tones, turn, power }: HaloOptions) {
  const ramps = tones.map(tone => TONE[tone])
  for (let y = 0; y < field.height; y++) {
    for (let x = 0; x < field.width; x++) {
      const dx = x + 0.5 - cx
      const dy = y + 0.5 - cy
      const near = 1 - Math.hypot(dx, dy) / reach
      if (near <= 0) continue
      const around = ((Math.atan2(dy, dx) + turn) / (Math.PI * 2) + 2) * ARMS
      const arm = Math.floor(around)
      const inside = around - arm
      // 筋は、真ん中が濃く、縁へ行くほど薄い。筋の間にも、うっすら光が残る。
      const beam = inside < 0.56 ? 1 - Math.abs(inside - 0.28) / 0.28 * 0.45 : 0.2
      if (bayer(x & 3, y & 3) > beam * near ** 0.8 * power * 1.2) continue
      const [shine, light, body] = ramps[arm % ramps.length]
      field.out[y * field.width + x] = near > 0.7 ? shine : near > 0.4 ? light : body
    }
  }
}
