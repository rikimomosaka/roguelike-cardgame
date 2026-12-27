// src/Client/src/v2/run/CardPack.tsx
// カードパックの絵。どれだけ裂けているかを 1 こまごとに聞いて、描くだけ。袋の表は、packFace.ts が 1 枚だけ刷っておく。
// 袋の種類（中身と仕上げ）は、報酬から決まった物を受け取る（run/packDesign.ts）。
// 押すと開く・なぞると裂ける、という操作は CardDeal.tsx が受ける。
import { useEffect, useRef } from 'react'
import { useCharacterCatalog } from '../../hooks/useCharacterCatalog'
import { usePresentationSettings } from '../../presentation'
import { packTone, PLAIN_PACK, type PackDesign } from '../fx/packFinish'
import { idleSheen, PACK } from '../fx/packPaint'
import { themeOf } from '../ui/heroThemes'
import { useLessonArt } from '../ui/lessonArt'
import { GRAIN, packPainter, packPictures, printPack } from './packFace'
import { GONE_MS } from './packShow'
import type { Side } from './packTable'

const FRAME_MS = 1000 / 30
/** 袋に刷る絵を待つのは、ここまで（袋は、このころ上から降りてくる）。これより遅い時は、紋だけの袋を先に出す。 */
const PRINT_WAIT_MS = 140

type Props = {
  characterId: string
  /** 袋の種類（中身と仕上げ）。省くと、いつもの主人公の袋。 */
  design?: PackDesign
  /** 入っている枚数（袋に刷る）。 */
  count: number
  /** 1 ドットの大きさ（舞台の px）。 */
  dot: number
  tearAt: (now: number) => { tear: number; from: Side }
  /** 開いた（切れ端が飛び、袋が散って消える）。 */
  opened: boolean
}

export function CardPack({ characterId, design = PLAIN_PACK, count, dot, tearAt, opened }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const faceRef = useRef<HTMLCanvasElement | null>(null)
  const { effectiveMotionLevel: motion, flashesEnabled } = usePresentationSettings()
  const name = useCharacterCatalog().names[characterId] ?? ''
  const full = motion === 'full'
  const { content, finish } = design
  const lesson = useLessonArt()

  useEffect(() => {
    let left = false
    const look = themeOf(characterId)
    const label = { name, count }
    const kind = { content, finish }
    const plain = window.setTimeout(() => { faceRef.current ??= printPack(characterId, look, label, { hero: null, logo: null }, kind, lesson) }, PRINT_WAIT_MS)
    void packPictures(characterId, label, kind, lesson).then(pictures => {
      if (left) return
      window.clearTimeout(plain)
      faceRef.current = printPack(characterId, look, label, pictures, kind, lesson)
    })
    return () => {
      left = true
      window.clearTimeout(plain)
    }
  }, [characterId, content, count, finish, lesson, name])

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const paint = packPainter(ctx)
    const tone = packTone(themeOf(characterId), { content, finish })
    const born = performance.now()
    let frame = 0
    let last = -1
    let drawn = ''
    let shown: HTMLCanvasElement | null = null
    const step = (now: number) => {
      frame = window.requestAnimationFrame(step)
      const tick = Math.floor(now / FRAME_MS)
      const face = faceRef.current
      if (tick === last || !face) return
      last = tick
      const { tear, from } = tearAt(now)
      const gone = !opened ? 0 : full ? Math.max(0, Math.min(1, (now - born) / GONE_MS)) : 1
      const idle = full && flashesEnabled && tear === 0
      const sheen = idle ? idleSheen(now - born) : 0
      // 豪華な袋は、待っている間、光がまたたく（その間は、こまごとに描き直す）。
      const glint = idle && finish !== 'plain' ? tick : 0
      // 変わらない間は、描き直さない。
      const key = `${tear}:${from}:${gone}:${sheen}:${glint}`
      if (key === drawn && face === shown) return
      drawn = key
      shown = face
      if (gone < 1) paint(face, { tone, tear, from, glow: flashesEnabled ? tear : tear * 0.4, gone }, sheen, glint ? { ms: now - born, finish } : null)
      else ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    }
    frame = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(frame)
  }, [characterId, content, finish, flashesEnabled, full, opened, tearAt])

  return (
    <canvas ref={canvasRef} className="kv-pack__art" width={PACK.width * GRAIN} height={PACK.height * GRAIN} aria-hidden="true"
      style={{ width: PACK.width * dot, height: PACK.height * dot, left: -PACK.left * dot, top: -PACK.top * dot }} />
  )
}
