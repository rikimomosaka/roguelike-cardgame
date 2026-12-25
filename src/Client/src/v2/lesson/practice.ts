// src/Client/src/v2/lesson/practice.ts
// 地図・レリック・報酬の練習に使う、その場だけの旅。サーバーには何も送らないので、手に入れた物は残らない。
// 中身（強敵のマス・選ぶレリック・報酬）は v1 の練習と同じ。純粋関数だけ。
import type { BackpackDto, BattleStateDto, RewardStateDto, RunSnapshotDto, RunStateDto } from '../../api/types'
import { fits } from '../../components/packLayout'

/** 今回選んでもらうレリック（報酬のカードの候補が 1 枚増える）。 */
export const LENS = 'scholar_lens'
export const LESSON_RELICS: readonly string[] = ['act1_start_01', LENS, 'act1_start_02']

/** 強敵に勝った時の報酬の例。候補のカードは、賢者のレンズの分を入れて 4 枚。 */
export const LESSON_REWARD: RewardStateDto = {
  gold: 300, goldClaimed: false, potionId: 'health_potion', potionClaimed: false,
  cardChoices: ['universal_rare_triple_thrust', 'universal_rare_iron_wall', 'universal_rare_equipment_check', 'universal_epic_whirlwind'],
  cardStatus: 'Pending', summonCardId: 'summon.hobgoblin.r2.c3.hf', summonCardClaimed: false,
  relicId: null, relicClaimed: true, isBossReward: false, rerollAvailable: false, rerollUsed: false,
}

const withRun = (trip: RunSnapshotDto, run: Partial<RunStateDto>): RunSnapshotDto => ({ ...trip, run: { ...trip.run, ...run } })

const startOf = ({ map }: RunSnapshotDto) => map.nodes.find(node => node.id === map.startNodeId)

/** 出発点の先の、真ん中の道。ここに強敵がいることにする。 */
export function eliteOf(trip: RunSnapshotDto): number {
  const roads = startOf(trip)?.outgoingNodeIds ?? []
  const elite = roads[Math.floor(roads.length / 2)]
  if (elite === undefined) throw new Error('the practice map has no road from the start')
  return elite
}

/** 旅立ちの前。レリックはまだ持っていない。 */
export function setOut(started: RunSnapshotDto): RunSnapshotDto {
  const elite = eliteOf(started)
  return withRun({
    ...started, map: { ...started.map, nodes: started.map.nodes.map(node => node.id === elite ? { ...node, kind: 'Elite' as const } : node) },
  }, { currentNodeId: started.map.startNodeId, visitedNodeIds: [], relics: [], activeBattle: null })
}

/** レリックを選んで、道が開いた。 */
export const withLens = (trip: RunSnapshotDto): RunSnapshotDto => withRun(trip, { relics: [LENS], visitedNodeIds: [trip.map.startNodeId] })

/** 強敵のマスに着いた。戦いが始まるので、その先の道はまだ選べない。 */
export function atElite(trip: RunSnapshotDto, started: RunSnapshotDto): RunSnapshotDto {
  const elite = eliteOf(trip)
  return withRun(trip, { currentNodeId: elite, visitedNodeIds: [trip.map.startNodeId, elite], activeBattle: started.run.activeBattle })
}

/** 戦いの後。残った HP と荷物を引き継ぐ。 */
export function afterBattle(trip: RunSnapshotDto, state: BattleStateDto): RunSnapshotDto {
  const hero = state.allies.find(actor => actor.definitionId === 'hero')
  return withRun(trip, { currentHp: hero?.currentHp ?? trip.run.currentHp, backpack: state.backpack, activeBattle: null })
}

/** ポーションを、空いている所にしまう。 */
function stow(bag: BackpackDto, definitionId: string): BackpackDto {
  const shape = '#/#'
  for (let y = 0; y < bag.height; y++) {
    for (let x = 0; x < bag.width; x++) {
      if (!fits(bag, { id: -1, shape }, { x, y })) continue
      const id = Math.max(0, ...bag.items.map(item => item.id)) + 1
      return { ...bag, items: [...bag.items, { id, definitionId, position: { x, y }, shape, origin: 'Stored', consumable: true }] }
    }
  }
  return bag
}

/** 報酬のうち、1 度に受け取る物。 */
export type Prize = 'gold' | 'potion' | 'summon' | { card: string }

/** 1 つ受け取った後の、報酬と旅。 */
export function receive(reward: RewardStateDto, trip: RunSnapshotDto, prize: Prize): { reward: RewardStateDto; trip: RunSnapshotDto } {
  const { run } = trip
  const toDeck = (id: string) => withRun(trip, { deck: [...run.deck, { id, upgraded: false }] })
  if (prize === 'gold') return { reward: { ...reward, goldClaimed: true }, trip: withRun(trip, { gold: run.gold + reward.gold }) }
  if (prize === 'potion') return { reward: { ...reward, potionClaimed: true }, trip: withRun(trip, { backpack: stow(run.backpack, reward.potionId ?? '') }) }
  if (prize === 'summon') return { reward: { ...reward, summonCardClaimed: true }, trip: toDeck(reward.summonCardId ?? '') }
  return { reward: { ...reward, cardStatus: 'Claimed' }, trip: toDeck(prize.card) }
}
