// src/Client/src/v2/ui/useRest.ts
// カーソル（とキーの枠）が、品の上に止まったことを見る。通り過ぎただけの品は、止まったことにしない。
import { useEffect, useRef, type FocusEvent, type PointerEvent } from 'react'

/** 止まったとみなすまで。 */
export const REST_MS = 90
/** 止まっている間に、動いてよい分（画面の px）。 */
const STILL = 3

type Wait = { timer: number; x: number; y: number }

/** 品ごとに、返した物を付ける。onRest は、止まった品の名前で呼ぶ（指では呼ばない）。 */
export function useRest(onRest: (key: string) => void) {
  const wait = useRef<Wait | null>(null)
  useEffect(() => () => window.clearTimeout(wait.current?.timer), [])
  const stop = () => {
    window.clearTimeout(wait.current?.timer)
    wait.current = null
  }
  const start = (key: string, x: number, y: number) => {
    stop()
    wait.current = { x, y, timer: window.setTimeout(() => onRest(key), REST_MS) }
  }
  return (key: string) => ({
    // 入っただけでは始めない: 画面が開いた時に、たまたまカーソルの下へ来た品には替えない。
    onPointerMove: ({ pointerType, clientX, clientY }: PointerEvent) => {
      if (pointerType === 'touch') return
      const from = wait.current
      if (!from || Math.abs(clientX - from.x) + Math.abs(clientY - from.y) > STILL) start(key, clientX, clientY)
    },
    onPointerLeave: stop,
    onFocus: ({ target }: FocusEvent) => { if (target.matches(':focus-visible')) start(key, 0, 0) },
    onBlur: stop,
  })
}
