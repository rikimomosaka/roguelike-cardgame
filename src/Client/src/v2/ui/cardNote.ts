// src/Client/src/v2/ui/cardNote.ts
// カードの添え書き（札の横に出す説明）の出し入れと、置く場所。
// マウスは重ねた時、指は長押しした時（見るだけの札は、触った時）、キーは選んだ時に出す。
// 指で出した説明は、離しても残る（ほかの所に触る・送ると消える）。
// 強化した姿（強化済みなら元の姿）は、マウスは右ボタンを押している間、指は説明に付くボタンで見る。
import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent, type SyntheticEvent } from 'react'
import type { Compare } from './CompareButton'
import type { StageRect } from './stageRect'

/** 札と添え書きの間・舞台の端との間。 */
const GAP = 12
const EDGE = 8
/** 指の長押し。 */
export const HOLD_MS = 350
/** 長押しと、なぞる動き（スクロール）の境目。 */
const HOLD_MOVE = 10

/** 札の右に入れば右、入らなければ左。どちらにも入らない時は、広い方へ寄せる。高さは札の中央にそろえる。 */
export function placeNote(
  anchor: StageRect, note: { width: number; height: number }, stage: { width: number; height: number },
): { left: number; top: number; side: 'left' | 'right' } {
  const right = anchor.left + anchor.width + GAP
  const left = anchor.left - GAP - note.width
  const roomRight = stage.width - EDGE - right
  const side = roomRight >= note.width || (left < EDGE && roomRight >= anchor.left - GAP - EDGE) ? 'right' : 'left'
  const inside = (value: number, size: number, limit: number) => Math.round(Math.max(EDGE, Math.min(limit - EDGE - size, value)))
  return {
    left: inside(side === 'right' ? right : left, note.width, stage.width),
    top: inside(anchor.top + anchor.height / 2 - note.height / 2, note.height, stage.height),
    side,
  }
}

/** 札の説明の出方。upgraded = 強化した姿を見ている。held = 指の長押しで出した。 */
export type NoteState = { upgraded: boolean; held: boolean }

/** 札そのもので起きた事か（添え書きは札の外に描くが、そこで起きた事も、React では札に伝わる）。 */
export const onFace = (event: SyntheticEvent<Element>): boolean => event.target instanceof Node && event.currentTarget.contains(event.target)

/** tap = 見るだけの札（指で触れば説明を出す。押して何かが起きる札では、長押しだけで出す）。 */
export function useCardNote({ tap = false }: { tap?: boolean } = {}) {
  const [anchor, setAnchor] = useState<Element | null>(null)
  /** 指で出した。離しても残る。 */
  const [kept, setKept] = useState(false)
  /** 右ボタンを押している間・ボタンで見比べている間。 */
  const [flipped, setFlipped] = useState(false)
  const [compared, setCompared] = useState(false)
  const press = useRef<{ timer: number; x: number; y: number } | null>(null)
  /** 長押しで説明を出した後の、指を離した時の「押した」を無かったことにする。 */
  const held = useRef(false)
  const byTouch = useRef(false)
  const open = useRef(false)
  useEffect(() => { open.current = anchor !== null })

  const close = useCallback(() => {
    setAnchor(null)
    setKept(false)
    setCompared(false)
  }, [])

  useEffect(() => {
    if (!flipped) return
    const back = () => setFlipped(false)
    window.addEventListener('pointerup', back)
    window.addEventListener('blur', back)
    return () => {
      window.removeEventListener('pointerup', back)
      window.removeEventListener('blur', back)
    }
  }, [flipped])

  // 札が動いたら（一覧を送った時など）、添え書きだけが残らないように消す。
  useEffect(() => {
    if (!anchor) return
    window.addEventListener('wheel', close, { passive: true })
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('wheel', close)
      window.removeEventListener('resize', close)
    }
  }, [anchor, close])

  // 指で出した添え書きは、ほかの所に触るか、一覧を送ると消える。
  useEffect(() => {
    if (!anchor || !kept) return
    const away = (event: Event) => {
      const at = event.target
      if (at instanceof Element && (at.closest('.kv-cardnote') || (event.type === 'pointerdown' && anchor.contains(at)))) return
      close()
    }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('scroll', away, true)
    return () => {
      window.removeEventListener('pointerdown', away, true)
      window.removeEventListener('scroll', away, true)
    }
  }, [anchor, close, kept])

  useEffect(() => () => {
    if (press.current) window.clearTimeout(press.current.timer)
  }, [])

  const handlers = useMemo(() => {
    const release = () => {
      if (press.current) window.clearTimeout(press.current.timer)
      press.current = null
    }
    const keep = (element: Element) => {
      setAnchor(element)
      setKept(true)
      setCompared(false)
    }
    return {
      onPointerEnter: (event: PointerEvent<HTMLElement>) => {
        if (event.pointerType === 'mouse') setAnchor(event.currentTarget)
      },
      onPointerLeave: (event: PointerEvent<HTMLElement>) => {
        release()
        if (event.pointerType === 'mouse') close()
      },
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (!onFace(event)) return
        byTouch.current = event.pointerType !== 'mouse'
        if (event.button === 2) {
          setFlipped(true)
          return
        }
        held.current = false
        if (!byTouch.current) return
        // 選べる札は、説明を閉じて選ぶ。見るだけの札は、押したら閉じる（下の onClick）。
        if (!tap) close()
        const element = event.currentTarget
        release()
        press.current = {
          x: event.clientX, y: event.clientY,
          timer: window.setTimeout(() => {
            held.current = true
            keep(element)
          }, HOLD_MS),
        }
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const from = press.current
        if (from && Math.abs(event.clientX - from.x) + Math.abs(event.clientY - from.y) > HOLD_MOVE) release()
      },
      onPointerUp: release,
      onPointerCancel: () => {
        release()
        close()
      },
      onClickCapture: (event: MouseEvent<HTMLElement>) => {
        if (!held.current || !onFace(event)) return
        held.current = false
        event.preventDefault()
        event.stopPropagation()
      },
      onClick: (event: MouseEvent<HTMLElement>) => {
        if (!tap || !byTouch.current || !onFace(event)) return
        if (open.current) close()
        else keep(event.currentTarget)
      },
      onContextMenu: (event: MouseEvent<HTMLElement>) => event.preventDefault(),
      onFocus: (event: FocusEvent<HTMLElement>) => {
        if (event.currentTarget.matches(':focus-visible')) setAnchor(event.currentTarget)
      },
      onBlur: close,
    }
  }, [close, tap])

  const compare: Compare | null = anchor && kept ? { on: compared, onToggle: () => setCompared(value => !value) } : null
  return { anchor, flipped: flipped || compared, compare, close, handlers }
}
