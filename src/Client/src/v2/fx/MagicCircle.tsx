// src/Client/src/v2/fx/MagicCircle.tsx
// 出ている間ずっと回っている魔法陣（サモンカード・カードの変化の後ろ）。真ん中の位置に置く。
// 動きを控えめ・なしにしている時は、描き終わった 1 枚だけを出す。
import { useEffect, useRef, type CSSProperties } from 'react'
import { usePresentationSettings } from '../../presentation'
import { magicCircle, type Tone } from './plot'

type Props = {
  tone: Tone
  /** 半径（舞台の px）。 */
  radius: number
  /** 縦のつぶれ（1 = 正面、0.3 = 床）。 */
  flat?: number
  /** 1 秒に回る角度（ラジアン）。 */
  spin?: number
  dot?: number
  className?: string
  /** 真ん中の位置。 */
  style?: CSSProperties
}

const DRAW_MS = 620
const FRAME_MS = 1000 / 24

export function MagicCircle({ tone, radius, flat = 1, spin = 0.5, dot = 2, className, style }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { effectiveMotionLevel: level } = usePresentationSettings()
  const columns = Math.ceil(radius / dot) * 2 + 4
  const rows = Math.ceil((radius * flat) / dot) * 2 + 4
  /** 色や速さが変わっても、描き始めと回り具合を続ける。 */
  const bornRef = useRef<number | null>(null)
  const turnRef = useRef(0)

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const image = ctx.createImageData(columns, rows)
    const field = { width: columns, height: rows, out: new Uint32Array(image.data.buffer) }
    const paint = (drawn: number) => {
      field.out.fill(0)
      magicCircle(field, columns / 2, rows / 2, radius / dot, { tone, turn: turnRef.current, flat, drawn })
      ctx.putImageData(image, 0, 0)
    }
    if (level !== 'full') {
      paint(1)
      return
    }
    let frame = 0
    let last = performance.now()
    bornRef.current ??= last
    const born = bornRef.current
    const step = (now: number) => {
      if (now - last >= FRAME_MS) {
        turnRef.current += ((now - last) / 1000) * spin
        last = now
        paint(Math.min(1, (now - born) / DRAW_MS))
      }
      frame = window.requestAnimationFrame(step)
    }
    frame = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(frame)
  }, [columns, dot, flat, level, radius, rows, spin, tone])

  return (
    <canvas ref={canvasRef} className={`kv-circle ${className ?? ''}`} width={columns} height={rows} aria-hidden="true"
      style={{ width: columns * dot, height: rows * dot, marginLeft: -columns * dot / 2, marginTop: -rows * dot / 2, ...style }} />
  )
}
