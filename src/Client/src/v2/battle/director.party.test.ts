// 主人公が何人もいる戦闘: 1 人で何人も動かす時と、ルーム（1 人 1 キャラで、ほかの人の行動が記録で届く）。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/battle'
import { ApiError } from '../../api/client'
import { getCurrentRun } from '../../api/runs'
import type { BattleParticipantDto, BattleReplayCardDto, BattleReplayDto, BattleReplayEffectDto, BattleReplayEntryDto, BattleStateDto, RunSnapshotDto } from '../../api/types'
import { hpChanges, type TurnRecord } from './chronicle'
import { BattleDirector, type DirectorDeps } from './director'
import { actor, crew as battle, intent, response, step, type Seat } from './testBattle'

vi.mock('../../api/battle', () => ({
  advanceBattle: vi.fn(), autoPlayBattle: vi.fn(), createBattleCommandId: vi.fn(), editBattleBackpack: vi.fn(), endTurn: vi.fn(),
  finalizeBattle: vi.fn(), getBattle: vi.fn(), getBattleReplay: vi.fn(), playCard: vi.fn(), resolveCardChoice: vi.fn(), setBattleController: vi.fn(),
  setBattleReady: vi.fn(), setBattleTarget: vi.fn(), startBattle: vi.fn(), usePotion: vi.fn(), useTacticalSkill: vi.fn(), useUltimateSkill: vi.fn(),
}))
vi.mock('../../api/runs', () => ({ getCurrentRun: vi.fn() }))
const mocked = vi.mocked(api)
const currentRun = vi.mocked(getCurrentRun)
const se = vi.fn<DirectorDeps['sound']['se']>()


const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const drain = () => wait(12000)

function make(over: Partial<DirectorDeps> = {}) {
  const deps = {
    accountId: 'player', sound: { se, combo: vi.fn(), duck: vi.fn(), stop: vi.fn() }, motion: 'full', cardInfo: undefined, fx: null,
    onHp: vi.fn(), onReady: vi.fn(), onResolved: vi.fn(), onControl: vi.fn(), onGone: vi.fn(), ...over,
  } satisfies DirectorDeps
  return { deps, director: new BattleDirector(deps) }
}

async function opened(current: BattleStateDto, over: Partial<DirectorDeps> = {}) {
  mocked.getBattle.mockResolvedValue(current)
  const made = make(over)
  made.director.attach()
  await wait(0)
  return made
}

const handOf = (director: BattleDirector) => director.getSnapshot().state?.hand.map(({ instanceId }) => instanceId)

beforeEach(() => {
  vi.useFakeTimers()
  Object.values(mocked).forEach(fn => { if (vi.isMockFunction(fn)) fn.mockReset() })
  currentRun.mockReset()
  se.mockReset()
  mocked.createBattleCommandId.mockImplementation(kind => `id-${kind}`)
})
afterEach(() => { vi.useRealTimers() })

