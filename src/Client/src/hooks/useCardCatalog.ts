import { useEffect, useState } from 'react'
import {
  getCardCatalog,
  getPotionCatalog,
  subscribeCardCatalog,
  type CardCatalog,
  type PotionCatalog,
} from '../api/catalog'
import { cardNamesOf } from '../api/summonCards'

export type CardNameMap = Record<string, string>
export type PotionNameMap = Record<string, string>

/** 最後に読めた一覧。新しく置かれた札が、最初の 1 コマだけ「名前の無い札」に見えないように、初めから使う。 */
let loadedCards: CardCatalog | null = null

// Resolves card IDs to their display-friendly name (Japanese),
// falling back to the raw ID until the catalog is loaded.
export function useCardCatalog(): { names: CardNameMap; catalog: CardCatalog | null } {
  const [catalog, setCatalog] = useState<CardCatalog | null>(loadedCards)

  useEffect(() => {
    let cancelled = false
    getCardCatalog()
      .then((c) => {
        loadedCards = c
        if (!cancelled) setCatalog(c)
      })
      .catch(() => {
        if (!cancelled) setCatalog(null)
      })
    // カタログを取り直したら描き直す。
    const unsubscribe = subscribeCardCatalog((next) => {
      loadedCards = next
      if (!cancelled) setCatalog(next)
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [])

  // サモンカード（一覧に並ばないカード）の名前も、ID で引ける。
  const names: CardNameMap = cardNamesOf(catalog)

  return { names, catalog }
}

export function usePotionCatalog(): { names: PotionNameMap; catalog: PotionCatalog | null; loading: boolean } {
  const [catalog, setCatalog] = useState<PotionCatalog | null>()

  useEffect(() => {
    let cancelled = false
    getPotionCatalog()
      .then((c) => {
        if (!cancelled) setCatalog(c)
      })
      .catch(() => {
        if (!cancelled) setCatalog(null)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const names: PotionNameMap = {}
  if (catalog) {
    for (const [id, entry] of Object.entries(catalog)) {
      names[id] = entry.name
    }
  }

  return { names, catalog: catalog ?? null, loading: catalog === undefined }
}
