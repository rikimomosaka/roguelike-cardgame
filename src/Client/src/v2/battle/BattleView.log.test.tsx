// 行動の記録を開いて、戦場で見せ直す所。戦闘の画面と 2 つの進行役は本物。差し替えるのは、サーバーとのやり取り・図鑑・音だけ。
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/battle'
import type { BattleReplayEntryDto, BattleStateDto, RunSnapshotDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { BattleView } from './BattleView'
import type { BattleGuide } from './guide'
import type { BattleRoom } from './seats'
import { actor, card, entryOf, journalOf, participant, response, state, step, usedCard } from './testBattle'

vi.mock('../../api/battle', () => ({
  autoPlayBattle: vi.fn(), createBattleCommandId: (kind: string) => `id-${kind}`, editBattleBackpack: vi.fn(), endTurn: vi.fn(),
  finalizeBattle: vi.fn(), getBattle: vi.fn(), getBattleReplay: vi.fn(), playCard: vi.fn(), resolveCardChoice: vi.fn(), setBattleController: vi.fn(),
  setBattleReady: vi.fn(), setBattleTarget: vi.fn(), startBattle: vi.fn(), usePotion: vi.fn(), useTacticalSkill: vi.fn(), useUltimateSkill: vi.fn(),
}))
vi.mock('../../hooks/useCardCatalog', () => {
  const entry = (name: string) => ({ name, rarity: 1, cardType: 'Attack', cost: 1, description: '', effects: [] })
  const cards = { slash: entry('斬撃'), guard: entry('構え'), slam: entry('体当たり') }
  return { useCardCatalog: () => ({ names: { slash: '斬撃', guard: '構え' }, catalog: cards }), usePotionCatalog: () => ({ names: {}, catalog: {} }) }
})
vi.mock('../../hooks/useRelicCatalog', () => ({ useRelicCatalog: () => ({ names: {}, catalog: null }) }))
vi.mock('../../hooks/useCharacterCatalog', () => ({ useCharacterCatalog: () => ({ names: {}, catalog: null }) }))
vi.mock('../../hooks/useEnemyCatalog', () => ({ useEnemyCatalog: () => ({ names: {}, catalog: { slime: { name: 'スライム', imageId: 'slime_green_s' } } }) }))
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {}, catalog: null }) }))
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(),
  usePresentationSettings: () => ({ effectiveMotionLevel: 'off', flashesEnabled: false, screenShakeEnabled: false }),
}))
vi.mock('../ui/kvHooks', async original => {
  const sound = { se: vi.fn(), bgm: vi.fn(), stop: vi.fn(), duck: vi.fn(), combo: vi.fn() }
  return { ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => sound }
})
const mocked = vi.mocked(api)

const SNAPSHOT = { run: { characterId: 'default', deck: [], relics: [] } } as unknown as RunSnapshotDto
/** 敵の体力で、どの時点の戦場が映っているかを見分ける。今は 12。 */
function battle(turn: number, life: number, over: Partial<BattleStateDto> = {}, hand = ['slash']): BattleStateDto {
  const base = state({ turn, actionRevision: 7, enemies: [actor('e1', { definitionId: 'slime', currentHp: life })], hand: hand.map((id, at) => card(`${id}${at}`, { cardDefinitionId: id })), ...over })
  return {
    ...base, participants: [participant(base, { characterId: 'default' })],
    enemyParticipants: [{ participantId: 'enemy:e1', actorInstanceId: 'e1', energy: 1, handCount: 2, drawPileCount: 3, discardPileCount: 0, exhaustPileCount: 0 }],
  }
}
const NOW = battle(2, 12)
const FOE = { participantId: 'enemy:e1', actorInstanceId: 'e1' }
/** 1 ターン目: 自分は 斬撃 → 構え、敵は 体当たり。2 ターン目は、まだ誰も何もしていない。 */
const RECORDS: Record<string, readonly BattleReplayEntryDto[]> = {
  'p1:1': [
    entryOf(1, { card: usedCard('slash', '斬撃', { description: '敵単体に[N:6]アタック。' }), stateBefore: battle(1, 40, {}, ['slash', 'guard']), stateAfter: battle(1, 38, {}, ['guard']) }),
    entryOf(2, { card: usedCard('guard', '構え'), stateBefore: battle(1, 38, {}, ['guard']), stateAfter: battle(1, 36, {}, []) }),
  ],
  'enemy:e1:1': [entryOf(3, { ...FOE, card: usedCard('slam', '体当たり'), stateBefore: battle(1, 36), stateAfter: battle(1, 35) })],
}

