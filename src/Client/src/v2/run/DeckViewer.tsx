// src/Client/src/v2/run/DeckViewer.tsx
// 旅の途中で見る、主人公（能力値と技）と、持ち物（デッキのカード・レリック）。
import { useMemo, useState } from 'react'
import type { RunStateDto } from '../../api/types'
import { CardDesc } from '../../components/CardDesc'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { useCharacterCatalog } from '../../hooks/useCharacterCatalog'
import { useRelicCatalog } from '../../hooks/useRelicCatalog'
import { relicIcon } from '../../presentation/assets'
import { HeroPage } from '../screens/HeroPick'
import { CardFace } from '../ui/CardFace'
import { DeckShelf } from '../ui/DeckShelf'
import { Sheet } from '../ui/kv'
import { StandingHero } from '../ui/StandingHero'

const TYPE_ORDER = ['attack', 'skill', 'power', 'unit', 'status', 'curse']

/** 今の主人公。能力値は、レリックやイベントの分も入った今の値（主人公を選ぶ画面は、はじめの値）。 */
function HeroTab({ run }: { run: RunStateDto }) {
  const { catalog } = useCharacterCatalog()
  const { names } = useCardCatalog()
  const hero = catalog?.[run.characterId]
  if (!hero) return <p className="kv-muted">主人公を読み込んでいます…</p>
  return (
    <div className="kv-bag__hero">
      <div className="kv-bag__stand"><StandingHero id={run.characterId} height={420} /></div>
      <HeroPage hero={{ ...hero, ...run.heroStats, maxHp: run.maxHp }} names={names} />
    </div>
  )
}

export type BagTab = 'hero' | 'deck' | 'relics'

export function DeckViewer({ run, start = 'deck', onClose }: { run: RunStateDto; start?: BagTab; onClose: () => void }) {
  const { catalog, names } = useCardCatalog()
  const { catalog: relics } = useRelicCatalog()
  const [tab, setTab] = useState<BagTab>(start)
  const [sorted, setSorted] = useState(false)
  const cards = useMemo(() => {
    const list = run.deck.map((card, index) => ({ card, index }))
    if (!sorted || !catalog) return list
    const rank = (id: string) => {
      const entry = catalog[id]
      const type = TYPE_ORDER.indexOf((entry?.cardType ?? '').toLowerCase())
      return (type < 0 ? TYPE_ORDER.length : type) * 100 + Math.min(99, entry?.cost ?? 99)
    }
    return list.sort((a, b) => rank(a.card.id) - rank(b.card.id) || a.card.id.localeCompare(b.card.id) || a.index - b.index)
  }, [catalog, run.deck, sorted])

  return (
    <Sheet title={tab === 'hero' ? '主人公' : '持ち物'} onClose={onClose} className="kv-bag">
      <div className="kv-bag__bar">
        <div className="kv-toggle" role="tablist" aria-label="見る物">
          <button type="button" role="tab" aria-selected={tab === 'hero'} onClick={() => setTab('hero')}>主人公</button>
          <button type="button" role="tab" aria-selected={tab === 'deck'} onClick={() => setTab('deck')}>デッキ {run.deck.length}枚</button>
          <button type="button" role="tab" aria-selected={tab === 'relics'} onClick={() => setTab('relics')}>レリック {run.relics.length}個</button>
        </div>
        {tab === 'deck' && (
          <div className="kv-toggle" role="group" aria-label="並べ方">
            <button type="button" aria-pressed={!sorted} onClick={() => setSorted(false)}>手に入れた順</button>
            <button type="button" aria-pressed={sorted} onClick={() => setSorted(true)}>種類とコスト順</button>
          </div>
        )}
      </div>
      {tab === 'hero' ? <HeroTab run={run} /> : tab === 'deck' ? (
        <DeckShelf most={[1.54, 1.9]} className="kv-scroll">
          {scale => cards.map(({ card, index }) => <CardFace key={index} cardId={card.id} upgraded={card.upgraded} instance={card} scale={scale} />)}
        </DeckShelf>
      ) : (
        <ul className="kv-bag__relics kv-scroll">
          {run.relics.length === 0 && <li className="kv-muted">まだレリックを持っていません。</li>}
          {run.relics.map((id, index) => (
            <li key={`${id}:${index}`}>
              <img src={relicIcon(id)} alt="" draggable={false} width={64} height={64} />
              <div>
                <b>{relics?.[id]?.name ?? id}</b>
                <CardDesc text={relics?.[id]?.effectText || relics?.[id]?.description || ''} cardNames={names} compress={false} />
                {relics?.[id]?.flavor && <small>{relics[id].flavor}</small>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}
