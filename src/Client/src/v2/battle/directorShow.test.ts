// 進行役の見せ方: 手札に生まれた札が 2 枚に見えないこと、AUTO の札ごとの動き、残光、バックパックの品（使う・重ねる・手札に加える）。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/battle'
import { ApiError } from '../../api/client'
import type { BattleEventStepDto, BattleReplayCardDto, BattleReplayEntryDto, BattleStateDto, PackItem } from '../../api/types'
import { BattleDirector, handInView, type BattleSnapshot, type DirectorDeps } from './director'
import { centerPose, fanLayout, type Pose } from './layout'
import { packPose } from './packRow'
import type { BeatContext } from './playback'
import { actor, card, participant, response, state, step } from './testBattle'

vi.mock('../../api/battle', () => ({
  autoPlayBattle: vi.fn(), createBattleCommandId: (kind: string) => `id-${kind}`, editBattleBackpack: vi.fn(), endTurn: vi.fn(),
  finalizeBattle: vi.fn(), getBattle: vi.fn(), playCard: vi.fn(), resolveCardChoice: vi.fn(), setBattleController: vi.fn(),
  setBattleReady: vi.fn(), setBattleTarget: vi.fn(), startBattle: vi.fn(), usePotion: vi.fn(), useTacticalSkill: vi.fn(), useUltimateSkill: vi.fn(),
}))
const mocked = vi.mocked(api)

const STAGE = { width: 1280, height: 720 }
const cardInfo: BeatContext['cardInfo'] = id => ({ type: id.startsWith('slash') ? 'attack' : 'skill', legendary: id.endsWith('_legend') })

