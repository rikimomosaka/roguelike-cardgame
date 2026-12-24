// src/Client/src/v2/run/BlockWipe.tsx
// 場面転換の幕。絵の計算は wipes.ts。言葉は、ドットの字を大きく出す。
import { useEffect, useRef } from 'react'
import { useStageSize } from '../ui/useStageSize'
import { paintWipe, WIPE_MS, type WipeLook, type WipePhase } from './wipes'

/** 1 ドットの大きさ（舞台の px）。 */
const DOT = 4

type Props = {
  look: WipeLook
  phase: WipePhase
  /** 砕け始める所（舞台の px）。無ければ真ん中。 */
  from?: { x: number; y: number } | null
}

export function BlockWipe({ look, phase, from }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const bornRef = useRef<number | null>(null)
  const { width, height } = useStageSize()
  const columns = Math.ceil(width / DOT)
  const rows = Math.ceil(height / DOT)
  const startX = from ? from.x / DOT : columns / 2
  const startY = from ? from.y / DOT : rows / 2

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const image = ctx.createImageData(columns, rows)
    const field = { width: columns, height: rows, out: new Uint32Array(image.data.buffer) }
    const start = performance.now()
    bornRef.current ??= start
    const born = bornRef.current
    let frame = 0
    const step = (now: number) => {
      paintWipe(field, { phase, t: Math.min(1, Math.max(0, now - start) / WIPE_MS), ms: now - born, tone: look.tone, from: { x: startX, y: startY } })
      ctx.putImageData(image, 0, 0)
      frame = window.requestAnimationFrame(step)
    }
    step(start)
    return () => window.cancelAnimationFrame(frame)
  }, [columns, look.tone, phase, rows, startX, startY])

  return (
    <div className="kv-wipe" data-phase={phase} data-tone={look.tone} role="status" aria-label={look.label}>
      <canvas ref={canvasRef} width={columns} height={rows} style={{ width: columns * DOT, height: rows * DOT }} aria-hidden="true" />
      <span className="kv-wipe__word" aria-hidden="true">{look.word}</span>
    </div>
  )
}
