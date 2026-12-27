// 左下のバックパックの隣に並ぶ品の位置と、つかんで離した先で起きる事。
import { describe, expect, it } from 'vitest'
import type { ActorSide, BackpackDto, PackItem } from '../../api/types'
import { fieldLayout, metricsOf, playLine, type Point } from './layout'
import { abovePack, mixPartners, packDropAt, packItemOf, packPose, packRow, PACK_CELL, type PackDrop } from './packRow'
import { card } from './testBattle'

const stage = { width: 1280, height: 720 }

const item = (id: number, over: Partial<PackItem> = {}): PackItem => ({
  id, definitionId: `potion_${id}`, position: { x: id % 6, y: Math.floor(id / 6) }, shape: '#', origin: 'Stored', consumable: true, ...over,
})
const bagOf = (items: PackItem[], over: Partial<BackpackDto> = {}): BackpackDto => ({ width: 6, height: 6, items, ...over })
const ids = (bag: BackpackDto) => packRow(bag, stage).slots.map(slot => slot.item.id)

describe('並べる場所', () => {
  it('バックパックは左下、エナジーの窓の真上にある', () => {
    const { bag, slots, more } = packRow(bagOf([item(1), item(2)]), stage)
    expect(bag.x).toBeLessThan(60)
    expect(bag.y).toBeLessThan(fieldLayout(stage).left.y)
    expect(bag.y).toBeGreaterThan(stage.height / 2)
    // 品は、右へ順に並ぶ。
    expect(slots.map(slot => slot.y)).toEqual([bag.y, bag.y])
    expect(slots[0].x).toBeGreaterThan(bag.x + PACK_CELL / 2)
    expect(slots[1].x).toBeGreaterThan(slots[0].x)
    expect(more).toBeNull()
  })

  it('6 つ目からは上の段へ回る。どの品も重ならず、入りきらない分は「+N」にまとめる', () => {
    const many = packRow(bagOf(Array.from({ length: 15 }, (_, i) => item(i + 1))), stage)
    expect(many.slots).toHaveLength(9)
    expect(many.more?.count).toBe(6)
    expect(many.more?.x).toBe(many.slots[4].x)
    expect(new Set(many.slots.map(slot => slot.y)).size).toBe(2)
    const spots: Point[] = [many.bag, ...many.slots, ...(many.more ? [many.more] : [])]
    for (const [i, a] of spots.entries()) {
      for (const b of spots.slice(i + 1)) expect(Math.abs(a.x - b.x) >= PACK_CELL || Math.abs(a.y - b.y) >= PACK_CELL).toBe(true)
    }
  })

  it('小さい画面でも、バッグの右に5個ずつそろえて手札の左に収める', () => {
    const phone = { width: 1558, height: 720, compact: true }
    const { ui, power } = metricsOf(phone)
    const { bag, slots, more } = packRow(bagOf(Array.from({ length: 15 }, (_, i) => item(i + 1))), phone)
    expect(bag.y).toBeLessThan(phone.height - power.y)
    expect(slots[0].x).toBeGreaterThan(bag.x)
    expect(slots[0].y).toBe(bag.y)
    const spots: Point[] = [bag, ...slots, ...(more ? [more] : [])]
    expect(more?.count).toBe(6)
    for (const [i, a] of spots.entries()) {
      expect(a.y - PACK_CELL * ui / 2).toBeGreaterThan(126)
      expect(a.x + PACK_CELL * ui / 2).toBeLessThan(metricsOf(phone).zone.left)
      for (const b of spots.slice(i + 1)) expect(Math.abs(a.x - b.x) >= PACK_CELL * ui || Math.abs(a.y - b.y) >= PACK_CELL * ui).toBe(true)
    }
  })

  it.each([false, true])('品を2段置いても味方の体力・状態の下端は品より上に残す（小さい画面 %s）', compact => {
    const size = { ...stage, compact }
    const { ground } = fieldLayout(size)
    const row = packRow(bagOf(Array.from({ length: 11 }, (_, i) => item(i + 1))), size)
    const last = row.more!
    const offset = abovePack(row, size, last.x, ground, 120, 76)!
    expect(ground - offset).toBeLessThan(last.y - PACK_CELL * metricsOf(size).ui / 2)
    expect(abovePack(row, size, last.x + 180, ground, 120, 76)).toBeUndefined()
    expect(abovePack(packRow(bagOf([]), size), size, last.x, ground, 120, 76)).toBeUndefined()
  })

  it('ちょうど入る数なら「+N」は出ない', () => {
    const full = packRow(bagOf(Array.from({ length: 10 }, (_, i) => item(i + 1))), stage)
    expect(full.slots).toHaveLength(10)
    expect(full.slots.slice(5).map(s => s.x)).toEqual(full.slots.slice(0, 5).map(s => s.x))
    expect(full.slots.every(s => s.x > full.bag.x)).toBe(true)
    expect(full.more).toBeNull()
  })

  it('並びきらない時も、作ったばかりの試薬は見せる（並ぶ順は変えない）', () => {
    const items = [...Array.from({ length: 12 }, (_, i) => item(i + 1)), item(13, { brewed: true }), item(14, { brewed: true })]
    expect(ids(bagOf(items))).toEqual([1, 2, 3, 4, 5, 6, 7, 13, 14])
  })

  it('整理が済んでいない品（盤の外の品）は、列に出さない', () => {
    expect(ids(bagOf([item(1), item(2, { position: null })]))).toEqual([1])
  })
})

