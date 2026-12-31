// src/Client/src/v2/world/rougeSpots.ts
// 広告塔の女王ルージュの広告を、どの景色の画面に映すか（虚飾の廃都）。背景の絵には描き込まず、画面の、乱れた映像の上にはめ込む（vision.ts・worldEngine.ts）。
// 画面は、どれも街の象徴「帳の塔」の、同じ画面（見る距離だけが違う。場所は places.ts の screen）。
//   地図 … 街の全景の中の、塔の全身。いつも映っている
//   通常の戦い … 通りの突き当たりの塔の、小さい画面（遠くに見える）
//   強敵の戦い … 右端の、すぐ近くの塔の、大きい画面（いつも映っている）
//   ボスの戦い … 出さない（ルージュ本人が敵にいる戦いも、出さない。画面のある景色なら、乱れた映像だけが流れる）
import type { RunStateDto, TileKind } from '../../api/types'
import { battleTier, rougeIsHere } from '../../presentation/kyoshokuScene'
import { cropOf, type Place, type PlaceId } from './places'

export type RougeAdSpot = { art: string; size: 'small' | 'medium' | 'large' }
type Size = { width: number; height: number }

/** 地図の広告（戦いの種類では変わらない）。 */
const MAP: PlaceId = 'neon_capital'

export const ROUGE_SPOTS: Readonly<Partial<Record<PlaceId, RougeAdSpot>>> = {
  [MAP]: { art: '/assets/v2/ads/rouge_curtain_medium.png', size: 'medium' },
  neon_alley: { art: '/assets/v2/ads/rouge_curtain_small.png', size: 'small' },
  billboard_crossing: { art: '/assets/v2/ads/rouge_curtain_large.png', size: 'large' },
}

/** 景色の絵の大きさ（ドット）。 */
export const FIELD_ART = { width: 640, height: 360 } as const

/** 上の帯（54px）と、その縁の下の端。 */
const HEAD_FOOT = 58

type Shown = Pick<Place, 'focus' | 'zoom'>
type Box = NonNullable<Place['screen']>

/**
 * 画面の上の何ドットが、上の帯に隠れるか（全部見えるなら 0）。
 * 横に長い画面（スマホの横持ち）では、景色の上が切れて、画面の上の方が帯の下へ入る。広告は、見えている所の上の端から始める（顔が帯に隠れないように。下は切れる）。
 */
export function adTop(place: Shown, [, top]: Box, stage: Size): number {
  const { scale, y } = cropOf(place, FIELD_ART, stage)
  return Math.max(0, Math.ceil(HEAD_FOOT / scale - (top - y)))
}

/** 広告が映る所（舞台の px）。光を計算できない端末で、絵の上に重ねる時に使う。 */
export function adRect(place: Shown, box: Box, stage: Size) {
  const { scale, x, y } = cropOf(place, FIELD_ART, stage)
  const [left, top, width, height] = box
  const hidden = adTop(place, box, stage)
  return { left: (left - x) * scale, top: (top + hidden - y) * scale, width: width * scale, height: Math.max(0, height - hidden) * scale }
}

/** 景色の絵の全体が映る所（舞台の px。端は舞台の外へ出る）。光を計算できない端末で、絵と、上に重ねる画面（adRect）の切り取りをそろえる時に使う。 */
export function artRect(place: Shown, stage: Size) {
  const { scale, x, y } = cropOf(place, FIELD_ART, stage)
  return { left: -x * scale, top: -y * scale, width: FIELD_ART.width * scale, height: FIELD_ART.height * scale }
}

type Run = Parameters<typeof battleTier>[0] & Pick<RunStateDto, 'activeBattle'>

/** 今の場面に映す広告（無ければ null）。決める順は、サーバーの区分 → マスの種類 → 敵の ID → 背景の ID。地図の塔には、いつも映す。 */
export function rougeAdOf(place: PlaceId, run: Run, kind: TileKind): RougeAdSpot | null {
  if (place !== MAP && (battleTier(run, kind) === 'Boss' || rougeIsHere(run))) return null
  return ROUGE_SPOTS[place] ?? null
}