function battle(over: Partial<BattleStateDto> = {}, seat: Parameters<typeof participant>[1] = {}): BattleStateDto {
  const base = state({ actionRevision: 7, hand: [card('a'), card('b')], ...over })
  return { ...base, participants: [participant(base, seat)] }
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const drain = () => wait(12000)

async function opened(current: BattleStateDto | null, over: Partial<DirectorDeps> = {}) {
  mocked.getBattle.mockResolvedValue(current)
  const sound = { se: vi.fn(), combo: vi.fn(), duck: vi.fn(), stop: vi.fn() }
  const deps = {
    accountId: 'player', sound, motion: 'full', cardInfo, fx: null,
    whereIs: (id: string) => id.startsWith('e') ? { x: 900, y: 360 } : { x: 380, y: 360 },
    onHp: vi.fn(), onReady: vi.fn(), onResolved: vi.fn(), ...over,
  } satisfies DirectorDeps
  const director = new BattleDirector(deps)
  director.attach()
  await wait(0)
  return { sound, director }
}

/** 流れ終わるまでに出た状態を、全部集める。 */
async function watch(director: BattleDirector, run: () => void): Promise<BattleSnapshot[]> {
  const seen: BattleSnapshot[] = []
  const stop = director.subscribe(() => { seen.push(director.getSnapshot()) })
  run()
  await drain()
  stop()
  return seen
}

beforeEach(() => {
  vi.useFakeTimers()
  Object.values(mocked).forEach(fn => { if (vi.isMockFunction(fn)) fn.mockReset() })
})
afterEach(() => { vi.useRealTimers() })

describe('手札に生まれた札（カインの「業招き」など）', () => {
  const curse = card('new', { cardDefinitionId: 'curse' })
  const after = battle({ hand: [card('b'), curse], discardPile: [card('a')], energy: 2 })
  const summoned = response(after, [
    step('PlayCard', { casterInstanceId: 'hero', cardId: 'focus' }),
    step('AddCard', { casterInstanceId: 'hero', amount: 1, note: 'curse:hand' }),
  ])
  /** 画面に出ている「断絶」の数（中央の札と、手札の札）。 */
  const shown = (snap: BattleSnapshot) => (snap.state ? handInView(snap.state, snap).filter(c => c.instanceId === 'new').length : 0)
    + snap.flights.filter(({ face }) => face.kind === 'card' && face.card.instanceId === 'new').length

  it('中央に出てから手札へ入るまで、1 度も 2 枚に見えない。消える瞬間も無い', async () => {
    const { director } = await opened(battle())
    mocked.playCard.mockResolvedValue(summoned)
    const seen = await watch(director, () => director.play('a'))
    const counts = seen.map(shown)
    expect(Math.max(...counts)).toBe(1)
    // 1 度現れたら、最後まで見えたまま。
    expect(counts.slice(counts.indexOf(1)).every(count => count === 1)).toBe(true)
    const first = seen[counts.indexOf(1)]
    expect(first.flights.some(({ face }) => face.kind === 'card' && face.card.instanceId === 'new')).toBe(true)
    // 最後は手札に並び、中央に出ていたままの姿で滑り込む（薄れて現れ直さない）。
    const last = director.getSnapshot()
    expect(handInView(last.state!, last).map(c => c.instanceId)).toEqual(['b', 'new'])
    expect(last.arrivals.new).toMatchObject({ solid: true, from: { x: centerPose(STAGE).x } })
    expect(last.held.size).toBe(0)
  })

  it('見せ場の途中で次のカードを押しても、手札から消えたままにならない', async () => {
    const { director } = await opened(battle())
    mocked.playCard.mockResolvedValueOnce(summoned)
    mocked.playCard.mockResolvedValue(response(battle({ hand: [curse], discardPile: [card('a'), card('b')], energy: 1 }), [step('PlayCard', { casterInstanceId: 'hero', cardId: 'focus' })]))
    director.play('a')
    await wait(320)
    director.play('b')
    await drain()
    const last = director.getSnapshot()
    expect(mocked.playCard).toHaveBeenCalledTimes(2)
    expect(handInView(last.state!, last).map(c => c.instanceId)).toEqual(['new'])
    expect(last.held.size).toBe(0)
  })

  it('山札や捨札に加わる札は、今までどおり山へ飛ぶ', async () => {
    const { director } = await opened(battle())
    mocked.playCard.mockResolvedValue(response(battle({ hand: [card('b')], discardPile: [card('a'), curse], energy: 2 }), [
      step('PlayCard', { casterInstanceId: 'hero', cardId: 'focus' }),
      step('AddCard', { casterInstanceId: 'hero', amount: 1, note: 'curse:discard' }),
    ]))
    const seen = await watch(director, () => director.play('a'))
    const flights = seen.flatMap(snap => snap.flights).filter(({ face }) => face.kind === 'catalog' && face.cardId === 'curse')
    expect(new Set(flights.map(flight => flight.stage))).toEqual(new Set(['rise', 'leave']))
    expect(new Set(flights.map(flight => flight.key)).size).toBe(1)
  })
})

describe('レリックが働いた時', () => {
  const stageFx = () => ({ beat: vi.fn(), death: vi.fn(), burn: vi.fn(), relics: vi.fn() })
  const gain = (note: string) => step('GainBlock', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 6, note })

  it('戦闘の始まりに働いた分も、1 つずつ見せる（引く・エナジーのように、数字の出ない物も）', async () => {
    const fx = stageFx()
    mocked.startBattle.mockResolvedValue(response(battle(), [
      gain('relic:iron_feather'), step('GainEnergy', { casterInstanceId: 'hero', amount: 1, note: 'relic:lantern' }), gain('other'),
    ]))
    const { director } = await opened(null, { fx })
    await drain()
    expect(fx.relics.mock.calls.map(([ids]) => ids)).toEqual([['iron_feather'], ['lantern']])
    // 盾もエナジーも、開いた時の状態にもう入っている（二重に足さない）。
    expect(director.getSnapshot().state).toMatchObject({ energy: 3, allies: [{ blockDisplay: 0 }] })
  })

  it('光が着くまでは、効果が起きない', async () => {
    const fx = stageFx()
    const { director } = await opened(battle(), { fx })
    mocked.playCard.mockResolvedValue(response(battle({ hand: [card('b')], allies: [actor('hero', { definitionId: 'hero', blockDisplay: 6, blockRawSum: 6, blockAddCount: 1 })] }), [gain('relic:iron_feather')]))
    const block = () => director.getSnapshot().state?.allies[0].blockDisplay
    let before: number | undefined
    fx.relics.mockImplementation(() => { before = block() })
    director.play('a')
    await wait(0)
    await vi.waitFor(() => expect(fx.relics).toHaveBeenCalledTimes(1))
    expect(before).toBe(0)
    expect(block()).toBe(0)
    await wait(210)
    expect(block()).toBe(6)
  })
})

