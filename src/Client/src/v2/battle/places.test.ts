import { describe, expect, it } from 'vitest'
import { actorAt, comboRoom, domainOf, FACE, INTENT_LINE, landingOf, lifeFits, LIFE_LINE, numberY, oddLineup, placeActors, type ActorView, type Place } from './places'

const stage = { width: 1280, height: 720 }
const view = (id: string, slot: number, bodyWidth = 90, over: Partial<ActorView> = {}): ActorView => ({
  id, slot, side: id.startsWith('e') ? 'Enemy' : 'Ally', dead: false, hero: id.startsWith('hero'),
  demo: { stage: { bodyLeft: (256 - bodyWidth) / 2, bodyWidth, headTop: 70, centerY: 0.6 } } as ActorView['demo'], ...over,
})
/** 頭の位置が表にある絵（頭が、体の真ん中から左へ寄っている）。 */
const boss = (id: string, slot: number) => view(id, slot, 200, {
  demo: { image: '/assets/actors/enemies/act2_boss/idle.png', stage: { bodyLeft: 28, bodyWidth: 200, headTop: 20, centerY: 0.6 } } as ActorView['demo'],
})

describe('味方の並び', () => {
  const PHONES = [{ width: 1281, height: 720, compact: true }, { width: 1558, height: 720, compact: true }]
  const party = (heroes: number, owners: readonly number[] = []) => [
    ...Array.from({ length: heroes }, (_, slot) => view(`hero${slot}`, slot, slot === 1 ? 190 : 90)), ...owners.map(slot => view(`wisp${slot}`, 4 + slot, 110)),
  ]

  it('主人公の立つ所は人数だけで決まる。仲間を呼んでも、いなくなっても動かない', () => {
    for (const size of [stage, ...PHONES]) {
      for (const count of [1, 2, 3, 4]) {
        const alone = placeActors(party(count), size)
        const spots = Array.from({ length: count }, (_, slot) => alone.get(`hero${slot}`)!)
        // 枠の番号が小さい人ほど、敵に近い。
        expect(spots.map(({ x }) => x)).toEqual(spots.map(({ x }) => x).sort((a, b) => b - a))
        for (const owners of [[0], [count - 1], Array.from({ length: count }, (_, slot) => slot)]) {
          const together = placeActors(party(count, owners), size)
          spots.forEach(({ x, ground, headX }, slot) => expect(together.get(`hero${slot}`)).toMatchObject({ x, ground, headX }))
        }
      }
    }
  })

  it('呼んだ仲間は、持ち主の斜め後ろの奥の列。4 人と 4 体でも、舞台からはみ出さず、同じ所に 2 体は立たない', () => {
    for (const size of [stage, ...PHONES]) {
      for (const count of [1, 2, 3, 4]) {
        const owners = Array.from({ length: count }, (_, slot) => slot)
        const places = placeActors(party(count, owners), size)
        const xs = owners.map(slot => {
          const [hero, unit] = [places.get(`hero${slot}`)!, places.get(`wisp${slot}`)!]
          expect(unit.x).toBeLessThan(hero.x)
          expect(unit.ground).toBeLessThan(hero.ground - 30)
          expect(unit.x - unit.bodyWidth / 2).toBeGreaterThanOrEqual(0)
          // 主人公が何人も並ぶ時は、体力を頭の上に出す（足元は、前の人に隠れる）。
          expect(unit.above !== undefined).toBe(count > 1)
          return unit.x
        })
        expect(new Set(xs).size).toBe(count)
      }
    }
  })

  it('並ぶほど、名前に使える幅は狭くなる。いちばん狭い画面で 4 人が並ぶ時だけ、3 桁の体力は「/最大値」を省く', () => {
    const front = (count: number, size: typeof stage) => placeActors(party(count), size).get(`hero${count - 1}`)!
    for (const size of [stage, ...PHONES]) {
      const [alone, four] = [front(1, size), front(4, size)]
      expect(four.plate!).toBeLessThanOrEqual(four.room)
      expect(four.plate!).toBeLessThan(alone.plate!)
      expect([lifeFits(alone, 300, true), lifeFits(four, 90, false)]).toEqual([true, true])
    }
    expect([stage, ...PHONES].map(size => lifeFits(front(4, size), 300, false))).toEqual([true, false, true])
    // 盾があると、数は右へ寄る。
    expect(lifeFits(front(4, PHONES[0]), 90, true)).toBe(false)
  })

  it('奥の列の体力と予告は、隣の主人公の予告にも、上に並ぶ札にもぶつからない（背の低い仲間でも、高い仲間でも）', () => {
    const sized = (id: string, slot: number, headTop: number) => view(id, slot, 100, { demo: { stage: { bodyLeft: 78, bodyWidth: 100, headTop, centerY: 0.7 } } as ActorView['demo'] })
    for (const [size, strip] of [[stage, 116], [PHONES[0], 122], [PHONES[1], 122]] as const) {
      // 主人公の頭の高さは、本物の絵と同じ。
      const heroes = [0, 1, 2, 3].map(slot => sized(`hero${slot}`, slot, 96))
      const places = placeActors([...heroes, ...[12, 190, 12, 190].map((top, slot) => sized(`wisp${slot}`, 4 + slot, top))], size)
      const heads = Array.from({ length: 4 }, (_, slot) => places.get(`hero${slot}`)!)
      for (const slot of [0, 1, 2, 3]) {
        const { above, ground, tag } = places.get(`wisp${slot}`)!
        const bottom = ground - above!
        // 棒と、その上の 1 段が、札の下に収まる。
        expect(bottom - (LIFE_LINE + INTENT_LINE) * tag).toBeGreaterThanOrEqual(strip)
        // 隣の主人公の頭上に、予告の 1 行が入る（小さい画面では、頭との間の分まで詰めてよい）。
        for (const { headY } of heads) expect(bottom).toBeLessThanOrEqual(headY - INTENT_LINE * tag + 6)
      }
    }
  })

  it('決まりと違う並びが届いても、全員が舞台の中にいて、1 体ずつ指せる。何が違うかも言える', () => {
    const odd: readonly (readonly [string, ActorView[], RegExp])[] = [
      ['主人公が 5 人', party(5, [0, 1, 2, 3]), /主人公 5 人/],
      ['1 人に 2 体', [...party(1), view('wisp1', 1), view('wisp2', 2)], /呼んだ仲間 2 体/],
      ['1 人に 5 体', [...party(1), ...[1, 2, 3, 4, 5].map(slot => view(`wisp${slot}`, slot))], /呼んだ仲間 5 体/],
      ['4 人に 5 体', [...party(4, [0, 1, 2, 3]), view('wisp9', 8)], /呼んだ仲間 5 体・持ち主のいない仲間（wisp9）/],
      ['持ち主がいない', [...party(2), view('wisp3', 7)], /持ち主のいない仲間（wisp3）/],
      ['枠が重なる', [...party(2), view('wispA', 4), view('wispB', 4)], /枠の重なり（0 1 4 4）/],
    ]
    for (const size of [stage, ...PHONES]) {
      for (const [name, views, trouble] of odd) {
        const places = placeActors(views, size)
        expect(places.size, name).toBe(views.length)
        for (const { x } of places.values()) {
          expect(x, name).toBeGreaterThanOrEqual(56)
          expect(x, name).toBeLessThan(size.width / 2)
        }
        const units = views.filter(({ hero }) => !hero)
        for (const { id } of units) {
          const { x, headY } = places.get(id)!
          expect(actorAt({ x, y: headY + 4 }, places, units.map(unit => unit.id)), `${name} ${id}`).toBe(id)
        }
        expect(oddLineup(views), name).toMatch(trouble)
      }
    }
    // 正しい並び（倒れた仲間が残っていて、同じ枠に呼び直した時も）には、何も言わない。
    for (const count of [1, 2, 3, 4]) expect(oddLineup(party(count, Array.from({ length: count }, (_, slot) => slot)))).toBeNull()
    expect(oddLineup([...party(1), view('wisp0', 1, 90, { dead: true }), view('wisp1', 1)])).toBeNull()
  })

  it('何人も並ぶ時は、間から見えている奥の人も指せる', () => {
    const places = placeActors(party(4, [0, 1, 2, 3]), stage)
    const ids = [...places.keys()]
    const [front, unit] = [places.get('hero1')!, places.get('wisp1')!]
    expect(actorAt({ x: front.x, y: front.centerY }, places, ids)).toBe('hero1')
    expect(actorAt({ x: unit.x, y: unit.headY + 10 }, places, ids)).toBe('wisp1')
    // 足元は、前の人の物。
    expect(actorAt({ x: unit.x + 8, y: front.ground + 20 }, places, ids)).toMatch(/^hero/)
    expect(front.reach).toBeLessThan(front.x - places.get('hero2')!.x)
  })
})

