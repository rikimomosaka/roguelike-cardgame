// src/Client/src/v2/ui/cardBackIcons.ts
// デッキ・山札・捨札の印。どれも、カードの裏面（assets/cards/back: 紺の地・水色の縁・羅針の星）を小さく打ち直して重ねた物。
// 置き方で見分ける: デッキ = 手に持って開いた束、山札 = そろえて積んだ山、捨札 = 向きがばらばらの山。1 ドット = 舞台の 1 px。
import { bitmap, dot, type Bitmap, type Paint } from './pixelArt'

export type BackPile = 'deck' | 'draw' | 'discard'

/** 印の大きさ（px）。 */
export const BACK_ICON = { width: 38, height: 38 } as const

const INK: Paint = '#04081F'
/** 縁の外側から: 明るい縁・紺の隙間・細い線。 */
const RIM: Paint = '#9BE2FF'
const GAP: Paint = '#0C2470'
const LINE: Paint = '#3F93EA'
/** 地: 真ん中ほど明るい。 */
const FIELD: readonly Paint[] = ['#1C56BE', '#143F9C', '#0E2C78']
/** 羅針の星の、光の当たる面と陰の面。 */
const LIT: Paint = '#FFFFFF'
const SHADE: Paint = '#8AD6FF'

type Card = { width: number; height: number }
/** 真ん中から (u, v) の所の、裏面の色。外は null。 */
function backAt(u: number, v: number, { width, height }: Card): Paint | null {
  const across = Math.abs(u)
  const down = Math.abs(v)
  const depth = Math.min(width / 2 - across, height / 2 - down, (width + height) / 2 - across - down - 1.5)
  if (depth <= 0) return null
  if (depth <= 1) return INK
  if (depth <= 2) return RIM
  if (depth <= 3) return GAP
  // 羅針の星: 縦と横の、細い菱形を重ねる。
  const [tall, wide] = [height * 0.36, width * 0.35]
  if (across / 2.1 + down / tall < 1) return u <= 0 ? LIT : SHADE
  if (across / wide + down / 2.1 < 1) return v <= 0 ? LIT : SHADE
  const far = Math.hypot(u, v)
  if (Math.abs(far - width * 0.29) < 0.62) return LINE
  return FIELD[Math.min(2, Math.floor(far / (width * 0.27)))]
}

/** 1 枚を、(x, y) を真ん中にして、turn 度だけ傾けて置く。 */
function lay(target: Bitmap, card: Card, x: number, y: number, turn: number) {
  const [cos, sin] = [Math.cos(turn * Math.PI / 180), Math.sin(turn * Math.PI / 180)]
  for (let j = 0; j < target.height; j++) {
    for (let i = 0; i < target.width; i++) {
      const [dx, dy] = [i + 0.5 - x, j + 0.5 - y]
      const paint = backAt(dx * cos + dy * sin, dy * cos - dx * sin, card)
      if (paint) dot(target, i, j, paint)
    }
  }
}

/** 奥から手前へ: x・y・傾き。 */
const LAID: Readonly<Record<BackPile, { card: Card; at: readonly (readonly [number, number, number])[] }>> = {
  deck: { card: { width: 18, height: 26 }, at: [[10.5, 20, -17], [27.5, 20, 17], [19, 18, 0]] },
  draw: { card: { width: 21, height: 30 }, at: [[23.5, 16, 0], [20.5, 18, 0], [17.5, 20, 0]] },
  discard: { card: { width: 19, height: 27 }, at: [[24, 18, 34], [14, 19, -21], [20.5, 19.5, 7]] },
}

export function drawBackIcon(pile: BackPile): Bitmap {
  const made = bitmap(BACK_ICON.width, BACK_ICON.height)
  const { card, at } = LAID[pile]
  for (const [x, y, turn] of at) lay(made, card, x, y, turn)
  return made
}
