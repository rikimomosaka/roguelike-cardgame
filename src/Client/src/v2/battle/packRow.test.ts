// 左下のバックパックの真上に縦に並ぶ品の位置と、つかんで離した先で起きる事。
import { describe, expect, it } from 'vitest'
import type { ActorSide, BackpackDto, PackItem } from '../../api/types'
import { fieldLayout, metricsOf, playLine, type Point, type Size } from './layout'
import { mixPartners, packDropAt, packItemOf, packPose, packRow, packRows, PACK_CELL, type PackDrop } from './packRow'
import { card } from './testBattle'

const stage = { width: 1280, height: 720 }

const item = (id: number, over: Partial<PackItem> = {}): PackItem => ({
  id, definitionId: `potion_${id}`, position: { x: id % 6, y: Math.floor(id / 6) }, shape: '#', origin: 'Stored', consumable: true, ...over,
})
const bagOf = (items: PackItem[], over: Partial<BackpackDto> = {}): BackpackDto => ({ width: 6, height: 6, items, ...over })
const ids = (bag: BackpackDto) => packRow(bag, stage).slots.map(slot => slot.item.id)

describe('並べる場所', () => {
  const phone = { width: 1558, height: 720, compact: true }
  const many = (count: number) => bagOf(Array.from({ length: count }, (_, i) => item(i + 1)))
  /** 品・バッグ・送りの印の、真ん中の位置。 */
  const spotsOf = ({ bag, slots, up, down }: ReturnType<typeof packRow>): Point[] => [bag, ...slots, ...(up ? [up] : []), ...(down ? [down] : [])]

  it('バックパックは左下、エナジーの窓の真上にある。品は、その真上に下から順に縦に並ぶ', () => {
    const { bag, slots, up, down } = packRow(bagOf([item(1), item(2)]), stage)
    expect(bag.x).toBeLessThan(60)
    expect(bag.y).toBeLessThan(fieldLayout(stage).left.y)
    expect(bag.y).toBeGreaterThan(stage.height / 2)
    expect(slots.map(slot => slot.x)).toEqual([bag.x, bag.x])
    expect(slots[0].y).toBeLessThan(bag.y - PACK_CELL)
    expect(slots[1].y).toBeLessThanOrEqual(slots[0].y - PACK_CELL)
    expect([up, down]).toEqual([null, null])
  })

  it.each([[stage, 9], [phone, 5]])('基準の高さでは、広い画面で 9 個、小さい画面で 5 個まで、送りの印なしで並ぶ（%#）', (size, rows) => {
    expect(packRows(size)).toBe(rows)
    const full = packRow(many(rows), size)
    expect(full.slots).toHaveLength(rows)
    expect([full.up, full.down]).toEqual([null, null])
    expect(packRow(many(rows + 1), size).up).not.toBeNull()
  })

  it.each<Size>([stage, phone, { width: 1280, height: 720, compact: true }, { width: 1280, height: 1024 }])('どの品も重ならず、上の札・味方の立つ所・エナジーの窓に掛からない（%#）', size => {
    const { ui, strip } = metricsOf(size)
    const half = PACK_CELL * ui / 2
    for (const first of [undefined, 4, 99]) {
      const row = packRow(many(15), size, first)
      const spots = spotsOf(row)
      for (const [i, a] of spots.entries()) {
        // 上は、何人もいる時に並ぶ札の下まで。右は、いちばん外の味方の枠（layout.ts の placeSide の outer）の手前まで。
        expect(a.y - half).toBeGreaterThanOrEqual(strip)
        expect(a.x + half).toBeLessThan(size.compact ? 100 : 60)
        expect(a.y).toBeLessThanOrEqual(row.bag.y)
        for (const b of spots.slice(i + 1)) expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(PACK_CELL * ui)
      }
    }
  })

  it('高い画面では、その分だけ多く並ぶ', () => {
    expect(packRows({ width: 1280, height: 1024 })).toBeGreaterThan(packRows(stage))
  })

  it('入りきらない時は、いちばん上の段が送りの印になる。押すと続きが出て、下の段に戻る印が付く', () => {
    const bag = many(15)
    const start = packRow(bag, stage)
    expect(start.slots.map(slot => slot.item.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(start.down).toBeNull()
    // 最後の画面は、列が埋まる所で止める（8 がもう一度見える）。
    expect(start.up).toMatchObject({ count: 7, to: 7 })
    expect(start.up!.y).toBeLessThan(start.slots.at(-1)!.y)

    const next = packRow(bag, stage, start.up!.to)
    expect(next.slots.map(slot => slot.item.id)).toEqual([8, 9, 10, 11, 12, 13, 14, 15])
    expect(next.up).toBeNull()
    expect(next.down).toMatchObject({ count: 7, to: 0, y: start.slots[0].y })
    expect(packRow(bag, stage, next.down!.to).slots).toEqual(start.slots)
  })

  it.each([[stage, 10], [stage, 15], [stage, 40], [phone, 6], [phone, 7], [phone, 15], [phone, 40]])('印で送っていくと、全部の品が見える。戻ると最初の並びに戻る（%# ）', (size, count) => {
    const bag = many(count)
    const seen = new Set<number>()
    let row = packRow(bag, size)
    const pages = [row]
    for (let guard = 0; guard < count && row.up; guard++) pages.push(row = packRow(bag, size, row.up.to))
    for (const page of pages) {
      for (const slot of page.slots) seen.add(slot.item.id)
      // 印の先に 1 つだけ隠す並びは作らない（その段に、その品を出せる）。
      for (const turn of [page.up, page.down]) if (turn) expect(turn.count).toBeGreaterThanOrEqual(2)
      expect(page.slots.length + (page.up ? 1 : 0) + (page.down ? 1 : 0)).toBeLessThanOrEqual(packRows(size))
      expect(page.slots.length).toBeGreaterThan(0)
    }
    expect(seen.size).toBe(count)
    expect(row.up).toBeNull()
    for (let guard = 0; guard < count && row.down; guard++) row = packRow(bag, size, row.down.to)
    expect(row.slots).toEqual(pages[0].slots)
  })

  it('並びきらない時も、作ったばかりの試薬が見える所から見せる（並ぶ順は変えない）', () => {
    const items = [...Array.from({ length: 12 }, (_, i) => item(i + 1)), item(13, { brewed: true }), item(14, { brewed: true })]
    const row = packRow(bagOf(items), stage)
    expect(row.slots.map(slot => slot.item.id)).toEqual([7, 8, 9, 10, 11, 12, 13, 14])
    expect(row.up).toBeNull()
    expect(row.down?.count).toBe(6)
    // 試薬が無ければ、最初から。
    expect(ids(many(14))).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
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

  it('絶縁テープは味方か敵のどちらか一人に使える', () => {
    const of: BackpackDto = { ...bag, targets: { 3: 'Either' } }
    for (const side of ['Ally', 'Enemy'] as const) {
      expect(drop(3, { x: 0, y: 0 }, { of, who: { [side]: 'one' } })).toEqual({ kind: 'actor', actorId: 'one' })
    }
  })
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

  it('送って見ている時は、見えている並びの上で離した品と調合する', () => {
    const recipe = { resultId: 'star', copy: false, draw: false }
    const long = bagOf([...Array.from({ length: 12 }, (_, i) => item(i + 20)), item(1, { brewed: true }), item(2)], { recipes: { 1: { 2: recipe } } })
    const turned = packRow(long, stage, 0)
    expect(turned.slots.some(slot => slot.item.id === 1)).toBe(false)
    const shown = packRow(long, stage)
    const at = shown.slots.find(slot => slot.item.id === 1)!
    const aim = { item: long.items.find(entry => entry.id === 2)!, bag: long, at, stage, actorAt: () => null }
    expect(packDropAt(aim)).toEqual({ kind: 'mix', overId: 1, baseId: 1, secondId: 2, recipe })
    // 同じ所でも、送って別の品が見えている時は、その品が相手。
    expect(packDropAt({ ...aim, first: 0 })).toMatchObject({ kind: 'refused', overId: turned.slots.find(slot => slot.y === at.y)!.item.id })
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