describe('placeActors', () => {
  const views = [view('hero', 0), view('wisp', 1), view('e2', 1), view('e1', 0), view('e3', 2)]
  const places = placeActors(views, stage)

  it('味方は左、敵は右。枠の番号順に、中央から外へ並ぶ', () => {
    const x = (id: string) => places.get(id)!.x
    expect(x('hero')).toBeLessThan(stage.width / 2)
    expect(x('wisp')).toBeLessThan(x('hero'))
    expect(x('e1')).toBeGreaterThan(stage.width / 2)
    expect([x('e1'), x('e2'), x('e3')]).toEqual([x('e1'), x('e2'), x('e3')].sort((a, b) => a - b))
  })

  it('体は舞台からはみ出さず、主人公と敵の足元は同じ高さにそろう', () => {
    for (const place of places.values()) {
      expect(place.x - place.bodyWidth / 2).toBeGreaterThanOrEqual(0)
      expect(place.x + place.bodyWidth / 2).toBeLessThanOrEqual(stage.width)
      expect(place.headY).toBeLessThan(place.centerY)
      expect(place.centerY).toBeLessThan(place.ground)
    }
    expect(new Set(['hero', 'e1', 'e2', 'e3'].map(id => places.get(id)?.ground)).size).toBe(1)
  })

  it('隣までの幅を持つ（1 人の時は、絵の幅）', () => {
    const x = (id: string) => places.get(id)!.x
    expect(places.get('e2')?.room).toBe(Math.min(x('e2') - x('e1'), x('e3') - x('e2')))
    expect(placeActors([view('e1', 0)], stage).get('e1')?.room).toBe(256)
  })

  it('頭上の予告は、足元の真上ではなく、頭の真上へ出す', () => {
    const place = placeActors([boss('e1', 0)], stage).get('e1')!
    expect(place.headX).toBe(place.x - 14)
    // 杖や翼の先（見えている上端）より下でも、押せる所は上端まで。
    expect(place.topY).toBeLessThanOrEqual(place.headY)
    // 表に無い絵は、体の真ん中。
    expect(places.get('e1')?.headX).toBe(places.get('e1')?.x)
  })

  it('予告の幅は、隣の人の頭との間に合わせる（隣の予告と重ならない）', () => {
    const near = placeActors([view('e1', 0), boss('e2', 1), view('e3', 2)], stage)
    const head = (id: string) => near.get(id)!.headX
    expect(near.get('e2')?.overRoom).toBe(Math.min(head('e2') - head('e1'), head('e3') - head('e2')))
    expect(near.get('e2')?.overRoom).toBeLessThan(near.get('e2')!.room)
  })

  it('小さい画面では、頭上と足元の窓を大きくする。大きくしても、隣とぶつからない', () => {
    const phone = placeActors([view('e1', 0), view('e2', 1), view('e3', 2), view('hero', 0), view('wisp', 1)], { width: 1281, height: 720, compact: true })
    const { tag, room, overRoom, x, bodyWidth } = phone.get('e2')!
    expect(tag).toBeGreaterThan(1.2)
    expect(room * tag).toBeLessThanOrEqual(x - phone.get('e1')!.x)
    expect(overRoom * tag).toBeLessThanOrEqual(x - phone.get('e1')!.x)
    expect(phone.get('e3')!.x + bodyWidth / 2).toBeLessThanOrEqual(1281)
    // 大きくなった足元の窓も、その人を指したことになる。
    const foot = (of: typeof phone) => ({ x: of.get('e2')!.x, y: of.get('e2')!.ground + 90 })
    expect(actorAt(foot(phone), phone, ['e2'])).toBe('e2')
    expect(actorAt(foot(places), places, ['e2'])).toBeNull()
  })

  it('体の上の数は、主人公の顔にも足元の体力にも重ならない（小さい画面でも）', () => {
    const hero = view('hero', 0, 110, { demo: { image: '/assets/actors/heroes/default/idle.png', stage: { bodyLeft: 70, bodyWidth: 110, headTop: 40, centerY: 0.6 } } as ActorView['demo'] })
    for (const size of [stage, { width: 1558, height: 720, compact: true }]) {
      const place = placeActors([hero], size).get('hero')!
      const y = numberY(place)
      expect(y - 16 * place.tag).toBeGreaterThan(place.headY + FACE)
      expect(y + 26 * place.tag).toBeLessThan(place.ground + 10)
    }
    // 背の低い敵は、体の真ん中の辺り。背の高い敵は、体の真ん中。
    const [low, tall] = [placeActors([view('e1', 0, 90, { demo: { stage: { bodyLeft: 80, bodyWidth: 90, headTop: 200, centerY: 0.88 } } as ActorView['demo'] })], stage).get('e1')!, placeActors([boss('e1', 0)], stage).get('e1')!]
    expect(Math.abs(numberY(low) - low.centerY)).toBeLessThan(20)
    expect(numberY(tall)).toBe(Math.round(tall.centerY))
  })

  it('倒れたキャラの場所も空けておく', () => {
    const after = placeActors(views.map(v => v.id === 'e1' ? { ...v, dead: true } : v), stage)
    expect(after.get('e2')?.x).toBe(places.get('e2')?.x)
  })

  it('指した所のキャラを選ぶ。候補でないキャラと、誰もいない所は選ばない', () => {
    const at = (id: string) => ({ x: places.get(id)!.x, y: places.get(id)!.centerY })
    expect(actorAt(at('e2'), places, ['e1', 'e2', 'e3'])).toBe('e2')
    expect(actorAt(at('hero'), places, ['e1', 'e2', 'e3'])).toBeNull()
    expect(actorAt({ x: stage.width / 2, y: 60 }, places, ['hero', 'e1'])).toBeNull()
  })
})

