// src/Client/src/v2/screens/fireside.ts
// メニューの、窯の前の床に並ぶ主人公たちの場所（純粋関数）。先頭の人がメニューの窓の後ろへ入らないよう、左へ詰める。
import { fitFor } from '../ui/standing'

/**
 * 人数ごとの並び。右の端が先頭の人で、左へ 1 人ずつ続く。
 * right は先頭の人の顔の位置（舞台の真ん中からの px）、gap は顔どうしの間、height は絵の高さ。
 * 絵の調理台・パン・窓と釣り合う背丈にする（この近さの床に立つ人は、台の 2 倍ほど）。顔はどれも、ロゴ・「今の旅」・メニューの間に見える。
 */
export const FIRESIDE = [
  { right: 56, gap: 0, height: 560 }, { right: 104, gap: 176, height: 560 }, { right: 128, gap: 166, height: 552 }, { right: 134, gap: 142, height: 520 },
] as const
/** 横に長いスマホの画面では、間をこの倍だけ広げる。 */
const PALM_GAP = 1.3

/** 絵の上の端と、舞台の上の端の間に残す余り（舞台の px）。 */
const HEADROOM = 8

/**
 * メニューの窓の左の端（舞台の右の端からの px）。styles/front.css・compact.css の .kv-hub__menu の right + width と同じにする
 * （ふだんは 56 + 392、小さい画面は 40 + 460）。
 */
export const MENU_REACH = { desk: 448, palm: 500 } as const
/**
 * 先頭の人の顔から、メニューの窓の左の端までに空ける幅（舞台の px）。顔と体は、窓に掛からない（1 人で立つ時の、今までの場所がこの幅）。
 * 体の右の端（顔から 140〜150px）と、大きい人（カイン・バルド）の外套や武器の端だけは窓の後ろへ入るが、窓の地は半透明なので見える。
 */
export const MENU_CLEAR = 136
/** いちばん左の人の顔を、これより左へは置かない（舞台の左の端からの px。顔が画面の端で切れない）。 */
export const LEFT_FACE = 170

export type Seat = { id: string; /** 顔の横の位置（舞台の左の端からの px）。 */ left: number; /** 足元の高さ（舞台の真ん中からの px）。 */ y: number; /** 絵の高さ（比が 1 の人の絵の高さ）。 */ height: number }

/**
 * 並んだ 1 人ずつの、顔の横の位置（舞台の左の端からの px）・足元の高さ（舞台の真ん中からの px）・絵の高さ（比が 1 の人の絵の高さ）。1 人おきに、少し奥へ下がる（目の高さは同じ）。
 * 先頭の人は、メニューの窓の左の端から MENU_CLEAR より近くへは寄らない（狭い舞台・人数の多い時は、全員を左へ詰める）。
 * 詰めると左の端（LEFT_FACE）を越える時は、顔どうしの間を狭める。もともと窓から離れている並び（1 人の時・横に長い舞台）は、動かさない。
 * 背の高い人（ui/standing.ts の段階 2・3）が並ぶ時は、その人の絵の上の端（髪飾り・武器の先）が舞台の上の端より下に来るまで、全員を同じ割合で縮める。
 * 足元は動かさない。人どうしの比も変わらない（並んでいる人だけで測るので、段階 1 の人だけの時は、今までどおりの大きさ）。
 */
export function fireside(heroes: readonly string[], stage: { width: number; height: number; compact: boolean }): Seat[] {
  const count = heroes.length
  const { right, gap, height } = FIRESIDE[count - 1]
  const wide = stage.compact ? gap * PALM_GAP : gap
  /** 先頭の人の顔。もともとの場所（舞台の真ん中から right。間を広げた分だけ右へ寄る）と、メニューの窓から離した場所の、左の方。 */
  const lead = Math.floor(Math.min(
    stage.width / 2 + right + (wide - gap) * (count - 1) / 2,
    stage.width - (stage.compact ? MENU_REACH.palm : MENU_REACH.desk) - MENU_CLEAR))
  const step = count > 1 ? Math.max(0, Math.min(wide, (lead - LEFT_FACE) / (count - 1))) : 0
  const seats = heroes.map((id, order) => {
    const tall = order % 2 ? height * 0.95 : height
    return { id, left: Math.round(lead - step * order), y: Math.round(338 - (560 - tall) * 0.65), height: tall }
  })
  /** 足元から舞台の上の端までに収まる割合（1 = 縮めない）。 */
  const fit = Math.min(1, ...seats.map(seat => fitFor([seat.id], seat.height, stage.height / 2 + seat.y - HEADROOM)))
  return seats.map(seat => ({ ...seat, height: seat.height * fit }))
}