describe('AUTO が使った札', () => {
  const entry = (over: Partial<BattleReplayEntryDto>): BattleReplayEntryDto => ({
    sequence: 1, turn: 1, commandId: 'c', kind: 'card', viewKind: 'action', participantId: 'p1', actorInstanceId: 'hero', revisionBefore: 7, revisionAfter: 8,
    card: null, targetActorInstanceIds: [], effects: [], intents: [], feedChanges: [], isResolution: false, note: null, comboCountAfter: null, ...over,
  })
  const played = (instanceId: string, definitionId: string) => ({ cardInstanceId: instanceId, definitionId, displayName: definitionId }) as BattleReplayCardDto
  const effect = (kind: string, over: object = {}) => ({ kind, sourceActorInstanceId: 'hero', targetActorInstanceId: null, amount: null, description: null, ...over }) as BattleReplayEntryDto['effects'][number]
  const start = battle({ hand: [card('a', { cardDefinitionId: 'slash' }), card('b', { cardDefinitionId: 'guard' })] })
  const middle = battle({ hand: [card('b', { cardDefinitionId: 'guard' })], discardPile: [card('a')], energy: 2 })
  const end = battle({ hand: [], discardPile: [card('a'), card('b')], energy: 1 }, { isReady: true })

  it('1 枚ごとに、手札から中央へ出て、使った人の体が札に合った動きをする', async () => {
    const { sound, director } = await opened(start)
    mocked.autoPlayBattle.mockResolvedValue({
      ...response(end),
      autoEntries: [
        entry({ card: played('a', 'slash'), stateBefore: start, stateAfter: middle, comboCountAfter: 1 }),
        entry({ card: played('b', 'guard'), stateBefore: middle, stateAfter: end, comboCountAfter: 2, effects: [effect('GainBlock', { targetActorInstanceId: 'hero', amount: 5 })] }),
      ],
    })
    const seen = await watch(director, () => director.auto())
    const flights = new Map(seen.flatMap(snap => snap.flights).filter(({ face }) => face.kind === 'replay').map(flight => [flight.key, flight]))
    expect([...flights.values()].map(({ face }) => face.kind === 'replay' && face.card.definitionId)).toEqual(['slash', 'guard'])
    expect([...flights.values()][0].from).toEqual(fanLayout(2, STAGE)[0])
    const moves = [...new Set(seen.map(snap => snap.cues.hero?.act?.kind).filter(Boolean))]
    expect(moves).toEqual(['brandish', 'guard'])
    expect(sound.combo.mock.calls.map(([count]) => count)).toEqual([1, 2])
    // 飛んでいる間、同じ札は手札に残らない。
    expect(seen.every(snap => !snap.state || snap.flights.every(({ hides }) => !hides || !handInView(snap.state!, snap).some(c => c.instanceId === hides)))).toBe(true)
    expect(director.getSnapshot()).toMatchObject({ busy: false, flights: [], playing: null })
  })

  it('レジェンダリーは、AUTO でも名乗る', async () => {
    const { director } = await opened(start)
    mocked.autoPlayBattle.mockResolvedValue({ ...response(end), autoEntries: [entry({ card: played('a', 'slash_legend'), stateBefore: start, stateAfter: middle })] })
    const seen = await watch(director, () => director.auto())
    expect(seen.some(snap => snap.beat?.kind === 'legend' && snap.beat.cardId === 'slash_legend')).toBe(true)
  })

  it('バックパックから出したカードは、しまってあった所から手札へ来る', async () => {
    const stored: PackItem = { id: 5, definitionId: 'guard', position: { x: 0, y: 0 }, shape: '#', origin: 'Stored', consumable: false, card: { id: 'guard', upgraded: false } }
    const packed = card('p', { cardDefinitionId: 'guard' })
    const before = battle({ hand: [], backpack: { width: 3, height: 3, items: [stored], cards: { 5: packed } } })
    const after = battle({ hand: [packed] })
    const { director } = await opened(before)
    mocked.autoPlayBattle.mockResolvedValue({ ...response(after), autoEntries: [entry({ kind: 'backpack', stateBefore: before, stateAfter: after })] })
    director.auto()
    await drain()
    expect(director.getSnapshot().arrivals.p.from).toEqual(packPose(before.backpack, 5, STAGE))
  })

  it('省略すると、残りの札を見せずに、確定した結果へ進む', async () => {
    const { director } = await opened(start)
    mocked.autoPlayBattle.mockResolvedValue({
      ...response(end),
      autoEntries: [entry({ card: played('a', 'slash'), stateBefore: start, stateAfter: middle }), entry({ card: played('b', 'guard'), stateBefore: middle, stateAfter: end })],
    })
    director.auto()
    await wait(60)
    director.skip()
    await wait(700)
    expect(director.getSnapshot()).toMatchObject({ busy: false, playing: null })
    expect(director.getSnapshot().state?.hand).toEqual([])
    expect(director.getSnapshot().flights).toEqual([])
  })
})

