import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import * as api from '../../api/battle'
import type { BattleActionResponseDto, BattleReplayEntryDto, BattleStateDto, RunSnapshotDto } from '../../api/types'
import { BattleDirector, destinationOf, isResolving, isStalled, type DirectorDeps } from './director'
import { actor, card, intent, participant, response, state, step } from './testBattle'

vi.mock('../../api/battle', () => ({
  advanceBattle: vi.fn(), autoPlayBattle: vi.fn(), createBattleCommandId: (kind: string) => `id-${kind}`, editBattleBackpack: vi.fn(), endTurn: vi.fn(),
  finalizeBattle: vi.fn(), getBattle: vi.fn(), getBattleReplay: vi.fn(), playCard: vi.fn(), resolveCardChoice: vi.fn(), setBattleController: vi.fn(),
  setBattleReady: vi.fn(), setBattleTarget: vi.fn(), startBattle: vi.fn(), usePotion: vi.fn(), useTacticalSkill: vi.fn(), useUltimateSkill: vi.fn(),
}))
const mocked = vi.mocked(api)

/** 主人公の席まで入った状態。 */
function battle(over: Partial<BattleStateDto> = {}, seat: Parameters<typeof participant>[1] = {}): BattleStateDto {
  const base = state({ actionRevision: 7, hand: [card('a'), card('b')], ...over })
  return { ...base, participants: [participant(base, seat)] }
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
/** 待っている拍がすべて流れ終わるまで。 */
const drain = () => wait(12000)

function make(over: Partial<DirectorDeps> = {}) {
  const deps = {
    accountId: 'player', sound: { se: vi.fn(), combo: vi.fn(), duck: vi.fn(), stop: vi.fn() }, motion: 'full', cardInfo: undefined, fx: null,
    onHp: vi.fn(), onReady: vi.fn(), onResolved: vi.fn(), ...over,
  } satisfies DirectorDeps
  return { deps, director: new BattleDirector(deps) }
}

/** 進行中の戦闘を開いた所。 */
async function opened(current: BattleStateDto, over: Partial<DirectorDeps> = {}) {
  mocked.getBattle.mockResolvedValue(current)
  const made = make(over)
  made.director.attach()
  await wait(0)
  return made
}

/** 自分で返事を返せる約束。 */
function pending<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

beforeEach(() => {
  vi.useFakeTimers()
  Object.values(mocked).forEach(fn => { if (vi.isMockFunction(fn)) fn.mockReset() })
})
afterEach(() => { vi.useRealTimers() })

describe('戦闘を開く', () => {
  it('続きの戦闘は、始め直さずにそのまま出す。付け直しても読み込みは 1 度', async () => {
    const { deps, director } = make()
    mocked.getBattle.mockResolvedValue(battle())
    director.attach()
    director.detach()
    director.attach()
    await wait(0)
    expect(mocked.getBattle).toHaveBeenCalledTimes(1)
    expect(mocked.startBattle).not.toHaveBeenCalled()
    expect(deps.onReady).toHaveBeenCalledTimes(1)
    expect(deps.onHp).toHaveBeenLastCalledWith({ current: 40, max: 40 })
    expect(director.getSnapshot()).toMatchObject({ busy: false, trouble: null })
    expect(director.canAct()).toBe(true)
  })

  it('新しい戦闘は、名乗りの後で手札を配る', async () => {
    mocked.getBattle.mockResolvedValue(null)
    mocked.startBattle.mockResolvedValue(response(battle()))
    const { deps, director } = make()
    director.attach()
    await wait(0)
    expect(deps.onReady).toHaveBeenCalledTimes(1)
    expect(director.getSnapshot().state?.hand).toEqual([])
    await wait(500)
    expect(director.getSnapshot().banner?.kind).toBe('start')
    await drain()
    expect(director.getSnapshot().state?.hand.map(c => c.instanceId)).toEqual(['a', 'b'])
    expect(director.getSnapshot()).toMatchObject({ busy: false, banner: null, playing: null })
  })

  it('登場は、味方から敵へ順に、光のドットが集まって姿になる。倒れている者は出さない', async () => {
    mocked.getBattle.mockResolvedValue(null)
    mocked.startBattle.mockResolvedValue(response(battle({ enemies: [actor('e1'), actor('e2', { slotIndex: 1, currentHp: 0 }), actor('e3', { slotIndex: 2 })] })))
    const { deps, director } = make()
    director.attach()
    await wait(0)
    const { cues } = director.getSnapshot()
    expect(Object.keys(cues)).toEqual(['hero', 'e1', 'e3'])
    const arrivals = Object.values(cues).map(({ hit }) => hit)
    expect(arrivals.every(cue => cue?.kind === 'arrive')).toBe(true)
    const starts = arrivals.map(cue => cue?.contactMs ?? 0)
    expect(starts).toEqual([...starts].sort((a, b) => a - b))
    expect(new Set(starts).size).toBe(3)
    expect(deps.sound.se).toHaveBeenCalledWith('gather')
    await drain()
    expect(Object.values(director.getSnapshot().cues).every(({ act, hit }) => !act && !hit)).toBe(true)
  })

  describe('場の札', () => {
    const storm: Partial<BattleStateDto> = { fieldId: 'thunderstorm', allies: [actor('hero', { definitionId: 'hero', charge: 1 })] }
    const charged = step('ChargeGained', { targetInstanceId: 'hero', amount: 1 })
    /** 段が替わった時刻（戦闘を開いてから。0.05 秒きざみ）。 */
    async function calls(director: BattleDirector, ms = 5000) {
      const seen: [string | null, number][] = []
      for (let at = 0; at <= ms; at += 50) {
        const { fieldCall } = director.getSnapshot()
        if (seen.length === 0 || seen.at(-1)![0] !== fieldCall) seen.push([fieldCall, at])
        await wait(50)
      }
      return seen
    }
    function begin(over: Partial<BattleStateDto>, steps: Parameters<typeof response>[1] = []) {
      mocked.getBattle.mockResolvedValue(null)
      mocked.startBattle.mockResolvedValue({ ...response(battle(over), steps), initialState: battle(over) })
      const made = make()
      made.director.attach()
      return made
    }

    it('「敵が現れた」の幕が下りてから真ん中に出て、2 秒以内に左上へ収まる', async () => {
      const { director } = begin(storm)
      await wait(0)
      const seen = await calls(director)
      expect(seen.map(([call]) => call)).toEqual(['wait', 'center', 'settle', null])
      const [, center, , home] = seen.map(([, at]) => at)
      // 幕は 460ms に出て、1350ms で下りる。
      expect(center).toBeGreaterThanOrEqual(460 + 1350)
      expect(home - center).toBeLessThanOrEqual(2000)
    })

    it('後に見せる物が無ければ、待たずに操作できる。あれば、読む間だけ待って、動いている間に見せる', async () => {
      const quiet = begin(storm)
      await wait(1900)
      expect(quiet.director.getSnapshot()).toMatchObject({ fieldCall: 'center', busy: false, playing: null })
      expect(quiet.director.canAct()).toBe(true)

      const { director } = begin(storm, [charged])
      await wait(1900)
      expect(director.getSnapshot()).toMatchObject({ fieldCall: 'center', busy: true, floats: [] })
      await wait(1400)
      expect(director.getSnapshot().fieldCall).toBe('settle')
      expect(director.getSnapshot().floats).toHaveLength(1)
    })

    it('場の無い戦い・続きの戦闘では出さない。演出を省略したら、すぐ左上', async () => {
      const { director } = begin({})
      await wait(0)
      expect(await calls(director)).toEqual([[null, 0]])

      const again = await opened(battle(storm))
      expect(again.director.getSnapshot().fieldCall).toBeNull()

      const skipped = begin(storm, [charged])
      await wait(1900)
      expect(skipped.director.getSnapshot().fieldCall).toBe('center')
      skipped.director.skip()
      expect(await calls(skipped.director)).toEqual([[null, 0]])
      expect(skipped.director.canAct()).toBe(true)
    })
  })

  it('読み込めない時は知らせて、やり直せる', async () => {
    mocked.getBattle.mockRejectedValueOnce(new ApiError(500, ''))
    const { director } = make()
    director.attach()
    await wait(0)
    expect(director.getSnapshot().trouble).toBe('load')
    mocked.getBattle.mockResolvedValue(battle())
    director.retry()
    await wait(0)
    expect(director.getSnapshot()).toMatchObject({ trouble: null, busy: false })
    expect(director.getSnapshot().state?.hand).toHaveLength(2)
  })
})

describe('カードを使う', () => {
  const after = battle({ hand: [card('b')], discardPile: [card('a')], energy: 2, allies: [actor('hero', { definitionId: 'hero', intent: intent(7) })] })
  const played: BattleActionResponseDto = response(after, [
    step('PlayCard', { casterInstanceId: 'hero', cardId: 'strike', comboCountAfter: 1 }),
    step('GainAttack', { casterInstanceId: 'hero', amount: 7, note: 'single;card' }),
  ])

  it('並びの番号・札の ID・状態の版を付けて送り、札は中央を通って捨札へ行く', async () => {
    const { deps, director } = await opened(battle())
    mocked.playCard.mockResolvedValue(played)
    director.play('a')
    expect(director.getSnapshot().flights).toMatchObject([{ hides: 'a', stage: 'rise' }])
    await wait(1)
    expect(mocked.playCard).toHaveBeenCalledWith('player', {
      handIndex: 0, cardInstanceId: 'a', commandId: 'id-play-card', participantId: 'p1', actorInstanceId: 'hero', expectedRevision: 7,
    })
    await drain()
    expect(deps.sound.combo).toHaveBeenCalledWith(1)
    expect(director.getSnapshot()).toMatchObject({ busy: false, flights: [], floats: [], beat: null })
    expect(director.getSnapshot().state?.discardPile.map(c => c.instanceId)).toEqual(['a'])
  })

  it('除外された札は、その場で崩れて消える', async () => {
    const fx = { beat: vi.fn(), death: vi.fn(), burn: vi.fn() }
    const { deps, director } = await opened(battle(), { fx })
    mocked.playCard.mockResolvedValue(response(battle({ hand: [card('b')], exhaustPile: [card('a')] }), [step('PlayCard', { casterInstanceId: 'hero', cardId: 'strike' })]))
    director.play('a')
    await drain()
    expect(fx.burn).toHaveBeenCalledTimes(1)
    expect(deps.sound.se).toHaveBeenCalledWith('remove', expect.anything())
    expect(director.getSnapshot().flights).toEqual([])
  })

  it('エナジーが足りないカードは、送らずに理由を出す', async () => {
    const { director } = await opened(battle({ energy: 0 }))
    director.play('a')
    await drain()
    expect(mocked.playCard).not.toHaveBeenCalled()
    expect(director.getSnapshot().notice?.text).toBe('エナジー不足 0/1')
  })

  it('サーバーが断ったら、知らせて最新の状態を取り直す', async () => {
    const { director } = await opened(battle())
    mocked.playCard.mockRejectedValue(new ApiError(409, ''))
    mocked.getBattle.mockResolvedValue(battle({ energy: 1 }))
    director.play('a')
    await drain()
    expect(director.getSnapshot().notice?.text).toBe('カードを使えませんでした。最新の状態に戻しました。')
    expect(director.getSnapshot()).toMatchObject({ busy: false, flights: [] })
    expect(director.getSnapshot().state?.energy).toBe(1)
  })

  it('返事を待つ間に押した次のカードは、前の見せ場を切り上げて続けて使う', async () => {
    const { director } = await opened(battle())
    const first = pending<BattleActionResponseDto>()
    mocked.playCard.mockReturnValueOnce(first.promise)
    director.play('a')
    await wait(50)
    director.play('b')
    expect(mocked.playCard).toHaveBeenCalledTimes(1)
    const last = battle({ hand: [], discardPile: [card('a'), card('b')], energy: 1 })
    mocked.playCard.mockResolvedValueOnce(response(last, [step('PlayCard', { casterInstanceId: 'hero', cardId: 'strike' })]))
    first.resolve(played)
    await wait(260)
    expect(mocked.playCard).toHaveBeenCalledTimes(2)
    expect(mocked.playCard.mock.calls[1][1]).toMatchObject({ handIndex: 0, cardInstanceId: 'b' })
    await drain()
    expect(director.getSnapshot().state?.hand).toEqual([])
  })

  it('狙った敵を先に対象へ変えてから使う', async () => {
    const { director } = await opened(battle())
    mocked.setBattleTarget.mockResolvedValue(battle({ targetEnemyIndex: 1, actionRevision: 8 }))
    mocked.playCard.mockResolvedValue(played)
    director.play('a', { targetId: 'e2' })
    await drain()
    expect(mocked.setBattleTarget).toHaveBeenCalledWith('player', expect.objectContaining({ side: 'Enemy', slotIndex: 1 }))
    expect(mocked.playCard.mock.calls[0][1]).toMatchObject({ expectedRevision: 8 })
  })
})

describe('ターンの解決', () => {
  const next = battle({
    turn: 2, hand: [card('c')], allies: [actor('hero', { definitionId: 'hero', currentHp: 34 })], discardPile: [card('a'), card('b')],
  })
  const resolved = response(next, [
    step('ResolutionStarted'),
    step('AttackFire', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 6, hitIndex: 0 }),
    step('DealDamage', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 6, actualHpLoss: 6, blockedAmount: 0, hitIndex: 0, damageType: 'Attack' }),
    step('TurnStart'),
  ])

  it('解決を流している間は操作を受けず、AUTO だけ予約できる', async () => {
    const { director } = await opened(battle())
    mocked.setBattleReady.mockResolvedValue(resolved)
    director.toggleReady()
    await wait(100)
    expect(director.getSnapshot().playing).toBe('turn')
    director.play('a')
    director.auto()
    expect(director.getSnapshot().autoReserved).toBe(true)
    director.auto()
    expect(director.getSnapshot().autoReserved).toBe(false)
    await drain()
    expect(mocked.playCard).not.toHaveBeenCalled()
    expect(mocked.autoPlayBattle).not.toHaveBeenCalled()
    expect(director.getSnapshot().state).toMatchObject({ turn: 2 })
    expect(director.getSnapshot().state?.allies[0].currentHp).toBe(34)
  })

  it('予約した AUTO は、解決が終わってから 1 度だけ動く', async () => {
    const { director } = await opened(battle())
    mocked.setBattleReady.mockResolvedValue(resolved)
    mocked.autoPlayBattle.mockResolvedValue(response(battle({ turn: 2, hand: [] }, { isReady: true })))
    director.toggleReady()
    await wait(100)
    director.auto()
    await drain()
    expect(mocked.autoPlayBattle).toHaveBeenCalledTimes(1)
    expect(director.getSnapshot()).toMatchObject({ autoReserved: false, busy: false })
  })

  it('演出を省略すると、すぐに確定した結果になる', async () => {
    const { director } = await opened(battle())
    mocked.setBattleReady.mockResolvedValue(resolved)
    director.toggleReady()
    await wait(100)
    expect(director.getSnapshot().playing).toBe('turn')
    director.skip()
    await wait(1)
    expect(director.getSnapshot()).toMatchObject({ busy: false, beat: null })
    expect(director.getSnapshot().state?.turn).toBe(2)
  })
})