describe('comboRoom（コンボの字に空いている幅）', () => {
  const SIZES = [stage, { width: 1281, height: 720, compact: true }, { width: 1558, height: 720, compact: true }]
  const lineup = (heroes: number, foes: number) => [
    ...Array.from({ length: heroes }, (_, slot) => view(`hero${slot}`, slot, slot === 0 ? 134 : 90)), view('wisp', 4, 70), ...Array.from({ length: foes }, (_, slot) => view(`e${slot}`, slot, 180)),
  ]
  /** 足元の体力の棒の、右の端と左の端（battle.css の .kv-actor__under と同じ決まり）。 */
  const bar = ({ x, bodyWidth, room, tag }: Place) => {
    const half = Math.min(Math.max(118, bodyWidth / tag + 10), room - 14, 190) * tag / 2
    return { left: x - half, right: x + half }
  }

  it('いちばん前の味方と敵の、体と体力の棒の間', () => {
    for (const size of SIZES) {
      for (const heroes of [1, 2, 3, 4]) {
        for (const foes of [1, 2, 3, 4]) {
          const views = lineup(heroes, foes)
          const places = placeActors(views, size)
          const { left, right } = comboRoom(views, places, size)
          const [hero, foe] = [places.get('hero0')!, places.get('e0')!]
          expect(left).toBeGreaterThan(Math.max(hero.bodyX + hero.bodyWidth / 2, bar(hero).right))
          expect(right).toBeLessThan(Math.min(foe.bodyX - foe.bodyWidth / 2, bar(foe).left))
          expect(right - left).toBeGreaterThan(100)
        }
      }
    }
  })

  it('倒れた人の場所も空けたままにする（戦いの途中で、字の大きさや場所が変わらない）', () => {
    const views = lineup(3, 3)
    const fallen = views.map(each => ({ ...each, dead: each.id === 'hero0' || each.id === 'e0' }))
    for (const size of SIZES) expect(comboRoom(fallen, placeActors(fallen, size), size)).toEqual(comboRoom(views, placeActors(views, size), size))
  })

  it('片側に誰もいなければ、その側は舞台の端まで', () => {
    const alone = [view('hero0', 0)]
    expect(comboRoom(alone, placeActors(alone, stage), stage).right).toBeGreaterThan(stage.width - 20)
    expect(comboRoom([], new Map(), stage).left).toBeLessThan(20)
  })
})