describe('演出を省略した時', () => {
  const stageFx = () => ({ beat: vi.fn(), death: vi.fn(), burn: vi.fn(), relics: vi.fn(), release: vi.fn(), stop: vi.fn() })
  const next = battle({ turn: 2, hand: [card('c')], allies: [actor('hero', { definitionId: 'hero', currentHp: 34 })], discardPile: [card('a'), card('b')] })
  const blow = [
    step('AttackFire', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 6, hitIndex: 0 }),
    step('DealDamage', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 6, actualHpLoss: 6, blockedAmount: 0, hitIndex: 0, damageType: 'Attack' }),
  ]
  /** 画面に残っていてはいけない物が、1 つも無い。 */
  const settled = { flights: [], floats: [], cues: {}, arrivals: {}, banner: null, beat: null, action: null, echo: null, clone: null }

  it('飛んでいる札・数字・体の動き・幕・光が、押した瞬間に全部消える。後から鳴る音も、手札を配り直す動きも無い', async () => {
    const fx = stageFx()
    const { sound, director } = await opened(battle(), { fx })
    mocked.setBattleReady.mockResolvedValue(response(next, [step('ResolutionStarted'), ...blow, ...blow, step('TurnStart')]))
    director.toggleReady()
    await vi.waitFor(() => expect(director.getSnapshot().floats.length).toBeGreaterThan(0), { timeout: 6000 })
    director.skip()
    expect(fx.stop).toHaveBeenCalledTimes(1)
    // 倒れた者が崩れる動きも見せないように、省略した事を画面へ伝える。次の命令が始まったら、いつもどおり。
    expect(director.getSnapshot()).toMatchObject({ ...settled, skipped: true })
    sound.se.mockClear()
    fx.beat.mockClear()
    await wait(1)
    expect(director.getSnapshot()).toMatchObject({ ...settled, busy: false, playing: null, state: next })
    await drain()
    expect(director.getSnapshot()).toMatchObject(settled)
    expect(sound.se).not.toHaveBeenCalled()
    expect(fx.beat).not.toHaveBeenCalled()
    mocked.playCard.mockResolvedValue(response(next))
    director.play('c')
    expect(director.getSnapshot().skipped).toBe(false)
  })

  it('奥義の名乗りの途中でも、放つ光と音は起きず、小さくしていた曲を戻す', async () => {
    const fx = stageFx()
    const { sound, director } = await opened(battle(), { fx })
    mocked.setBattleReady.mockResolvedValue(response(next, [step('ResolutionStarted'), step('UseCharacterSkill', { casterInstanceId: 'hero', note: 'ultimate' }), step('TurnStart')]))
    director.toggleReady()
    await vi.waitFor(() => expect(director.getSnapshot().beat?.skill).toBe('ultimate'))
    expect(sound.duck).toHaveBeenLastCalledWith(0.35, 120)
    director.skip()
    expect(sound.duck).toHaveBeenLastCalledWith(1, expect.any(Number))
    await drain()
    expect(fx.release).not.toHaveBeenCalled()
    expect(sound.se.mock.calls.map(([cue]) => cue)).not.toContain('release')
  })

  it('流している物が無い時は、何も止めない（次の操作の演出は、いつもどおり流れる）', async () => {
    const fx = stageFx()
    const { director } = await opened(battle(), { fx })
    director.skip()
    expect(fx.stop).not.toHaveBeenCalled()
    mocked.setBattleReady.mockResolvedValue(response(next, [step('ResolutionStarted'), ...blow, step('TurnStart')]))
    const seen = await watch(director, () => director.toggleReady())
    expect(seen.some(snap => snap.floats.length > 0)).toBe(true)
  })

  it('省略の後に決着した時は、幕と結果はいつもどおり出る', async () => {
    const { director } = await opened(battle())
    const lost = battle({ outcome: 'Defeat', phase: 'Resolved', allies: [actor('hero', { definitionId: 'hero', currentHp: 0 })] })
    mocked.setBattleReady.mockResolvedValue(response(lost, [step('ResolutionStarted'), ...blow]))
    director.toggleReady()
    await wait(80)
    director.skip()
    await wait(1100)
    expect(director.getSnapshot().banner?.kind).toBe('defeat')
  })
})

describe('浮かぶ字の段', () => {
  const relic = (note: string, id: string) => step('ApplyStatus', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 1, note: `${note};relic:${id}` })
  const guard = (id: string) => step('GainBlock', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 4, note: `relic:${id}` })
  const steps = [relic('strength', 'a'), guard('b'), relic('dexterity', 'c'), relic('thorns', 'd'), guard('e'), relic('strength', 'f')]

  it('レリックが続けて働いても、同じ人の字は 1 つずつ上の段に出る。数は別に数える。同時に同じ段へ出る物は無い', async () => {
    const { director } = await opened(battle())
    mocked.playCard.mockResolvedValue(response(battle({ hand: [card('b')] }), steps))
    const seen = await watch(director, () => director.play('a'))
    const floats = [...new Map(seen.flatMap(snap => snap.floats).map(item => [item.key, item])).values()]
    const words = floats.filter(item => item.lane === 'head'), numbers = floats.filter(item => item.lane === 'body')
    expect(words.length).toBe(4)
    expect(numbers.length).toBe(2)
    expect(words[0].order).toBe(0)
    expect(words[1].order).toBe(1)
    expect(numbers[0].order).toBe(0)
    for (const snap of seen) {
      const at = snap.floats.map(item => `${item.actorId}:${item.lane}:${item.order}`)
      expect(new Set(at).size).toBe(at.length)
    }
  })
})

