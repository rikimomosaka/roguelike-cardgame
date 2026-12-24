// src/Client/src/v2/fx/PaintLoop.tsx
// 決まった長さの間だけ、1 こまずつ打ち直す canvas（奥義の帯・レジェンダリーの光の筋）。何を打つかは paint が決める。
import { useEffect, useRef, type CSSProperties } from 'react'
import { usePresentationSettings } from '../../presentation'
import type { Field } from './plot'

const FRAME_MS = 1000 / 30

/** t = 全体の進み（0〜1）、ms = 始まってからの時間（筋や印が流れる。閃光を止めている時は、いつも 0 = 流れない）。 */
export type Painter = (field: Field, t: number, ms: number) => void

type Props = {
  /** 大きさはドット（舞台の px ÷ dot）。 */
  width: number
  height: number
  dot: number
  /** 打ち続ける長さ。Infinity = 消えるまで（t はいつも 0。ms だけが進む）。 */
  ms: number
  /** 毎回同じ関数を渡す（変わると、最初から打ち直す）。 */
  paint: Painter
  /** 動かさない（途中の 1 こまだけを出す）。 */
  still?: boolean
  /** 動かさない時に出すこま（進み 0〜1）。 */
  stillAt?: number
  className?: string
  style?: CSSProperties
}

export function PaintLoop({ width, height, dot, ms, paint, still, stillAt = 0.5, className, style }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { flashesEnabled: runs } = usePresentationSettings()
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const image = ctx.createImageData(width, height)
    const field = { width, height, out: new Uint32Array(image.data.buffer) }
    const show = (t: number, now: number) => {
      field.out.fill(0)
      paint(field, t, now)
      ctx.putImageData(image, 0, 0)
    }
    if (still) {
      show(stillAt, 0)
      return
    }
    let frame = 0
    let last = -1
    const born = performance.now()
    const step = (now: number) => {
      const tick = Math.floor(now / FRAME_MS)
      const t = Math.max(0, Math.min(1, (now - born) / ms))
      // 終わりのこまは、いつも打つ（打たずに止まると、閉じかけの絵が残る）。
      if (tick !== last || t === 1) {
        last = tick
        show(t, runs ? Math.max(0, now - born) : 0)
      }
      if (t < 1) frame = window.requestAnimationFrame(step)
    }
    frame = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(frame)
  }, [height, ms, paint, runs, still, stillAt, width])
  return <canvas ref={canvasRef} className={className} width={width} height={height} aria-hidden="true" style={{ ...style, width: width * dot, height: height * dot }} />
}
