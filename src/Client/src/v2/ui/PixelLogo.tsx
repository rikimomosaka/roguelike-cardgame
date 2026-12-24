// src/Client/src/v2/ui/PixelLogo.tsx
// タイトルロゴ。なめらかな元の絵を 2 px のドットに落として出す（世界のドットとそろえる）。
// gather を付けると、光の輪から渦を巻いて集まり、形になる。その後は、ときどき光が横切る。leave を付けると、ドットに崩れて消える。
import { useEffect, useRef, useState } from 'react'
import { usePresentationSettings } from '../../presentation'
import { TITLE_LOGO } from '../../presentation/assets'
import { glint, readPicture, sharpen, Swarm, type Picture, type SwarmMode } from '../fx/pixels'

const DOT = 2
const WHIRL_MS: Readonly<Record<SwarmMode, number>> = { gather: 1900, scatter: 900 }
const GLINT_MS = 760
const GLINT_EVERY = 6200
/** 渦が切れないための、絵の外の余白（ドット）。 */
const PAD = 90

/** 元の絵の縦横（880×581）。 */
const RATIO = 880 / 581

type Props = { width: number; gather?: boolean; leave?: boolean; className?: string }

export function PixelLogo({ width, gather = false, leave = false, className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { effectiveMotionLevel: level } = usePresentationSettings()
  const [failed, setFailed] = useState(false)
  const w = Math.round(width / DOT)
  const h = Math.round(w / RATIO)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    let frame = 0
    let timer = 0
    let stopped = false
    readPicture(TITLE_LOGO, w, h).then(raw => {
      if (stopped) return
      const picture = sharpen(raw)
      const image = ctx.createImageData(w, h)
      const out = new Uint32Array(image.data.buffer)
      const still = () => {
        out.set(picture.pixels)
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.putImageData(image, PAD, PAD)
      }
      const shine = () => {
        const start = performance.now()
        const step = (now: number) => {
          if (stopped) return
          const t = (now - start) / GLINT_MS
          if (t >= 1) {
            still()
            timer = window.setTimeout(shine, GLINT_EVERY)
            return
          }
          glint(picture, out, t)
          ctx.putImageData(image, PAD, PAD)
          frame = window.requestAnimationFrame(step)
        }
        frame = window.requestAnimationFrame(step)
      }
      if (level !== 'full' || !(gather || leave)) {
        still()
        if (level === 'full') timer = window.setTimeout(shine, 1200)
        return
      }
      frame = whirl(ctx, picture, leave ? 'scatter' : 'gather', () => {
        if (leave) {
          ctx.clearRect(0, 0, canvas.width, canvas.height)
          return
        }
        still()
        timer = window.setTimeout(shine, 260)
      }, id => { frame = id }, () => stopped)
    }).catch(() => { if (!stopped) setFailed(true) })
    return () => {
      stopped = true
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [gather, h, leave, level, w])

  if (failed) return <img className={className} src={TITLE_LOGO} alt="The Karmic Summoner" width={width} draggable={false} data-hd="" />
  return (
    <span className={`kv-logo ${className ?? ''}`} style={{ width: w * DOT, height: h * DOT }}>
      <canvas ref={canvasRef} width={w + PAD * 2} height={h + PAD * 2} role="img" aria-label="The Karmic Summoner"
        style={{ width: (w + PAD * 2) * DOT, height: (h + PAD * 2) * DOT, margin: -PAD * DOT }} />
    </span>
  )
}

/** 渦を巻いて集まる所・崩れて散る所。余白まで使って描く。 */
function whirl(ctx: CanvasRenderingContext2D, picture: Picture, mode: SwarmMode, onDone: () => void, onFrame: (id: number) => void, stopped: () => boolean): number {
  const { width, height } = ctx.canvas
  const swarm = new Swarm(picture, { mode })
  const image = ctx.createImageData(width, height)
  const out = new Uint32Array(image.data.buffer)
  const start = performance.now()
  const step = (now: number) => {
    if (stopped()) return
    const t = Math.max(0, (now - start) / WHIRL_MS[mode])
    if (t >= 1) {
      onDone()
      return
    }
    out.fill(0)
    swarm.draw(out, width, height, PAD, PAD, t)
    ctx.putImageData(image, 0, 0)
    onFrame(window.requestAnimationFrame(step))
  }
  return window.requestAnimationFrame(step)
}
