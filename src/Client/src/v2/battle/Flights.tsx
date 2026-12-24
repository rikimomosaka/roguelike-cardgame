// src/Client/src/v2/battle/Flights.tsx
// 手札の外を動く札（使って中央に出た札・捨札へ飛ぶ札・見せるだけの札）と、投げた品。除外された札は、その場でブロックに崩れて消える。
import { memo, useMemo, useState, type CSSProperties } from 'react'
import type { EnemyCatalog, UnitCatalog } from '../../api/catalog'
import type { BattleStateDto } from '../../api/types'
import { CardArtHeroProvider, CardArtOwnerProvider } from '../../components/CardArtOwner'
import { cardDisplay } from '../../components/cardDisplay'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { useEnemyCatalog } from '../../hooks/useEnemyCatalog'
import { useUnitCatalog } from '../../hooks/useUnitCatalog'
import { potionIcon } from '../../presentation/assets'
import type { HandCardDemo } from '../../screens/BattleScreen'
import { cardArtOwnerOf, toHandCardDemo, toReplayCardDemo } from '../../screens/battleScreen/dtoAdapter'
import { PixelNumber } from '../ui/PixelNumber'
import { BattleCard } from './BattleCard'
import type { Flight, FlightFace } from './director'
import { poseTransform } from './layout'
import { findActor } from './playback'
import { characterOf } from './seats'

type CardFace = Exclude<FlightFace, { kind: 'item' }>

function useFace(face: CardFace): HandCardDemo {
  const { catalog } = useCardCatalog()
  return useMemo(() => {
    if (face.kind === 'card') return toHandCardDemo(face.card, catalog, Number.MAX_SAFE_INTEGER)
    if (face.kind === 'replay') return toReplayCardDemo(face.card, catalog)
    const display = cardDisplay(face.cardId, catalog)
    return { ...display, cardId: face.cardId, cost: display.cost ?? 'X', desc: display.description ?? '' }
  }, [catalog, face])
}

/** 飛び始めの動きは 1 度だけ。行き先が変わった時（捨札へ向かう時など）は、CSS の transition で続ける。 */
function useCourse(flight: Flight): CSSProperties {
  const [born] = useState({ from: flight.from, ms: flight.ms, delay: flight.delay })
  return {
    transform: poseTransform(flight.at), '--kv-from': poseTransform(born.from),
    '--kv-born-ms': `${Math.round(born.ms)}ms`, '--kv-born-delay': `${Math.round(born.delay)}ms`, '--kv-ms': `${Math.round(flight.ms)}ms`,
  } as CSSProperties
}

/** 投げた品。中の絵が弧を描いて、回りながら飛ぶ。 */
const FlightItem = memo(function FlightItem({ flight, definitionId }: { flight: Flight; definitionId: string }) {
  return (
    <div className="kv-flight kv-flight--item" data-stage={flight.stage} style={useCourse(flight)}>
      <img className="kv-flight__item" src={potionIcon(definitionId)} alt="" draggable={false} />
    </div>
  )
})

const FlightCard = memo(function FlightCard({ flight, face, state, enemies, units }: {
  flight: Flight; face: CardFace; state: BattleStateDto; enemies: EnemyCatalog | null; units: UnitCatalog | null
}) {
  const course = useCourse(flight)
  const demo = useFace(face)
  const owner = face.kind === 'replay' ? findActor(state, face.ownerId) : undefined
  // ほかの主人公が使った札は、その人の絵で出す。
  const heroId = owner ? characterOf(state, owner.instanceId) : null
  const count = face.kind === 'catalog' ? face.count : 1
  const picture = (
    <CardArtOwnerProvider owner={cardArtOwnerOf(owner, { enemies, units })}>
      <div className="kv-flight__face"><BattleCard demo={demo} detailsDisabled /></div>
    </CardArtOwnerProvider>
  )
  return (
    <div className="kv-flight" data-stage={flight.stage} data-burn={flight.burn ? 'true' : undefined} data-echo={flight.echo ? 'true' : undefined} style={course}>
      {heroId ? <CardArtHeroProvider heroId={heroId}>{picture}</CardArtHeroProvider> : picture}
      {flight.caption && <span className="kv-flight__caption kv-thin">{flight.caption}</span>}
      {count > 1 && <PixelNumber className="kv-flight__count" value={`×${count}`} dot={3} tone="gold" />}
    </div>
  )
})

/** legend = レジェンダリーの名乗り（LegendCutin）の間。中央の札を、暗くした戦場より前に大きく出す。 */
export function Flights({ flights, state, legend }: { flights: readonly Flight[]; state: BattleStateDto; legend: boolean }) {
  const { catalog: enemies } = useEnemyCatalog()
  const { catalog: units } = useUnitCatalog()
  return (
    <div className="kv-flights" data-legend={legend ? 'true' : undefined} aria-hidden="true">
      {flights.map(flight => flight.face.kind === 'item'
        ? <FlightItem key={flight.key} flight={flight} definitionId={flight.face.definitionId} />
        : <FlightCard key={flight.key} flight={flight} face={flight.face} state={state} enemies={enemies} units={units} />)}
    </div>
  )
}
