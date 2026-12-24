// src/Client/src/v2/fx/FxCanvas.tsx
// ドットの演出を重ねる canvas 1 枚。描く中身は pixelFx.ts。呼ぶ側は、ref で受け取った engine に「どこへ何を」だけを頼む。
// 大きさを渡さなければ、舞台いっぱいに広がる。
import { useEffect, useRef, type CSSProperties, type RefObject } from 'react'
import { usePresentationSettings } from '../../presentation'
import { useStageSize } from '../ui/useStageSize'
import { standOnGround } from '../world/drift'
import { PixelFx } from './pixelFx'

type Props = {
  engineRef: RefObject<PixelFx | null>
  width?: number
  height?: number
  /** 1 ドットの大きさ（舞台の px）。 */
  dot?: number
  className?: string
  style?: CSSProperties
  /** 景色の地面に描く（景色がずれた分だけ、一緒にずれる）。Ground の中に入れる時は要らない。 */
  grounded?: boolean
}

export function FxCanvas({ engineRef, width, height, dot = 2, className = 'kv-fx', style, grounded = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { flashesEnabled: bright } = usePresentationSettings()
  const stage = useStageSize()
  const w = width ?? stage.width
  const h = height ?? stage.height
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const engine = new PixelFx(canvas, dot)
    engine.bright = bright
    engine.resize(w, h)
    engineRef.current = engine
    return () => {
      engine.destroy()
      if (engineRef.current === engine) engineRef.current = null
    }
  }, [bright, dot, engineRef, h, w])
  useEffect(() => grounded ? standOnGround(canvasRef.current) : undefined, [grounded])
  // 幅と高さは、ドットのちょうど倍にする（半端に伸ばすとドットの大きさがばらつく）。
  return <canvas ref={canvasRef} className={className} aria-hidden="true" style={{ ...style, width: Math.ceil(w / dot) * dot, height: Math.ceil(h / dot) * dot }} />
}