describe('landingOf（上の帯から来るレリックの光が着く所）', () => {
  const stand = (over: Partial<Place> = {}): Place =>
    ({ x: 300, ground: 468, headX: 300, headY: 318, topY: 318, bodyX: 300, centerY: 376, bodyWidth: 110, tag: 1, room: 200, overRoom: 200, ...over })
  /** 道の上の点が、顔の四角に入っているか。 */
  const crosses = (from: { x: number; y: number }, to: { x: number; y: number }, { headX, headY }: Place) =>
    Array.from({ length: 101 }, (_, i) => ({ x: from.x + (to.x - from.x) * i / 100, y: from.y + (to.y - from.y) * i / 100 }))
      .some(({ x, y }) => Math.abs(x - headX) < 30 && y > headY && y < headY + FACE)

  it('顔の前を横切る時は、体ではなく頭の上に着く', () => {
    for (const x of [260, 300, 420]) {
      const from = { x, y: 46 }
      const goal = landingOf(from, stand())
      expect(crosses(from, goal, stand())).toBe(false)
      expect(goal.y).toBeLessThan(318)
    }
  })

  it('横から入って、顔を通らずに届く時は、体の真ん中に着く', () => {
    const giant = stand({ x: 970, headX: 970, bodyX: 970, headY: 228, centerY: 392, bodyWidth: 210 })
    const from = { x: 80, y: 260 }
    expect(landingOf(from, giant)).toEqual({ x: 970, y: 392 })
    expect(crosses(from, landingOf(from, giant), giant)).toBe(false)
  })
})

