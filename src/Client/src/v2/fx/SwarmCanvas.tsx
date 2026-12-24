// src/Client/src/v2/fx/SwarmCanvas.tsx
// ドット絵 1 枚を、集まって現れる・崩れて消える動きで 1 度だけ見せる（fx/pixels.ts）。終わったら onDone を呼ぶ。
// 動きを控えめ・なしにしている時は、何も描かずにすぐ終わる。
import { useEffect, useRef, type CSSProperties } from 'react'
import { usePresentationSettings } from '../../presentation'
import { readPicture, Swarm, type SwarmMode } from './pixels'

/** 絵の外へ飛び出す分の余白（ドット）。 */
const PAD = 72

type Props = {
  src: string
  /** 絵の大きさ（ドット。四角でない絵は tall で高さを渡す）と、使う範囲（シートの中の 1 こま）。 */
  size?: number
  tall?: number
  area?: readonly [x: number, y: number, width: number, height: number]
  mode: SwarmMode
  ms: number
  /** 1 ドットを舞台の何 px で出すか。 */
  dot: number
  light?: readonly [number, number, number]
  mirrored?: boolean
  delay?: number
  onDone?: () => void
  /** 絵の左上の位置（余白の分は自動でずらす）。 */
  style?: CSSProperties
}

export function SwarmCanvas({ src, size = 128, tall = size, area, mode, ms, dot, light, mirrored, delay = 0, onDone, style }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { effectiveMotionLevel: level } = usePresentationSettings()
  const doneRef = useRef(onDone)
  useEffect(() => { doneRef.current = onDone })
  const wide = size + PAD * 2
  const high = tall + PAD * 2
  const areaKey = area?.join()
  const lightKey = light?.join()

  useEffect(() => {
    const ctx = level === 'full' ? canvasRef.current?.getContext('2d') : null
    let frame = 0
    let stopped = false
    const finish = () => { if (!stopped) doneRef.current?.() }
    if (!ctx) {
      const timer = window.setTimeout(finish, 0)
      return () => {
        stopped = true
        window.clearTimeout(timer)
      }
    }
    const cell = areaKey ? areaKey.split(',').map(Number) as [number, number, number, number] : undefined
    const glow = lightKey ? lightKey.split(',').map(Number) as [number, number, number] : undefined
    readPicture(src, size, tall, cell).then(picture => {
      if (stopped) return
      const swarm = new Swarm(picture, { mode, light: glow, reach: size * 0.72 })
      const image = ctx.createImageData(wide, high)
      const out = new Uint32Array(image.data.buffer)
      const start = performance.now() + delay
      const step = (now: number) => {
        if (stopped) return
        const t = Math.max(0, (now - start) / ms)
        out.fill(0)
        if (t < 1) swarm.draw(out, wide, high, PAD, PAD, t)
        ctx.putImageData(image, 0, 0)
        if (t >= 1) finish()
        else frame = window.requestAnimationFrame(step)
      }
      frame = window.requestAnimationFrame(step)
    }).catch(finish)
    return () => {
      stopped = true
      window.cancelAnimationFrame(frame)
    }
  }, [areaKey, delay, high, level, lightKey, mode, ms, size, src, tall, wide])

  return (
    <canvas ref={canvasRef} className="kv-swarm" width={wide} height={high} aria-hidden="true"
      style={{ ...style, width: wide * dot, height: high * dot, margin: -PAD * dot, transform: mirrored ? 'scaleX(-1)' : undefined }} />
  )
}
