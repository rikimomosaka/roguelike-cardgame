// src/Client/src/v2/world/rougeSpots.ts
// 広告塔の女王ルージュの広告を、どの景色の、どの画面に映すか（虚飾の廃都）。背景の絵には描き込まず、上に重ねる（RougeAd.tsx）。
// 画面は、どれも街の象徴「帳の塔」の、同じ画面（見る距離だけが違う）。
//   地図 … 街の全景の中の、塔の全身。いつも映っている
//   通常の戦い … 通りの突き当たりの塔の、小さい画面（遠くに見える）
//   強敵の戦い … 右端の、すぐ近くの塔の、大きい画面（いつも映っている）
//   ボスの戦い … 出さない（ルージュ本人が敵にいる戦いも、出さない）
// 枠の場所（box = 絵のドットで、左・上・幅・高さ）は、背景を描く tools/art-pipeline/lib/neon-city.mjs の SCREENS と同じ値にする（テストで確かめる）。
import type { RunStateDto, TileKind } from '../../api/types'
import { battleTier, rougeIsHere } from '../../presentation/kyoshokuScene'
import { cropOf, placeOf, type PlaceId } from './places'

export type RougeAdSpot = { art: string; size: 'small' | 'medium' | 'large'; box: readonly [left: number, top: number, width: number, height: number] }

/** 地図の広告（戦いの種類では変わらない）。 */
const MAP: PlaceId = 'neon_capital'

export const ROUGE_SPOTS: Readonly<Partial<Record<PlaceId, RougeAdSpot>>> = {
  [MAP]: { art: '/assets/v2/ads/rouge_curtain_medium.png', size: 'medium', box: [382, 105, 52, 68] },
  neon_alley: { art: '/assets/v2/ads/rouge_curtain_small.png', size: 'small', box: [305, 100, 30, 40] },
  billboard_crossing: { art: '/assets/v2/ads/rouge_curtain_large.png', size: 'large', box: [514, 22, 104, 136] },
}

/** 景色の絵の大きさ（ドット）。 */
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

/** 今の場面に映す広告（無ければ null）。決める順は、サーバーの区分 → マスの種類 → 敵の ID → 背景の ID。地図の塔には、いつも映す。 */
export function rougeAdOf(place: PlaceId, run: Run, kind: TileKind): RougeAdSpot | null {
  if (place !== MAP && (battleTier(run, kind) === 'Boss' || rougeIsHere(run))) return null
  return ROUGE_SPOTS[place] ?? null
}