const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const life = () => all('.kv-actor[data-actor-id="e1"] .kv-hp')[0]?.getAttribute('aria-valuenow')
const filming = () => all('.kv-battle')[0].dataset.film === 'true'
const rows = () => all('.kv-record__rows > section').map(row => `${row.querySelector('h3')?.textContent}: ${[...row.querySelectorAll('.kv-rec__chip')].map(chip => chip.textContent).join('、') || row.querySelector('.kv-rec__when')?.textContent}`)
const pressed = () => all('.kv-rec__chip[aria-pressed="true"]').map(chip => chip.textContent)
const place = () => all('.kv-reelbar')[0].getAttribute('aria-label')
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) => fireEvent.click(button(name))
/** サーバーへ送った命令の数（読むだけの物は数えない）。 */
const sent = () => Object.entries(mocked).reduce((sum, [name, fn]) => sum + (vi.isMockFunction(fn) && !/^getBattle/.test(name) ? fn.mock.calls.length : 0), 0)

async function open({ current = NOW, guide, room }: { current?: BattleStateDto; guide?: BattleGuide; room?: BattleRoom } = {}) {
  mocked.getBattle.mockResolvedValue(current)
  mocked.getBattleReplay.mockImplementation((_, { participantId, turn } = {}) => Promise.resolve(journalOf([...RECORDS[`${participantId}:${turn}`] ?? []])))
  render(
    <TooltipHost>
      <div className="kv-stage kv-app"><BattleView accountId="player" snapshot={SNAPSHOT} kind="Enemy" onReady={vi.fn()} onHp={vi.fn()} onResolved={vi.fn()} guide={guide} company={room && { room }} onTurn={onTurn} /></div>
    </TooltipHost>,
  )
  await pass(3000)
}
/** 上の帯へ知らせた、今見せているターン（旅の帯が「TURN N」を出す）。 */
const onTurn = vi.fn()
async function read(options?: Parameters<typeof open>[0]) {
  await open(options)
  press('LOG（行動の記録）')
  await pass(50)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  window.innerWidth = 1280
  window.innerHeight = 720
  Object.values(mocked).forEach(fn => { if (vi.isMockFunction(fn)) fn.mockReset() })
})
afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('行動の記録を開く', () => {
  it('今のターンから順に、使った物が並ぶ。開いただけでは、今の戦いが映ったまま', async () => {
    await read()
    expect(screen.getByRole('dialog', { name: /^LOG\s*行動の記録$/ })).toBeTruthy()
    expect(rows()).toEqual(['ターン2: 行動なし', 'ターン1: 斬撃、構え'])
    expect([filming(), life()]).toEqual([false, '12'])
  })

  it('顔を押しても、戦場の相手を押しても、その人の行動に替わる', async () => {
    await read()
    press('スライム')
    await pass(50)
    expect(rows()).toEqual(['ターン2: 行動なし', 'ターン1: 体当たり'])
    expect(all('.kv-rec__detail')[0].textContent).toContain('エナジー 1・手札 2枚')
    press('player')
    await pass(50)
    const foe = all('.kv-actor[data-actor-id="e1"]')[0]
    const at = { clientX: parseFloat(foe.style.left), clientY: parseFloat(foe.style.top) - 20 }
    fireEvent.pointerDown(all('.kv-scrim')[0], at)
    fireEvent.click(all('.kv-scrim')[0], at)
    await pass(50)
    expect(rows()).toEqual(['ターン2: 行動なし', 'ターン1: 体当たり'])
  })

  it('読めなかったターンは、もう一度読める', async () => {
    await open()
    mocked.getBattleReplay.mockRejectedValue(new Error('offline'))
    press('LOG（行動の記録）')
    await pass(50)
    expect(rows()[1]).toContain('読み込めませんでした。')
    mocked.getBattleReplay.mockImplementation((_, { participantId, turn } = {}) => Promise.resolve(journalOf([...RECORDS[`${participantId}:${turn}`] ?? []])))
    fireEvent.click(screen.getAllByRole('button', { name: 'もう一度' })[0])
    await pass(50)
    expect(rows()).toEqual(['ターン2: 行動なし', 'ターン1: 斬撃、構え'])
  })

  it('練習の戦闘では、入口を出さない', async () => {
    await open({ guide: { allow: () => true, onIdle: () => {}, onSettled: () => {} } as unknown as BattleGuide })
    expect(screen.queryByRole('button', { name: 'LOG（行動の記録）' })).toBeNull()
    expect(all('.kv-logbtn')).toHaveLength(0)
  })

  it('「LOG」は、エナジーと山札の間に並ぶ。右上の「行動の記録」「前のターン」「ターン」は無い', async () => {
    await open()
    const [energy, log, draw] = [all('.kv-energy')[0], all('.kv-logbtn')[0], all('.kv-pile[data-pile="draw"]')[0]]
    expect(log.textContent).toBe('LOG')
    expect(energy.compareDocumentPosition(log) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(log.compareDocumentPosition(draw) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(log.closest('.kv-power')).toBe(energy.closest('.kv-power'))
    expect(all('.kv-turnbar, .kv-turnmark')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: '行動の記録' })).toBeNull()
    expect(screen.queryByRole('button', { name: '前のターン' })).toBeNull()
    // 今のターンは、上の帯へ知らせる。
    expect(onTurn.mock.lastCall?.[0]).toEqual({ turn: 2, film: false })
  })

  it('開いて閉じても、手札・選んでいる相手・READY はそのまま。何も送らない', async () => {
    await open()
    const before = { hand: all('.kv-hand__slot').length, target: all('.kv-actor[data-target]').map(node => node.dataset.actorId), ready: screen.getByRole('button', { name: 'READY' }).getAttribute('aria-disabled'), sent: sent() }
    press('LOG（行動の記録）')
    await pass(50)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '閉じる' }))
    await pass(50)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect({ hand: all('.kv-hand__slot').length, target: all('.kv-actor[data-target]').map(node => node.dataset.actorId), ready: screen.getByRole('button', { name: 'READY' }).getAttribute('aria-disabled'), sent: sent() }).toEqual(before)
  })
})

