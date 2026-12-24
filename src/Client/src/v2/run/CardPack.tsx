// src/Client/src/v2/run/CardPack.tsx
// カードパックの絵。どれだけ裂けているかを 1 こまごとに聞いて、描くだけ。
// 押すと開く・なぞると裂ける、という操作は CardDeal.tsx が受ける。
import { useEffect, useRef } from 'react'
import { usePresentationSettings } from '../../presentation'
import { idleSheen, PACK, paintPack } from '../fx/packPaint'
import { themeOf } from '../ui/heroThemes'
import { GONE_MS } from './packShow'
import type { Side } from './packTable'

const FRAME_MS = 1000 / 30

type Props = {
  characterId: string
  /** 1 ドットの大きさ（舞台の px）。 */
  dot: number
  tearAt: (now: number) => { tear: number; from: Side }
  /** 開いた（切れ端が飛び、袋が散って消える）。 */
  opened: boolean
}

export function CardPack({ characterId, dot, tearAt, opened }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { effectiveMotionLevel: motion, flashesEnabled } = usePresentationSettings()
  const { tone, accent, mark } = themeOf(characterId)
  const full = motion === 'full'
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const image = ctx.createImageData(PACK.width, PACK.height)
    const field = { width: PACK.width, height: PACK.height, out: new Uint32Array(image.data.buffer) }
    const born = performance.now()
    let frame = 0
    let last = -1
    let drawn = ''
    const step = (now: number) => {
      frame = window.requestAnimationFrame(step)
      const tick = Math.floor(now / FRAME_MS)
      if (tick === last) return
      last = tick
      const { tear, from } = tearAt(now)
      const gone = !opened ? 0 : full ? Math.max(0, Math.min(1, (now - born) / GONE_MS)) : 1
      const sheen = full && flashesEnabled && tear === 0 ? idleSheen(now - born) : 0
      // 変わらない間は、打ち直さない。
      const key = `${tear}:${from}:${gone}:${sheen}`
      if (key === drawn) return
      drawn = key
      field.out.fill(0)
      if (gone < 1) paintPack(field, { tone, accent, mark, tear, from, glow: flashesEnabled ? tear : tear * 0.4, gone, sheen })
      ctx.putImageData(image, 0, 0)
    }
    frame = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(frame)
  }, [accent, flashesEnabled, full, mark, opened, tearAt, tone])
  return (
    <canvas ref={canvasRef} className="kv-pack__art" width={PACK.width} height={PACK.height} aria-hidden="true"
      style={{ width: PACK.width * dot, height: PACK.height * dot, left: -PACK.left * dot, top: -PACK.top * dot }} />
  )
}
