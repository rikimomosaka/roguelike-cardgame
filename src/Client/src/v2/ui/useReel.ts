// src/Client/src/v2/ui/useReel.ts
// くじの目の回り方。はじめは速く、止まる前ほどゆっくり送る。
import { useEffect, useRef, useState } from 'react'

const FAST_MS = 48
const SLOW_MS = 210

/** 次の目までの間。u = 進み（0〜1）。 */
export const reelStep = (u: number) => FAST_MS + (SLOW_MS - FAST_MS) * Math.max(0, Math.min(1, u)) ** 3

/** run（回している物の名前）がある間、送った数を返す。null の間は止まっている。 */
export function useReel(run: string | null, ms: number, onTick?: () => void): number {
  const [face, setFace] = useState(0)
  const tickRef = useRef(onTick)
  useEffect(() => { tickRef.current = onTick })
  useEffect(() => {
    if (run === null) return
    const start = performance.now()
    let timer = 0
    const turn = () => {
      timer = window.setTimeout(() => {
        setFace(value => value + 1)
        tickRef.current?.()
        turn()
      }, reelStep((performance.now() - start) / ms))
    }
    turn()
    return () => window.clearTimeout(timer)
  }, [ms, run])
  return face
}
