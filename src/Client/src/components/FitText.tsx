import { useLayoutEffect, useRef, type ReactNode } from 'react'

/**
 * 1 行に収まらない文字を、横方向だけ縮めて（字幅を詰めて）枠の幅に収める。
 * 親の幅と文字の幅を測り、はみ出す時だけ transform: scaleX で縮める（高さと文字の大きさは変えない）。
 * 親の大きさが変わった時（画面の拡大縮小など）も測り直す。
 */
export function FitText({ children, className, minScale = 0.55, align = 'center' }: {
  children: ReactNode
  className?: string
  /** 収まっている時の寄せ方。start は左寄せ（縮める時も左端を動かさない）。 */
  align?: 'center' | 'start'
  /** これ以上は縮めない下限（読めなくならないように）。 */
  minScale?: number
}) {
  const outerRef = useRef<HTMLSpanElement>(null)
  const innerRef = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const outer = outerRef.current
    const inner = innerRef.current
    if (!outer || !inner) return
    const fit = () => {
      inner.style.transform = ''
      const available = outer.clientWidth
      const needed = inner.scrollWidth
      if (available <= 0 || needed <= available) return
      const scale = Math.max(minScale, available / needed)
      inner.style.transform = `scaleX(${scale})`
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(fit)
    observer.observe(outer)
    return () => observer.disconnect()
  }, [children, minScale])

  return (
    <span
      ref={outerRef}
      className={className}
      // flex の中央揃えなら、はみ出す長さの文字も左右均等にはみ出す（縮めた後にちょうど中央に収まる）。
      style={{
        display: 'flex', justifyContent: align === 'start' ? 'flex-start' : 'center',
        width: '100%', overflow: 'hidden', whiteSpace: 'nowrap',
      }}
    >
      <span
        ref={innerRef}
        style={{ display: 'inline-block', flex: 'none', whiteSpace: 'nowrap', transformOrigin: align === 'start' ? 'left center' : 'center', maxWidth: 'none' }}
      >
        {children}
      </span>
    </span>
  )
}
