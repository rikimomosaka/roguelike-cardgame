// src/Client/src/v2/run/useRunClock.ts
// プレイ時間の計り方（v1 の MapScreen と同じ）: 命令を送る時に、前に送ってからの秒数を付ける。
// 画面を離れる時に、送っていない分があれば送る。ルームでは、ホストだけが数える（全員が送ると、人数の分だけ速く進む）。
import { useEffect, useMemo, useRef } from 'react'
import { heartbeat } from '../../api/runs'

export type RunClock = {
  /** 前に送ってから経った秒数（整数）。受け取った分は送ったことにする。 */
  take: () => number
  /** ランが終わった。画面を離れる時に、残りの秒数を送らない。 */
  close: () => void
}

export function useRunClock(accountId: string | null, counts = true): RunClock {
  const origin = useRef<number | null>(null)
  const closed = useRef(false)
  const clock = useMemo<RunClock>(() => ({
    take: () => {
      if (!counts) return 0
      const now = performance.now()
      if (origin.current === null) origin.current = now
      const seconds = Math.max(0, Math.floor((now - origin.current) / 1000))
      origin.current += seconds * 1000
      return seconds
    },
    close: () => { closed.current = true },
  }), [counts])
  useEffect(() => {
    origin.current = performance.now()
    closed.current = false
    return () => {
      if (closed.current) return
      const seconds = clock.take()
      if (accountId && seconds > 0) void heartbeat(accountId, seconds).catch(() => undefined)
    }
  }, [accountId, clock])
  return clock
}