describe('残光の追加攻撃', () => {
  const again = (index: number) => step('ReenactCardEffects', {
    casterInstanceId: 'hero', note: `afterimage:${index}/2`, card: { cardInstanceId: 'x', definitionId: 'slash' } as BattleEventStepDto['event']['card'],
  })
  const hit = (casterInstanceId: string, targetInstanceId: string) => [
    step('AttackFire', { casterInstanceId, targetInstanceId, amount: 3, hitIndex: 0 }),
    step('DealDamage', { casterInstanceId, targetInstanceId, amount: 3, actualHpLoss: 3, blockedAmount: 0, hitIndex: 0, damageType: 'Attack' }),
  ]

  it('戦場が沈むのは残光の間だけ。札は体から出て、少しずつずれて重なり、本人は残像を引いて攻撃する', async () => {
    const { director } = await opened(battle())
    const next = battle({ turn: 2, enemies: [actor('e1', { currentHp: 34 }), actor('e2', { slotIndex: 1 })], allies: [actor('hero', { definitionId: 'hero', currentHp: 37 })] })
    mocked.setBattleReady.mockResolvedValue(response(next, [
      step('ResolutionStarted'), ...hit('hero', 'e1'), again(1), again(2), ...hit('hero', 'e1'), ...hit('e1', 'hero'), step('TurnStart'),
    ]))
    const seen = await watch(director, () => director.toggleReady())
    const echoes = new Map(seen.flatMap(snap => snap.flights).filter(flight => flight.echo).map(flight => [flight.key, flight]))
    const [one, two] = [...echoes.values()]
    expect(echoes.size).toBe(2)
    expect(one.from).toMatchObject({ x: 380, y: 360 })
    expect(one.at.x).not.toBe(two.at.x)
    // 残光の攻撃の間は沈み、敵の攻撃が始まる時には明るく戻っている。
    const attacks = seen.filter(snap => snap.beat?.kind === 'attack').map(snap => [snap.beat!.casterId, snap.echo !== null, snap.cues.hero?.act?.echo ?? false] as const)
    expect(attacks.some(([caster, dark, echo]) => caster === 'hero' && dark && echo)).toBe(true)
    expect(attacks.some(([caster, dark]) => caster === 'hero' && !dark)).toBe(true)
    expect(attacks.filter(([caster]) => caster === 'e1').every(([, dark]) => !dark)).toBe(true)
    expect(director.getSnapshot().echo).toBeNull()
    // 分身が代わりに動くのは、セラだけ。
    expect(seen.every(snap => snap.clone === null)).toBe(true)
  })

  /** セラの戦闘。 */
  const sera = (over: Parameters<typeof battle>[0] = {}) => battle(over, { characterId: 'default' })
  const both = (hitIndex: number) => ['e1', 'e2'].flatMap(id => [
    step('AttackFire', { casterInstanceId: 'hero', targetInstanceId: id, amount: 3, hitIndex }),
    step('DealDamage', { casterInstanceId: 'hero', targetInstanceId: id, amount: 3, actualHpLoss: 3, blockedAmount: 0, hitIndex, damageType: 'Attack' }),
  ])
  /** 分身がいた間の、立っていた相手（同じ所が続く間は 1 つにまとめる）。 */
  const stops = (seen: readonly BattleSnapshot[]) => seen.flatMap(({ clone }) => clone && !clone.leaving ? [clone.aimId] : []).filter((id, index, all) => id !== all[index - 1])

  it('セラの残光は、1 体だけの分身が、実際の対象の所を渡り歩く。終わったら散って、本人の番に戻る', async () => {
    const { director } = await opened(sera())
    mocked.setBattleReady.mockResolvedValue(response(sera({ turn: 2 }), [
      step('ResolutionStarted'), ...hit('hero', 'e1'),
      again(1), ...hit('hero', 'e1'), ...hit('hero', 'e1'), again(2), ...hit('hero', 'e2'), ...hit('e2', 'hero'), step('TurnStart'),
    ]))
    const seen = await watch(director, () => director.toggleReady())
    const clones = seen.flatMap(snap => snap.clone ?? [])
    expect(new Set(clones.map(clone => clone.key)).size).toBe(1)
    expect(clones.every(clone => clone.actorId === 'hero')).toBe(true)
    expect(stops(seen)).toEqual(['e1', 'e2'])
    // 残光の札が出た時には、もう相手の所へ向かっている。元の攻撃の間は、まだいない。
    expect(seen.find(snap => snap.beat?.kind === 'showCard')?.clone).toMatchObject({ fromId: null, aimId: 'e1' })
    const born = seen.findIndex(snap => snap.clone !== null)
    expect(seen.slice(0, born).some(snap => snap.beat?.kind === 'attack' && snap.beat.landed)).toBe(true)
    // 敵が動き出す時には、もう散り始めていて、本人は攻撃を受けられる。
    expect(seen.filter(snap => snap.beat?.casterId === 'e2').every(snap => snap.clone?.leaving !== false)).toBe(true)
    expect(clones.some(clone => clone.leaving)).toBe(true)
    expect(director.getSnapshot()).toMatchObject({ clone: null, echo: null })
  })

  it('全体攻撃では、今の相手の所から動かない。攻撃しない札では、本人のそばで構える', async () => {
    const { director } = await opened(sera())
    const block = step('GainBlock', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 4 })
    mocked.setBattleReady.mockResolvedValue(response(sera({ turn: 2 }), [
      step('ResolutionStarted'), again(1), block, again(2), ...hit('hero', 'e2'), again(1), ...both(0), again(2), step('TurnStart'),
    ]))
    const seen = await watch(director, () => director.toggleReady())
    expect(stops(seen)).toEqual([null, 'e2'])
    expect(seen.find(snap => snap.beat?.kind === 'showCard' && snap.clone?.aimId === null)?.cues.hero?.act?.kind).toBe('cast')
    expect(seen.filter(snap => snap.beat?.kind === 'attack').every(snap => snap.beat!.hits.length === 1 || snap.clone?.aimId === 'e2')).toBe(true)
  })

  it('AUTO が READY まで進めた時も、同じ 1 体が、同じ相手を渡り歩く', async () => {
    const { director } = await opened(sera())
    mocked.autoPlayBattle.mockResolvedValue({
      ...response(sera({ turn: 2 }), [step('ResolutionStarted'), again(1), ...hit('hero', 'e1'), again(2), ...hit('hero', 'e2'), step('TurnStart')]), autoEntries: [],
    })
    const seen = await watch(director, () => director.auto())
    expect(new Set(seen.flatMap(snap => snap.clone?.key ?? [])).size).toBe(1)
    expect(stops(seen)).toEqual(['e1', 'e2'])
    expect(director.getSnapshot()).toMatchObject({ clone: null, echo: null })
  })

  it('演出を省略したら、分身はその場で消える（散る動きも見せない）', async () => {
    const { director } = await opened(sera())
    mocked.setBattleReady.mockResolvedValue(response(sera({ turn: 2 }), [step('ResolutionStarted'), again(1), ...hit('hero', 'e1'), again(2), ...hit('hero', 'e1'), step('TurnStart')]))
    director.toggleReady()
    await vi.waitFor(() => expect(director.getSnapshot().clone?.aimId).toBe('e1'))
    const seen = await watch(director, () => director.skip())
    expect(seen.every(snap => snap.clone === null && snap.echo === null)).toBe(true)
    expect(director.getSnapshot().state?.turn).toBe(2)
  })

  it('残光で決着したら、分身はその場で消えて、本人に戻る', async () => {
    const { director } = await opened(sera())
    mocked.setBattleReady.mockResolvedValue(response(sera({ outcome: 'Victory', phase: 'Resolved', enemies: [actor('e1', { currentHp: 0 })] }), [step('ResolutionStarted'), again(1), ...hit('hero', 'e1')]))
    const seen = await watch(director, () => director.toggleReady())
    expect(seen.some(snap => snap.clone !== null)).toBe(true)
    expect(seen.every(snap => !snap.clone?.leaving)).toBe(true)
    expect(seen.filter(snap => snap.banner?.kind === 'victory').every(snap => snap.clone === null && snap.echo === null)).toBe(true)
  })

  it('カードを選ぶ所で止まっている間も、分身は残る。選び終えた続きも同じ 1 体が動き、最後に消える', async () => {
    const pendingCardPlay = {} as NonNullable<BattleStateDto['pendingCardPlay']>
    const { director } = await opened(sera())
    mocked.setBattleReady.mockResolvedValue(response(sera({ pendingCardPlay }), [step('ResolutionStarted'), again(1), ...hit('hero', 'e1')]))
    mocked.resolveCardChoice.mockResolvedValue(response(sera({ turn: 2 }), [...hit('hero', 'e1'), again(2), ...hit('hero', 'e2'), step('TurnStart')]))
    const first = await watch(director, () => director.toggleReady())
    expect(director.getSnapshot().clone).toMatchObject({ aimId: 'e1', leaving: false })
    const second = await watch(director, () => director.choose([]))
    const keys = [...first, ...second].flatMap(snap => snap.clone?.key ?? [])
    expect(new Set(keys).size).toBe(1)
    expect(second.filter(snap => snap.beat?.kind === 'attack').every(snap => snap.beat!.echo)).toBe(true)
    expect(stops([...first, ...second])).toEqual(['e1', 'e2'])
    expect(director.getSnapshot()).toMatchObject({ clone: null, echo: null })
  })
})

