// src/Client/src/v2/battle/hudSpots.ts
// 主人公ごとの反応（heroSigns.ts）が使う、操作の道具（ゲージ・奥義のボタン・エナジーの器）の今の場所と、その光らせ方。
import type { MotionLevel } from '../../presentation'
import { stageRect } from '../ui/stageRect'
import type { HudPart, HudSpot } from './heroSigns'

const PART: Readonly<Record<HudPart, string>> = { gauge: '.kv-gauge__bar', ultimate: '.kv-skill[data-skill="ultimate"]', vessel: '.kv-energy' }

const ring = (alpha: number, offset: number) => ({ outline: `2px solid rgba(255, 229, 138, ${alpha})`, outlineOffset: `${offset}px` })
/** 奥義のボタン: ゲージから走った印が着く頃に、ふくらんで光り、枠の光が外へひろがる。 */
const BURST: Keyframe[] = [
  { scale: '1', filter: 'brightness(1)', ...ring(0, 0) },
  { offset: 0.34, scale: '1', filter: 'brightness(1)', ...ring(0, 0) },
  { offset: 0.42, scale: '1.1', filter: 'brightness(1.9)', ...ring(1, 2) },
  { offset: 0.62, scale: '0.98', filter: 'brightness(1.35)', ...ring(0.7, 8) },
  { scale: '1', filter: 'brightness(1)', ...ring(0, 14) },
]
/** 動きを控えめにしている時は、その場で 1 度光るだけ。 */
const GLOW: Keyframe[] = [{ filter: 'brightness(1)', ...ring(0, 2) }, { offset: 0.3, filter: 'brightness(1.6)', ...ring(1, 2) }, { filter: 'brightness(1)', ...ring(0, 2) }]
/** 閃光を止めている時は、明るくせずに、枠だけで知らせる。 */
const dim = (frames: readonly Keyframe[]): Keyframe[] => frames.map(frame => {
  const calm = { ...frame }
  delete calm.filter
  return calm
})
/** エナジーの器: 中身が跳ねて、器ごと揺れる（数字も一緒に）。 */
const SLOSH: Keyframe[] = [
  { scale: '1 1', rotate: '0deg', transformOrigin: '50% 90%' },
  { offset: 0.14, scale: '1.14 0.86', rotate: '0deg', transformOrigin: '50% 90%' },
  { offset: 0.36, scale: '0.92 1.14', rotate: '-7deg', transformOrigin: '50% 90%' },
  { offset: 0.6, scale: '1.05 0.95', rotate: '6deg', transformOrigin: '50% 90%' },
  { offset: 0.82, scale: '0.98 1.02', rotate: '-2deg', transformOrigin: '50% 90%' },
  { scale: '1 1', rotate: '0deg', transformOrigin: '50% 90%' },
]
const DIM_BURST = dim(BURST)
const DIM_GLOW = dim(GLOW)

const running = new WeakMap<Element, Animation>()

/** 今の場所（舞台の座標）。出ていなければ null。bright = 閃光を出してよいか。 */
export function hudSpot(part: HudPart, motion: MotionLevel, bright = true): HudSpot | null {
  const element = document.querySelector<HTMLElement>(`.kv-battle ${PART[part]}`)
  if (!element) return null
  const full = motion === 'full'
  const glow = () => {
    if (part === 'gauge' || (part === 'vessel' && !full)) return
    running.get(element)?.cancel()
    const [frames, duration] = part === 'vessel' ? [SLOSH, 620] : full ? [bright ? BURST : DIM_BURST, 940] : [bright ? GLOW : DIM_GLOW, 900]
    running.set(element, element.animate(frames, { duration, easing: 'ease-out' }))
  }
  return { ...stageRect(element), glow }
}
