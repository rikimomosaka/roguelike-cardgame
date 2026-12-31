import { eventVariants } from './eventScenery'
import { KYOSHOKU_PATTERN } from './kyoshokuFoes'
import type { MapDto, RunStateDto, TileKind } from '../api/types'

// 両画面で共有する地名と背景 ID。従来の層別の景色は各画面に残す。
const shrine = {
  map: 'shrine_approach',
  field: 'shrine_path',
  elite: 'shrine_cedar',
  boss: 'shrine_court',
  labels: {
    Start: '参道口', Rest: '茶屋', Merchant: '行商', Treasure: 'つづら', Event: '出会い', Boss: '奥宮',
  } as Partial<Record<TileKind, string>>,
} as const

type Act = Pick<RunStateDto, 'currentAct' | 'firstAct'>

// 新しい地形はここへ。箱の意匠・設置場所・イベントの絵を同じ行から選ぶ。
const concepts = [
  { act: 1, first: 'wa-forest-shrine', chest: 'shrine', treasure: 'treasure_shrine', scenery: shrine, events: eventVariants.shrine },
  { act: 1, first: 'legacy', chest: 'forest', treasure: 'treasure_forest', events: eventVariants.forest },
  // 第2層は保存された地図で区別する。パターンの無い旧セーブは洞窟。
  {
    act: 2, pattern: KYOSHOKU_PATTERN, relic: 'relic_kyoshoku', merchant: 'shop_kyoshoku', rest: 'camp_kyoshoku',
    chest: 'kyoshoku', treasure: 'treasure_kyoshoku',
    // 専用絵のない出会いは、そのイベントの従来の第2層の絵を保つ。
    events: new Map([...eventVariants.cave, ...eventVariants.kyoshoku]),
    // 商人の店員は機械（言葉は merchantLines.ts）。
    clerk: 'machine',
  },
  { act: 2, chest: 'cave', treasure: 'treasure_cave', events: eventVariants.cave },
  { act: 3, chest: 'hell', treasure: 'treasure_hell', events: eventVariants.hell },
] as const
const basic = { chest: 'basic', treasure: 'treasure', events: eventVariants.basic } as const

export function mapConcept({ currentAct, firstAct }: Act, map?: Pick<MapDto, 'patternId'>) {
  return concepts.find(entry => entry.act === currentAct
    && (!('first' in entry) || entry.first === (firstAct?.id ?? 'legacy'))
    && (!('pattern' in entry) || entry.pattern === map?.patternId)) ?? basic
}
export type ChestDesign = ReturnType<typeof mapConcept>['chest']

export function actScenery(run: Act) {
  const concept = mapConcept(run)
  return 'scenery' in concept ? concept.scenery : undefined
}

export function battleScenery(run: Act, kind: TileKind) {
  return actScenery(run)?.[kind === 'Boss' ? 'boss' : kind === 'Elite' ? 'elite' : 'field']
}
