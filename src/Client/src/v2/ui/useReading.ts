// src/Client/src/v2/ui/useReading.ts
// ページに分けた文を読み進める（つかさの会話・イベントの文）。1 回押すごとに 1 つだけ進む: 残りの字を出す → 次のページ。
// 測り直してページの切れ目が変わっても、読んでいた所を出す。
import { useCallback, useState } from 'react'
import { pageAt } from './pages'
import { usePages } from './usePages'

/** 話の窓の、1 ページの行数（窓は pixel.css の .kv-saybox）。 */
export const SAY_ROWS = 3
/** 読み進めるキー。 */
export const NEXT_KEYS: ReadonlySet<string> = new Set(['Enter', ' ', 'ArrowRight'])

/** 1 つ進めた結果: まだ測れていない・残りの字を出した・次のページへ行った・もう先が無い。 */
export type Step = 'none' | 'rest' | 'page' | 'end'

/** id = 行ごとに替わる印（同じ文が続いても、出し直す）。返す typed は、そのまま Typed に渡す（key は key に）。 */
export function useReading(id: string | number, text: string, rows: number) {
  const { probeRef, pages } = usePages(text, rows)
  /** この行の、どこから読んでいるか（原文の中の位置）。 */
  const [place, setPlace] = useState({ id, from: 0 })
  const index = pages ? pageAt(pages, place.id === id ? place.from : 0) : 0
  const page = pages?.[index]
  const following = pages?.[index + 1]
  const key = `${id}:${page?.start}`
  /** 全部出し終えたページ・残りを急がせたページ。 */
  const [read, setRead] = useState('')
  const [rushed, setRushed] = useState('')
  const whole = page !== undefined && read === key

  const step = useCallback((): Step => {
    if (!page) return 'none'
    if (!whole) {
      setRushed(key)
      return 'rest'
    }
    if (!following) return 'end'
    setPlace({ id, from: following.start })
    return 'page'
  }, [following, id, key, page, whole])

  const typed = page && { text: page.shown, label: page.text.trim(), done: rushed === key, onDone: () => setRead(key) }
  return { probeRef, step, key, typed, whole, last: page !== undefined && !following, index, count: pages?.length ?? 0 }
}
