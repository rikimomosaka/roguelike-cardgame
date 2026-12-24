// src/Client/src/v2/battle/dock.ts
// 指でつかんでいる間の説明を、上の左右どちらに出すか。指とその先（狙う相手）を隠さない側に出し、近づいたら反対側へ移す。純粋関数だけ。
import { CARD, metricsOf, NOTE_GAP, type Point, type Size } from './layout'

export type DockSide = 'left' | 'right'

/** 上の帯の下・舞台の端・真ん中との間。 */
const TOP = 62
const EDGE = 12
const MIDDLE = 20
/** 下は、長い説明でも切れない所まで（短い説明は、その分だけの高さで出る）。 */
const BOTTOM = 24
/** 手札の高さ。つかみ始めの、指がまだ手札の上にある間は、側を移さない（アタックは、敵のいない側に出したまま）。 */
const HAND = 240
/** 指がこれより近づいたら、反対側へ移る。 */
const NEAR = 56

/** 説明に出す札の拡大率。面の文が、そのまま読める大きさ。 */
export const dockScale = (stage: Size): number => stage.compact ? 2.4 : 1.75

/** 札と説明を横に並べた幅。左右が重ならないように、舞台の半分まで（小さい画面では字が大きいので、半分をいっぱいに使う）。 */
export function dockRect(side: DockSide, stage: Size): { x: number; y: number; width: number; height: number } {
  const half = stage.width / 2 - EDGE - MIDDLE
  const width = Math.round(stage.compact ? half : Math.min(CARD.width * dockScale(stage) + NOTE_GAP + metricsOf(stage).note, half))
  return { x: side === 'left' ? EDGE : stage.width - EDGE - width, y: TOP, width, height: stage.height - TOP - BOTTOM }
}

function near(side: DockSide, at: Point, stage: Size): boolean {
  const { x, width } = dockRect(side, stage)
  return at.x > x - NEAR && at.x < x + width + NEAR && at.y < stage.height - HAND + NEAR
}

/** 今の側に指が近づいて、反対側が空いている時だけ移る（真ん中で、行ったり来たりしない）。 */
export function dockSide(side: DockSide, at: Point, stage: Size): DockSide {
  const other = side === 'left' ? 'right' : 'left'
  return near(side, at, stage) && !near(other, at, stage) ? other : side
}
