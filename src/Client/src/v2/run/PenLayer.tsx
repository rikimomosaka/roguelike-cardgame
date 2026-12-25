// src/Client/src/v2/run/PenLayer.tsx
// 地図のペン: 引いた線と、右上の「ペン」「戻す」「全部消す」。
// ペンを持っている間は、地図の上に透明な紙を敷く（マスにも説明にも触れない）。右ボタンなら、ペンを持たずにいつでも引ける。
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { MapDto } from '../../api/types'
import { useTooltipTarget, type TooltipContent } from '../../components/Tooltip'
import { toStage } from '../battle/grip'
import { stageNow, useStageSize } from '../ui/useStageSize'
import { useTimers } from '../ui/useTimers'
import { drawInk, inkBoard, type InkBoard } from './inkPaint'
import { chartOf, startInk, type Chart, type PenDesk } from './penLines'
import type { MapBox } from './runLogic'

const DOT = 2
/** 引き終えた後・ペンを置いた後も、これだけは紙を敷いておく（勢いで、下のマスを押さないように）。 */
const LINGER_MS = 260

const HOW = 'ペンを持っている間は、マスを選べません。マウスなら、右ボタンを押したまま動かして、いつでも引けます。線は、次の層へ進むと消えます。'
const ABOUT: TooltipContent = { name: 'ペン', desc: `地図に線を引けます。${HOW}` }
const ABOUT_SHARED: TooltipContent = { name: 'ペン', desc: `全員の地図に、自分のキャラクターの色で線を引けます。${HOW}` }

type Props = {
  desk: PenDesk
  map: MapDto
  box: MapBox
  act: number
  /** ペンを持っている。 */
  writing: boolean
  onWriting: (on: boolean) => void
  /** 眺めるために開いた地図を閉じる（M キー）。 */
  onLeave?: () => void
}

export function PenLayer({ desk, map, box, act, writing, onWriting, onLeave }: Props) {
  const strokes = useSyncExternalStore(desk.subscribe, desk.lines)
  const lines = useMemo(() => strokes.filter(line => line.act === act), [act, strokes])
  const chart = useMemo(() => chartOf(map, box), [box, map])
  const { width, height } = useStageSize()
  const columns = Math.ceil(width / DOT)
  const rows = Math.ceil(height / DOT)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const boardRef = useRef<{ chart: Chart; image: ImageData; ink: InkBoard } | null>(null)
  /** 線を引いている間と、その直後。 */
  const [inking, setInking] = useState(false)
  const stopRef = useRef<(() => void) | null>(null)
  const timers = useTimers()
  const tip = useTooltipTarget(desk.shared ? ABOUT_SHARED : ABOUT)
  /** 戻せる・消せる線がある。 */
  const mine = desk.shared ? lines.some(line => line.memberId === desk.me) : lines.length > 0

  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    let board = boardRef.current
    if (board?.chart !== chart || board.image.width !== columns || board.image.height !== rows) {
      const image = ctx.createImageData(columns, rows)
      board = boardRef.current = { chart, image, ink: inkBoard(columns, rows, image.data.buffer) }
    }
    drawInk(board.ink, lines, { chart, colorOf: desk.colorOf, dot: DOT })
    ctx.putImageData(board.image, 0, 0)
  }, [chart, columns, desk, lines, rows])

  const lift = () => timers.after(LINGER_MS, () => setInking(false))

  function hold(on: boolean) {
    stopRef.current?.()
    timers.clear()
    setInking(!on)
    if (!on) lift()
    onWriting(on)
  }

  const begin = useEffectEvent((event: PointerEvent) => {
    if (stopRef.current || (event.button !== 2 && !(writing && event.button === 0))) return
    // 「ペン」や「戦いに戻る」のボタンの上からは、引き始めない。
    if (event.target instanceof Element && event.target.closest('.kv-pen, .kv-map__foot button')) return
    event.preventDefault()
    timers.clear()
    setInking(true)
    stopRef.current = startInk(event, {
      at: spot => toStage(spot, canvasRef.current, stageNow()), chart, desk, act,
      onEnd: () => {
        stopRef.current = null
        lift()
      },
    })
  })
  useEffect(() => {
    const paper = canvasRef.current?.closest<HTMLElement>('.kv-map')
    if (!paper) return
    const onDown = (event: PointerEvent) => begin(event)
    paper.addEventListener('pointerdown', onDown)
    return () => {
      paper.removeEventListener('pointerdown', onDown)
      stopRef.current?.()
    }
  }, [])

  // Esc は、まずペンを置く。
  const key = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
    if (document.querySelector('.kv-sheet, .pack-layer, .kv-overlay, .kv-change')) return
    const leave = event.key === 'm' || event.key === 'M' ? onLeave : undefined
    if (event.key !== 'Escape' && !leave) return
    event.preventDefault()
    if (leave) leave()
    else hold(false)
  })
  useEffect(() => {
    if (!writing) return
    const onKey = (event: KeyboardEvent) => key(event)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [writing])

  return (
    <>
      <canvas ref={canvasRef} className="kv-map__ink" width={columns} height={rows} style={{ width: columns * DOT, height: rows * DOT }}
        data-lines={lines.length || undefined} aria-hidden="true" />
      {(writing || inking) && <div className="kv-map__sheet" data-kv-escape={writing ? 'true' : undefined} aria-hidden="true" />}
      <div className="kv-pen" role="group" aria-label="地図に線を引く">
        <button type="button" className={`kv-btn kv-btn--small${writing ? ' kv-btn--gold' : ''}`} aria-pressed={writing} onClick={() => hold(!writing)} {...tip}>
          <i className="kv-pen__quill" aria-hidden="true" />ペン
        </button>
        <button type="button" className="kv-btn kv-btn--small" aria-label="線をひとつ戻す" disabled={!mine} onClick={desk.undo}>戻す</button>
        <button type="button" className="kv-btn kv-btn--small" aria-label="全部消す（自分の線だけ）" disabled={!mine} onClick={desk.clear}>全部消す</button>
      </div>
    </>
  )
}