describe('戦場で見せ直す', () => {
  it('選んだ 1 件だけを、使う前から見せる。文と手元も、その時の物。閉じると、今に戻る', async () => {
    await read()
    const before = sent()
    press('斬撃')
    await pass(1)
    expect([filming(), life(), pressed(), place()]).toEqual([true, '40', ['斬撃'], 'ターン1の再生 0/2'])
    expect(onTurn.mock.lastCall?.[0]).toEqual({ turn: 1, film: true })
    await pass(8000)
    expect([life(), pressed(), place()]).toEqual(['38', ['斬撃'], 'ターン1の再生 1/2'])
    const side = all('.kv-rec__detail')[0].textContent
    expect(side).toContain('敵単体に6アタック。')
    expect(side).toContain('手札: 構え')
    fireEvent.keyDown(window, { key: 'Escape' })
    await pass(50)
    expect([filming(), life(), sent() - before]).toEqual([false, '12', 0])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('再生は、ターンの終わりまで続ける。もう一度押すと、最初から', async () => {
    await read()
    press('再生')
    await pass(1)
    expect(life()).toBe('40')
    await pass(16000)
    expect([life(), pressed(), place()]).toEqual(['36', ['構え'], 'ターン1の再生 2/2'])
    expect(button('ひとつ後').hasAttribute('disabled')).toBe(true)
    press('再生')
    await pass(1)
    expect([life(), pressed()]).toEqual(['40', ['斬撃']])
  })

  it('停止は、流していた 1 件の前へ戻る。ひとつ前・ひとつ後は、動かさずに移る', async () => {
    await read()
    press('構え')
    await pass(1)
    press('停止')
    expect([life(), pressed(), place()]).toEqual(['38', ['斬撃'], 'ターン1の再生 1/2'])
    await pass(8000)
    expect(life()).toBe('38')
    press('ひとつ後')
    expect([life(), pressed(), place()]).toEqual(['36', ['構え'], 'ターン1の再生 2/2'])
    press('ひとつ前')
    press('ひとつ前')
    expect([life(), pressed(), place()]).toEqual(['40', [], 'ターン1の再生 0/2'])
    expect(button('ひとつ前').hasAttribute('disabled')).toBe(true)
  })

  it('見ている間は、キーを押しても、カード・READY・AUTO・技は動かない', async () => {
    await read()
    press('斬撃')
    await pass(1)
    const before = sent()
    for (const key of ['1', 'e', 'a', 'q', 'w']) fireEvent.keyDown(document.body, { key })
    await pass(3000)
    expect(sent()).toBe(before)
    expect(screen.queryByRole('dialog')).not.toBeNull()
  })

  it('ターンが始まったら閉じて、今の戦いを映す', async () => {
    await open()
    let answer: (reply: ReturnType<typeof response>) => void = () => {}
    mocked.setBattleReady.mockReturnValue(new Promise(resolve => { answer = resolve }))
    press('READY')
    press('LOG（行動の記録）')
    await pass(50)
    press('斬撃')
    await pass(50)
    expect(filming()).toBe(true)
    answer(response(battle(3, 5), [step('ResolutionStarted'), step('TurnStart')]))
    await pass(200)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(filming()).toBe(false)
  })
})

describe('ルームで見ている間', () => {
  /** 知らせを送れる部屋。 */
  function roomOf() {
    const listeners = new Set<(sequence?: number) => void>()
    const room: BattleRoom = {
      me: 'p1', host: true, nameOf: id => id, colorOf: () => '#fff', away: new Set(), linked: true, over: false, onInspect: vi.fn(), onTakeBack: vi.fn(),
      subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    }
    return { room, tell: (sequence: number) => act(async () => { listeners.forEach(listener => listener(sequence)); await vi.advanceTimersByTimeAsync(50) }) }
  }

  it('ほかの人が動くと、並びに加わる。最後まで流して待っていたら、続きも流れる', async () => {
    const { room, tell } = roomOf()
    await read({ room })
    const more = entryOf(9, { turn: 2, card: usedCard('slash', '追い討ち'), stateBefore: battle(2, 12), stateAfter: battle(2, 11) })
    mocked.getBattleReplay.mockImplementation((_, { turn } = {}) => Promise.resolve(journalOf(turn === 2 ? [more] : [...RECORDS['p1:1']])))
    await tell(9)
    expect(rows()[0]).toBe('ターン2: 追い討ち')
    expect(filming()).toBe(false)
    press('追い討ち')
    await pass(8000)
    expect([life(), place()]).toEqual(['11', 'ターン2の再生 1/1'])
    // 1 件だけ見せた後は、待っていないので、続きが届いても流れない。
    mocked.getBattleReplay.mockImplementation(() => Promise.resolve(journalOf([more, entryOf(10, { turn: 2, card: usedCard('guard', '守り'), stateBefore: battle(2, 11), stateAfter: battle(2, 10) })])))
    await tell(10)
    await pass(8000)
    expect(life()).toBe('11')
    press('再生')
    await pass(8000)
    expect([life(), place()]).toEqual(['10', 'ターン2の再生 2/2'])
    // 「再生」で最後まで流した後は、続きも流れる。
    mocked.getBattleReplay.mockImplementation(() => Promise.resolve(journalOf([more, entryOf(10, { turn: 2, card: usedCard('guard', '守り'), stateBefore: battle(2, 11), stateAfter: battle(2, 10) }), entryOf(11, { turn: 2, card: usedCard('slash', '締め'), stateBefore: battle(2, 10), stateAfter: battle(2, 9) })])))
    await tell(11)
    await pass(8000)
    expect([life(), place()]).toEqual(['9', 'ターン2の再生 3/3'])
  })
})
