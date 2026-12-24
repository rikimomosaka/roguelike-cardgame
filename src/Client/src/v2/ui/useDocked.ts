// src/Client/src/v2/ui/useDocked.ts
// 上の帯の数（デッキの枚数・バックパックのマス）。受け取った物が飛んで来ている間は前の数のままにして、着いた瞬間に増やす。
import { useEffect, useState } from 'react'
import { flyingTo, watchFlights, type Dock } from './flight'

/** 受け取れてから、飛び立つまで。この間に飛び立たなければ、飛ばない物なので、すぐ増やす。 */
const LIFTOFF_MS = 90
/** 何かの都合で着いた知らせが来なくても、ここで増やす。 */
const LIMIT_MS = 1600

/**
 * hold = 画面の中央で、まだ見せている途中（見せ終えて飛び立つまで、増やさない）。
 * rose は、増えた回数。数を光らせる部品の key に使う。
 */
export function useDocked(dock: Dock, value: number, hold = false): { shown: number; rose: number } {
  const [{ shown, rose }, setCount] = useState({ shown: value, rose: 0 })
  // 減った時は、待たない。
  if (value < shown) setCount({ shown: value, rose })
  const waiting = value > shown && !hold
  useEffect(() => {
    if (!waiting) return
    let unwatch = () => {}
    let timer = 0
    const land = () => {
      window.clearTimeout(timer)
      unwatch()
      setCount(now => ({ shown: value, rose: now.rose + 1 }))
    }
    timer = window.setTimeout(() => {
      if (flyingTo(dock) === 0) {
        land()
        return
      }
      timer = window.setTimeout(land, LIMIT_MS)
      unwatch = watchFlights(() => { if (flyingTo(dock) === 0) land() })
    }, LIFTOFF_MS)
    return () => {
      window.clearTimeout(timer)
      unwatch()
    }
  }, [dock, value, waiting])
  return { shown, rose }
}
