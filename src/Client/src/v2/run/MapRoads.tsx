// src/Client/src/v2/run/MapRoads.tsx
// 地図の道を 1 枚の canvas に打つ。これから行ける道だけ、光が流れる（動きを控えめ・なしの時は止める）。
import { useEffect, useRef } from 'react'
import { usePresentationSettings } from '../../presentation'
import { useStageSize } from '../ui/useStageSize'
import { paintRoads, type Road } from './roads'

const DOT = 2
const TICK_MS = 110

export function MapRoads({ roads }: { roads: readonly Road[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { effectiveMotionLevel: level } = usePresentationSettings()
  const { width, height } = useStageSize()
  const columns = Math.ceil(width / DOT)
  const rows = Math.ceil(height / DOT)

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const image = ctx.createImageData(columns, rows)
    const field = { width: columns, height: rows, out: new Uint32Array(image.data.buffer) }
    let tick = 0
    const draw = () => {
      paintRoads(field, roads, tick++, DOT)
      ctx.putImageData(image, 0, 0)
    }
    draw()
    if (level !== 'full' || !roads.some(road => road.state === 'open' || road.state === 'hot')) return
    const timer = window.setInterval(() => { if (!document.hidden) draw() }, TICK_MS)
    return () => window.clearInterval(timer)
  }, [columns, level, roads, rows])

  return <canvas ref={canvasRef} className="kv-map__roads" width={columns} height={rows} style={{ width: columns * DOT, height: rows * DOT }} aria-hidden="true" />
}
