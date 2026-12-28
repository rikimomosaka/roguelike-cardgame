import type { RunStateDto, TileKind } from '../api/types'

// 両画面で共有する地名と背景 ID。従来の層別の景色は各画面に残す。
const shrine = {
  map: 'shrine_approach',
  field: 'shrine_path',
  elite: 'shrine_cedar',
  boss: 'shrine_court',
  // しめ縄の祠は元の絵、隊商の絵を借りていた2件はそれぞれの専用絵を使う。
  eventArt: new Map<string, 'original' | 'v2'>([
    ['forest_shrine', 'original'], ['crossroads_signpost', 'v2'], ['fallen_porter', 'v2'],
  ]),
  labels: {
    Start: '参道口', Rest: '茶屋', Merchant: '行商', Treasure: 'つづら', Event: '出会い', Boss: '奥宮',
  } as Partial<Record<TileKind, string>>,
} as const

const patterns = { 'wa-forest-shrine': shrine, legacy: undefined } as const
type Act = Pick<RunStateDto, 'currentAct' | 'firstAct'>

export function actScenery({ currentAct, firstAct }: Act) {
  return currentAct === 1 && firstAct && Object.hasOwn(patterns, firstAct.id)
    ? patterns[firstAct.id as keyof typeof patterns]
    : undefined
}

export function battleScenery(run: Act, kind: TileKind) {
  return actScenery(run)?.[kind === 'Boss' ? 'boss' : kind === 'Elite' ? 'elite' : 'field']
}
