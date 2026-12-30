// src/Client/src/v2/world/rougeSpots.ts
// 広告塔の女王ルージュの広告を、どの景色の、どの画面に映すか（虚飾の廃都）。背景の絵には描き込まず、上に重ねる（RougeAd.tsx）。
//   通常の戦い … 裏通りの奥の塔の、小さい画面（遠くに見える）
//   強敵の戦い … 交差点の右端のビルの、大きい画面（いつも映っている）
//   ボスの戦い … 出さない（ルージュ本人が敵にいる戦いも、出さない）
// 枠の場所（box = 絵のドットで、左・上・幅・高さ）は、背景を描く tools/art-pipeline/kyoshoku-fields.mjs の SCREENS と同じ値にする（テストで確かめる）。
import type { RunStateDto, TileKind } from '../../api/types'
import { battleTier, rougeIsHere } from '../../presentation/kyoshokuScene'
import { cropOf, placeOf, type PlaceId } from './places'

export type RougeAdSpot = { art: string; size: 'small' | 'large'; box: readonly [left: number, top: number, width: number, height: number] }

export const ROUGE_SPOTS: Readonly<Partial<Record<PlaceId, RougeAdSpot>>> = {
  neon_alley: { art: '/assets/v2/ads/rouge_small.png', size: 'small', box: [309, 62, 24, 32] },
  billboard_crossing: { art: '/assets/v2/ads/rouge_large.png', size: 'large', box: [524, 20, 88, 116] },
}

/** 戦場の絵の大きさ（ドット）。 */
const FIELD_ART = { width: 640, height: 360 } as const

/** 上の帯（54px）と、その縁の下の端。 */
const HEAD_FOOT = 58

/**
 * 絵の四角が、舞台のどこ（px）に映るか。
 * 横に長い画面（スマホの横持ち）では、景色の上が切れて、枠の上の方が帯の下へ入る。その時は見えている所だけに映し、広告はその上の端から始める（顔が帯に隠れないように。run.css の object-fit）。
 */
export function adRect(place: PlaceId, [left, top, width, height]: RougeAdSpot['box'], stage: { width: number; height: number }) {
  const { scale, x, y } = cropOf(placeOf(place), FIELD_ART, stage)
  const [from, to] = [Math.max(HEAD_FOOT, (top - y) * scale), (top - y + height) * scale]
  return { left: (left - x) * scale, top: from, width: width * scale, height: Math.max(0, to - from) }
}

type Run = Parameters<typeof battleTier>[0] & Pick<RunStateDto, 'activeBattle'>

/** 今の場面に映す広告（無ければ null）。決める順は、サーバーの区分 → マスの種類 → 敵の ID → 背景の ID。 */
export function rougeAdOf(place: PlaceId, run: Run, kind: TileKind): RougeAdSpot | null {
  if (battleTier(run, kind) === 'Boss' || rougeIsHere(run)) return null
  return ROUGE_SPOTS[place] ?? null
}