describe('1 人で何人も動かす戦闘', () => {
  const two = (a: Seat = {}, b: Seat = {}, over: Partial<BattleStateDto> = {}) => battle({ a: { hand: ['a1', 'a2'], ...a }, b: { hand: ['b1'], hp: 33, ...b } }, over)

  it('操作を替えると通信なしで敵の予告が切り替わり、戻しても元の記録が残る', async () => {
    const enemy = actor('e1', { intent: intent(10), intentByMember: { a: intent(7), b: intent(10) } })
    const { director } = await opened(two({}, {}, { enemies: [enemy] }), { first: 'b' })
    const power = () => director.getSnapshot().state?.enemies[0].intent?.attackSingle
    expect(power()).toBe(10)
    director.control('a')
    expect(power()).toBe(7)
    director.control('b')
    expect(power()).toBe(10)
    expect(mocked.getBattle).toHaveBeenCalledTimes(1)
  })

  it('はじめは、地図で見ていた人を操作する。いなければ先頭の人', async () => {
    const { deps, director } = await opened(two(), { first: 'b' })
    expect(handOf(director)).toEqual(['b1'])
    expect(deps.onControl).toHaveBeenLastCalledWith('b')
    expect(deps.onHp).toHaveBeenLastCalledWith({ current: 33, max: 40 })
    expect(handOf((await opened(two())).director)).toEqual(['a1', 'a2'])
  })

  it('人を替えると、手札も HP もその人の物になり、命令もその人の物として届く', async () => {
    const { deps, director } = await opened(two())
    director.control('b')
    expect(handOf(director)).toEqual(['b1'])
    expect(Object.keys(director.getSnapshot().arrivals)).toEqual(['b1'])
    expect(deps.onControl).toHaveBeenLastCalledWith('b')
    expect(deps.onHp).toHaveBeenLastCalledWith({ current: 33, max: 40 })
    mocked.playCard.mockResolvedValue(response(two({}, { hand: [], discard: ['b1'] }, { actionRevision: 8 }), [step('PlayCard', { casterInstanceId: 'h-b', cardId: 'strike' })]))
    const sent = vi.fn()
    director.subscribe(() => { director.getSnapshot().flights.filter(({ stage }) => stage === 'leave').forEach(({ burn, at }) => sent(burn, at.x)) })
    director.play('b1')
    await drain()
    expect(mocked.playCard).toHaveBeenCalledWith('player', {
      handIndex: 0, cardInstanceId: 'b1', commandId: 'id-play-card', participantId: 'b', actorInstanceId: 'h-b', expectedRevision: 7,
    })
    // 捨札（右下）へ飛んで行く: 行き先も、その人の山で決まる。
    expect(sent).toHaveBeenCalled()
    expect(sent.mock.lastCall?.[1]).toBeGreaterThan(900)
    expect(director.getSnapshot().state?.discardPile.map(({ instanceId }) => instanceId)).toEqual(['b1'])
  })

  it('READY を押すと、まだの人へ替わる。解除した時は、そのまま', async () => {
    const { director } = await opened(two())
    mocked.setBattleReady.mockResolvedValueOnce(response(two({ isReady: true }, {}, { actionRevision: 8 })))
    director.toggleReady()
    await drain()
    expect(mocked.setBattleReady).toHaveBeenLastCalledWith('player', expect.objectContaining({ participantId: 'a', isReady: true, expectedRevision: 7 }))
    expect(handOf(director)).toEqual(['b1'])
    director.control('a')
    expect(director.canAct()).toBe(false)
    mocked.setBattleReady.mockResolvedValueOnce(response(two({}, {}, { actionRevision: 9 })))
    director.toggleReady()
    await drain()
    expect(mocked.setBattleReady).toHaveBeenLastCalledWith('player', expect.objectContaining({ participantId: 'a', isReady: false, expectedRevision: 8 }))
    expect(handOf(director)).toEqual(['a1', 'a2'])
  })

  it('全員を READY にする時は、今の人を最後に、前の返事の版を付けて送る', async () => {
    const { director } = await opened(two())
    mocked.setBattleReady
      .mockResolvedValueOnce(response(two({}, { isReady: true }, { actionRevision: 8 })))
      .mockResolvedValueOnce(response(two({ hand: ['a3'] }, { hand: ['b2'] }, { turn: 2, actionRevision: 11 }), [step('ResolutionStarted'), step('TurnStart')]))
    director.readyAll()
    await drain()
    expect(mocked.setBattleReady.mock.calls.map(([, { participantId, isReady, expectedRevision }]) => [participantId, isReady, expectedRevision])).toEqual([['b', true, 7], ['a', true, 8]])
    expect(handOf(director)).toEqual(['a3'])
  })

  it('AUTO の後も、まだの人へ替わる', async () => {
    const { director } = await opened(two())
    mocked.autoPlayBattle.mockResolvedValue(response(two({ isReady: true }, {}, { actionRevision: 8 })))
    director.auto()
    await drain()
    expect(mocked.autoPlayBattle).toHaveBeenCalledWith('player', { participantId: 'a', commandId: 'id-auto' })
    expect(handOf(director)).toEqual(['b1'])
  })

  it('操作していた人が倒れたら、動かせる人へ替わる。倒れた人は選べない', async () => {
    const { director } = await opened(two())
    mocked.setBattleReady.mockResolvedValue(response(two({ hp: 0 }, {}, { turn: 2, actionRevision: 9 }), [step('ResolutionStarted'), step('TurnStart')]))
    director.toggleReady()
    await drain()
    expect(handOf(director)).toEqual(['b1'])
    director.control('a')
    expect(handOf(director)).toEqual(['b1'])
  })

  it('CPU に任せた人を選ぶと、手動に戻してから、その人に替わる', async () => {
    const { director } = await opened(two({}, { controllerKind: 'Cpu' }))
    mocked.setBattleController.mockResolvedValue(response(two({}, {}, { actionRevision: 8 })))
    director.control('b')
    await drain()
    expect(mocked.setBattleController).toHaveBeenCalledWith('player', { participantId: 'b', controllerKind: 'Human', commandId: 'id-controller' })
    expect(handOf(director)).toEqual(['b1'])
  })

  it('全員が CPU の時だけ、ボタンでターンを進める', async () => {
    const mixed = await opened(two())
    mixed.director.advance()
    expect(mocked.advanceBattle).not.toHaveBeenCalled()
    const { director } = await opened(two({ controllerKind: 'Cpu' }, { controllerKind: 'Cpu' }))
    mocked.advanceBattle.mockResolvedValue(response(two({ controllerKind: 'Cpu' }, { controllerKind: 'Cpu' }, { turn: 2, actionRevision: 9 }), [step('ResolutionStarted'), step('TurnStart')]))
    director.advance()
    await drain()
    expect(mocked.advanceBattle).toHaveBeenCalledTimes(1)
    expect(director.getSnapshot().state?.turn).toBe(2)
  })
})