describe('主人公の横に残る物', () => {
  const again = (at: number, of: number) => step('ReenactCardEffects', {
    casterInstanceId: 'hero', note: `afterimage:${at}/${of}`, card: { cardInstanceId: 'x', definitionId: 'slash' } as BattleEventStepDto['event']['card'],
  })
  const trap = card('trap', { cardDefinitionId: 'snare', isContingencyArmed: true, contingencyTriggerText: '敵の攻撃を受けた時' })
  const sprung = step('ContingencyTriggered', { casterInstanceId: 'hero', card: { cardInstanceId: 'trap', definitionId: 'snare' } as BattleEventStepDto['event']['card'] })
  const names = (snap: BattleSnapshot) => snap.traps.map(entry => `${entry.id}${entry.sprung ? '!' : ''}`).join()

  it('残光が、保存した攻撃の何枚目を使っているかを伝え、終わったら使い切った事にする', async () => {
    const { director } = await opened(battle())
    mocked.setBattleReady.mockResolvedValue(response(battle({ turn: 2 }), [step('ResolutionStarted'), again(1, 2), again(2, 2), step('AttackFire', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 1, hitIndex: 0 }), step('TurnStart')]))
    const seen = await watch(director, () => director.toggleReady())
    const steps = seen.map(snap => snap.step).filter((value, index, all) => value !== all[index - 1])
    expect(steps).toEqual([null, { at: 1, of: 2 }, { at: 2, of: 2 }, 'spent'])
    // 次の命令が始まったら、また頭から数える。
    mocked.playCard.mockResolvedValue(response(battle({ hand: [] })))
    director.play('a')
    await wait(400)
    expect(director.getSnapshot().step).toBeNull()
  })

  it('自分の札で発動した伏策は、山から先に消えても、その札の番が来るまで伏せて待ち、裏返って消える', async () => {
    const { director } = await opened(battle({ exhaustPile: [trap] }))
    expect(names(director.getSnapshot())).toBe('trap')
    mocked.playCard.mockResolvedValue(response(battle({ hand: [card('b')], discardPile: [card('trap', { cardDefinitionId: 'snare' })] }), [
      step('GainBlock', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 3 }), sprung,
    ]))
    const seen = await watch(director, () => director.play('a'))
    const order = seen.map(names).filter((value, index, all) => value !== all[index - 1])
    expect(order).toEqual(['trap', 'trap!', ''])
    // 先に起きるブロックの間は、まだ伏せてある。
    expect(names(seen.find(snap => snap.beat?.kind === 'effect')!)).toBe('trap')
  })

  it('敵の番に発動した伏策も同じ。仕掛け直した札は、また伏せて残る。省略したら、すぐに確定した物だけになる', async () => {
    const { director } = await opened(battle({ exhaustPile: [trap] }))
    const steps = [step('ResolutionStarted'), sprung, step('TurnStart')]
    mocked.setBattleReady.mockResolvedValueOnce(response(battle({ turn: 2, exhaustPile: [trap] }), steps))
    const seen = await watch(director, () => director.toggleReady())
    expect(seen.map(names).filter((value, index, all) => value !== all[index - 1])).toEqual(['trap', 'trap!', 'trap'])
    mocked.setBattleReady.mockResolvedValueOnce(response(battle({ turn: 3 }), steps))
    director.toggleReady()
    await vi.waitFor(() => expect(director.getSnapshot().playing).toBe('turn'))
    director.skip()
    await drain()
    expect(names(director.getSnapshot())).toBe('')
  })

  it('調合できた時だけ、エナジーの器に伝える（窓の中で調合しても同じ）', async () => {
    const fx = { beat: vi.fn(), death: vi.fn(), burn: vi.fn(), mixed: vi.fn() }
    const { director } = await opened(battle(), { fx })
    mocked.editBattleBackpack.mockResolvedValueOnce(response(battle()))
    await director.editPack({ action: 'mix', itemId: 1, secondItemId: 2 })
    expect(fx.mixed).toHaveBeenCalledTimes(1)
    mocked.editBattleBackpack.mockResolvedValueOnce(response(battle()))
    await director.editPack({ action: 'addToHand', itemId: 1 })
    mocked.editBattleBackpack.mockRejectedValueOnce(new ApiError(400, ''))
    await director.editPack({ action: 'mix', itemId: 1, secondItemId: 2 }).catch(() => undefined)
    expect(fx.mixed).toHaveBeenCalledTimes(1)
  })
})

