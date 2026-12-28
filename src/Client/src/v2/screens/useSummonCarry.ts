// src/Client/src/v2/screens/useSummonCarry.ts
// サモンカードの持ち込みの枠（screens/CarrySlot.tsx）に出す物を取る。出すか・何を並べるかは api/summonCarry.ts が決める。
import { useEffect, useState } from 'react'
import { fetchSummonCarry, type SummonCarryOffer } from '../../api/summonCarry'

/** 取れるまで・出さない時は null。 */
export function useSummonCarry(accountId: string | null): SummonCarryOffer | null {
  const [offer, setOffer] = useState<SummonCarryOffer | null>(null)
  useEffect(() => {
    if (!accountId) return
    let cancelled = false
    void fetchSummonCarry(accountId).then(value => { if (!cancelled) setOffer(value) })
    return () => { cancelled = true }
  }, [accountId])
  return offer && offer.link !== 'hidden' ? offer : null
}
