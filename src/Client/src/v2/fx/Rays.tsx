// src/Client/src/v2/fx/Rays.tsx
// よい物の後ろで、ゆっくり回る光の筋（宝箱から出たレリック・レジェンダリーの札・手に入れたレリック）。
// よい物ほど筋がはっきりし、最高の当たりでは筋ごとに虹の色になる。動きを控えめ・なしにしている時と、閃光を止めている時は、止まった 1 枚。
import { useEffect, useRef, type CSSProperties } from 'react'
import { usePresentationSettings } from '../../presentation'
import { paintHalo } from './haloPaint'
import { LUCK_TONE, RAINBOW, type Luck } from './luck'
import type { Tone } from './plot'

const FRAME_MS = 1000 / 15
const OPEN_MS = 420

type Props = {
  luck: Luck
  /** 半径（舞台の px）。 */
  radius: number
  dot?: number
  /** 色を、よさの段階とは別の物にする。 */
  tone?: Tone
  className?: string
  /** 真ん中の位置。 */
  style?: CSSProperties
}

export function Rays({ luck, radius, dot = 3, tone, className, style }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { effectiveMotionLevel: motion, flashesEnabled } = usePresentationSettings()
  const still = motion !== 'full' || !flashesEnabled
  const size = Math.ceil(radius / dot) * 2
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const image = ctx.createImageData(size, size)
    const field = { width: size, height: size, out: new Uint32Array(image.data.buffer) }
    const tones: readonly Tone[] = tone ? [tone] : luck === 3 ? RAINBOW : [LUCK_TONE[luck]]
    const paint = (open: number, turn: number) => {
      field.out.fill(0)
      paintHalo(field, size / 2, size / 2, (size / 2) * open, { tones, turn, power: 0.5 + luck * 0.14 })
      ctx.putImageData(image, 0, 0)
    }
    if (still) {
      paint(1, 0.2)
      return
    }
    let frame = 0
    let last = -1
    const born = performance.now()
    const step = (now: number) => {
      const tick = Math.floor(now / FRAME_MS)
      if (tick !== last) {
        last = tick
        const ms = Math.max(0, now - born)
        paint(1 - (1 - Math.min(1, ms / OPEN_MS)) ** 3, (ms / 1000) * (0.16 + luck * 0.06))
      }
      frame = window.requestAnimationFrame(step)
    }
    frame = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(frame)
  }, [luck, size, still, tone])
  return (
    <canvas ref={canvasRef} className={`kv-rays ${className ?? ''}`} width={size} height={size} aria-hidden="true"
      style={{ width: size * dot, height: size * dot, marginLeft: -size * dot / 2, marginTop: -size * dot / 2, ...style }} />
  )
}
