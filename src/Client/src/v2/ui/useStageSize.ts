// src/Client/src/v2/ui/useStageSize.ts
// 舞台の大きさ（1280×720 を基準に、窓に合わせて伸びる）。窓の大きさが変わると描き直す。
// compact = 舞台が小さく縮んで出ている（スマホの横向き・狭い窓）。文字と押す所を大きくした並びにする。
import { useSyncExternalStore } from 'react'
import { computeStageLayout, stageScale, stageSize, viewportBox } from '../../stage'

export type StageSize = { readonly width: number; readonly height: number; readonly compact: boolean }

/** 舞台の 1 px が、画面でこれより小さい時。スマホは 0.45〜0.6、タブレットは 0.8 くらい。 */
const COMPACT_BELOW = 0.7
export const isCompact = (scale: number): boolean => scale < COMPACT_BELOW

let cached: StageSize = { width: 1280, height: 720, compact: false }

function read(): StageSize {
  const box = viewportBox()
  const { width, height, scale } = computeStageLayout(box.width, box.height)
  const compact = isCompact(scale)
  if (width !== cached.width || height !== cached.height || compact !== cached.compact) cached = { width, height, compact }
  return cached
}

/** 今の舞台（React の外で使う時）。 */
export const stageNow = (): StageSize => ({ ...stageSize(), compact: isCompact(stageScale()) })

function subscribe(listener: () => void) {
  window.addEventListener('resize', listener)
  return () => window.removeEventListener('resize', listener)
}

export function useStageSize(): StageSize {
  return useSyncExternalStore(subscribe, read)
}

/** 小さい画面での、バックパックの盤面の長い辺（マスは 60〜70px になり、指で選べる）。窓の大きさは styles/compact.css。戦闘中は、上の帯の下に収める。 */
export const PALM_BOARD = { road: 420, battle: 372 } as const

/** 一覧に並べるカードの大きさ（ふだん・小さい画面）。小さい画面では、名前とコストが読める大きさにする（文は、押すと大きく出る）。 */
export const useShelfScale = (desk: number, palm: number): number => useStageSize().compact ? palm : desk