describe('前のターンの記録', () => {
  const bell = { kind: 'RelicEffect', definitionId: 'bell', actorInstanceId: 'hero', ownerInstanceId: 'hero', ownerSlot: 0, instanceId: null, moveId: null, effectIndex: 0, scope: null }
  const gauge = step('ComboGaugeChanged', { casterInstanceId: 'hero', amount: 1, note: 'remaining=1', source: bell })
  const hit = step('DealDamage', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 6, actualHpLoss: 6, blockedAmount: 0, hitIndex: 0, source: { ...bell, kind: 'CardEffect', definitionId: 'slam', actorInstanceId: 'e1' } })
  const turn = (to: number) => response(battle({ turn: to, actionRevision: 9 }), [step('ResolutionStarted'), hit, step('TurnStart')])
  /** 記録に入った、元の名前。 */
  const causes = (director: BattleDirector) => {
    const { record } = director.getSnapshot()
    return typeof record === 'string' ? record : record.chains.map(chain => `${chain.phase} ${chain.cause.id}`)
  }

  it('自分の操作とターンの解決を合わせて 1 ターン分にし、流し終わってから見せる', async () => {
    const { director } = await opened(battle())
    expect(causes(director)).toBe('first')
    mocked.playCard.mockResolvedValue(response(battle({ hand: [card('b')], discardPile: [card('a')], actionRevision: 8 }), [step('PlayCard', { casterInstanceId: 'hero', cardId: 'strike' }), gauge]))
    director.play('a')
    await drain()
    expect(causes(director)).toBe('first')
    mocked.setBattleReady.mockResolvedValue(turn(2))
    director.toggleReady()
    await wait(100)
    expect(director.getSnapshot().playing).toBe('turn')
    expect(causes(director)).toBe('first')
    await drain()
    expect(causes(director)).toEqual(['plan bell', 'end slam'])
    expect(director.getSnapshot().record).toMatchObject({ turn: 1, gap: 'reload' })
    // 次のターンの記録に、前のターンの分は残らない。
    mocked.setBattleReady.mockResolvedValue(turn(3))
    director.toggleReady()
    await drain()
    expect(causes(director)).toEqual(['end slam'])
    expect(director.getSnapshot().record).toMatchObject({ turn: 2, gap: null })
  })

  it('演出を省略しても、記録は欠けない。AUTO が使った札も入る', async () => {
    const { director } = await opened(battle())
    const entry = {
      sequence: 1, turn: 1, commandId: 'c', kind: 'useCharacterSkill' as const, viewKind: 'action' as const, participantId: 'p1', actorInstanceId: 'hero', revisionBefore: 7, revisionAfter: 8, card: null,
      ability: { definitionId: 'tactical', name: '型', kind: 'tactical' }, targetActorInstanceIds: [], intents: [], feedChanges: [], isResolution: false, note: null, stateBefore: battle(), stateAfter: battle(),
      effects: [{ kind: 'GainBlock', amount: 2, description: 'relic:bell', sourceActorInstanceId: 'hero', targetParticipantId: null, targetActorInstanceId: 'hero', statusId: null }],
    } as unknown as BattleReplayEntryDto
    mocked.autoPlayBattle.mockResolvedValue({ ...turn(2), autoEntries: [entry, { ...entry, sequence: 2 }] })
    director.auto()
    await wait(100)
    director.skip()
    await wait(10)
    expect(director.getSnapshot()).toMatchObject({ busy: false, playing: null })
    expect(causes(director)).toEqual(['plan bell', 'plan bell', 'end slam'])
  })

  it('戦いの始まりに働いた物は、最初のターンの記録に入る', async () => {
    mocked.getBattle.mockResolvedValue(null)
    mocked.startBattle.mockResolvedValue({ ...response(battle(), [step('ApplyStatus', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 1, note: 'barrier;relic:bell', source: bell })]), initialState: battle() })
    const { director } = make()
    director.attach()
    await drain()
    expect(causes(director)).toBe('first')
    mocked.setBattleReady.mockResolvedValue(turn(2))
    director.toggleReady()
    await drain()
    expect(causes(director)).toEqual(['start bell', 'end slam'])
    expect(director.getSnapshot().record).toMatchObject({ gap: null })
  })

  it('途中から開いた時は、記録が無いことと、その理由が分かる', async () => {
    const { director } = await opened(battle({ turn: 3 }))
    expect(causes(director)).toBe('reload')
  })

  it('断られただけなら何も抜けない。通信が切れている間にターンが進んでいたら、記録は無い', async () => {
    const { director } = await opened(battle())
    mocked.setBattleReady.mockResolvedValue(turn(2))
    director.toggleReady()
    await drain()
    mocked.getBattle.mockResolvedValue(battle({ turn: 2, actionRevision: 9 }))
    mocked.setBattleReady.mockRejectedValue(new ApiError(409, 'conflict'))
    director.toggleReady()
    await drain()
    expect(causes(director)).toEqual(['end slam'])
    mocked.getBattle.mockResolvedValue(battle({ turn: 3, actionRevision: 12 }))
    director.toggleReady()
    await drain()
    expect(causes(director)).toBe('network')
  })

  it('決着したら捨てる', async () => {
    const { director } = await opened(battle())
    mocked.setBattleReady.mockResolvedValue(turn(2))
    director.toggleReady()
    await drain()
    mocked.finalizeBattle.mockResolvedValue({} as RunSnapshotDto)
    mocked.setBattleReady.mockResolvedValue(response(battle({ turn: 2, outcome: 'Victory' }), [step('ResolutionStarted'), hit]))
    director.toggleReady()
    await drain()
    expect(causes(director)).toBe('first')
  })
})

