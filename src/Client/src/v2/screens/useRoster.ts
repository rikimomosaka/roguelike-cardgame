// src/Client/src/v2/screens/useRoster.ts
// 主人公の一覧（主人公を選ぶ画面と、ルームの待合）。クラスの順に並べ、準備中の人も入れる。
import { useEffect, useMemo, useState } from 'react'
import { fetchCharacterCatalog, getCardCatalog, type CardCatalog, type CharacterCatalog } from '../../api/catalog'
import { cardNames, charactersForPick } from '../../screens/characterPickCatalog'
import { CLASS_ORDER } from '../ui/labels'

export type Hero = CharacterCatalog[string]
export type HeroGroup = { klass: string; members: readonly Hero[] }
export type Roster = {
  heroes: CharacterCatalog | null
  groups: readonly HeroGroup[]
  /** カードの名前（説明の中で引く）。 */
  names: Readonly<Record<string, string>>
  /** 何も選んでいない時に見せる人（最初の、遊べる主人公）。 */
  first: string | null
  failed: boolean
  retry: () => void
}

export const classOf = (hero: Hero): string => hero.characterClass ?? 'Striker'

export function useRoster(): Roster {
  const [loaded, setLoaded] = useState<{ heroes: CharacterCatalog; cards: CardCatalog } | null>(null)
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let cancelled = false
    Promise.all([fetchCharacterCatalog(), getCardCatalog()]).then(
      ([characters, cards]) => { if (!cancelled) setLoaded({ heroes: charactersForPick(characters, cards), cards }) },
      () => { if (!cancelled) setFailed(true) },
    )
    return () => { cancelled = true }
  }, [tries])

  return useMemo(() => {
    const visible = Object.values(loaded?.heroes ?? {}).filter(hero => !hero.hidden)
    const groups = CLASS_ORDER.map(klass => ({ klass, members: visible.filter(hero => classOf(hero) === klass) })).filter(group => group.members.length > 0)
    const all = groups.flatMap(group => group.members)
    return {
      heroes: loaded?.heroes ?? null, groups, names: loaded ? cardNames(loaded.cards) : {}, first: (all.find(hero => hero.playable !== false) ?? all[0])?.id ?? null,
      failed, retry: () => { setFailed(false); setTries(value => value + 1) },
    }
  }, [failed, loaded])
}
