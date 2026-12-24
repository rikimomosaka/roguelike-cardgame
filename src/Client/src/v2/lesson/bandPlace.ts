// src/Client/src/v2/lesson/bandPlace.ts
// 案内の帯を、上と下のどちらに出すか。純粋関数だけ。

export type Box = { left: number; top: number; right: number; bottom: number }

/** 帯の幅と、上・下に出した時の、頭の先から枠の下までの範囲（舞台の px。styles/lesson.css の .kv-band と同じ）。 */
export const BAND = { width: 900, high: { top: 64, bottom: 214 }, low: { top: 156, bottom: 8 } } as const

/** 押してほしい所に、帯がかぶさらない方。どちらでもよければ、今いる側のまま（行ったり来たりさせない。初めは上）。 */
export function bandLow(target: Box | null, stage: { width: number; height: number }, now = false): boolean {
  if (!target) return false
  const left = (stage.width - BAND.width) / 2
  const across = Math.max(0, Math.min(left + BAND.width, target.right) - Math.max(left, target.left))
  const over = (top: number, bottom: number) => across * Math.max(0, Math.min(bottom, target.bottom) - Math.max(top, target.top))
  const low = over(stage.height - BAND.low.top, stage.height - BAND.low.bottom)
  const high = over(BAND.high.top, BAND.high.bottom)
  return low === high ? now : low < high
}
