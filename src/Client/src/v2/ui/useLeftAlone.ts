// src/Client/src/v2/ui/useLeftAlone.ts
// 誰にも触られずに置いてあるか（表紙・メニューの実演を始める合図）。
import { useCallback, useEffect, useState } from 'react'

/** input は、貼り付け・自動入力・画面のキーボードの分。 */
const SIGNS = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'input'] as const

/** ms の間、何も触られなかったら alone になる。end を呼ぶと終わり、また数え始める。 */
export function useLeftAlone(ms: number): { alone: boolean; end: () => void } {
  const [alone, setAlone] = useState(false)
  const end = useCallback(() => setAlone(false), [])
  useEffect(() => {
    if (alone) return
    let timer = 0
    let at = ''
    const count = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        // 裏にあるタブと、確かめる窓を開いている間は始めない。
        if (document.hidden || document.querySelector('[role="dialog"]')) count()
        else setAlone(true)
      }, ms)
    }
    const onSign = (event: Event) => {
      // 下の絵が動いただけで届く、動いていないカーソルの知らせは数えない。
      if (event instanceof MouseEvent && event.type === 'pointermove') {
        const now = `${event.clientX},${event.clientY}`
        if (now === at) return
        at = now
      }
      count()
    }
    count()
    for (const sign of SIGNS) window.addEventListener(sign, onSign, { capture: true, passive: true })
    return () => {
      window.clearTimeout(timer)
      for (const sign of SIGNS) window.removeEventListener(sign, onSign, { capture: true })
    }
  }, [alone, ms])
  return { alone, end }
}
