// src/Client/src/v2/battle/packRow.ts
// 左下のバックパックと、その真上に縦に並ぶ収納済みの品の位置。品をつかんで動かした先で何が起きるかも、ここで決める。純粋関数だけ。
import type { ActorSide, BackpackDto, BattleCardInstanceDto, PackItem } from '../../api/types'
import { needsSorting } from '../../components/packLayout'
import { fieldLayout, metricsOf, playLine, type Point, type Pose, type Size } from './layout'

/** 1 マスの大きさ（小さい画面では、layout.ts の ui 倍で出す）。 */
export const PACK_CELL = 40
/** バッグと、その真上の 1 つ目の品の間に足す分（バッグはマスより少し大きい）。 */
const BAG_GAP = 1
/** いちばん上の品と、上に並ぶ物（上の帯・何人もいる時の札）の間。 */
const ROOF_GAP = 8
/** 段は、どんなに低い画面でも、これだけは取る（送りの印が上下に付いても、品が 1 つは見える）。 */
const ROWS_MIN = 3

export type PackSlot = { item: PackItem; x: number; y: number }
/** 送りの印。count = その先に隠れている品の数、to = 押した後に、いちばん下に見せる品の番号。 */
export type PackTurn = Point & { count: number; to: number }
export type PackRow = {
  bag: Point
  /** 見えている品。下（バッグのすぐ上）から順。 */
  slots: PackSlot[]
  /** いちばん下に見えている品の番号（0 = 最初の品）。 */
  first: number
  /** 入りきらない時の送りの印: up = いちばん上の段（上にまだある）、down = いちばん下の段（下にまだある）。 */
  up: PackTurn | null
  down: PackTurn | null
}

/**
 * バッグの真上に、縦に並べられる段の数（2026-12-29〜。前は、バッグの右へ 5 個ずつ 2 段）。
 * 上は、何人もいる時に並ぶ札の下（1 人の時も同じ高さまで。人数で品の場所が変わらないように）まで。
 * 基準の高さ（720）では、広い画面で 9 段、小さい画面で 5 段。
 */
export function packRows(stage: Size): number {
  const { pack, strip, ui } = metricsOf(stage)
  const lowest = stage.height - pack.y - pack.step - BAG_GAP
  return Math.max(ROWS_MIN, Math.floor((lowest - PACK_CELL * ui / 2 - strip - ROOF_GAP) / pack.step) + 1)
}

/** 送った先が半端にならないようにそろえる。下に 1 つだけ隠す並びは作らない（印の段に、その品が入る）。 */
function settle(first: number, count: number, rows: number): number {
  if (count <= rows) return 0
  const clamped = Math.min(Math.max(0, Math.round(first)), count - (rows - 1))
  return clamped <= 1 ? 0 : clamped
}

/** first から見せる時の、見える品の数と、上に残る数。 */
function span(first: number, count: number, rows: number): { shown: number; above: number } {
  const room = rows - (first > 0 ? 1 : 0)
  if (first + room >= count) return { shown: count - first, above: 0 }
  return { shown: room - 1, above: count - first - (room - 1) }
}

/** 何もしていない時に見せる所。作ったばかりの試薬は、必ず見せる（すぐ使う・重ねる物なので）。並ぶ順は変えない。 */
function homeOf(items: readonly PackItem[], rows: number): number {
  const made = items.findLastIndex(item => item.brewed)
  let first = 0
  for (let step = 0; step < items.length; step++) {
    const { shown, above } = span(first, items.length, rows)
    if (made < first + shown || above === 0) break
    first = settle(first + shown, items.length, rows)
  }
  return first
}

/**
 * バックパックと品の、真ん中の位置。品は、バッグの真上に下から順に積む。整理が済んでいない品（盤の外の品）は、整理の窓に任せる。
 * 入りきらない時は、端の段を送りの印にして、押すと 1 画面ぶん送る（first = 今いちばん下に見せている品の番号。書かなければ、いつもの所）。
 * つかんで縦に動かすのは「別の品に重ねて調合」なので、指でなぞって送る形にはしない。
 */
export function packRow(bag: BackpackDto, stage: Size, first?: number): PackRow {
  const origin = fieldLayout(stage).pack
  const { step } = metricsOf(stage).pack
  const at = (row: number): Point => ({ x: origin.x, y: origin.y - step - BAG_GAP - row * step })
  const items = bag.items.filter(item => item.position)
  const rows = packRows(stage)
  const from = first === undefined ? homeOf(items, rows) : settle(first, items.length, rows)
  const { shown, above } = span(from, items.length, rows)
  const lead = from > 0 ? 1 : 0
  return {
    bag: origin,
    slots: items.slice(from, from + shown).map((item, index) => ({ item, ...at(index + lead) })),
    first: from,
    up: above > 0 ? { ...at(lead + shown), count: above, to: settle(from + shown, items.length, rows) } : null,
    down: from > 0 ? { ...at(0), count: from, to: settle(from - (rows - 2), items.length, rows) } : null,
  }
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
  /** 送って見ている時の、いちばん下の品の番号（packRow の first）。 */
  first?: number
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
export function packDropAt({ item, bag, at, stage, actorAt, first }: PackAim): PackDrop | null {
  const reach = metricsOf(stage).pack.step / 2
  const over = packRow(bag, stage, first).slots.find(slot => slot.item.id !== item.id && Math.abs(at.x - slot.x) <= reach && Math.abs(at.y - slot.y) <= reach + 1)
  if (over) {
    const overId = over.item.id
    const mix = needsSorting(bag) ? null : mixOf(bag, item.id, overId)
    if (mix) return mix.recipe.draw && !bag.canDrawPotions ? { kind: 'refused', overId, reason: '図鑑でポーションを解放してください' } : { kind: 'mix', overId, ...mix }
    return bag.recipes ? { kind: 'refused', overId, reason: 'この組み合わせは調合できません' } : null
  }
  if (item.card) return overHand(at, stage) ? { kind: 'hand' } : null
  const side = bag.targets?.[item.id] ?? null
  if (side) {
    const actorId = side === 'Either' ? actorAt('Ally') ?? actorAt('Enemy') : actorAt(side)
    return actorId ? { kind: 'actor', actorId } : null
  }
  return at.y < playLine(stage) ? { kind: 'use' } : null
}

/** つかんでいる品と調合できる品（光らせる）。 */
export const mixPartners = (bag: BackpackDto, itemId: number): Set<number> => new Set(needsSorting(bag) ? [] : bag.items.flatMap(({ id }) => {
  const mix = mixOf(bag, itemId, id)
  return mix && (!mix.recipe.draw || bag.canDrawPotions) ? [id] : []
}))
