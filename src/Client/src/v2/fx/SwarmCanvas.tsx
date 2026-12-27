// src/Client/src/v2/fx/SwarmCanvas.tsx
// ドット絵 1 枚を、集まって現れる・崩れて消える動きで 1 度だけ見せる（fx/pixels.ts）。終わったら onDone を呼ぶ。
// 動きを控えめ・なしにしている時は、何も描かずにすぐ終わる。
// smooth = きれいな絵（ドット絵ではない立ち絵）を動かす時。飛んでいるドットだけを粗いドットで描き、
// 自分の場所にいるドットの所は、元のきれいな絵をそのまま見せる（粗いドットに落とした絵が、止まった姿で見えないように）。
import { useEffect, useRef, type CSSProperties } from 'react'
import { usePresentationSettings } from '../../presentation'
import { readImage, readPicture, Swarm, type SwarmMode } from './pixels'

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
  /** 止まっている所は、元のきれいな絵で見せる。集まり終えた後も、絵を出したままにする（次の絵に替わるまで、消えない）。 */
  smooth?: boolean
  /** 最初のこまを描いた（下に敷いておいた絵を、ここで外せる）。 */
  onStart?: () => void
  onDone?: () => void
  /** 絵の左上の位置（余白の分は自動でずらす）。 */
  style?: CSSProperties
}

export function SwarmCanvas({ src, size = 128, tall = size, area, mode, ms, dot, light, mirrored, delay = 0, smooth = false, onStart, onDone, style }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fineRef = useRef<HTMLCanvasElement>(null)
  const { effectiveMotionLevel: level } = usePresentationSettings()
  const doneRef = useRef(onDone)
  const startRef = useRef(onStart)
  useEffect(() => {
    doneRef.current = onDone
    startRef.current = onStart
  })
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
    const fine = smooth ? fineRef.current : null
    Promise.all([readPicture(src, size, tall, cell), fine ? readImage(src) : null]).then(([picture, whole]) => {
      if (stopped) return
      const swarm = new Swarm(picture, { mode, light: glow, reach: size * 0.72 })
      const image = ctx.createImageData(wide, high)
      const out = new Uint32Array(image.data.buffer)
      // きれいな絵の方: 元の絵の大きさのまま描き、止まっているドットの所だけを残す（rest = ドットごとの印）。
      const fineCtx = whole ? fine?.getContext('2d') : null
      const [sx, sy, sw, sh] = cell ?? [0, 0, whole?.naturalWidth ?? 0, whole?.naturalHeight ?? 0]
      const stencil = fineCtx ? document.createElement('canvas') : null
      const stencilCtx = stencil?.getContext('2d')
      const marks = fineCtx && stencilCtx ? new ImageData(size, tall) : null
      const rest = marks ? new Uint32Array(marks.data.buffer) : undefined
      if (fine && fineCtx && stencil) {
        fine.width = sw
        fine.height = sh
        stencil.width = size
        stencil.height = tall
      }
      const paintFine = (t: number) => {
        if (!fineCtx || !whole || !stencil || !stencilCtx || !marks) return
        fineCtx.globalCompositeOperation = 'source-over'
        fineCtx.clearRect(0, 0, sw, sh)
        if (t >= 1 && mode === 'scatter') return
        fineCtx.drawImage(whole, sx, sy, sw, sh, 0, 0, sw, sh)
        if (t >= 1) return
        stencilCtx.putImageData(marks, 0, 0)
        fineCtx.globalCompositeOperation = 'destination-in'
        fineCtx.imageSmoothingEnabled = false
        fineCtx.drawImage(stencil, 0, 0, sw, sh)
      }
      const start = performance.now() + delay
      let begun = false
      const step = (now: number) => {
        if (stopped) return
        const t = Math.max(0, (now - start) / ms)
        out.fill(0)
        rest?.fill(0)
        if (t < 1) swarm.draw(out, wide, high, PAD, PAD, t, rest)
        ctx.putImageData(image, 0, 0)
        paintFine(t)
        if (!begun) {
          begun = true
          startRef.current?.()
        }
        if (t >= 1) finish()
        else frame = window.requestAnimationFrame(step)
      }
      frame = window.requestAnimationFrame(step)
    }).catch(finish)
    return () => {
      stopped = true
      window.cancelAnimationFrame(frame)
    }
  }, [areaKey, delay, high, level, lightKey, mode, ms, size, smooth, src, tall, wide])

  const flip = mirrored ? 'scaleX(-1)' : undefined
  return (
    <>
      {smooth && (
        <canvas ref={fineRef} className="kv-swarm" width={1} height={1} aria-hidden="true"
          style={{ ...style, width: size * dot, height: tall * dot, imageRendering: 'auto', transform: flip }} />
      )}
      <canvas ref={canvasRef} className="kv-swarm" width={wide} height={high} aria-hidden="true"
        style={{ ...style, width: wide * dot, height: high * dot, margin: -PAD * dot, transform: flip }} />
    </>
  )
}