describe('AUTO がサモンカードを使った時', () => {
  /** 主人公は READY 済みで、呼ばれたばかりの味方だけが READY 前のまま返ってきた状態。 */
  function halfReady(unit: Partial<BattleStateDto['allies'][number]> = {}, seat: Parameters<typeof participant>[1] = {}): BattleStateDto {
    const base = state({ actionRevision: 9, hand: [], allies: [actor('hero', { definitionId: 'hero' }), actor('golem', { slotIndex: 1, ...unit })] })
    return {
      ...base,
      participants: [
        participant(base, { isReady: true }),
        participant(base, { participantId: 'cpu:golem', actorInstanceId: 'golem', controllerKind: 'Cpu', ...seat }),
      ],
    }
  }
  const next = response(battle({ turn: 2 }), [step('ResolutionStarted'), step('TurnStart')])

  it('呼んだ味方の分も続けて READY を送り、ターンを解決する', async () => {
    const { director } = await opened(battle())
    mocked.autoPlayBattle.mockResolvedValue(response(halfReady()))
    mocked.setBattleReady.mockResolvedValue(next)
    director.auto()
    await drain()
    expect(mocked.setBattleReady).toHaveBeenCalledExactlyOnceWith('player', {
      commandId: 'id-ready', participantId: 'p1', actorInstanceId: 'hero', expectedRevision: 9, isReady: true,
    })
    expect(director.getSnapshot()).toMatchObject({ busy: false, playing: null })
    expect(director.getSnapshot().state?.turn).toBe(2)
    expect(director.canAct()).toBe(true)
  })

  it('演出を省略しても、ターンは最後まで進む', async () => {
    const { director } = await opened(battle())
    const reply = pending<BattleActionResponseDto>()
    mocked.autoPlayBattle.mockReturnValue(reply.promise)
    mocked.setBattleReady.mockResolvedValue(next)
    director.auto()
    await wait(10)
    director.skip()
    reply.resolve(response(halfReady()))
    await wait(10)
    expect(director.getSnapshot()).toMatchObject({ busy: false, playing: null })
    expect(director.getSnapshot().state?.turn).toBe(2)
  })

  it('止まったまま残っていた戦闘は、開いた時に続きを進める', async () => {
    mocked.setBattleReady.mockResolvedValue(next)
    const { director } = await opened(halfReady())
    await drain()
    expect(mocked.setBattleReady).toHaveBeenCalledTimes(1)
    expect(director.getSnapshot().state?.turn).toBe(2)
  })

  it('送っても進まない時は、送り続けずに手を止める', async () => {
    const { director } = await opened(battle())
    mocked.autoPlayBattle.mockResolvedValue(response(halfReady()))
    mocked.setBattleReady.mockResolvedValue(response(halfReady()))
    director.auto()
    await drain()
    expect(mocked.setBattleReady.mock.calls.length).toBeLessThanOrEqual(3)
    expect(director.getSnapshot().busy).toBe(false)
  })

  it('止まっているとみなすのは、主人公が READY 済みで、CPU の味方だけが残っている時だけ', () => {
    expect(isStalled(halfReady())).toBe(true)
    expect(isStalled(halfReady({}, { isReady: true }))).toBe(false)
    expect(isStalled(halfReady({ currentHp: 0 }))).toBe(false)
    expect(isStalled(halfReady({}, { controllerKind: 'Human' }))).toBe(false)
    expect(isStalled({ ...halfReady(), outcome: 'Victory' })).toBe(false)
    expect(isStalled(battle())).toBe(false)
  })
})