describe('バックパックの品をつかんで使う', () => {
  const potion = (id: number, definitionId: string): PackItem => ({ id, definitionId, position: { x: id, y: 0 }, shape: '#', origin: 'Stored', consumable: true })
  const bag = { width: 6, height: 6, items: [potion(1, 'fire_potion'), potion(2, 'arle_spark')] }
  const at: Pose = { x: 700, y: 300, r: 0, s: 1.4 }

  it('投げた品は、手を離した所から相手へ飛び、飛んでいる間はバックパックの列から隠れる', async () => {
    const { sound, director } = await opened(battle({ backpack: bag }))
    mocked.usePotion.mockResolvedValue(response(battle({ backpack: { ...bag, items: [bag.items[1]] }, enemies: [actor('e1'), actor('e2', { slotIndex: 1, currentHp: 28 })] }), [
      step('UsePotion', { casterInstanceId: 'hero', cardId: 'fire_potion', amount: 1 }),
      step('DealDamage', { casterInstanceId: 'hero', targetInstanceId: 'e2', amount: 12, actualHpLoss: 12, blockedAmount: 0 }),
    ]))
    const seen = await watch(director, () => director.potion(1, 'e2', at))
    expect(mocked.usePotion).toHaveBeenCalledWith('player', expect.objectContaining({ itemId: 1, potionId: 'fire_potion', targetEnemyIndex: 1, targetAllyIndex: undefined, expectedRevision: 7 }))
    const flights = seen.flatMap(snap => snap.flights).filter(({ packItem }) => packItem === 1)
    expect(new Set(flights.map(flight => flight.key)).size).toBe(1)
    expect(flights[0].from).toEqual(at)
    expect(flights.at(-1)).toMatchObject({ stage: 'throw', at: { x: 900, y: 360 } })
    expect(sound.se.mock.calls.map(([cue]) => cue)).toEqual(expect.arrayContaining(['throw', 'shatter']))
    expect(director.getSnapshot().flights).toEqual([])
  })

  it('使えなかった時は、品が列へ戻って、知らせが出る', async () => {
    const { director } = await opened(battle({ backpack: bag }))
    mocked.usePotion.mockRejectedValue(new ApiError(409, ''))
    director.potion(1, 'e1', at)
    await drain()
    expect(director.getSnapshot()).toMatchObject({ flights: [], busy: false })
    expect(director.getSnapshot().notice?.text).toBe('使えませんでした。最新の状態に戻しました。')
    expect(director.getSnapshot().state?.backpack.items).toHaveLength(2)
  })

  it('重ねた 2 つを調合する。できた時だけ、出来上がりの光を出す', async () => {
    const { sound, director } = await opened(battle({ backpack: bag }))
    const done = vi.fn()
    mocked.editBattleBackpack.mockResolvedValueOnce(response(battle({ backpack: { ...bag, items: [potion(3, 'arle_star')] } })))
    director.mix(2, 1, done)
    await drain()
    expect(mocked.editBattleBackpack).toHaveBeenCalledWith('player', expect.objectContaining({ action: 'mix', itemId: 2, secondItemId: 1 }))
    expect(done).toHaveBeenCalledTimes(1)
    expect(sound.se).toHaveBeenCalledWith('mix')
    mocked.editBattleBackpack.mockRejectedValueOnce(new ApiError(400, ''))
    director.mix(2, 1, done)
    await drain()
    expect(done).toHaveBeenCalledTimes(1)
    expect(director.getSnapshot().notice?.text).toContain('調合できませんでした')
  })

  it('カードは、手を離した所から手札へ滑り込む', async () => {
    const stored: PackItem = { ...potion(5, 'guard'), consumable: false, card: { id: 'guard', upgraded: false } }
    const packed = card('p', { cardDefinitionId: 'guard' })
    const before = battle({ backpack: { width: 3, height: 3, items: [stored], cards: { 5: packed } } })
    const { director } = await opened(before)
    mocked.editBattleBackpack.mockResolvedValue(response(battle({ hand: [card('a'), card('b'), packed] })))
    director.takeCard(5, at)
    await drain()
    expect(mocked.editBattleBackpack).toHaveBeenCalledWith('player', expect.objectContaining({ action: 'addToHand', itemId: 5 }))
    expect(director.getSnapshot().arrivals.p.from).toEqual(at)
    // 窓の中のボタンから加えた時は、しまってあった所から。
    const again = await opened(before)
    mocked.editBattleBackpack.mockResolvedValue(response(battle({ hand: [card('a'), card('b'), packed] })))
    again.director.takeCard(5)
    await drain()
    expect(again.director.getSnapshot().arrivals.p.from).toEqual(packPose(before.backpack, 5, STAGE))
  })

  it('READY の後や、相手の番には使えない', async () => {
    const { director } = await opened(battle({ backpack: bag }, { isReady: true }))
    director.potion(1, 'e1')
    director.mix(2, 1)
    director.takeCard(5)
    await drain()
    expect(mocked.usePotion).not.toHaveBeenCalled()
    expect(mocked.editBattleBackpack).not.toHaveBeenCalled()
  })
})
