// src/Client/src/v2/screens/codex/GoodsPage.tsx
// 図鑑・レリックとポーション: 左にレアリティごとの棚、真ん中に宙に浮く品、右に効果。
import { useMemo, useState } from 'react'
import type { CardRarity } from '../../../components/Card'
import { CardDesc, extractCardDescRefs } from '../../../components/CardDesc'
import { optionalRarityCodeFromNumber, rarityCodeFromName } from '../../../components/rarity'
import { useCardCatalog, usePotionCatalog } from '../../../hooks/useCardCatalog'
import { useRelicCatalog } from '../../../hooks/useRelicCatalog'
import { potionIcon, relicIcon } from '../../../presentation/assets'
import { CardTerms } from '../../ui/CardFace'
import { PixelItem } from '../../ui/PixelItem'
import { NO_FIND, RARITIES, byRarity, goodsWords, matches } from './codexModel'
import { Exhibit } from './Exhibit'
import { Finder, NoneFound, Shelf } from './Shelf'

type Goods = { id: string; known: boolean; name: string; text: string; search: string; flavor: string | null; rarity: CardRarity | undefined; icon: string }

export function GoodsPage({ kind, allIds, discovered }: { kind: 'relics' | 'potions'; allIds: readonly string[]; discovered: readonly string[] }) {
  const { catalog: relics } = useRelicCatalog()
  const { catalog: potions } = usePotionCatalog()
  const { names } = useCardCatalog()
  const [picked, setPicked] = useState<string | null>(null)
  const [find, setFind] = useState(NO_FIND)
  const goods = useMemo(() => {
    const known = new Set(discovered)
    return allIds.map((id): Goods => {
      const relic = kind === 'relics' ? relics?.[id] : undefined
      const potion = kind === 'potions' ? potions?.[id] : undefined
      const name = relic?.name ?? potion?.name ?? id
      const text = relic?.effectText || relic?.description || potion?.description || ''
      return {
        id, known: known.has(id), name, text, search: goodsWords(name, text, names), flavor: relic?.flavor || null,
        rarity: kind === 'relics' ? rarityCodeFromName(relic?.rarity) : optionalRarityCodeFromNumber(potion?.rarity),
        icon: kind === 'relics' ? relicIcon(id) : potionIcon(id),
      }
    })
  }, [allIds, discovered, kind, names, potions, relics])
  const shelves = byRarity(goods.filter(item => matches(item, find)), item => item.rarity)
  const met = byRarity(goods, item => item.rarity).flatMap(shelf => shelf.items).filter(item => item.known)
  const selected = met.find(item => item.id === picked) ?? met[0] ?? null
  const terms = selected ? extractCardDescRefs(selected.text, names) : []

  return (
    <>
      <nav className="kv-win kv-rack" aria-label={kind === 'relics' ? 'レリック' : 'ポーション'}>
        <Finder label={kind === 'relics' ? 'レリック' : 'ポーション'} find={find} onChange={setFind} />
        <div className="kv-rack__inner kv-scroll">
          {shelves.length === 0 && <NoneFound />}
          {shelves.map(({ id, label, items }) => (
            <section key={id} aria-label={label}>
              <h2 className="kv-rack__name" data-rarity={id}>{label}<small>{items.filter(item => item.known).length}/{items.length}</small></h2>
              <div className="kv-rack__row">
                {items.map(item => (
                  <Shelf key={item.id} name={item.name} known={item.known} selected={item.id === selected?.id} onPick={() => setPicked(item.id)}>
                    <img src={item.icon} alt="" draggable={false} width={32} height={32} loading="lazy" />
                  </Shelf>
                ))}
              </div>
            </section>
          ))}
        </div>
      </nav>
      {selected ? (
        <>
          <Exhibit id={selected.id}><PixelItem src={selected.icon} scale={4} summon className="kv-exhibit__item" /></Exhibit>
          <section className="kv-win kv-codexpage kv-goods" aria-live="polite">
            <header className="kv-select__head">
              <h2 className="kv-select__name">{selected.name}</h2>
              <span className="kv-goods__rarity" data-rarity={selected.rarity}>{RARITIES.find(entry => entry.id === (selected.rarity ?? 'c'))?.label}</span>
            </header>
            <div className="kv-goods__text"><CardDesc text={selected.text} cardNames={names} compress={false} /></div>
            {selected.flavor && <p className="kv-goods__flavor">{selected.flavor}</p>}
            {terms.length > 0 && <div className="kv-goods__terms kv-scroll"><CardTerms refs={terms} /></div>}
          </section>
        </>
      ) : (
        <p className="kv-win kv-codexpage kv-codex__nothing">{kind === 'relics' ? 'まだレリックを手に入れていません。' : 'まだポーションを手に入れていません。'}旅で手にした物が、ここに並びます。</p>
      )}
    </>
  )
}