describe('品が飛び出す所', () => {
  it('列の中の場所から。列に無ければ、バックパックから', () => {
    const bag = bagOf([item(1), item(2)])
    const row = packRow(bag, stage)
    expect(packPose(bag, 2, stage)).toMatchObject({ x: row.slots[1].x, y: row.slots[1].y })
    expect(packPose(bag, 99, stage)).toMatchObject(row.bag)
    expect(packPose(bag, undefined, stage)).toMatchObject(row.bag)
  })

  it('手札に加わったカードが、どの品だったかを見つける', () => {
    const stored = { id: 'slash', upgraded: false }
    const bag = bagOf([item(1), item(2, { definitionId: 'slash', card: stored }), item(3, { definitionId: 'slash', card: stored })], { cards: { 3: card('c3') } })
    expect(packItemOf(bag, card('c3', { cardDefinitionId: 'slash' }))).toBe(3)
    expect(packItemOf(bag, card('new', { cardDefinitionId: 'slash' }))).toBe(2)
    expect(packItemOf(bag, card('new', { cardDefinitionId: 'other' }))).toBeUndefined()
  })
})

describe('離した先で起きる事', () => {
  /** 1 = 試薬、2 = 素材、3 = 敵へ投げる品、4 = 対象の要らない品、5 = カード、6 = 自分に使う品。 */
  const bag = bagOf([item(1, { brewed: true }), item(2), item(3), item(4), item(5, { card: { id: 'slash', upgraded: false } }), item(6)], {
    targets: { 1: 'Enemy', 2: 'Ally', 3: 'Enemy', 6: 'Ally' },
    recipes: { 1: { 2: { resultId: 'star', copy: false, draw: false }, 3: { resultId: null, copy: false, draw: true } } },
  })
  const slotOf = (id: number, of: BackpackDto = bag): Point => packRow(of, stage).slots.find(slot => slot.item.id === id)!
  const drop = (id: number, at: Point, { of = bag, who = null }: { of?: BackpackDto; who?: Partial<Record<ActorSide, string>> | null } = {}): PackDrop | null =>
    packDropAt({ item: of.items.find(entry => entry.id === id)!, bag: of, at, stage, actorAt: side => side ? who?.[side] ?? null : null })
  const field = { x: 640, y: 300 }

  it('狙える相手の上で離すと使う。相手がいない所では、何も起きない', () => {
    expect(drop(3, field, { who: { Enemy: 'e1' } })).toEqual({ kind: 'actor', actorId: 'e1' })
    expect(drop(3, field, { who: { Ally: 'hero' } })).toBeNull()
    expect(drop(6, field, { who: { Ally: 'hero' } })).toEqual({ kind: 'actor', actorId: 'hero' })
    expect(drop(3, field)).toBeNull()
  })

  it('対象の要らない品は、使う線より上で離すと使う', () => {
    expect(drop(4, { x: 640, y: playLine(stage) - 10 })).toEqual({ kind: 'use' })
    expect(drop(4, { x: 640, y: playLine(stage) + 10 })).toBeNull()
  })

  it('カードは、手札の上で離すと加わる。相手の上では使えない', () => {
    expect(drop(5, { x: 640, y: 620 })).toEqual({ kind: 'hand' })
    expect(drop(5, { x: 640, y: 200 }, { who: { Enemy: 'e1' } })).toBeNull()
    // 左右の操作の窓の上は、手札ではない。
    expect(drop(5, { x: 60, y: 640 })).toBeNull()
    expect(drop(5, { x: 1250, y: 640 })).toBeNull()
  })

  it('重ねると調合する。どちらをつかんで重ねても、同じ物ができる', () => {
    const recipe = { resultId: 'star', copy: false, draw: false }
    expect(drop(2, slotOf(1))).toEqual({ kind: 'mix', overId: 1, baseId: 1, secondId: 2, recipe })
    expect(drop(1, slotOf(2))).toEqual({ kind: 'mix', overId: 2, baseId: 1, secondId: 2, recipe })
  })

  it('調合できない組み合わせは、理由を出す。調合の無い主人公なら、何も起きない', () => {
    expect(drop(2, slotOf(4))).toEqual({ kind: 'refused', overId: 4, reason: 'この組み合わせは調合できません' })
    const plain = bagOf([item(1), item(2)])
    expect(drop(1, slotOf(2, plain), { of: plain })).toBeNull()
  })

  it('抽選の調合は、図鑑でポーションを解放するまでできない', () => {
    expect(drop(3, slotOf(1))).toMatchObject({ kind: 'refused', overId: 1 })
    const open = { ...bag, canDrawPotions: true }
    expect(drop(3, slotOf(1), { of: open })).toMatchObject({ kind: 'mix', baseId: 1, secondId: 3 })
  })

  it('調合できる相手だけを光らせる', () => {
    expect([...mixPartners(bag, 1)]).toEqual([2])
    expect([...mixPartners(bag, 2)]).toEqual([1])
    expect([...mixPartners({ ...bag, canDrawPotions: true }, 1)]).toEqual([2, 3])
    expect([...mixPartners(bag, 4)]).toEqual([])
    // 盤の外に品がある間は、先に片付ける。
    expect([...mixPartners({ ...bag, items: [...bag.items, item(9, { position: null })] }, 1)]).toEqual([])
  })
})
