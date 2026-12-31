// src/Client/src/v2/run/scenePlace.ts
// ランの今の場面が、世界のどこか（背景に出す場所と、その暗さ）を決める。純粋関数だけ。
import type { EnemyTier, MapDto, RunSnapshotDto, RunStateDto, TileKind } from '../../api/types'
import { actScenery, battleScenery, mapConcept } from '../../presentation/actScenery'
import { battleTier, inKyoshoku } from '../../presentation/kyoshokuScene'
import { actPlace, bossPlace, elitePlace, eventPlace, fieldPlace, relicPlace, type PlaceId } from '../world/places'
import { currentNode, shownKind, type LayerKind } from './runLogic'

/** 絵の暗さ（窓や印を読ませるために、少しだけ落とす）。 */
const DIM: Readonly<Partial<Record<LayerKind | 'map', number>>> = { map: 0.2, reward: 0.34, merchant: 0.24, relic: 0.24 }

/** 虚飾の廃都の戦場。 */
const KYOSHOKU_FIELD = { Normal: 'neon_alley', Elite: 'billboard_crossing', Boss: 'control_plaza' } as const satisfies Record<EnemyTier, PlaceId>

/** 戦う所。強敵とボスには、層ごとの、その戦いだけの戦場がある。map = 今の層の地図（虚飾の廃都かどうかは、地図が知っている）。 */
export const fightPlace = (kind: TileKind, run: RunStateDto, map?: MapDto): PlaceId =>
  inKyoshoku(run, map) ? KYOSHOKU_FIELD[battleTier(run, kind)] : battleScenery(run, kind) ?? (kind === 'Boss' ? bossPlace : kind === 'Elite' ? elitePlace : fieldPlace)(run.currentAct)

export const mapPlace = (run: RunStateDto, map?: MapDto): PlaceId => inKyoshoku(run, map) ? 'neon_capital' : actScenery(run)?.map ?? actPlace(run.currentAct)

export function runEventPlace(run: RunStateDto, map?: MapDto): PlaceId | null {
  if (!run.activeEvent) return null
  const { eventId, backgroundId } = run.activeEvent
  return eventPlace(eventId, backgroundId, run, map)
}

/** 着く前に、絵を読んでおく戦場: 今いるマスと、次に行けるマスの物。 */
export function fieldsAhead(snapshot: RunSnapshotDto): PlaceId[] {
  const { run, map } = snapshot
  const here = currentNode(snapshot)
  const kinds: TileKind[] = here
    ? [here, ...map.nodes.filter(node => here.outgoingNodeIds.includes(node.id))].map(node => shownKind(node, run))
    : ['Enemy']
  const ahead = kinds.map(kind => kind === 'Treasure' ? mapConcept(run, map).treasure : fightPlace(kind, run, map))
  const event = runEventPlace(run, map)
  if (event) ahead.push(event)
  return [...new Set(ahead)]
}

export function scenePlace(run: RunStateDto, kind: TileKind, layer: LayerKind | null, inBattle: boolean, map?: MapDto): { place: PlaceId; dim: number } {
  const concept = mapConcept(run, map)
  const field = fightPlace(kind, run, map)
  if (inBattle) return { place: field, dim: 0 }
  const dim = DIM[layer ?? 'map'] ?? 0
  const story = runEventPlace(run, map)
  switch (layer) {
    case null: return { place: mapPlace(run, map), dim }
    case 'relic': return { place: 'relic' in concept ? concept.relic : relicPlace(run.currentAct), dim }
    case 'event': return { place: story ?? mapPlace(run, map), dim }
    case 'merchant': return { place: 'merchant' in concept ? concept.merchant : 'shop', dim }
    case 'rest': return { place: 'rest' in concept ? concept.rest : 'camp', dim }
    // 報酬は、それを手に入れた場所で受け取る。
    // 宝箱の光が壁まで届くように、宝物室は暗くしない（もともと暗い絵）。
    case 'reward': return kind === 'Treasure' && !story ? { place: concept.treasure, dim: 0 } : { place: story ?? field, dim }
  }
}
