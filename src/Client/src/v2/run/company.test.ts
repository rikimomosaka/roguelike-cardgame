// 野営・帰り道に並ぶ顔ぶれ（だれが来るか・どこに立つか）。
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SummonSource } from '../../api/summonCards'
import type { RunStateDto } from '../../api/types'
import type { StageSize } from '../ui/useStageSize'
import { spotOn } from '../world/places'
import { bodyBox, bodyOf, campBand, campLine, companionsOf, COMPANIONS_MAX, fallenLine, headBox, hiddenBy, homeLine, homeWidth, type Box, type Companion, type Figure } from './company'

const source = (id: string, imageId = id, isEnemy = true): SummonSource => ({ id, name: id, imageId, hp: 30, isEnemy, descriptionTemplate: '' })
const SOURCES: Record<string, SummonSource> = {
  jaw_worm: source('jaw_worm'), goblin_a: source('goblin_a'), dire_wolf: source('dire_wolf', 'wolf_dire'), wisp: source('wisp', 'wisp', false),
}
const enemy = (id: string, order: number): Companion => ({ key: `${order}:${id}`, kind: 'enemies', id })

afterEach(() => vi.restoreAllMocks())

describe('だれが来るか', () => {
  it('カード 1 枚につき 1 体。同じ相手が 2 枚あれば 2 体。サモンカードでない物と、データから消えた相手は来ない', () => {
    const came = companionsOf([
      'striker_strike', 'summon.goblin_a.r1.c1.hf', 'summon.dire_wolf.r1.c1.h12', 'summon.gone.r1.c1.hf', 'summon.goblin_a.r1.c1.h3', 'summon.wisp.r1.c0.hf',
    ], SOURCES, 'rest:1:4')
    expect(came.map(({ kind, id }) => `${kind}/${id}`)).toEqual(['enemies/goblin_a', 'enemies/wolf_dire', 'enemies/goblin_a', 'units/wisp'])
    expect(new Set(came.map(one => one.key)).size).toBe(4)
  })

  const crowd = Array.from({ length: 9 }, (_, i) => `summon.${['jaw_worm', 'goblin_a', 'dire_wolf'][i % 3]}.r1.c1.h${10 + i}`)
  const keys = (cards: readonly string[], name: string, max?: number) => companionsOf(cards, SOURCES, name, max).map(one => one.key)

  it('多すぎる時は、上限の数だけをくじで選ぶ。何度描き直しても・休んで HP が戻っても・ほかのカードを鍛えても、同じ顔ぶれのまま', () => {
    const dice = vi.spyOn(Math, 'random')
    const first = keys(crowd, 'rest:1:4')
    expect(first).toHaveLength(COMPANIONS_MAX)
    expect(keys(crowd, 'rest:1:4')).toEqual(first)
    expect(keys(crowd.map(id => id.replace(/\.h\d+$/, '.hf')), 'rest:1:4')).toEqual(first)
    expect(keys(['striker_strike', ...crowd, 'striker_guard'], 'rest:1:4')).toEqual(first)
    expect(dice).not.toHaveBeenCalled()
  })

  it('休憩所が替われば、顔ぶれも替わる。並ぶ順は、デッキの順のまま', () => {
    const casts = Array.from({ length: 12 }, (_, node) => keys(crowd, `rest:1:${node}`))
    expect(new Set(casts.map(cast => cast.join())).size).toBeGreaterThan(6)
    for (const cast of casts) expect(cast).toEqual([...cast].sort((a, b) => parseInt(a) - parseInt(b)))
    expect(new Set(casts.flat()).size).toBe(crowd.length)
  })

  it('上限を渡せば、その数になる', () => {
    expect(keys(crowd, 'home:x', 2)).toHaveLength(2)
    expect(keys(crowd, 'home:x', 20)).toHaveLength(9)
  })

  it('1 人の旅は、今のデッキ。何人かの旅は、見ている人を先頭に全員と、みんなのカード', () => {
    const run = { characterId: 'default', deck: [{ id: 'a', upgraded: false }] } as unknown as RunStateDto
    expect(campBand(run)).toMatchObject({ heroes: ['default'], cards: ['a'] })
    const party = {
      ...run, hostMemberId: 'p0', partyMembers: [
        { memberId: 'p0', slotIndex: 0, characterId: 'default', deck: [{ id: 'a' }] },
        { memberId: 'p1', slotIndex: 1, characterId: 'striker_shion', deck: [{ id: 'b' }, { id: 'c' }] },
        { memberId: 'p2', slotIndex: 2, characterId: 'striker_cain', deck: [] },
      ],
    } as unknown as RunStateDto
    expect(campBand(party)).toEqual({ ids: ['p0', 'p1', 'p2'], heroes: ['default', 'striker_shion', 'striker_cain'], cards: ['a', 'b', 'c'] })
    expect(campBand(party, 'p2')).toMatchObject({ ids: ['p2', 'p0', 'p1'], heroes: ['striker_cain', 'default', 'striker_shion'] })
  })
})

