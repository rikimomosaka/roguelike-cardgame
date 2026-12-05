import type { CSSProperties } from 'react'
import { Card, type CardRarity, type CardType } from '../../components/Card'
import type { CardPoolClass } from '../../api/catalog'
import './LegendaryCardCutin.css'

/**
 * レジェンダリーカードを使った時の演出（2026-12-05〜。同日に短く・控えめに作り直した）。
 * 戦闘ごと・同じ名前のカードごとに最初の 1 回だけ、カードの効果が出る前に差し込む。
 * 画面は暗くせず、文字も出さない。使ったカードが出る場所（画面中央）で、カードが金の光の輪と筋を背にひと回り大きく弾むだけ。
 * 戦場・HP・手札などは隠さない。長さは 0.8 秒が基準（テンポを止めない）。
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

const SPARKS = Array.from({ length: 10 }, (_, i) => i)

export function LegendaryCardCutin({ burst }: { burst: LegendaryCardBurst }) {
  const affiliation = (burst.poolClass ?? 'Universal').toLowerCase()
  return (
    <div
      className={`legend-cutin legend-cutin--${affiliation}`}
      data-card-id={burst.cardId}
      style={{ '--legend-cutin-duration': `${burst.durationMs}ms` } as CSSProperties}
      aria-hidden="true"
    >
      <span className="legend-cutin__rays" />
      <span className="legend-cutin__ring" />
      <span className="legend-cutin__sparks">
        {SPARKS.map(i => <i key={i} style={{ '--i': i } as CSSProperties} />)}
      </span>
      <span className="legend-cutin__card">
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
    </div>
  )
}
