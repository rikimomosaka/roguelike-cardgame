// src/Client/src/v2/ui/kv.tsx
// v2 の共通部品（窓・知らせ・体力の棒・顔絵）。見た目は styles/pixel.css。
import { useContext, useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { pickPortrait, portrait } from '../../presentation/assets'
import { useWindowFocus, WindowHostContext } from './windowHost'

// ---------------------------------------------------------------- 覆い（モーダル）

type SheetProps = {
  title?: ReactNode
  onClose?: () => void
  /** 閉じるボタンの字。 */
  closeLabel?: string
  className?: string
  style?: CSSProperties
  children: ReactNode
  /** 覆いを押しても閉じない（選び終えるまで閉じられない時）。 */
  modal?: boolean
  labelledBy?: string
  /** 渡すと、覆いは透明になり（後ろが見えたまま、操作だけを止める）、窓の外を押した時に、閉じる代わりにこれを呼ぶ。 */
  onOutside?: (event: MouseEvent<HTMLElement>) => void
}

export function Sheet({ title, onClose, closeLabel = '閉じる', className, style, children, modal, labelledBy, onOutside }: SheetProps) {
  const titleId = useId()
  const host = useContext(WindowHostContext)
  const windowRef = useRef<HTMLElement>(null)
  /** 窓の外で押し始めたか（窓の中から外へ引きずって離した時は、外を押したことにしない）。 */
  const began = useRef(false)
  useWindowFocus(windowRef)
  useEffect(() => {
    if (!onClose) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const view = (
    <div
      className={onOutside ? 'kv-scrim kv-scrim--clear' : 'kv-scrim'}
      onPointerDown={(event) => { began.current = event.target === event.currentTarget }}
      onMouseDown={(event) => {
        if (!modal && !onOutside && onClose && event.target === event.currentTarget) onClose()
      }}
      onClick={onOutside && ((event) => { if (began.current && event.target === event.currentTarget) onOutside(event) })}
    >
      <section
        ref={windowRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy ?? (title ? titleId : undefined)}
        className={`kv-sheet kv-win ${className ?? ''}`}
        style={style}
      >
        {title && <h2 id={titleId} className="kv-sheet__title">{title}</h2>}
        {onClose && (
          <button type="button" className="kv-btn kv-btn--small kv-btn--ghost kv-sheet__close" onClick={onClose}>
            {closeLabel}
          </button>
        )}
        {children}
      </section>
    </div>
  )
  return host ? createPortal(view, host) : view
}

// ---------------------------------------------------------------- 知らせ

export function Toast({ message, onDone, ms = 2600 }: { message: string | null; onDone: () => void; ms?: number }) {
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(onDone, ms)
    return () => window.clearTimeout(timer)
  }, [message, ms, onDone])
  if (!message) return null
  return <div className="kv-toast" role="status" aria-live="polite">{message}</div>
}

// ---------------------------------------------------------------- 体力

export function HpBar({ current, max, className, label = true }: { current: number; max: number; className?: string; label?: boolean }) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, current / max)) : 0
  return (
    <div className={`kv-hpwrap ${className ?? ''}`}>
      <div
        className="kv-hp"
        role="meter"
        aria-label="HP"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={current}
        data-low={ratio <= 0.3 && current > 0 ? 'true' : undefined}
        style={{ '--kv-hp-ratio': ratio } as CSSProperties}
      />
      {label && <span className="kv-hpwrap__num kv-num">{current}<small>/{max}</small></span>}
    </div>
  )
}

// ---------------------------------------------------------------- 顔絵

/** キャラの顔絵（きれいな版があればそれ、無ければドット絵）。 */
export function Portrait({ characterId, className, alt = '' }: { characterId: string; className?: string; alt?: string }) {
  // きれいな版が読めなかったキャラ（その時はドット絵の顔に替える）。
  const [failedFor, setFailedFor] = useState<string | null>(null)
  const picked = pickPortrait(characterId)
  const useHd = picked.hd && failedFor !== characterId
  return (
    <img
      className={className}
      src={useHd ? picked.src : portrait(characterId)}
      alt={alt}
      draggable={false}
      data-hd={useHd ? '' : undefined}
      onError={() => { if (useHd) setFailedFor(characterId) }}
    />
  )
}