/** 前に立つ体（奥から順に描くので、あとから描かれる物）。 */
const inFront = (line: readonly Figure[], one: Figure) => {
  const drawn = [...line].sort((a, b) => a.y - b.y)
  return drawn.slice(drawn.indexOf(one) + 1)
}
/** どの仲間も、頭がどこかの体にすっかり隠れてはいない・主人公の顔には、だれも掛からない。 */
function seen(line: readonly Figure[]) {
  for (const one of line) for (const other of inFront(line, one)) {
    expect(hiddenBy(headBox(one), bodyBox(other)), `${other.id} が ${one.id} の頭に掛かる`).toBeLessThanOrEqual(one.kind === 'heroes' && other.kind !== 'heroes' ? 0 : 0.85)
  }
}
/** 仲間の 1 ドットは、いっしょに並ぶ主人公と同じ大きさ（戦闘の画面と同じ背丈の比）。 */
const sameDots = (line: readonly Figure[]) => expect(new Set(line.map(one => one.scale)).size).toBe(1)
/** 舞台の端・窓の縁の外へ出るのは、体の幅の 1/4 まで。 */
const cut = (box: Box, left: number, right: number) => Math.max(left - box.left, box.right - right) / (box.right - box.left)

const STAGES: Record<string, StageSize> = {
  '16:9': { width: 1280, height: 720, compact: false }, '横長': { width: 1584, height: 720, compact: false }, '16:10': { width: 1280, height: 800, compact: false },
  '縦長の窓': { width: 1280, height: 1024, compact: false }, 'スマホ': { width: 1558, height: 720, compact: true }, '小さいスマホ': { width: 1280, height: 720, compact: true },
}
const CASTS: Record<string, readonly string[]> = {
  '小さい 4 体': ['goblin_a', 'slime_spike_s', 'louse_red', 'cave_bat_a'], 'ふつうの 4 体': ['jaw_worm', 'goblin_a', 'wolf_dire', 'goblin_a'],
  '大きい 4 体': ['ogre', 'orc_blue', 'act3_brute', 'hobgoblin'], 'ボスばかり 4 体': ['act2_boss', 'act3_boss', 'slime_king', 'guardian_golem'],
  'とても大きい 4 体': ['root_gate', 'kyoshoku_c20', 'six_ghost', 'act2_boss'], '女王と小さい 3 体': ['kyoshoku_c20', 'goblin_a', 'slime_spike_s', 'louse_red'],
  'ボス 1 体': ['guardian_golem'], '女王 1 体': ['kyoshoku_c20'], '1 体': ['jaw_worm'], 'いない': [],
}
const HEROES = ['striker_cain', 'default', 'striker_shion', 'guardian_mireille']
const everyCase = Object.entries(STAGES).flatMap(([stageName, stage]) => Object.entries(CASTS).flatMap(([castName, cast]) =>
  [1, 2, 3, 4].map(count => ({ name: `${stageName}・主人公 ${count} 人・${castName}`, stage, heroes: HEROES.slice(0, count), companions: cast.map(enemy) }))))

