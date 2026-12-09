import { useEffect, useState } from 'react'
import { getSummonCardCatalog } from '../api/catalog'
import { EMPTY_SUMMON_CATALOG, type SummonCardCatalog } from '../api/summonCards'

/** サモンカードを組み立てる材料（呼べる相手・追加効果の文）。取れるまでは空。 */
export function useSummonCardCatalog(): SummonCardCatalog {
  const [meta, setMeta] = useState<SummonCardCatalog>(EMPTY_SUMMON_CATALOG)
  useEffect(() => {
    let cancelled = false
    void getSummonCardCatalog().then(next => {
      if (!cancelled) setMeta(next)
    })
    return () => {
      cancelled = true
    }
  }, [])
  return meta
}