describe('決着', () => {
  const won =battle({ outcome: 'Victory', phase: 'Resolved', enemies: [actor('e1', { currentHp: 0 })] })
  const run = { run: {}, map: {} } as unknown as RunSnapshotDto

  it('勝ったら幕を出し、結果を 1 度だけ受け取って渡す', async () => {
    mocked.finalizeBattle.mockResolvedValue(run)
    const { deps, director } = await opened(won)
    await wait(600)
    expect(director.getSnapshot().banner?.kind).toBe('victory')
    await drain()
    expect(mocked.finalizeBattle).toHaveBeenCalledTimes(1)
    expect(deps.onResolved).toHaveBeenCalledExactlyOnceWith(run)
  })

  it('サーバーの一時的な失敗は、間を置いてやり直す', async () => {
    mocked.finalizeBattle.mockRejectedValueOnce(new ApiError(503, '')).mockResolvedValue(run)
    const { deps } = await opened(won)
    await drain()
    expect(mocked.finalizeBattle).toHaveBeenCalledTimes(2)
    expect(deps.onResolved).toHaveBeenCalledTimes(1)
  })

  it('受け取れない時は止まらず、もう一度押せる', async () => {
    mocked.finalizeBattle.mockRejectedValueOnce(new ApiError(400, ''))
    const { deps, director } = await opened(won)
    await drain()
    expect(director.getSnapshot().trouble).toBe('finalize')
    expect(deps.onResolved).not.toHaveBeenCalled()
    mocked.finalizeBattle.mockResolvedValue(run)
    director.retry()
    await drain()
    expect(deps.onResolved).toHaveBeenCalledTimes(1)
  })

  it('画面を離れた後は、結果を渡さない', async () => {
    mocked.finalizeBattle.mockResolvedValue(run)
    const { deps, director } = await opened(won)
    director.detach()
    await drain()
    expect(deps.onResolved).not.toHaveBeenCalled()
  })
})

