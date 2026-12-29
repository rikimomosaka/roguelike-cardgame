import { describe, expect, it } from 'vitest'
import { actorAt, checkCeiling, checkDrop, checkLine, CHIP_TIGHT, chipStep, comboRoom, ETC_WIDTH, PLAN_SCALE_MIN, PLAN_SQUEEZE_MAX, planFit, statusFit, FACE, HEAD_BAR, INTENT_LINE, landingOf, lifeLook, LIFE_LINE, numberY, oddLineup, placeActors, type ActorView, type Place } from './places'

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
      expect([lifeLook(alone, 300, true), lifeLook(four, 90, false)]).toEqual([{ full: true, raised: false }, { full: true, raised: false }])
    }
    expect([stage, ...PHONES].map(size => lifeLook(front(4, size), 300, false).full)).toEqual([true, false, true])
    // 盾があっても「/最大値」は省かない。数は真ん中のまま、盾を棒の上（足元）へ上げる（3 人・4 人が並ぶスマホ）。
    expect([lifeLook(front(3, PHONES[0]), 66, true), lifeLook(front(4, PHONES[0]), 90, true)]).toEqual([{ full: true, raised: true }, { full: true, raised: true }])
  })

  it('ブロックの盾は、棒の真ん中の数に掛けない。掛かる時だけ棒の上へ上げる。1 人の時と、棒が長い時は、今までどおり棒の左の端', () => {
    /** 盾が棒の左の端から中へ入る幅と、数の半分の幅（battle.css の .kv-block と、PixelNumber・小さい字の大きさ）。 */
    const SHIELD_IN = 19
    const textHalf = (max: number, full: boolean) => (full ? String(max).length * 20 + 14 : String(max).length * 14 + 2) / 2
    const width = ({ bodyWidth, room, tag }: Place) => Math.min(Math.max(118, bodyWidth / tag + 10), room - 14, 190)
    const foes = (count: number) => Array.from({ length: count }, (_, slot) => view(`e${slot}`, slot, 80))
    for (const size of [stage, ...PHONES]) {
      for (const line of [...[1, 2, 3, 4].map(count => party(count, Array.from({ length: count }, (_, slot) => slot))), ...[2, 3, 4, 5].map(foes)]) {
        for (const place of placeActors(line, size).values()) {
          for (const max of [9, 66, 120, 1200]) {
            const [plain, blocked] = [lifeLook(place, max, false), lifeLook(place, max, true)]
            expect([blocked.full, plain.raised]).toEqual([plain.full, false])
            if (!blocked.raised) expect(width(place) / 2 - textHalf(max, blocked.full)).toBeGreaterThanOrEqual(SHIELD_IN)
          }
        }
      }
      expect(lifeLook(placeActors(party(1), size).get('hero0')!, 80, true).raised).toBe(false)
    }
    expect(lifeLook(placeActors([view('e0', 0, 130), view('e1', 1, 130)], stage).get('e0')!, 300, true).raised).toBe(false)
  })

  it('状態の印は 1 段に詰める。奥の列のサモンが上げた盾も、印の先頭に数えて同じ段に収める（2 段目は上の札に隠れる）', () => {
    /** 印の幅（battle.css の .kv-status）。 */
    const CHIP = 32
    for (const width of [64, 69, 80, 103, 118, 244]) {
      for (let count = 1; count <= 8; count++) {
        const step = chipStep(count, width)
        expect(step).toBeGreaterThanOrEqual(0)
        expect(step).toBeLessThanOrEqual(34)
        if (count > 1) expect(step * (count - 1) + CHIP).toBeLessThanOrEqual(width)
      }
    }
    // 入る時は、今までどおり 34px おき（重ねない）。
    expect([chipStep(1, 64), chipStep(2, 69), chipStep(3, 244)]).toEqual([34, 34, 34])
  })

  it('隣どうしの名前の間は 12px より広い（小さな敵が並んでも、長い名前どうしが続いて 1 つに読めない）', () => {
    const READABLE = 12
    const bats = [view('e0', 0, 80), view('e1', 1, 80), view('e2', 2, 80)]
    for (const size of [stage, ...PHONES]) {
      for (const line of [party(4), bats.slice(0, 2), bats]) {
        const places = placeActors(line, size)
        const row = line.map(actor => places.get(actor.id)!).sort((a, b) => a.x - b.x)
        for (let i = 1; i < row.length; i++) {
          const [left, right] = [row[i - 1], row[i]]
          expect(right.x - left.x - (left.plate! * left.tag + right.plate! * right.tag) / 2).toBeGreaterThanOrEqual(READABLE)
        }
      }
    }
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

describe('状態の印: そのキャラの幅に入らない時は、右の端を「etc…」にする', () => {
  it('入る間は、今までどおり全部を並べる（多い時は、重ねて詰める）', () => {
    expect(statusFit(0, 118)).toEqual({ shown: 0, step: 34, more: 0 })
    expect(statusFit(3, 118)).toEqual({ shown: 3, step: 34, more: 0 })
    // 4 個は、少し重ねれば入る。
    expect(statusFit(4, 118)).toEqual({ shown: 4, step: 28, more: 0 })
    expect(statusFit(7, 244)).toEqual({ shown: 7, step: 34, more: 0 })
    expect(statusFit(10, 244)).toEqual({ shown: 10, step: 23, more: 0 })
  })

  it('詰めても入らない時は、入る数だけ出して、残りを「etc…」に隠す。「etc…」も入れて、幅を超えない', () => {
    for (const width of [64, 90, 118, 150, 190, 244]) {
      for (const lead of [0, 1]) {
        for (let count = 1; count <= 16; count++) {
          const fit = statusFit(count, width, lead)
          const chips = fit.shown + lead
          expect(fit.shown + fit.more, `${width} ${count}`).toBe(count)
          if (fit.more === 0) {
            // 全部出す時は、いちばん狭い間より詰めない。
            if (chips > 1) expect(fit.step).toBeGreaterThanOrEqual(CHIP_TIGHT)
            expect(chips <= 1 ? 32 : (chips - 1) * fit.step + 32).toBeLessThanOrEqual(Math.max(width, 32))
            continue
          }
          // 「etc…」が出るのは、詰めても入らない時だけ。1 個だけを隠すことはしない（その場所に、その 1 個が入る）とは限らないが、必ず 1 個以上を隠す。
          expect((count + lead - 1) * CHIP_TIGHT + 32).toBeGreaterThan(width)
          expect(fit.more).toBeGreaterThan(0)
          const used = (chips > 0 ? (chips - 1) * fit.step + 32 + 2 : 0) + ETC_WIDTH
          if (width >= 32 + 2 + ETC_WIDTH) expect(used, `${width} ${count} ${lead}`).toBeLessThanOrEqual(width)
        }
      }
    }
    expect(statusFit(5, 118)).toEqual({ shown: 3, step: 23, more: 2 })
    expect(statusFit(12, 244)).toEqual({ shown: 8, step: 24, more: 4 })
  })
})

describe('頭上の予告: いくつあっても 1 行。幅を超える時は、字の間を詰める', () => {
  it('入る時は、何もしない', () => {
    expect(planFit(100, 6, 112)).toEqual({ squeeze: 0, scale: 1 })
    expect(planFit(112, 6, 112)).toEqual({ squeeze: 0, scale: 1 })
    expect(planFit(0, 0, 112)).toEqual({ squeeze: 0, scale: 1 })
  })

  it('超える時は、まず字と字の間を詰める（字幅は縮めない）', () => {
    expect(planFit(124, 8, 112)).toEqual({ squeeze: 1.5, scale: 1 })
    expect(planFit(136, 8, 112)).toEqual({ squeeze: 3, scale: 1 })
    expect(planFit(144, 8, 112)).toEqual({ squeeze: 4, scale: 1 })
    for (const natural of [113, 120, 130, 136, 144]) {
      const fit = planFit(natural, 8, 112)
      expect(natural - fit.squeeze * 8).toBeLessThanOrEqual(112)
      expect(fit.squeeze).toBeLessThanOrEqual(PLAN_SQUEEZE_MAX)
    }
  })

  it('間を上限まで詰めても入らない時だけ、字幅を縮める。下限より小さくはしない', () => {
    const fit = planFit(170, 8, 112)
    expect(fit.squeeze).toBe(PLAN_SQUEEZE_MAX)
    expect(fit.scale).toBeLessThan(1)
    expect((170 - fit.squeeze * 8) * fit.scale).toBeLessThanOrEqual(112)
    expect(planFit(400, 8, 112)).toEqual({ squeeze: PLAN_SQUEEZE_MAX, scale: PLAN_SCALE_MIN })
    // 詰められる間が無い（数が 1 つだけ）時も、縮めるだけで、下限を守る。
    expect(planFit(130, 0, 112).scale).toBeGreaterThanOrEqual(PLAN_SCALE_MIN)
  })
})

describe('頭上の「行動確認」が、上の帯に隠れない', () => {
  const DESK = { width: 1280, height: 720, compact: false }
  const PHONE = { width: 1558, height: 720, compact: true }
  /** ボタンの上の端（舞台の px）。下げた後の、頭上の物の高さから。 */
  const buttonTop = (place: Pick<Place, 'headY' | 'ground' | 'above' | 'tag'>, drop: number, lines: number, row = true) => place.above === undefined
    ? place.headY + drop - 6 - (lines * INTENT_LINE + checkLine(place.tag)) * place.tag
    : place.ground - (place.above - drop) - (LIFE_LINE + (row ? INTENT_LINE : 0) + checkLine(place.tag)) * place.tag

  it('入ってはいけない所は、上の帯の下。隊の札が並ぶ時はその下（右上の帯は無くしたので、右の端の人も同じ）', () => {
    expect(checkCeiling({})).toBe(HEAD_BAR + 4)
    expect(checkCeiling({ roof: 40 })).toBe(HEAD_BAR + 4)
    expect(checkCeiling({ roof: 122 })).toBe(126)
  })

  it('背の高い敵でも、予告が何行あっても、ボタンは入ってはいけない所より下に出る（足りない分だけ、頭上の物ごと下げる）', () => {
    for (const size of [DESK, PHONE]) {
      for (const headTop of [0, 20, 70, 140]) {
        const foe = view('e0', 0, 220, { demo: { stage: { bodyLeft: 18, bodyWidth: 220, headTop, centerY: 0.6 } } as ActorView['demo'] })
        const place = placeActors([view('hero0', 0), foe], size).get('e0')!
        const ceiling = checkCeiling(place)
        for (const lines of [0, 1, 2, 3]) {
          const drop = checkDrop(place, ceiling, lines)
          expect(buttonTop(place, drop, lines), `${size.compact} ${headTop} ${lines}`).toBeGreaterThanOrEqual(ceiling)
          // 余っている時は、動かさない。
          if (drop > 0) expect(buttonTop(place, drop - 1, lines)).toBeLessThan(ceiling)
        }
      }
    }
    // 頭上が空いている人は、下げない。
    expect(checkDrop({ headY: 318, ground: 468, tag: 1 }, 64, 1)).toBe(0)
  })

  it('奥の列（呼んだ仲間）のボタンも、隊の札の下に出る', () => {
    for (const size of [DESK, PHONE]) {
      const heroes = [0, 1, 2, 3].map(slot => view(`hero${slot}`, slot, 100))
      const places = placeActors([...heroes, ...[0, 1, 2, 3].map(slot => view(`wisp${slot}`, 4 + slot, 100))], size)
      for (const slot of [0, 1, 2, 3]) {
        const place = places.get(`wisp${slot}`)!
        const ceiling = checkCeiling(place)
        expect(place.above).toBeDefined()
        for (const row of [true, false]) expect(buttonTop(place, checkDrop(place, ceiling, 0, row), 0, row)).toBeGreaterThanOrEqual(ceiling)
      }
    }
  })
})
