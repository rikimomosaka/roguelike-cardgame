// src/Client/src/v2/ui/cardBackIcons.ts
// デッキ・山札・捨札の印。どれも、カードの裏面（assets/cards/back: 紺の地・水色の縁・羅針の星）を小さく打ち直して重ねた物。
// 置き方で見分ける: デッキ = 手に持って開いた束、山札 = そろえて積んだ山、捨札 = ゴミ箱に斜めに入ったカード。1 ドット = 舞台の 1 px。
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

/** 1 枚を、(x, y) を真ん中にして、turn 度だけ傾けて置く。keep が false を返す所には塗らない。 */
function lay(target: Bitmap, card: Card, x: number, y: number, turn: number, keep: (i: number, j: number) => boolean = () => true) {
  const [cos, sin] = [Math.cos(turn * Math.PI / 180), Math.sin(turn * Math.PI / 180)]
  for (let j = 0; j < target.height; j++) {
    for (let i = 0; i < target.width; i++) {
      const [dx, dy] = [i + 0.5 - x, j + 0.5 - y]
      const paint = backAt(dx * cos + dy * sin, dy * cos - dx * sin, card)
      if (paint && keep(i, j)) dot(target, i, j, paint)
    }
  }
}

/** 奥から手前へ: x・y・傾き。 */
const LAID: Readonly<Record<Exclude<BackPile, 'discard'>, { card: Card; at: readonly (readonly [number, number, number])[] }>> = {
  deck: { card: { width: 18, height: 26 }, at: [[10.5, 20, -17], [27.5, 20, 17], [19, 18, 0]] },
  draw: { card: { width: 21, height: 30 }, at: [[23.5, 16, 0], [20.5, 18, 0], [17.5, 20, 0]] },
}

/** ゴミ箱の金物: 外の線・光の当たる面・地・陰・溝、口の中の暗がり。 */
export const BIN = { ink: INK, light: '#BCC9E6', mid: '#7D8DB6', dark: '#4C5985', groove: '#2E3863', hollow: '#02040F' } as const satisfies Record<string, Paint>
/** ゴミ箱の形（y は上から）: 口の奥の線、手前の縁（上と下）、胴の下の線。胴の幅は、縁の下から底へ少しずつ細くなる。 */
export const BIN_AT = { back: 16, lip: 19, lipEnd: 22, bottom: 36 } as const
const MOUTH = { left: 6, right: 31 }
const LIP = { left: 4, right: 33 }
const bodyEdges = (y: number): [number, number] => {
  const narrow = Math.round((y - BIN_AT.lipEnd) * 2 / (BIN_AT.bottom - BIN_AT.lipEnd))
  return [MOUTH.left + narrow, MOUTH.right - narrow]
}
/** 胴の溝の位置（左の端から）。 */
const GROOVES = [5, 10, 15, 20]

/** 捨札 = ゴミ箱に、裏向きのカードが 2 枚、斜めに入りかけている。 */
function drawDiscard(): Bitmap {
  const made = bitmap(BACK_ICON.width, BACK_ICON.height)
  // 口の奥の線と、中の暗がり。カードはここから出ている。
  for (let x = MOUTH.left + 1; x < MOUTH.right; x++) dot(made, x, BIN_AT.back, BIN.ink)
  for (let y = BIN_AT.back + 1; y < BIN_AT.lip; y++) {
    dot(made, MOUTH.left, y, BIN.ink)
    dot(made, MOUTH.right, y, BIN.ink)
    for (let x = MOUTH.left + 1; x < MOUTH.right; x++) dot(made, x, y, BIN.hollow)
  }
  // 口より下と、口の外には塗らない（中へ沈んでいる）。
  const inside = (x: number, y: number) => y < BIN_AT.back || (y < BIN_AT.lip && x > MOUTH.left && x < MOUTH.right)
  // 星が欠けて見えないよう、傾きは浅く。奥の 1 枚は高く、手前の 1 枚は深く沈んでいる。
  const card = { width: 16, height: 23 }
  lay(made, card, 23.5, 12.5, 11, inside)
  lay(made, card, 13.5, 15, -9, inside)
  // 手前の縁: 上の線・光・地・下の線。
  for (let x = LIP.left; x <= LIP.right; x++) {
    const end = x === LIP.left || x === LIP.right
    dot(made, x, BIN_AT.lip, BIN.ink)
    dot(made, x, BIN_AT.lip + 1, end ? BIN.ink : x > LIP.right - 6 ? BIN.mid : BIN.light)
    dot(made, x, BIN_AT.lip + 2, end ? BIN.ink : x > LIP.right - 6 ? BIN.dark : BIN.mid)
    dot(made, x, BIN_AT.lipEnd, BIN.ink)
  }
  // 胴: 左から光が当たり、右ほど暗い。縦の溝の右隣は、光を受けて明るい。
  for (let y = BIN_AT.lipEnd + 1; y < BIN_AT.bottom; y++) {
    const [left, right] = bodyEdges(y)
    dot(made, left, y, BIN.ink)
    dot(made, right, y, BIN.ink)
    for (let x = left + 1; x < right; x++) {
      const from = x - MOUTH.left
      const across = (x - left) / (right - left)
      const paint = GROOVES.includes(from) ? BIN.groove
        : GROOVES.includes(from - 1) ? BIN.light
          : across < 0.2 ? BIN.light : across < 0.68 ? BIN.mid : BIN.dark
      dot(made, x, y, paint)
    }
  }
  const [left, right] = bodyEdges(BIN_AT.bottom)
  for (let x = left; x <= right; x++) dot(made, x, BIN_AT.bottom, BIN.ink)
  return made
}

export function drawBackIcon(pile: BackPile): Bitmap {
  if (pile === 'discard') return drawDiscard()
  const made = bitmap(BACK_ICON.width, BACK_ICON.height)
  const { card, at } = LAID[pile]
  for (const [x, y, turn] of at) lay(made, card, x, y, turn)
  return made
}
