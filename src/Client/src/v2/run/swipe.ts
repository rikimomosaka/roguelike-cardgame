// src/Client/src/v2/run/swipe.ts
// なぞって、袋を破る・札をめくる時の決まり。的の上からでなくても、近くから始めて、上を横に通り抜ければよい。
// 速く払うと、動いた知らせは飛び飛びに届く。だから点ではなく、前の所から今の所までの線が、的の中を通った長さで決める。純粋関数だけ。
import type { Point } from '../battle/layout'
import type { StageRect } from '../ui/stageRect'

/** 手ざわりを変える時は、ここだけを直す。 */
export const SWIPE = {
  /** 的の外の、どこまでから始められるか（的の短い辺に対して）。 */
  around: 0.5,
  /** 動き始めたとみなす長さ（画面の CSS px）。 */
  from: 6,
  /** 的の中を横に通った長さが、的の幅のこれだけになったら、破れる・めくれる。 */
  pass: 0.25,
  /** 袋の上から始めて、さっと払った時（ms より速い）は、短くてもよい。 */
  flick: { pass: 0.12, ms: 260 },
} as const

/** この的へのなぞりを、始めてよい所か。 */
export function canStart({ left, top, width, height }: StageRect, { x, y }: Point): boolean {
  const room = Math.min(width, height) * SWIPE.around
  return x >= left - room && x <= left + width + room && y >= top - room && y <= top + height + room
}

/** 横に払ったか（縦に動かしたのではなく）。 */
export const sideways = (start: Point, at: Point): boolean => Math.abs(at.x - start.x) >= Math.abs(at.y - start.y)

/** a から b への線のうち、的の中の所（入った点と、出た点）。通らなければ null。 */
export function within({ left, top, width, height }: StageRect, a: Point, b: Point): { from: Point; to: Point } | null {
  let [start, end] = [0, 1]
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  for (const [move, room] of [[-dx, a.x - left], [dx, left + width - a.x], [-dy, a.y - top], [dy, top + height - a.y]]) {
    if (move === 0) {
      if (room < 0) return null
    } else if (move < 0) start = Math.max(start, room / move)
    else end = Math.min(end, room / move)
  }
  if (start > end) return null
  const on = (t: number): Point => ({ x: a.x + dx * t, y: a.y + dy * t })
  return { from: on(start), to: on(end) }
}

/** 1 つの的の上を、どこから入って（enter）、どこまで来たか（at）。near・far = 通った所の左の端と右の端。 */
export type Pass = { enter: number; at: number; near: number; far: number }

/** a から b まで動いた分を、足す。 */
export function passOn(pass: Pass | undefined, rect: StageRect, a: Point, b: Point): Pass | undefined {
  const part = within(rect, a, b)
  if (!part) return pass
  const [from, to] = [part.from.x, part.to.x]
  return {
    enter: pass?.enter ?? from, at: to,
    near: Math.min(pass?.near ?? from, from, to), far: Math.max(pass?.far ?? from, from, to),
  }
}