describe('domainOf（強敵・ボスの足元の魔法陣）', () => {
  const foe = (x: number, bodyWidth = 200): Place =>
    ({ x, ground: 468, headX: x, headY: 240, topY: 240, bodyX: x, centerY: 350, bodyWidth, tag: 1, room: 256, overRoom: 256 })

  it('強敵とボスだけ。ボスの方が大きい', () => {
    expect(domainOf('Enemy', [foe(970)], stage)).toBeNull()
    expect(domainOf('Boss', [], stage)).toBeNull()
    expect(domainOf('Boss', [foe(970)], stage)!.radius).toBeGreaterThan(domainOf('Elite', [foe(970)], stage)!.radius)
  })

  it('足元の体力の棒より上に収まり、真ん中のコンボの数字にも届かない', () => {
    for (const kind of ['Elite', 'Boss'] as const) {
      for (const xs of [[970], [860, 1010], [790, 930, 1070], [1180]]) {
        const { x, y, radius, flat } = domainOf(kind, xs.map(at => foe(at)), stage)!
        expect(y + radius * flat).toBeLessThanOrEqual(468 + 10)
        expect(x - radius).toBeGreaterThanOrEqual(stage.width / 2 + 108)
        expect(radius).toBeGreaterThan(80)
      }
    }
  })
})
