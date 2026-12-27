// 戦闘の中で作った品（アルルの戦技・奥義・調合）が、作った人の手元からバックパックへ飛んで入る演出。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/battle'
import type { BattleStateDto, PackItem } from '../../api/types'
import { STOW } from './brew'
import { BattleDirector, type DirectorDeps } from './director'
import { entryOf, participant, response, state, step } from './testBattle'

vi.mock('../../api/battle', () => ({
  advanceBattle: vi.fn(), autoPlayBattle: vi.fn(), createBattleCommandId: (kind: string) => `id-${kind}`, editBattleBackpack: vi.fn(), endTurn: vi.fn(),
  finalizeBattle: vi.fn(), getBattle: vi.fn(), getBattleReplay: vi.fn(), playCard: vi.fn(), resolveCardChoice: vi.fn(), setBattleController: vi.fn(),
  setBattleReady: vi.fn(), setBattleTarget: vi.fn(), startBattle: vi.fn(), usePotion: vi.fn(), useTacticalSkill: vi.fn(), useUltimateSkill: vi.fn(),
}))
const mocked = vi.mocked(api)

const item = (id: number, definitionId: string, over: Partial<PackItem> = {}): PackItem =>
  ({ id, definitionId, position: { x: id % 4, y: Math.floor(id / 4) } as PackItem['position'], shape: '1', origin: 'Stored', consumable: true, ...over })
const reagent = (id: number, definitionId: string) => item(id, definitionId, { brewed: true })

