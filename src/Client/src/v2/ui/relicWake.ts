// src/Client/src/v2/ui/relicWake.ts
// 戦いでレリックが働いた時に、上の帯に並ぶそのレリックを起こす（跳ねて、金色に光る）。
import type { MotionLevel } from '../../presentation'
import { stageRect } from './stageRect'

/** 枠の色。絵ごと明るくしている間は、その分だけ濃い色で塗っておかないと、金色に見えない。 */
const ring = (alpha: number, offset: number) => ({ outline: `2px solid rgba(190, 110, 30, ${alpha})`, outlineOffset: `${offset}px` })
/** 閃光を止めている時: 絵は明るくせず、枠だけをはっきりした金色で出す。 */
const plain = (frames: readonly Keyframe[]): Keyframe[] => frames.map(frame => {
  const calm: Keyframe = { ...frame, outline: String(frame.outline).replace('190, 110, 30', '255, 211, 110') }
  delete calm.filter
  return calm
})

/** 沈んでから跳ね上がり、四角い光が外へひろがる。 */
const HOP: Keyframe[] = [
  { offset: 0, translate: '0 0', scale: '1 1', filter: 'brightness(1)', ...ring(0, 0) },
  { offset: 0.12, translate: '0 3px', scale: '1.12 0.86', filter: 'brightness(1.4)', ...ring(1, 0) },
  { offset: 0.36, translate: '0 -8px', scale: '0.94 1.1', filter: 'brightness(2.2)', ...ring(0.9, 3) },
  { offset: 0.7, translate: '0 2px', scale: '1.08 0.92', filter: 'brightness(1.5)', ...ring(0.4, 7) },
  { offset: 1, translate: '0 0', scale: '1 1', filter: 'brightness(1)', ...ring(0, 10) },
]
/** 動きを控えめにしている時は、その場で光るだけ。 */
const GLOW: Keyframe[] = [
  { filter: 'brightness(1)', ...ring(0, 2) },
  { offset: 0.2, filter: 'brightness(1.8)', ...ring(1, 2) },
  { filter: 'brightness(1)', ...ring(0, 2) },
]
const HOP_MS = 460
const GLOW_MS = 700
const DIM_HOP = plain(HOP)
const DIM_GLOW = plain(GLOW)

const awake = new WeakMap<Element, Animation>()

/** 起こした所（舞台の座標）を返す。並び切らずに隠れている物は、「＋N」のボタンが代わりに跳ねる。bright = 閃光を出してよいか。 */
export function wakeRelic(relicId: string, motion: MotionLevel, bright = true): { x: number; y: number } | null {
  if (motion === 'off') return null
  const icon = [...document.querySelectorAll<HTMLElement>('.kv-head__relics .kv-relic')].find(({ dataset }) => dataset.relicId === relicId)
    ?? document.querySelector<HTMLElement>('.kv-head__more')
  if (!icon) return null
  // 続けて働いた時は、始めから跳ね直す。
  awake.get(icon)?.cancel()
  const { left, top, width, height } = stageRect(icon)
  const hops = motion === 'full'
  awake.set(icon, icon.animate(hops ? bright ? HOP : DIM_HOP : bright ? GLOW : DIM_GLOW, { duration: hops ? HOP_MS : GLOW_MS, easing: 'ease-out' }))
  return { x: left + width / 2, y: top + height / 2 }
}
