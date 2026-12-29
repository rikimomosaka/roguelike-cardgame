// src/Client/src/v2/ui/FitName.tsx
// 決まった幅の枠に、名前を 1 行で入れる。入りきらない名前は、まず字の間を詰め、それでも足りない時だけ、字の幅を横に縮める。
// 枠より短い名前には何もしない（字の間を広げない・左の端も動かさない）。字の大きさと行の高さは、変えない。詰め方の計算は nameFit.ts。
import { useLayoutEffect, useRef } from 'react'
import { NAME_NARROWEST, nameFit } from './nameFit'

/** 枠（親の幅いっぱい）に、名前を 1 行で入れる。 */
export function FitName({ children }: { children: string }) {
  const outerRef = useRef<HTMLSpanElement>(null)
  const innerRef = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const outer = outerRef.current
    const inner = innerRef.current
    if (!outer || !inner) return
    const fit = () => {
      inner.style.letterSpacing = ''
      inner.style.transform = ''
      delete inner.dataset.fit
      const room = outer.clientWidth
      const needed = inner.scrollWidth
      const { spacing } = nameFit(needed, room, [...children].length, Number.parseFloat(getComputedStyle(inner).fontSize) || 0)
      if (spacing === 0) return
      inner.style.letterSpacing = `${spacing}em`
      inner.dataset.fit = 'tight'
      // 字の間を詰めた後の幅を測り直して、まだ入らない時だけ、横に縮める。
      const tight = inner.scrollWidth
      if (tight <= room) return
      inner.style.transform = `scaleX(${Math.max(NAME_NARROWEST, room / tight)})`
      inner.dataset.fit = 'narrow'
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(fit)
    observer.observe(outer)
    return () => observer.disconnect()
  }, [children])

  return (
    <span ref={outerRef} className="kv-fitname">
      <span ref={innerRef} className="kv-fitname__text">{children}</span>
    </span>
  )
}
