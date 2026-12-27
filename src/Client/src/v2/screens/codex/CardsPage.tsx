// src/Client/src/v2/screens/codex/CardsPage.tsx
// 図鑑・カード: 上に絞り込み、下にレアリティの段ごとの一覧。枚数が多いので、下まで送った分だけ描き足す。
import { useMemo, useState, type CSSProperties } from 'react'
import type { BestiaryCharacterDto } from '../../../api/types'
import { CardArtHeroProvider } from '../../../components/CardArtOwner'
import { SHARED_BASIC_ART_HERO, singlePoolClass } from '../../../screens/bestiaryCardList'
import { CardFace } from '../../ui/CardFace'
import { SeatFace } from '../../ui/SeatFace'
import { useShelfScale } from '../../ui/useStageSize'
import { CARD_SHELVES, CARD_TYPES, NO_FILTER, RARITIES, byRarity, filterCards, isUnitMet, toggled, type CardFilter, type CodexCard } from './codexModel'
import { MetToggle } from './Shelf'

const CHUNK = 40
/** 下の端からこの近さまで送ったら、次の分を描く。 */
const AHEAD = 700
/** 1280 の舞台で 9 枚がちょうど横に並ぶ大きさと、小さい画面で 6〜8 枚が並ぶ大きさ。 */
const SCALE = [1.07, 1.5] as const

/** いくつでも選べる札の列。何も選んでいなければ「すべて」。 */
function Choices<T extends string>({ label, chosen, options, onChange }: {
  label: string; chosen: readonly T[]; options: readonly { id: T; label: string }[]; onChange: (next: T[]) => void
}) {
  return (
    <div className="kv-toggle" role="group" aria-label={label}>
      <button type="button" aria-pressed={chosen.length === 0} onClick={() => onChange([])}>すべて</button>
      {options.map(option => (
        <button key={option.id} type="button" aria-pressed={chosen.includes(option.id)} onClick={() => onChange(toggled(chosen, option.id))}>{option.label}</button>
      ))}
    </div>
  )
}

export function CardsPage({ cards, people }: { cards: readonly CodexCard[]; people: readonly BestiaryCharacterDto[] }) {
  const [filter, setFilter] = useState<CardFilter>(NO_FILTER)
  const [limit, setLimit] = useState(CHUNK)
  const scale = useShelfScale(...SCALE)
  const change = (part: Partial<CardFilter>) => {
    setFilter(current => ({ ...current, ...part }))
    setLimit(CHUNK)
  }
  // クラスを 1 つに絞ると、そのクラスの主人公の顔が並ぶ。顔を押すと、その人の旅で出るカードだけになる。
  const klass = singlePoolClass(new Set(filter.shelves))
  const riders = klass ? people.filter(person => isUnitMet(person) && person.characterClass === klass) : []
  const rider = riders.find(person => person.id === filter.hero) ?? null
  const hero = rider?.id ?? null
  const shelves = useMemo(() => byRarity(filterCards(cards, { ...filter, hero }), card => card.rarity), [cards, filter, hero])
  const total = shelves.reduce((sum, shelf) => sum + shelf.items.length, 0)

  return (
    <section className="kv-win kv-wholepage kv-cardsbook" aria-label="カードの一覧">
      <div className="kv-cardsbook__filters">
        <Choices label="所属で絞る" chosen={filter.shelves} options={CARD_SHELVES} onChange={next => change({ shelves: next })} />
        {riders.length > 0 && (
          <div className="kv-cardsbook__riders" role="group" aria-label="主人公で絞る">
            {riders.map(person => (
              <button key={person.id} type="button" className="kv-bandslot" aria-pressed={person.id === hero} aria-label={`${person.name}の旅で出るカード`}
                title={`${person.name}の旅で出るカード`} onClick={() => change({ hero: person.id === hero ? null : person.id })}>
                <SeatFace characterId={person.id} />
              </button>
            ))}
          </div>
        )}
        <input type="search" className="kv-input kv-cardsbook__search" value={filter.query} placeholder="名前や効果で探す" aria-label="カードを探す"
          onChange={event => change({ query: event.target.value })} />
        <Choices label="種類で絞る" chosen={filter.types} options={CARD_TYPES} onChange={types => change({ types })} />
        <Choices label="レアリティで絞る" chosen={filter.rarities} options={RARITIES.slice(0, 4)} onChange={rarities => change({ rarities })} />
        <MetToggle met={filter.met} onChange={met => change({ met })} />
      </div>
      {/* 絞り込みを変えたら、一覧を上から出し直す。 */}
      <div className="kv-cardsbook__list kv-scroll" key={JSON.stringify(filter)}
        onScroll={(event) => {
          const box = event.currentTarget
          if (limit < total && box.scrollTop + box.clientHeight > box.scrollHeight - AHEAD) setLimit(value => value + CHUNK)
        }}>
        {rider && <p className="kv-cardsbook__whose">{rider.name}の旅で、報酬や商人に出るカードです。</p>}
        {total === 0 && <p className="kv-cardsbook__none">当てはまるカードはありません。</p>}
        {shelves.filter(shelf => shelf.start < limit).map(({ id, label, items, start }) => (
          <section key={id} aria-label={label}>
            <h2 className="kv-rack__name" data-rarity={id}>{label}<small>{items.filter(card => card.known).length}/{items.length}</small></h2>
            <div className="kv-deckgrid">
              {items.slice(0, limit - start).map(card => card.known ? (
                <div key={card.id} className="kv-codexcard">
                  <CardArtHeroProvider heroId={card.sharedBasic ? SHARED_BASIC_ART_HERO : null} frameBasics={false}>
                    <CardFace cardId={card.id} scale={scale} />
                  </CardArtHeroProvider>
                  <small>{card.code}</small>
                </div>
              ) : (
                <div key={card.id} className="kv-codexcard">
                  <div className="kv-cardslot" style={{ '--kv-card-scale': scale } as CSSProperties} role="img" aria-label="まだ見ていないカード">
                    <div className="kv-codex__unknown">？</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </section>
  )
}
