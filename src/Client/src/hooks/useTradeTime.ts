import { useEffect, useState } from 'react'
import type { RunStateDto } from '../api/types'

// ルームではサーバーの見張りと RunChanged に従う。ソロは次の期限で表示と購入ロックを一緒に更新。
export function useTradeTime(run?: RunStateDto) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!run || run.room) return
    const ends = run.partyMembers?.flatMap(m => m.activeMerchant?.trades?.map(t => Date.parse(t.expiresAt)) ?? []) ?? []
    const next = Math.min(...ends.filter(end => end > now))
    if (!Number.isFinite(next)) return
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, next - Date.now()))
    return () => window.clearTimeout(timer)
  }, [run, now])
  return run?.room ? 0 : now
}
