// 行動の見せ直し: 記録にある状態だけで流れ、サーバーには何も送らない。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/battle'
import { Projector } from './projector'
import { actor, card, crew, entryOf, intent, state, usedCard } from './testBattle'

vi.mock('../../api/battle', () => ({
  advanceBattle: vi.fn(), autoPlayBattle: vi.fn(), createBattleCommandId: vi.fn(), editBattleBackpack: vi.fn(), endTurn: vi.fn(),
  finalizeBattle: vi.fn(), getBattle: vi.fn(), getBattleReplay: vi.fn(), playCard: vi.fn(), resolveCardChoice: vi.fn(), setBattleController: vi.fn(),
  setBattleReady: vi.fn(), setBattleTarget: vi.fn(), startBattle: vi.fn(), usePotion: vi.fn(), useTacticalSkill: vi.fn(), useUltimateSkill: vi.fn(),
}))
vi.mock('../../api/runs', () => ({ getCurrentRun: vi.fn() }))

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const se = vi.fn()
/** 主人公が札を使って、自分に印を付けた所。印の数で、どの時点かを見分ける。 */
const at = (mark: number) => state({ allies: [actor('hero', { definitionId: 'hero', statuses: { strength: mark } })], hand: [card('a')] })
const used = (sequence: number, from: number, to: number) => entryOf(sequence, {
  card: usedCard('strike', `札${sequence}`), targetActorInstanceIds: ['hero'], stateBefore: at(from), stateAfter: at(to),
  effects: [{ kind: 'ApplyStatus', sourceActorInstanceId: 'hero', targetParticipantId: 'p1', targetActorInstanceId: 'hero', amount: to - from, statusId: 'strength', description: null }],
})
const markOf = (projector: Projector) => projector.getSnapshot().state?.allies[0].statuses.strength ?? null

function made() {
  const projector = new Projector({ accountId: 'player', sound: { se, combo: vi.fn(), duck: vi.fn(), stop: vi.fn() }, motion: 'full', cardInfo: undefined })
  return { projector, leave: projector.mount() }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('行動を見せ直す', () => {
  it('仲間の手札と敵の行動を見直す間も、敵の威力は自席の記録から選ぶ', async () => {
    const { projector } = made()
    const scene = (n: number) => crew({ a: { hand: ['a1'] }, b: {} }, {
      enemies: [actor('e1', { intent: intent(7), intentByMember: { a: intent(7), b: intent(n) } })],
    })
    const power = () => projector.getSnapshot().state?.enemies[0].intent?.attackSingle
    projector.sitAs('a', 'b')
    projector.still(scene(10))
    expect(projector.getSnapshot().state?.hand[0].instanceId).toBe('a1')
    expect(power()).toBe(10)
    projector.sitAs('b')
    void projector.run([entryOf(1, { actorInstanceId: 'e1', stateBefore: scene(10), stateAfter: scene(20) })])
    await wait(12000)
    expect(power()).toBe(20)
  })

  it('前の状態から始まり、使った人の体から札が出て、後の状態で終わる。何も送らない', async () => {
    const { projector } = made()
    expect(projector.getSnapshot().state).toBeNull()
    projector.configure({ whereIs: () => ({ x: 222, y: 333 }) })
    const flights = new Set<string>()
    projector.subscribe(() => { projector.getSnapshot().flights.forEach(({ face, from }) => flights.add(`${face.kind} ${from.x},${from.y}`)) })
    const done = vi.fn()
    void projector.run([used(1, 1, 3)]).then(done)
    await wait(1)
    expect(markOf(projector)).toBe(1)
    await wait(12000)
    expect(markOf(projector)).toBe(3)
    expect([...flights]).toEqual(['replay 222,333'])
    expect(done).toHaveBeenCalledWith(true)
    expect(projector.getSnapshot()).toMatchObject({ playing: null, beat: null, action: null, flights: [] })
    expect(Object.values(api).flatMap(fn => vi.isMockFunction(fn) ? fn.mock.calls : [])).toEqual([])
  })

  it('途中で別の行動を見せると、前の物は、そこで終わる', async () => {
    const { projector } = made()
    const [first, second] = [vi.fn(), vi.fn()]
    void projector.run([used(1, 1, 3), used(2, 3, 4)]).then(first)
    await wait(200)
    void projector.run([used(3, 7, 9)]).then(second)
    await wait(12000)
    expect(first).toHaveBeenCalledWith(false)
    expect(second).toHaveBeenCalledWith(true)
    expect(markOf(projector)).toBe(9)
  })

  it('止まるのを待つ間に選び直したら、最後に選んだ物だけを見せる', async () => {
    const { projector } = made()
    const marks = new Set<number | null>()
    void projector.run([used(1, 1, 3)])
    await wait(200)
    projector.subscribe(() => { marks.add(markOf(projector)) })
    const skipped = vi.fn()
    void projector.run([used(2, 50, 51)]).then(skipped)
    void projector.run([used(3, 7, 9)])
    await wait(12000)
    expect(skipped).toHaveBeenCalledWith(false)
    expect([...marks]).not.toContain(50)
    expect(markOf(projector)).toBe(9)
  })

  it('ある時点を出すと、流していた物は止まり、その時点のまま動かない', async () => {
    const { projector } = made()
    const done = vi.fn()
    void projector.run([used(1, 1, 3)]).then(done)
    await wait(200)
    projector.still(at(1))
    expect(projector.getSnapshot().flights).toEqual([])
    await wait(12000)
    expect(done).toHaveBeenCalledWith(false)
    expect(markOf(projector)).toBe(1)
  })

  it('見せるのをやめると、何も残らない。画面から外れた後も、動かない', async () => {
    const { projector, leave } = made()
    void projector.run([used(1, 1, 3)])
    await wait(200)
    projector.clear()
    expect(projector.getSnapshot()).toMatchObject({ state: null, playing: null, flights: [] })
    await wait(12000)
    expect(projector.getSnapshot().state).toBeNull()
    const done = vi.fn()
    void projector.run([used(2, 3, 4)]).then(done)
    await wait(100)
    leave()
    await wait(12000)
    expect(done).toHaveBeenCalledWith(false)
  })
})