describe('対象とほかの命令', () => {
  it('印は返事を待たずに動く。今の対象を押しても送らない', async () => {
    const { director } = await opened(battle())
    mocked.setBattleTarget.mockResolvedValue(battle({ targetEnemyIndex: 1 }))
    director.target('e1')
    expect(mocked.setBattleTarget).not.toHaveBeenCalled()
    director.target('e2')
    expect(director.getSnapshot().state?.targetEnemyIndex).toBe(1)
    await drain()
    expect(mocked.setBattleTarget).toHaveBeenCalledTimes(1)
    expect(director.getSnapshot().busy).toBe(false)
  })

  it('戦技を続けて押しても、送るのは 1 度だけ。終わればまた使える', async () => {
    const { director } = await opened(battle())
    const first = pending<BattleActionResponseDto>()
    mocked.useTacticalSkill.mockReturnValueOnce(first.promise)
    director.skill('tactical')
    director.skill('tactical')
    await wait(50)
    first.resolve(response(battle()))
    await drain()
    expect(mocked.useTacticalSkill).toHaveBeenCalledTimes(1)
    mocked.useTacticalSkill.mockResolvedValueOnce(response(battle()))
    director.skill('tactical')
    await drain()
    expect(mocked.useTacticalSkill).toHaveBeenCalledTimes(2)
  })

  it('カードを使っている間に押した技は、送る時の状態でもう一度確かめる', async () => {
    const { director } = await opened(battle({ comboGauge: 3 }))
    const first = pending<BattleActionResponseDto>()
    mocked.playCard.mockReturnValueOnce(first.promise)
    director.play('a')
    await wait(50)
    const blocked = vi.fn((now: BattleStateDto) => now.comboGauge < 3 ? 'ゲージ不足' : null)
    director.skill('tactical', blocked)
    first.resolve(response(battle({ hand: [card('b')], comboGauge: 2 }), [step('PlayCard', { casterInstanceId: 'hero', cardId: 'strike' })]))
    await drain()
    expect(blocked).toHaveBeenCalledTimes(1)
    expect(mocked.useTacticalSkill).not.toHaveBeenCalled()
    expect(director.getSnapshot()).toMatchObject({ busy: false })
  })

  it('READY の後は、解除するまでカードを使えない', async () => {
    const { director } = await opened(battle({}, { isReady: true }))
    expect(director.canAct()).toBe(false)
    director.play('a')
    await drain()
    expect(mocked.playCard).not.toHaveBeenCalled()
  })

  it('バックパックの整理に失敗したら、窓の中で理由を出せるよう投げる', async () => {
    const { director } = await opened(battle())
    mocked.editBattleBackpack.mockRejectedValue(new ApiError(400, ''))
    const edit = director.editPack({} as Parameters<BattleDirector['editPack']>[0])
    const failed = expect(edit).rejects.toThrow('整理できません')
    await drain()
    await failed
    expect(director.getSnapshot().notice).toBeNull()
  })
})

