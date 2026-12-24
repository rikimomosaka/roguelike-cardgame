// src/Client/src/v2/ui/useLanded.ts
// 受け取った物が上の帯へ飛んでいる間（flight.ts）は、次の窓を開かずに待つ。金貨が飛ぶ所を、窓で隠さないため。
import { useEffect, useState } from 'react'
import { anyFlying } from './flight'

/** 命令の返事が来てから、物が飛び立つまで。 */
const LIFTOFF_MS = 90
const LOOK_MS = 60
/** 金貨 18 枚が全部着く長さより、少し長く。何かの都合で着かない物があっても、ここで開く。 */
const MOST_LOOKS = 36
/** 最後の 1 つが着いてから、着いた光を見せておく間。 */
const REST_MS = 220

/** wanted になってから、飛んでいる物が全部着いたら true。何も飛ばなければ、すぐ true になる。 */
export function useLanded(wanted: boolean): boolean {
  const [landed, setLanded] = useState(false)
  useEffect(() => {
    if (!wanted) return
    let looks = 0
    let timer = window.setTimeout(function look() {
      if (anyFlying() && looks < MOST_LOOKS) {
        looks += 1
        timer = window.setTimeout(look, LOOK_MS)
      } else timer = window.setTimeout(() => setLanded(true), looks > 0 ? REST_MS : 0)
    }, LIFTOFF_MS)
    return () => {
      window.clearTimeout(timer)
      setLanded(false)
    }
  }, [wanted])
  return wanted && landed
}