describe('野営の並び', () => {
  it.each(everyCase)('$name: 全員が主人公と同じドットの大きさで立ち、火・主人公の顔・右の窓を隠さない', ({ stage, heroes, companions }) => {
    const line = campLine(stage, heroes, companions)
    expect(line).toHaveLength(heroes.length + companions.length)
    sameDots(line)
    seen(line)
    const [left, right] = [spotOn('camp', stage, [146, 168]), spotOn('camp', stage, [212, 231])]
    const fire: Box = { left: left.x + 12, top: left.y, right: right.x - 12, bottom: right.y }
    const menu: Box = {
      left: stage.width - (stage.compact ? 540 : 456), right: stage.width - (stage.compact ? 40 : 56),
      top: 0, bottom: (54 + stage.height) / 2 + (stage.compact ? 90 : 92),
    }
    for (const one of line) {
      const box = bodyBox(one)
      expect(cut(box, 0, stage.width)).toBeLessThanOrEqual(0.25)
      expect(box.top).toBeGreaterThan(54)
      expect(box.bottom).toBeLessThanOrEqual(stage.height)
      expect(hiddenBy(fire, box)).toBe(0)
      // 窓の下にもぐって、頭が見えなくなる体が無い。
      expect(hiddenBy(headBox(one), menu), `${one.id} の頭が窓に隠れる`).toBeLessThanOrEqual(0.1)
    }
  })

  it('上限の数だけ席がある（上限を増やした時に、立てない仲間を出さない）', () => {
    for (let heroes = 1; heroes <= 4; heroes++) {
      const line = campLine(STAGES['16:9'], HEROES.slice(0, heroes), Array.from({ length: COMPANIONS_MAX }, (_, i) => enemy('act2_boss', i)))
      expect(line).toHaveLength(heroes + COMPANIONS_MAX)
    }
  })

  it('主人公も、ふつうの仲間も、絵のドットに合う大きさ（3px）で立つ。火の輪より小さい人にならない', () => {
    for (const stage of Object.values(STAGES)) {
      const ring = spotOn('camp', stage, [212, 231]).x - spotOn('camp', stage, [146, 168]).x
      for (let count = 1; count <= 4; count++) {
        const line = campLine(stage, HEROES.slice(0, count), [])
        expect(line.map(one => one.scale)).toEqual(HEROES.slice(0, count).map(() => 3))
        for (const hero of line) expect(bodyOf(hero).tall * hero.scale).toBeGreaterThan(ring * 0.9)
      }
    }
  })

  it('大きな体（ボス）は、主人公より、原画のドット数の比のまま大きい', () => {
    const [hero, queen] = campLine(STAGES['16:9'], ['default'], [enemy('kyoshoku_c20', 0)]).map(one => ({ dots: bodyOf(one).tall, box: bodyBox(one) }))
    expect((queen.box.bottom - queen.box.top) / (hero.box.bottom - hero.box.top)).toBeCloseTo(queen.dots / hero.dots, 5)
    expect(queen.dots / hero.dots).toBeGreaterThan(1.3)
  })

  it('仲間は、火の方を向く', () => {
    const line = campLine(STAGES['16:9'], ['default'], CASTS['ふつうの 4 体'].map(enemy))
    const fire = spotOn('camp', STAGES['16:9'], [178.6, 222]).x
    for (const one of line) expect(one.look).toBe(one.x < fire ? 1 : -1)
  })

  it('火のそばは明るく、遠い席ほど暗い', () => {
    const [hero, ...rest] = campLine(STAGES['16:9'], ['default'], CASTS['ふつうの 4 体'].map(enemy))
    expect(hero.shade).toBe(1)
    const fire = spotOn('camp', STAGES['16:9'], [178.6, 222.1])
    const byDistance = [...rest].sort((a, b) => Math.hypot(a.x - fire.x, a.y - fire.y) - Math.hypot(b.x - fire.x, b.y - fire.y)).map(one => one.shade)
    expect(byDistance).toEqual([...byDistance].sort((a, b) => b - a))
    expect(byDistance[3]).toBeLessThan(0.9)
  })
})

describe('旅から帰った並び', () => {
  it.each(everyCase)('$name: 全員が主人公と同じドットの大きさで記録の窓の左に立ち、主人公の顔を隠さない', ({ stage, heroes, companions }) => {
    const line = homeLine(stage, heroes, companions)
    expect(line).toHaveLength(heroes.length + companions.length)
    sameDots(line)
    seen(line)
    for (const one of line) {
      const box = bodyBox(one)
      expect(cut(box, 0, homeWidth(stage) + 16)).toBeLessThanOrEqual(0.25)
      expect(box.top).toBeGreaterThan(54)
      expect(box.bottom).toBeLessThanOrEqual(stage.height)
    }
  })

  it('1 人の旅で連れ帰った仲間が 2 体までなら、大きな体も端が切れない', () => {
    for (const stage of Object.values(STAGES)) for (const cast of [['kyoshoku_c20'], ['kyoshoku_c20', 'root_gate']]) {
      const line = homeLine(stage, ['default'], cast.map(enemy))
      for (const one of line) expect(cut(bodyBox(one), 0, homeWidth(stage) + 16)).toBeLessThanOrEqual(0)
    }
  })

  it('倒れた旅は、主人公だけが横たわる', () => {
    for (let count = 1; count <= 4; count++) {
      const line = fallenLine(STAGES['16:9'], HEROES.slice(0, count))
      expect(line.map(one => one.id)).toEqual(HEROES.slice(0, count))
      expect(new Set(line.map(one => `${one.x}:${one.y}`)).size).toBe(count)
    }
  })
})