describe('動きを減らす設定', () => {
  it('「なし」でも同じ結果になり、かかる時間だけが短い', async () => {
    const time = async (motion: DirectorDeps['motion']) => {
      mocked.getBattle.mockResolvedValue(null)
      mocked.startBattle.mockResolvedValue(response(battle()))
      const { director } = make({ motion })
      director.attach()
      let ms = 0
      do { await wait(20); ms += 20 } while (director.getSnapshot().busy && ms < 12000)
      expect(director.getSnapshot().state?.hand).toHaveLength(2)
      return ms
    }
    expect(await time('off')).toBeLessThan(await time('full') / 2)
  })
})

describe('isResolving / destinationOf', () => {
  it('ターンが進んだか、決着した時だけ解決とみなす', () => {
    expect(isResolving(state(), response(state()))).toBe(false)
    expect(isResolving(state(), response(state({ turn: 2 })))).toBe(true)
    expect(isResolving(state(), response(state({ outcome: 'Victory' })))).toBe(true)
  })

  it('使った札の行き先', () => {
    const now = state({ discardPile: [card('a')], exhaustPile: [card('b')], hand: [card('c')], drawPile: [card('d')] })
    expect(['a', 'b', 'c', 'd', 'x'].map(id => destinationOf(now, id))).toEqual(['discard', 'exhaust', 'hand', 'draw', 'gone'])
  })
})
