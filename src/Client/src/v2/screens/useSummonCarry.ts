// src/Client/src/v2/screens/useSummonCarry.ts
// サモンカードの持ち込みの枠（screens/CarrySlot.tsx）に出す物を取る。出すか・何を並べるかは api/summonCarry.ts が決める。
import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchSummonCarry, type SummonCarryOffer } from '../../api/summonCarry'

export type SummonCarry = {
  /** 取れるまで・出さない時は null。 */
  offer: SummonCarryOffer | null
  /** 一覧を取り直す（サーバーに「もう持っていない」と断られた後など）。取り直した物を返す（出さない時は null。返事を使わなかった時は undefined）。 */
  refresh: () => Promise<SummonCarryOffer | null | undefined>
}

const shown = (offer: SummonCarryOffer | null) => offer && offer.link !== 'hidden' ? offer : null

export function useSummonCarry(accountId: string | null): SummonCarry {
  const [offer, setOffer] = useState<SummonCarryOffer | null>(null)
  /** いちばん新しい問い合わせの番号（前の問い合わせの返事が後から届いても・画面を閉じた後に届いても、使わない）。 */
  const asked = useRef(0)
  useEffect(() => {
    if (!accountId) return
    const mine = ++asked.current
    void fetchSummonCarry(accountId).then(value => { if (mine === asked.current) setOffer(value) })
    return () => { asked.current += 1 }
  }, [accountId])
  const refresh = useCallback(async () => {
    if (!accountId) return undefined
    const mine = ++asked.current
    const value = await fetchSummonCarry(accountId)
    if (mine !== asked.current) return undefined
    setOffer(value)
    return shown(value)
  }, [accountId])
  return { offer: shown(offer), refresh }
}
