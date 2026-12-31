// src/Client/src/v2/ui/usePages.ts
// 文をページに分ける（pages.ts）。測るための見えない文（probeRef）を、出す文と同じ場所・同じ字で置いておく。
// 字が届いた時・字の大きさや窓の幅が変わった時は、測り直す。
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { lineStarts, paginate, phraseStarts, type Page } from './pages'

/** このブラウザーが、文節で折り返せるか（Safari と Firefox は、まだできない）。 */
const wrapsByPhrase = (): boolean => typeof CSS !== 'undefined' && !!CSS.supports?.('word-break', 'auto-phrase')

export function usePages(text: string, rows: number) {
  const probeRef = useRef<HTMLSpanElement>(null)
  const [round, measureAgain] = useReducer((count: number) => count + 1, 0)
  const [paged, setPaged] = useState<{ text: string; pages: Page[] } | null>(null)

  useLayoutEffect(() => {
    const probe = probeRef.current
    if (!probe) return
    const measure = (part: string) => {
      probe.textContent = part
      return lineStarts(probe.firstChild as Text)
    }
    const pages = paginate(text, rows, part => phraseStarts(part, measure, wrapsByPhrase()))
    probe.textContent = text
    setPaged({ text, pages })
  }, [round, rows, text])

  useEffect(() => {
    const probe = probeRef.current
    if (!probe || typeof ResizeObserver === 'undefined') return
    let seen: string | null = null
    const observer = new ResizeObserver(([entry]) => {
      const now = `${Math.round(entry.contentRect.width)}/${getComputedStyle(probe).fontSize}`
      if (seen !== null && seen !== now) measureAgain()
      seen = now
    })
    observer.observe(probe)
    document.fonts?.addEventListener('loadingdone', measureAgain)
    return () => {
      observer.disconnect()
      document.fonts?.removeEventListener('loadingdone', measureAgain)
    }
  }, [])

  return { probeRef, pages: paged?.text === text ? paged.pages : null }
}
