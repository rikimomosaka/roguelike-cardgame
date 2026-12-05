import type { CSSProperties } from 'react'
import { Card, type CardRarity, type CardType } from '../../components/Card'
import type { CardPoolClass } from '../../api/catalog'
import { cardArtFull } from '../../presentation/assets'
import './LegendaryCardCutin.css'

/**
 * レジェンダリーカードを使った時のカットイン（2026-12-05〜）。
 * 戦闘ごと・同じ名前のカードごとに最初の 1 回だけ、カードの効果が出る前に差し込む。
 * 戦技（斜めの帯と顔絵）・奥義（暗転と立ち絵）とは違い、主役は「カードそのもの」:
 * 画面が暗くなり、カードの絵がにじんだ背景いっぱいに広がる → 金の光の筋を背に、カードが中央へ大きく飛び出す →
 * 右に金色のカード名 → カードが光って弾け、効果へ進む。
 */
export type LegendaryCardBurst = {
  id: number
  cardId: string
  name: string
  cost: number | string
  type: CardType
  rarity: CardRarity
  poolClass: CardPoolClass | null
  description: string
  upgraded: boolean
  durationMs: number
}

const SPARKS = Array.from({ length: 14 }, (_, i) => i)

export function LegendaryCardCutin({ burst }: { burst: LegendaryCardBurst }) {
  const art = cardArtFull(burst.cardId)
  const affiliation = (burst.poolClass ?? 'Universal').toLowerCase()
  return (
    <div
      className={`legend-cutin legend-cutin--${affiliation}`}
      data-card-id={burst.cardId}
      style={{ '--legend-cutin-duration': `${burst.durationMs}ms` } as CSSProperties}
      role="status"
      aria-live="polite"
    >
      {art ? <span className="legend-cutin__backdrop" style={{ backgroundImage: `url(${art})` }} aria-hidden="true" /> : null}
      <span className="legend-cutin__veil" aria-hidden="true" />
      <span className="legend-cutin__rays" aria-hidden="true" />
      <span className="legend-cutin__ring" aria-hidden="true" />
      <span className="legend-cutin__card" aria-hidden="true">
        <Card
          cardId={burst.cardId}
          name={burst.name}
          cost={burst.cost}
          type={burst.type}
          rarity={burst.rarity}
          poolClass={burst.poolClass}
          description={burst.description}
          upgraded={burst.upgraded}
          detailsDisabled
        />
      </span>
      <span className="legend-cutin__sparks" aria-hidden="true">
        {SPARKS.map(i => <i key={i} style={{ '--i': i } as CSSProperties} />)}
      </span>
      <span className="legend-cutin__copy">
        <span className="legend-cutin__kind">LEGENDARY</span>
        <span className="legend-cutin__name">{burst.name}{burst.upgraded ? '+' : ''}</span>
        <span className="legend-cutin__bar" aria-hidden="true" />
      </span>
      <span className="legend-cutin__flash" aria-hidden="true" />
    </div>
  )
}