describe('ルームの戦闘', () => {
  const room = { me: 'b', nameOf: (id: string) => `${id}さん` }
  const now = (a: Seat = {}, b: Seat = {}, over: Partial<BattleStateDto> = {}) => battle({ a: { hand: ['a1', 'a2'], ...a }, b: { hand: ['b1', 'b2'], ...b } }, over)
  const slash: BattleReplayCardDto = {
    cardInstanceId: 'a1', definitionId: 'strike', displayName: '鼓舞', cardType: 'Skill', rarity: 'Common', isUpgraded: false,
    originalCost: 1, currentCost: 1, paidCost: 1, description: '', costChanges: [],
  }
  const entry = (sequence: number, over: Partial<BattleReplayEntryDto> = {}): BattleReplayEntryDto => ({
    sequence, turn: 1, commandId: `theirs-${sequence}`, kind: 'playCard', viewKind: 'action', participantId: 'a', actorInstanceId: 'h-a', revisionBefore: 7, revisionAfter: 8,
    card: slash, targetActorInstanceIds: [], effects: [], intents: [], feedChanges: [], isResolution: false, note: null, stateBefore: now(),
    stateAfter: now({ hand: ['a2'], discard: ['a1'] }, {}, { actionRevision: 8 }), ...over,
  })
  const effect = (kind: string, targetActorInstanceId: string, amount: number): BattleReplayEffectDto => ({
    kind, sourceActorInstanceId: 'h-a', targetParticipantId: null, targetActorInstanceId, amount, statusId: null, description: null,
  })
  const log = (entries: BattleReplayEntryDto[] = [], latestSequence = entries.at(-1)?.sequence ?? 3): BattleReplayDto => ({
    fromSequenceExclusive: 0, latestSequence, returnedThroughSequence: latestSequence, turn: null, participantId: null, actorInstanceId: null, feedState: 'live',
    isReady: false, isComplete: false, participantFeeds: [], entries,
  })
  const run = (activeBattle: unknown = null) => ({ run: { activeBattle } }) as unknown as RunSnapshotDto

  /** 途中の戦闘に入った所（ここまでの記録は 3 番まで）。 */
  async function joined(current = now({}, {}, { turn: 1 }), over: Partial<DirectorDeps> = {}) {
    mocked.getBattleReplay.mockResolvedValue(log())
    const made = await opened({ ...current, participants: current.participants?.map(seat => ({ ...seat, playHistoryThisTurn: [{}] as unknown as BattleParticipantDto['playHistoryThisTurn'] })) }, { room, ...over })
    await wait(0)
    mocked.getBattleReplay.mockReset()
    return made
  }

  it('操作するのは自分の席だけ。版は付けずに送る（ほかの人の行動で進んでいても、受け付けてもらう）', async () => {
    const { deps, director } = await joined()
    expect(handOf(director)).toEqual(['b1', 'b2'])
    expect(deps.onControl).toHaveBeenLastCalledWith('b')
    director.control('a')
    expect(handOf(director)).toEqual(['b1', 'b2'])
    mocked.playCard.mockResolvedValue(response(now({}, { hand: ['b2'] }, { actionRevision: 8 }), []))
    director.play('b1')
    await drain()
    expect(mocked.playCard).toHaveBeenCalledWith('player', { handIndex: 0, cardInstanceId: 'b1', commandId: 'id-play-card', participantId: 'b', actorInstanceId: 'h-b' })
  })

  it('ほかの人が先に始めた戦闘でも、まだ誰も動いていなければ、始まりの演出から見せる', async () => {
    mocked.getBattleReplay.mockResolvedValue(log())
    const { director } = await opened(now(), { room })
    expect(mocked.startBattle).not.toHaveBeenCalled()
    await wait(500)
    expect(director.getSnapshot().banner?.kind).toBe('start')
    await drain()
    expect(handOf(director)).toEqual(['b1', 'b2'])
    expect(director.getSnapshot()).toMatchObject({ busy: false, banner: null })
  })

  it('ほかの人の札は、使った人の頭の上に小さく、名前を添えて出す。その間も操作は止めない', async () => {
    const { director } = await joined(undefined, { overHead: () => ({ x: 200, y: 300 }) })
    mocked.getBattleReplay.mockResolvedValue(log([entry(4)]))
    mocked.getBattle.mockResolvedValue(now({ hand: ['a2'], discard: ['a1'] }, {}, { actionRevision: 8 }))
    se.mockClear()
    director.signal(4)
    await wait(1)
    expect(mocked.getBattleReplay).toHaveBeenCalledWith('player', { afterSequence: 3 })
    const { flights, busy, playing } = director.getSnapshot()
    expect(flights).toMatchObject([{ caption: 'aさん', hides: null, at: { x: 200, y: 300 } }])
    expect(flights[0].at.s).toBeLessThan(0.8)
    expect({ busy, playing }).toEqual({ busy: false, playing: 'remote' })
    expect(se).toHaveBeenCalledWith('cardPlay', { volume: 0.55 })
    expect(director.canAct()).toBe(true)
    await drain()
    expect(director.getSnapshot()).toMatchObject({ flights: [], playing: null })
    expect(handOf(director)).toEqual(['b1', 'b2'])
    expect(director.getSnapshot().state?.participants?.[0].hand.map(({ instanceId }) => instanceId)).toEqual(['a2'])
  })

  it('自分が受けた物は、流すのを待たずに知らせて、しばらくで消す', async () => {
    const { director } = await joined()
    const after = now({ hand: ['a2'] }, { energy: 4 }, { actionRevision: 8 })
    mocked.getBattleReplay.mockResolvedValue(log([entry(4, { targetActorInstanceIds: ['h-b'], effects: [effect('GainEnergy', 'h-b', 1)], stateAfter: after })]))
    mocked.getBattle.mockResolvedValue(after)
    director.signal(4)
    await wait(1)
    expect(director.getSnapshot().received.map(({ text }) => text)).toEqual(['aさんの「鼓舞」を受けた'])
    await drain()
    expect(director.getSnapshot().received).toEqual([])
    expect(director.getSnapshot().state?.energy).toBe(4)
  })

  it('流している間に操作したら、残りは打ち切って、最新の状態からその操作を先に通す', async () => {
    const { director } = await joined()
    const second = now({ hand: [] }, {}, { actionRevision: 9 })
    mocked.getBattleReplay.mockResolvedValueOnce(log([entry(4), entry(5, { stateBefore: now({}, {}, { actionRevision: 8 }), stateAfter: second, revisionAfter: 9 })])).mockResolvedValue(log([], 5))
    mocked.playCard.mockResolvedValue(response(now({ hand: [] }, { hand: ['b2'] }, { actionRevision: 10 }), []))
    mocked.getBattle.mockResolvedValue(now({ hand: [] }, { hand: ['b2'] }, { actionRevision: 10 }))
    director.signal(5)
    await wait(60)
    expect(mocked.playCard).not.toHaveBeenCalled()
    director.play('b1')
    await wait(20)
    expect(mocked.playCard).toHaveBeenCalledTimes(1)
    expect(director.getSnapshot().state?.participants?.[0].hand).toEqual([])
    await drain()
    expect(handOf(director)).toEqual(['b2'])
    expect(director.getSnapshot()).toMatchObject({ busy: false, playing: null, flights: [] })
  })

  it('自分の命令から生まれた記録は、返事でもう流しているので、流し直さない', async () => {
    const { director } = await joined()
    mocked.playCard.mockResolvedValue(response(now({}, { hand: ['b2'] }, { actionRevision: 8 }), []))
    director.play('b1')
    await drain()
    const seen = vi.fn()
    director.subscribe(() => { seen(director.getSnapshot().flights.length) })
    mocked.getBattleReplay.mockResolvedValue(log([entry(4, { commandId: 'id-play-card', participantId: 'b', actorInstanceId: 'h-b' })]))
    mocked.getBattle.mockResolvedValue(now({}, { hand: ['b2'] }, { actionRevision: 8 }))
    director.signal(4)
    await drain()
    expect(seen.mock.calls.every(([count]) => count === 0)).toBe(true)
    expect(handOf(director)).toEqual(['b2'])
  })

  it('ほかの人の READY で解決したターンは、最後まで流す。前のターンの記録にも入る', async () => {
    const { director } = await joined(now({}, { isReady: true }))
    const next = now({ hand: ['a3'] }, { hand: ['b3'] }, { turn: 2, actionRevision: 9 })
    const resolved = entry(5, {
      kind: 'resolveTurn', viewKind: 'resolution', isResolution: true, participantId: null, actorInstanceId: null, card: null, revisionAfter: 9,
      effects: [effect('ResolutionStarted', 'h-a', 0), { ...effect('DealDamage', 'h-b', 6), sourceActorInstanceId: 'e1', actualHpLoss: 6, blockedAmount: 0, hitIndex: 0 }], stateBefore: now({}, { isReady: true }), stateAfter: next,
    })
    mocked.getBattleReplay.mockResolvedValue(log([resolved]))
    mocked.getBattle.mockResolvedValue(next)
    director.signal(5)
    await wait(1)
    expect(director.getSnapshot()).toMatchObject({ busy: true, playing: 'turn' })
    await drain()
    expect(handOf(director)).toEqual(['b3'])
    expect(director.getSnapshot()).toMatchObject({ busy: false, playing: null, record: { turn: 1 } })
    expect(hpChanges(director.getSnapshot().record as TurnRecord)).toEqual({ 'h-b': -6 })
  })

  it('自分の READY の返事より先に知らせが届いても、解決したターンの出来事を 2 度は書かない', async () => {
    const { director } = await joined(now({ isReady: true }))
    const next = now({ hand: ['a3'] }, { hand: ['b3'] }, { turn: 2, actionRevision: 9 })
    let answer = (_: ReturnType<typeof response>) => { void _ }
    mocked.setBattleReady.mockReturnValue(new Promise(resolve => { answer = resolve }))
    const resolution = { kind: 'resolveTurn', viewKind: 'resolution', isResolution: true, participantId: null, actorInstanceId: null, card: null } as const
    const resolved = entry(5, {
      ...resolution, commandId: 'id-ready:resolution', revisionAfter: 9,
      effects: [{ ...effect('DealDamage', 'h-b', 6), sourceActorInstanceId: 'e1', actualHpLoss: 6, blockedAmount: 0, hitIndex: 0 }],
      stateBefore: now({ isReady: true }, { isReady: true }), stateAfter: next,
    })
    mocked.getBattleReplay.mockResolvedValueOnce(log([resolved])).mockResolvedValue(log([], 5))
    mocked.getBattle.mockResolvedValue(next)
    director.toggleReady()
    director.signal(5)
    await wait(200)
    answer(response(next, [
      step('ResolutionStarted'),
      step('DealDamage', { casterInstanceId: 'e1', targetInstanceId: 'h-b', amount: 6, actualHpLoss: 6, blockedAmount: 0, hitIndex: 0 }),
      step('TurnStart'),
    ]))
    await drain()
    expect(handOf(director)).toEqual(['b3'])
    expect(hpChanges(director.getSnapshot().record as TurnRecord)).toEqual({ 'h-b': -6 })
    // 次のターンの記録にも、混ざっていない。
    const third = now({}, {}, { turn: 3, actionRevision: 11 })
    mocked.getBattleReplay.mockResolvedValue(log([entry(8, { ...resolution, turn: 2, commandId: 'theirs:resolution', revisionAfter: 11, stateBefore: next, stateAfter: third })]))
    mocked.getBattle.mockResolvedValue(third)
    director.signal(8)
    await drain()
    expect(director.getSnapshot().record).toMatchObject({ turn: 2 })
    expect(hpChanges(director.getSnapshot().record as TurnRecord)).toEqual({})
  })

  it('つなぎ直した時は、番号が無くても、見ていない分と状態を取り直す', async () => {
    const { director } = await joined()
    mocked.getBattleReplay.mockResolvedValue(log([], 3))
    mocked.getBattle.mockResolvedValue(now({}, { hand: ['b2'] }, { actionRevision: 8 }))
    director.signal()
    await drain()
    expect(mocked.getBattleReplay).toHaveBeenCalledWith('player', { afterSequence: 3 })
    expect(handOf(director)).toEqual(['b2'])
  })

  it('行動の記録を見ている間は、ほかの人の行動を流さず、状態だけを合わせる。戻っても、流し直さない', async () => {
    const { director } = await joined()
    director.lookAway()
    const seen = vi.fn()
    director.subscribe(() => { seen(director.getSnapshot().flights.length, director.getSnapshot().playing) })
    const after = now({ hand: ['a2'], isReady: true }, {}, { actionRevision: 9 })
    mocked.getBattle.mockResolvedValue(after)
    director.signal(4)
    await drain()
    expect(mocked.getBattleReplay).not.toHaveBeenCalled()
    expect(director.getSnapshot()).toMatchObject({ called: false, playing: null })
    expect(director.getSnapshot().state?.participants?.[0]).toMatchObject({ isReady: true })
    mocked.getBattleReplay.mockResolvedValue(log([entry(4)]))
    director.lookBack()
    await drain()
    expect(mocked.getBattleReplay).toHaveBeenCalledWith('player', { afterSequence: 3 })
    expect(seen.mock.calls.every(([flights, playing]) => flights === 0 && playing === null)).toBe(true)
    // その後の行動は、また流す。
    mocked.getBattleReplay.mockResolvedValue(log([entry(5, { stateBefore: after, stateAfter: now({ hand: [] }, {}, { actionRevision: 10 }), revisionAfter: 10 })], 5))
    mocked.getBattle.mockResolvedValue(now({ hand: [] }, {}, { actionRevision: 10 }))
    director.signal(5)
    await wait(1)
    expect(director.getSnapshot()).toMatchObject({ playing: 'remote', flights: [{ caption: 'aさん' }] })
    await drain()
  })

  it('行動の記録を見ている間にターンが解決したら、知らせる。戻ると、解決だけを流す', async () => {
    const before = now({}, { isReady: true })
    const { director } = await joined(before)
    director.lookAway()
    const next = now({ hand: ['a3'] }, { hand: ['b3'] }, { turn: 2, actionRevision: 10 })
    mocked.getBattle.mockResolvedValue(next)
    director.signal(5)
    await wait(1)
    expect(director.getSnapshot()).toMatchObject({ called: true, playing: null })
    expect(director.getSnapshot().state?.turn).toBe(1)
    mocked.getBattleReplay.mockResolvedValue(log([entry(4), entry(5, {
      kind: 'resolveTurn', viewKind: 'resolution', isResolution: true, participantId: null, actorInstanceId: null, card: null, revisionAfter: 10,
      effects: [effect('ResolutionStarted', 'h-a', 0)], stateBefore: before, stateAfter: next,
    })], 5))
    const captions = new Set<string | undefined>()
    director.subscribe(() => { director.getSnapshot().flights.forEach(({ caption }) => captions.add(caption)) })
    director.lookBack()
    await wait(1)
    expect(director.getSnapshot()).toMatchObject({ called: false, playing: 'turn' })
    await drain()
    expect(handOf(director)).toEqual(['b3'])
    expect(captions).not.toContain('aさん')
  })

  it('取ってきた状態が、見た記録より先へ進んでいたら、記録を取り直して流す', async () => {
    const { director } = await joined()
    mocked.getBattleReplay.mockResolvedValueOnce(log([entry(4)])).mockResolvedValueOnce(log([entry(5, { revisionAfter: 9, stateAfter: now({ hand: [] }, {}, { actionRevision: 9 }) })])).mockResolvedValue(log([], 5))
    mocked.getBattle.mockResolvedValue(now({ hand: [] }, {}, { actionRevision: 9 }))
    se.mockClear()
    director.signal(4)
    await drain()
    expect(se.mock.calls.filter(([cue]) => cue === 'cardPlay')).toHaveLength(2)
    expect(director.getSnapshot().state?.participants?.[0].hand).toEqual([])
  })

  it('決着をほかの人が先に受け取っていたら、その後のランへ進む。ランごと終わっていたら、部屋の知らせを待つ', async () => {
    const won = now({}, {}, { outcome: 'Victory' })
    const after = run()
    mocked.finalizeBattle.mockRejectedValue(new ApiError(409, ''))
    currentRun.mockResolvedValue(after)
    const victory = await joined(won)
    await drain()
    expect(victory.deps.onResolved).toHaveBeenCalledExactlyOnceWith(after)
    expect(victory.deps.onGone).not.toHaveBeenCalled()
    currentRun.mockResolvedValue(null)
    const lost = await joined(now({}, {}, { outcome: 'Defeat' }))
    await drain()
    expect(lost.deps.onResolved).not.toHaveBeenCalled()
    expect(lost.deps.onGone).toHaveBeenCalledOnce()
    expect(lost.director.getSnapshot()).toMatchObject({ trouble: null, banner: { kind: 'defeat' } })
  })

  it('知らせを受けた時に戦闘がもう無ければ、勝ちの幕を出して、その後のランへ進む', async () => {
    const { deps, director } = await joined()
    const after = run()
    mocked.getBattleReplay.mockRejectedValue(new ApiError(404, ''))
    currentRun.mockResolvedValue(after)
    director.signal(9)
    await wait(600)
    expect(director.getSnapshot().banner?.kind).toBe('victory')
    await drain()
    expect(deps.onResolved).toHaveBeenCalledExactlyOnceWith(after)
    expect(mocked.finalizeBattle).not.toHaveBeenCalled()
  })

  it('戦いの途中でランごと終わっていたら（ホストが旅をあきらめた時など）、見せる物はもう無いと伝える', async () => {
    const { deps, director } = await joined()
    mocked.getBattleReplay.mockRejectedValue(new ApiError(404, ''))
    currentRun.mockResolvedValue(null)
    director.signal()
    await drain()
    expect(deps.onGone).toHaveBeenCalledOnce()
    expect(deps.onResolved).not.toHaveBeenCalled()
  })
})
