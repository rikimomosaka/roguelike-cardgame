// src/Client/src/v2/run/forgeBeats.ts
// カードを鍛える（強化）時の、槌を打つ拍。

/** 槌を 1 振りする長さ（ふつう・最後の 1 打）。 */
export const SWING_MS = 400
export const LAST_SWING_MS = 620

export type ForgeBeat = {
  /** 打つカード（左から）。 */
  card: number
  /** 当たる時刻。 */
  at: number
  /** この 1 打で、生まれ変わる。 */
  last: boolean
}

/** 変わった所を読む長さ（rows = いちばん多い札の、変わった行の数）。押せば、いつでも閉じる。 */
export const READ_MS = 2300
export const readMs = (rows: number) => READ_MS + Math.min(1400, Math.max(0, rows - 1) * 450)

/** 1 枚なら 3 度打ち（1 打目で赤熱し、2 打目で変わる所が光り）、最後の 1 打で生まれ変わる。何枚もある時は、左から 1 枚ずつ打っていく。 */
export function forgeBeats(count: number): readonly ForgeBeat[] {
  if (count === 1) return [{ card: 0, at: 480, last: false }, { card: 0, at: 860, last: false }, { card: 0, at: 1480, last: true }]
  return Array.from({ length: count }, (_, card) => ({ card, at: 560 + card * 320, last: true }))
}
