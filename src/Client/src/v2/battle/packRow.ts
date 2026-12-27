// src/Client/src/v2/battle/packRow.ts
// 左下のバックパックと、その隣に並ぶ収納済みの品の位置。品をつかんで動かした先で何が起きるかも、ここで決める。純粋関数だけ。
import type { ActorSide, BackpackDto, BattleCardInstanceDto, PackItem } from '../../api/types'
import { needsSorting } from '../../components/packLayout'
import { fieldLayout, metricsOf, playLine, type Point, type Pose, type Size } from './layout'

/** 1 マスの大きさ（小さい画面では、layout.ts の ui 倍で出す）。 */
export const PACK_CELL = 40
/** バッグの列は空けて、5個ずつ2段。 */
const PER_ROW = 5

export type PackSlot = { item: PackItem; x: number; y: number }
export type PackRow = { bag: Point; slots: PackSlot[]; /** 入りきらない品（あれば、最後の場所に「+N」を出す）。 */ more: (Point & { count: number }) | null }

/** 並びきらない時に見せる品。作ったばかりの試薬は、必ず見せる（すぐ使う・重ねる物なので）。並ぶ順は変えない。 */
function choose(items: readonly PackItem[], count: number): PackItem[] {
  const made = items.filter(item => item.brewed).slice(-count)
  const keep = new Set([...made, ...items.filter(item => !item.brewed).slice(0, count - made.length)])
  return items.filter(item => keep.has(item))
}

/** バックパックと品の、真ん中の位置。整理が済んでいない品（盤の外の品）は、整理の窓に任せる。 */
export function packRow(bag: BackpackDto, stage: Size): PackRow {
  const origin = fieldLayout(stage).pack
  const { step } = metricsOf(stage).pack
  const at = (index: number): Point => ({
    x: origin.x + step * (index % PER_ROW + 1) + 2,
    y: origin.y - Math.floor(index / PER_ROW) * (step + 2),
  })
  const items = bag.items.filter(item => item.position)
  const room = PER_ROW * 2
  const shown = items.length > room ? choose(items, room - 1) : items
  return {
    bag: origin,
    slots: shown.map((item, index) => ({ item, ...at(index) })),
    more: items.length > room ? { ...at(room - 1), count: items.length - shown.length } : null,
  }
}

/** 品が足元の表示を覆う場合だけ、その下端を品の上にそろえる。キャラの立ち位置と当たり判定は動かさない。 */
export function abovePack(row: PackRow, stage: Size, x: number, feet: number, width: number, height: number): number | undefined {
  const radius = PACK_CELL * metricsOf(stage).ui / 2
  let top = Infinity
  for (const slot of row.more ? [...row.slots, row.more] : row.slots) {
    if (Math.abs(slot.x - x) < width / 2 + radius + 4) top = Math.min(top, slot.y - radius - 6)
  }
  return feet + 10 + height > top ? Math.ceil(feet - top) : undefined
}

/** しまってある品の、小さく見えている姿勢（品が飛び出す所）。 */
export function packPose(bag: BackpackDto, itemId: number | undefined, stage: Size): Pose {
  const row = packRow(bag, stage)
  const slot = row.slots.find(entry => entry.item.id === itemId) ?? row.bag
  return { x: slot.x, y: slot.y, r: 0, s: 0.3 }
}

/** 手札に加わったカードが、バックパックのどの品だったか。 */
export const packItemOf = (bag: BackpackDto, card: BattleCardInstanceDto): number | undefined =>
  bag.items.find(item => item.card && bag.cards?.[item.id]?.instanceId === card.instanceId)?.id
    ?? bag.items.find(item => item.card && item.definitionId === card.cardDefinitionId)?.id

// ---------------------------------------------------------------- つかんで動かした先

export type Recipe = { resultId: string | null; copy: boolean; draw: boolean }
export type PackDrop =
  /** その人に使う。 */
  | { kind: 'actor'; actorId: string }
  /** 対象の要らない品を、使う線より上で離す。 */
  | { kind: 'use' }
  /** 別の品（overId）に重ねて調合する。baseId = 1 本目、secondId = 2 本目（どちらをつかんでもよい）。 */
  | { kind: 'mix'; overId: number; baseId: number; secondId: number; recipe: Recipe }
  | { kind: 'hand' }
  /** 重ねたが、できない。 */
  | { kind: 'refused'; overId: number; reason: string }

export type PackAim = {
  item: PackItem
  bag: BackpackDto
  at: Point
  stage: Size
  /** そこにいる、選べるキャラ。 */
  actorAt: (side: ActorSide | null) => string | null
}

/** 手札より、これだけ上で離しても受け取る（キャラの足元まで）。 */
const HAND_REACH = 140
/** カードを離すと手札に加わる所（左右の操作の窓の間）。 */
const overHand = (at: Point, stage: Size) => {
  const { zone, table } = metricsOf(stage)
  return at.x > zone.left && at.x < stage.width - zone.right && at.y > stage.height - table - HAND_REACH
}

/** 2 つの品の調合。1 本目（専用の試薬）と 2 本目（素材）は決まっているが、どちらをつかんで重ねても同じ物ができる。 */
function mixOf(bag: BackpackDto, heldId: number, overId: number): { baseId: number; secondId: number; recipe: Recipe } | null {
  for (const [baseId, secondId] of [[overId, heldId], [heldId, overId]]) {
    const recipe = baseId === secondId ? undefined : bag.recipes?.[baseId]?.[secondId]
    if (recipe) return { baseId, secondId, recipe }
  }
  return null
}

/** 今の場所で離すと、何が起きるか。何も起きない所では null（元の場所へ戻る）。 */
export function packDropAt({ item, bag, at, stage, actorAt }: PackAim): PackDrop | null {
  const reach = metricsOf(stage).pack.step / 2
  const over = packRow(bag, stage).slots.find(slot => slot.item.id !== item.id && Math.abs(at.x - slot.x) <= reach && Math.abs(at.y - slot.y) <= reach + 1)
  if (over) {
    const overId = over.item.id
    const mix = needsSorting(bag) ? null : mixOf(bag, item.id, overId)
    if (mix) return mix.recipe.draw && !bag.canDrawPotions ? { kind: 'refused', overId, reason: '図鑑でポーションを解放してください' } : { kind: 'mix', overId, ...mix }
    return bag.recipes ? { kind: 'refused', overId, reason: 'この組み合わせは調合できません' } : null
  }
  if (item.card) return overHand(at, stage) ? { kind: 'hand' } : null
  const side = bag.targets?.[item.id] ?? null
  if (side) {
    const actorId = actorAt(side)
    return actorId ? { kind: 'actor', actorId } : null
  }
  return at.y < playLine(stage) ? { kind: 'use' } : null
}

/** つかんでいる品と調合できる品（光らせる）。 */
export const mixPartners = (bag: BackpackDto, itemId: number): Set<number> => new Set(needsSorting(bag) ? [] : bag.items.flatMap(({ id }) => {
  const mix = mixOf(bag, itemId, id)
  return mix && (!mix.recipe.draw || bag.canDrawPotions) ? [id] : []
}))
