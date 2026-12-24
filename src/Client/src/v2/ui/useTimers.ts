// src/Client/src/v2/ui/useTimers.ts
// 順に起きる演出の、時間の並び。画面が消えた時・やり直す時に、残りをまとめて取りやめる。
import { useEffect, useState } from 'react'

export type Timers = {
  /** ms 後に行う。返すのは、それだけを取りやめる関数。 */
  after: (ms: number, run: () => void) => () => void
  /** 残りを全部取りやめる。 */
  clear: () => void
}

export function createTimers(): Timers {
  const waiting = new Set<number>()
  return {
    after(ms, run) {
      const id = window.setTimeout(() => {
        waiting.delete(id)
        run()
      }, ms)
      waiting.add(id)
      return () => {
        window.clearTimeout(id)
        waiting.delete(id)
      }
    },
    clear() {
      waiting.forEach(id => window.clearTimeout(id))
      waiting.clear()
    },
  }
}

export function useTimers(): Timers {
  const [timers] = useState(createTimers)
  useEffect(() => timers.clear, [timers])
  return timers
}
