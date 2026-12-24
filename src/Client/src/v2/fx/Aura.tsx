// src/Client/src/v2/fx/Aura.tsx
// 位相のあるキャラの、足元の気配（静 = 青い水面、動 = 赤い炎）。体の後ろと手前に 1 枚ずつ置く。
// 動きを控えめ・なしにしている時は、止まった 1 枚だけを出す。
import { useEffect, useRef } from 'react'
import { usePresentationSettings } from '../../presentation'
import { AURA_DOWN, AURA_UP, paintAura, type AuraLayer, type AuraPhase } from './auraPaint'

const DOT = 2
const FRAME_MS = 1000 / 20
/** 止まった 1 枚に使う時刻（輪も炎もよく見える所）。 */
const STILL_AT = 1450

/** half = 輪の横の半径（舞台の px）。足元の中心に置く。 */
export function Aura({ phase, layer, half }: { phase: AuraPhase; layer: AuraLayer; half: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { effectiveMotionLevel: level } = usePresentationSettings()
  const reach = Math.round(half / DOT)
  const width = Math.ceil(reach * 1.3 + 6) * 2
  const height = AURA_UP + AURA_DOWN
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const image = ctx.createImageData(width, height)
    const field = { width, height, out: new Uint32Array(image.data.buffer) }
    const show = (ms: number) => {
      field.out.fill(0)
      paintAura(field, { phase, layer, half: reach, ms })
      ctx.putImageData(image, 0, 0)
    }
    if (level !== 'full') {
      show(STILL_AT)
      return
    }
    let frame = 0
    let last = -1
    const step = (now: number) => {
      // 後ろと手前の 2 枚が、同じこまを打つ。
      const tick = Math.floor(now / FRAME_MS)
      if (tick !== last) {
        last = tick
        show(tick * FRAME_MS)
      }
      frame = window.requestAnimationFrame(step)
    }
    frame = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(frame)
  }, [height, layer, level, phase, reach, width])
  return (
    <canvas ref={canvasRef} className="kv-aura" data-phase={phase} data-layer={layer} width={width} height={height} aria-hidden="true"
      style={{ width: width * DOT, height: height * DOT, left: -width, top: -AURA_UP * DOT }} />
  )
}