/** 主人公の席まで入った状態。items = バックパックの中身。 */
function battle(items: PackItem[], over: Partial<BattleStateDto> = {}): BattleStateDto {
  const base = state({ actionRevision: 7, comboGauge: 6, backpack: { width: 4, height: 3, items }, ...over })
  return { ...base, participants: [participant(base)] }
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const drain = () => wait(12000)

/** 進行中の戦闘を開いた所。体の位置が分かる（whereIs）画面と、光の係（fx）つき。 */
async function opened(current: BattleStateDto, over: Partial<DirectorDeps> = {}) {
  mocked.getBattle.mockResolvedValue(current)
  const fx = { beat: vi.fn(), death: vi.fn(), burn: vi.fn(), brewed: vi.fn(), stowed: vi.fn(), mixed: vi.fn() }
  const deps = {
    accountId: 'player', sound: { se: vi.fn(), combo: vi.fn(), duck: vi.fn(), stop: vi.fn() }, motion: 'full', cardInfo: undefined,
    fx, whereIs: () => ({ x: 300, y: 420 }),
    onHp: vi.fn(), onReady: vi.fn(), onResolved: vi.fn(), ...over,
  } satisfies DirectorDeps
  const director = new BattleDirector(deps)
  director.attach()
  await wait(0)
  return { director, fx }
}

const stows = (director: BattleDirector) => director.getSnapshot().flights.filter(flight => flight.stage === 'stow')

beforeEach(() => {
  vi.useFakeTimers()
  Object.values(mocked).forEach(fn => { if (vi.isMockFunction(fn)) fn.mockReset() })
})
afterEach(() => { vi.useRealTimers() })

describe('戦技で試薬を作る', () => {
  const before = battle([item(1, 'health_potion')])
  const after = battle([item(1, 'health_potion'), reagent(2, 'arle_spark')], { comboGauge: 5 })
  const used = response(after, [step('UseCharacterSkill', { casterInstanceId: 'hero', note: 'tactical' })])

  it('技の見せ場の後に、手元から棚の場所へ 1 つ飛ぶ。飛んでいる間、棚のその品は隠す（packItem）', async () => {
    const { director, fx } = await opened(before)
    mocked.useTacticalSkill.mockResolvedValue(used)
    director.skill('tactical')
    await wait(0)
    expect(stows(director)).toMatchObject([{ face: { kind: 'item', definitionId: 'arle_spark' }, packItem: 2, delay: STOW.tactical, ms: STOW.fly }])
    // 体の動きは、戦技そのものの 1 回だけ（調合の動きを重ねない）。
    expect(director.getSnapshot().cues.hero?.act?.kind).not.toBe('act')
    expect(fx.brewed).not.toHaveBeenCalled()
    await wait(STOW.tactical)
    expect(fx.brewed).toHaveBeenCalledTimes(1)
    expect(fx.brewed.mock.calls[0][1]).toEqual(['arle_spark'])
    expect(fx.stowed).not.toHaveBeenCalled()
    await wait(STOW.fly)
    expect(stows(director)).toEqual([])
    expect(fx.stowed).toHaveBeenCalledTimes(1)
    expect(fx.stowed.mock.calls[0][1]).toBe('arle_spark')
    await drain()
    expect(director.getSnapshot()).toMatchObject({ busy: false, flights: [] })
    expect(director.getSnapshot().state?.backpack.items.map(made => made.id)).toEqual([1, 2])
  })

  it('飛んでいる間も、操作は止めない（流し終わるのを待たない）', async () => {
    const { director } = await opened(before)
    mocked.useTacticalSkill.mockResolvedValue(used)
    director.skill('tactical')
    await wait(0)
    // 棚の中身は、返事が来た時にもう新しい物（飛んでいる品だけ、着くまで隠す）。
    expect(director.getSnapshot().state?.backpack.items.map(made => made.id)).toEqual([1, 2])
    expect(stows(director)).toHaveLength(1)
  })

  it('体の場所が分からない画面（whereIs なし）では、飛ばさない', async () => {
    const { director, fx } = await opened(before, { whereIs: undefined })
    mocked.useTacticalSkill.mockResolvedValue(used)
    director.skill('tactical')
    await drain()
    expect(fx.brewed).not.toHaveBeenCalled()
    expect(fx.stowed).not.toHaveBeenCalled()
    expect(director.getSnapshot().state?.backpack.items).toHaveLength(2)
  })

  it('動きを減らす設定では、同じ順番のまま短くなる', async () => {
    const { director } = await opened(before, { motion: 'reduced' })
    mocked.useTacticalSkill.mockResolvedValue(used)
    director.skill('tactical')
    await wait(0)
    const [flight] = stows(director)
    expect(flight.ms).toBeLessThan(STOW.fly)
    expect(flight.delay).toBeLessThan(STOW.tactical)
    await drain()
    expect(director.getSnapshot().flights).toEqual([])
  })
})

describe('奥義でいくつも作る', () => {
  const before = battle([item(1, 'health_potion')])
  const made = [reagent(2, 'arle_spark'), reagent(3, 'arle_frost'), reagent(4, 'arle_venom'), reagent(5, 'arle_spark')]
  const after = battle([item(1, 'health_potion'), ...made], { comboGauge: 0 })
  const used = response(after, [step('UseCharacterSkill', { casterInstanceId: 'hero', note: 'ultimate' })])

  it('本人の動きと手元の泡は 1 回だけ。品は、同じ間で 1 つずつ続けて棚へ入る', async () => {
    const { director, fx } = await opened(before)
    mocked.useUltimateSkill.mockResolvedValue(used)
    director.skill('ultimate')
    await wait(0)
    const flights = stows(director)
    expect(flights.map(flight => flight.packItem)).toEqual([2, 3, 4, 5])
    expect(flights.map(flight => flight.delay)).toEqual([0, 1, 2, 3].map(index => STOW.ultimate + STOW.step * index))
    expect(new Set(flights.map(flight => `${flight.from.x},${flight.from.y}`)).size).toBe(1)
    expect(new Set(flights.map(flight => `${flight.at.x},${flight.at.y}`)).size).toBe(4)

    await wait(STOW.ultimate + STOW.fly)
    expect(fx.brewed).toHaveBeenCalledTimes(1)
    expect(fx.brewed.mock.calls[0][1]).toEqual(['arle_spark', 'arle_frost', 'arle_venom', 'arle_spark'])
    expect(stows(director).map(flight => flight.packItem)).toEqual([3, 4, 5])
    expect(fx.stowed).toHaveBeenCalledTimes(1)
    await wait(STOW.step)
    expect(stows(director).map(flight => flight.packItem)).toEqual([4, 5])
    await wait(STOW.step * 2)
    expect(stows(director)).toEqual([])
    expect(fx.stowed.mock.calls.map(call => call[1])).toEqual(['arle_spark', 'arle_frost', 'arle_venom', 'arle_spark'])
    await drain()
    expect(fx.brewed).toHaveBeenCalledTimes(1)
    expect(director.getSnapshot()).toMatchObject({ busy: false, flights: [] })
  })

  it('演出を省略したら、飛んでいる品も消えて、着いた光は出さない', async () => {
    const { director, fx } = await opened(before)
    mocked.useUltimateSkill.mockResolvedValue(used)
    director.skill('ultimate')
    await wait(0)
    expect(stows(director)).toHaveLength(4)
    director.skip()
    await drain()
    expect(director.getSnapshot().flights).toEqual([])
    expect(fx.stowed).not.toHaveBeenCalled()
    expect(director.getSnapshot().state?.backpack.items).toHaveLength(5)
  })
})

describe('調合する', () => {
  const before = battle([reagent(1, 'arle_spark'), item(2, 'fire_potion')])
  const after = battle([reagent(1, 'arle_blaze')])

  it('技を使っていないので、薬を注ぐ動きを 1 回して、できた品を飛ばす', async () => {
    const { director, fx } = await opened(before)
    mocked.editBattleBackpack.mockResolvedValue(response(after))
    const done = director.editPack({ action: 'mix', itemId: 1, secondItemId: 2 })
    await wait(0)
    expect(director.getSnapshot().cues.hero?.act).toMatchObject({ kind: 'tactical' })
    expect(stows(director)).toMatchObject([{ face: { kind: 'item', definitionId: 'arle_blaze' }, packItem: 1, delay: STOW.mix }])
    await drain()
    await done
    expect(fx.brewed).toHaveBeenCalledTimes(1)
    expect(fx.stowed).toHaveBeenCalledTimes(1)
    expect(director.getSnapshot().flights).toEqual([])
  })

  it('場所を替えただけ・調合でない品が増えただけの時は、何も飛ばさない', async () => {
    const { director, fx } = await opened(before)
    const moved = battle([reagent(1, 'arle_spark'), { ...item(2, 'fire_potion'), position: { x: 3, y: 2 } as PackItem['position'] }])
    mocked.editBattleBackpack.mockResolvedValue(response(moved))
    await Promise.all([director.editPack({ action: 'move', itemId: 2, position: { x: 3, y: 2 } as PackItem['position'] }), drain()])
    expect(fx.brewed).not.toHaveBeenCalled()
    expect(director.getSnapshot().cues.hero?.act ?? null).toBeNull()
    expect(director.getSnapshot().flights).toEqual([])
  })
})

describe('AUTOで調合する', () => {
  it('奥義から合成、使用へ続く時も、1回の動作で少しずつ飛び、着いた後に次へ進む', async () => {
    const before = battle([])
    const made = battle([reagent(1, 'arle_spark'), reagent(2, 'arle_spark')])
    const mixed = battle([reagent(1, 'arle_blaze')])
    const { director, fx } = await opened(before)
    mocked.autoPlayBattle.mockResolvedValue({ ...response(battle([], { turn: 2 }), [step('ResolutionStarted')]), autoEntries: [
      entryOf(1, { kind: 'useCharacterSkill', card: null, stateBefore: before, stateAfter: made,
        ability: { definitionId: 'ultimate', displayName: '奥義', kind: 'characterSkill', description: '', energyCost: 0, comboGaugeCost: 6, usesBefore: 0, usesPerTurn: 1 },
        effects: [{ kind: 'UseCharacterSkill', sourceActorInstanceId: 'hero', targetParticipantId: null, targetActorInstanceId: null, amount: null, statusId: null, description: 'ultimate' }],
      }),
      entryOf(2, { kind: 'backpack', card: null, stateBefore: made, stateAfter: mixed }),
      entryOf(3, { kind: 'usePotion', card: null, stateBefore: mixed, stateAfter: battle([]),
        ability: { definitionId: 'arle_blaze', displayName: '烈火', kind: 'potion', description: '', energyCost: 0, comboGaugeCost: 0, usesBefore: 0, usesPerTurn: 0 } }),
    ] })
    director.auto()
    await wait(0)
    expect(stows(director).map(f => f.delay)).toEqual([STOW.ultimate, STOW.ultimate + STOW.step])
    expect(director.getSnapshot().cues.hero?.act).toBeFalsy()
    await wait(STOW.ultimate + STOW.fly)
    expect(fx.brewed).toHaveBeenCalledTimes(1)
    expect(stows(director).map(f => f.packItem)).toEqual([2])
    await drain()
    expect(fx.brewed.mock.calls.map(call => call[1])).toEqual([['arle_spark', 'arle_spark'], ['arle_blaze']])
    expect(fx.stowed.mock.calls.map(call => call[1])).toEqual(['arle_spark', 'arle_spark', 'arle_blaze'])
    expect(director.getSnapshot().state?.backpack.items).toEqual([])
  })

  it('合成の省略で飛行と着地を打ち切る', async () => {
    const before = battle([reagent(1, 'arle_spark'), reagent(2, 'arle_spark')])
    const after = battle([reagent(1, 'arle_blaze')])
    const { director, fx } = await opened(before)
    mocked.autoPlayBattle.mockResolvedValue({ ...response(after), autoEntries: [
      entryOf(1, { kind: 'backpack', card: null, stateBefore: before, stateAfter: after }),
    ] })
    director.auto()
    await wait(0)
    expect(stows(director)).toMatchObject([{ delay: STOW.mix }])
    expect(director.getSnapshot().cues.hero?.act?.kind).toBe('tactical')
    director.skip()
    await drain()
    expect(fx.stowed).not.toHaveBeenCalled()
    expect(stows(director)).toEqual([])
    expect(director.getSnapshot().state?.backpack).toEqual(after.backpack)
  })
})

describe('ターンの解決の中で増えた品', () => {
  it('解決の再生は、記録のとおりに流すだけ（先に棚を新しくしないので、飛ばさない）', async () => {
    const { director, fx } = await opened(battle([]))
    const next = battle([reagent(1, 'arle_spark')], { turn: 2 })
    mocked.setBattleReady.mockResolvedValue(response(next, [step('ResolutionStarted'), step('TurnStart')]))
    director.toggleReady()
    await wait(0)
    expect(stows(director)).toEqual([])
    await drain()
    expect(fx.brewed).not.toHaveBeenCalled()
    expect(director.getSnapshot().state?.backpack.items).toHaveLength(1)
  })
})
