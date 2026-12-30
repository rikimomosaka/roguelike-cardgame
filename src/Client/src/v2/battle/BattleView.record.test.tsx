// 前のターンの記録を、戦闘の画面から開いて読む所。戦闘の画面と進行役は本物。差し替えるのは、サーバーへの命令・図鑑・音だけ。
// 見ている間は何も起こさないことと、選んだ物が「その個体だけ」光ることを確かめる。
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/battle'
import type { BattleStateDto, CombatSourceDto, RunSnapshotDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { BattleView } from './BattleView'
import type { BattleGuide } from './guide'
import { actor, card, journalOf, participant, response, state, step } from './testBattle'

vi.mock('../../api/battle', () => ({
  autoPlayBattle: vi.fn(), createBattleCommandId: (kind: string) => `id-${kind}`, editBattleBackpack: vi.fn(), endTurn: vi.fn(),
  finalizeBattle: vi.fn(), getBattle: vi.fn(), getBattleReplay: vi.fn(), playCard: vi.fn(), resolveCardChoice: vi.fn(), setBattleController: vi.fn(),
  setBattleReady: vi.fn(), setBattleTarget: vi.fn(), startBattle: vi.fn(), usePotion: vi.fn(), useTacticalSkill: vi.fn(), useUltimateSkill: vi.fn(),
}))
vi.mock('../../hooks/useCardCatalog', () => {
  const entry = (name: string) => ({ name, rarity: 1, cardType: 'Attack', cost: 1, description: '', effects: [] })
  const cards = { slash: entry('斬撃'), slam: entry('体当たり') }
  return { useCardCatalog: () => ({ names: {}, catalog: cards }), usePotionCatalog: () => ({ names: {}, catalog: {} }) }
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
/** 同じスライムが 2 体。 */
const slimes = (first = 40) => [actor('e1', { definitionId: 'slime', currentHp: first }), actor('e2', { definitionId: 'slime', slotIndex: 1 })]
function battle(over: Partial<BattleStateDto> = {}): BattleStateDto {
  const base = state({ actionRevision: 7, enemies: slimes(), hand: [card('a', { cardDefinitionId: 'slash' })], ...over })
  return { ...base, participants: [participant(base, { characterId: 'default' })] }
}
const by = (definitionId: string, actorInstanceId: string, instanceId: string): CombatSourceDto =>
  ({ kind: 'CardEffect', definitionId, actorInstanceId, ownerInstanceId: actorInstanceId, ownerSlot: 0, instanceId, moveId: null, effectIndex: 0, scope: null })
const blow = (source: CombatSourceDto, targetInstanceId: string, amount: number, guarded = 0) => {
  const shared = { casterInstanceId: source.actorInstanceId, targetInstanceId, hitIndex: 0, source }
  return [step('AttackFire', { ...shared, amount }), step('DealDamage', { ...shared, amount: amount - guarded, blockedAmount: guarded, actualHpLoss: amount - guarded, damageType: 'Attack' })]
}
/** 札 a と b で 2 体を斬り、e1 は倒れ、e2 が反撃したターン。次のターンの手札には a が戻っている。 */
const TURN = response(battle({ turn: 2, enemies: slimes(0), hand: [card('a', { cardDefinitionId: 'slash' })], discardPile: [card('b', { cardDefinitionId: 'slash' })] }), [
  step('ResolutionStarted'), ...blow(by('slash', 'hero', 'a'), 'e1', 40), step('ActorDeath', { casterInstanceId: 'hero', targetInstanceId: 'e1' }), ...blow(by('slash', 'hero', 'b'), 'e2', 6),
  ...blow(by('slam', 'e2', 'card_1'), 'hero', 17, 9), step('TurnStart'),
])

const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const lit = () => all('[data-kv-lit]').map(({ dataset }) => dataset.actorId ?? dataset.instanceId)
/** サーバーへ送った命令の数（状態を読むだけの物は数えない）。 */
const sent = () => Object.entries(mocked).reduce((sum, [name, fn]) => sum + (vi.isMockFunction(fn) && !/^getBattle/.test(name) ? fn.mock.calls.length : 0), 0)

async function open(current: BattleStateDto, guide?: BattleGuide) {
  mocked.getBattle.mockResolvedValue(current)
  // 「前のターン」へは、LOG の窓を通って行く。その窓が読む行動の記録は、空でよい。
  mocked.getBattleReplay.mockResolvedValue(journalOf([]))
  render(
    <TooltipHost>
      <div className="kv-stage kv-app"><BattleView accountId="player" snapshot={SNAPSHOT} kind="Enemy" onReady={vi.fn()} onHp={vi.fn()} onResolved={vi.fn()} guide={guide} /></div>
    </TooltipHost>,
  )
  await pass(3000)
}
/** 1 ターン進めた所。 */
async function played() {
  await open(battle())
  mocked.setBattleReady.mockResolvedValue(TURN)
  fireEvent.click(screen.getByRole('button', { name: 'READY' }))
  await pass(20000)
}
const press = (target: Element, at = { clientX: 5, clientY: 5 }) => {
  fireEvent.pointerDown(target, at)
  fireEvent.pointerUp(target, at)
  fireEvent.click(target, at)
}
const readOf = (name: string | RegExp) => {
  // 「前のターン」は、左下の「LOG」の窓の見出しから開く（右上のボタンは無くした）。
  if (name === '前のターン') fireEvent.click(screen.getByRole('button', { name: 'LOG（行動の記録）' }))
  fireEvent.click(screen.getByRole('button', { name }))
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

describe('前のターンの記録を開く', () => {
  it('体力の棒を押すと、その人に起きた事だけが、元のカードから並ぶ', async () => {
    await played()
    readOf('playerの前のターンの記録')
    const box = screen.getByRole('dialog', { name: 'ターン1に起きた事' })
    expect(all('.kv-rec__chip').map(chip => chip.textContent)).toEqual(['体当たり'])
    fireEvent.click(within(box).getByRole('button', { name: /17のアタックを受けた。ブロックで9を防いだ。HPが8減った。/ }))
    expect(lit()).toEqual(['hero'])
    // もう一度押すと、消える。
    fireEvent.click(all('.kv-rec__plate')[0])
    expect(lit()).toEqual([])
  })

  it('蓄電・放電・刻印・落雷も、顔だけでなく、変わった数まで並ぶ。場が起こした事の元は、場の名前と印', async () => {
    await open(battle())
    const sky: CombatSourceDto = { kind: 'Field', definitionId: 'thunderstorm', actorInstanceId: null, ownerInstanceId: null, ownerSlot: null, instanceId: null, moveId: null, effectIndex: 0, scope: null }
    const mine = { casterInstanceId: 'hero', targetInstanceId: 'hero', source: by('slash', 'hero', 'a') }
    mocked.setBattleReady.mockResolvedValue(response(battle({ turn: 2 }), [
      step('ResolutionStarted'),
      step('ChargeGained', { ...mine, amount: 1, order: 1 }), step('ChargeGained', { ...mine, amount: 1, order: 2, note: 'engraved' }),
      step('ChargeSpent', { ...mine, amount: 2 }), step('ChargeSpent', { ...mine, amount: 0, note: 'short:5' }), step('ChargeEngraved', { ...mine, amount: 3, note: 'drawPile' }),
      step('DealDamage', { targetInstanceId: 'e1', amount: 4, actualHpLoss: 4, damageType: 'Lightning', source: sky }),
      step('TurnStart'),
    ]))
    fireEvent.click(screen.getByRole('button', { name: 'READY' }))
    await pass(20000)
    readOf('前のターン')
    expect(all('.kv-rec__plate').map(plate => plate.textContent)).toEqual(['帯電 +1', '刻印 帯電 +1', '放電 帯電 −2', '放電 不発（あと5）', '蓄電を刻印 ×3', 'HP −4'])
    const storm = all('.kv-rec__chip').at(-1)!
    expect(storm.textContent).toBe('雷雨')
    expect(storm.querySelector('.kv-rec__icon')).not.toBeNull()
  })

  it('まだ記録が無い最初のターンと、練習の戦闘では、入口を出さない', async () => {
    await open(battle())
    expect(all('.kv-actor__trace, .kv-gauge__trace')).toEqual([])
    expect(screen.queryByRole('button', { name: '前のターン' })).toBeNull()
    cleanup()
    await open(battle({ turn: 3 }), { allow: () => true, onIdle: () => {}, onSettled: () => {} } as unknown as BattleGuide)
    expect(all('.kv-actor__trace')).toEqual([])
  })

  it('画面を読み込み直した後は、記録が無いことを伝える', async () => {
    await open(battle({ turn: 3 }))
    readOf('前のターン')
    expect(screen.getByRole('dialog').textContent).toContain('画面を読み込み直したため、前のターンの記録はありません。')
  })
})

describe('選んだ物を光らせる', () => {
  it('倒れた敵を選んでも、同じ名前の別の敵は光らない', async () => {
    await played()
    readOf('前のターン')
    fireEvent.click(all('.kv-rec__plate').find(plate => plate.textContent?.includes('倒れた')) as HTMLElement)
    expect(all('.kv-rec__detail')[0].textContent).toContain('スライム（倒れた）')
    expect(lit()).toEqual([])
    expect(all('[data-kv-shine]')).toEqual([])
  })

  it('手札にある札は、その 1 枚が光る。手札に無い札は、今どこにあるかだけを書く', async () => {
    await played()
    readOf('前のターン')
    const [first, second] = all('.kv-rec__chip')
    fireEvent.click(first)
    expect(lit()).toEqual(['a'])
    fireEvent.click(second)
    expect(lit()).toEqual([])
    expect(all('.kv-rec__detail')[0].textContent).toContain('今は捨札にあります。')
    // 敵のカードは、使った敵が光る。
    fireEvent.click(all('.kv-rec__chip')[2])
    expect(lit()).toEqual(['e2'])
    readOf('閉じる')
    expect(lit()).toEqual([])
  })
})

describe('見ている間', () => {
  it('キーを押しても、カード・READY・AUTO・技は動かない', async () => {
    await played()
    readOf('前のターン')
    const before = sent()
    for (const key of ['1', 'e', 'a', 'q', 'w']) fireEvent.keyDown(document.body, { key })
    await pass(3000)
    expect(sent()).toBe(before)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('窓の外を押すと閉じる。中で押し始めて外で離した時は、閉じない', async () => {
    await played()
    readOf('前のターン')
    const scrim = all('.kv-scrim')[0]
    fireEvent.pointerDown(all('.kv-record')[0])
    fireEvent.click(scrim)
    expect(screen.queryByRole('dialog')).not.toBeNull()
    press(scrim)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('戦場の相手を押すと、対象は変えずに、その相手の分へ切り替わる', async () => {
    await played()
    readOf('playerの前のターンの記録')
    const before = sent()
    const foe = all('.kv-actor[data-actor-id="e2"]')[0]
    press(all('.kv-scrim')[0], { clientX: parseFloat(foe.style.left), clientY: parseFloat(foe.style.top) - 20 })
    expect(all('.kv-record__topics > button[aria-pressed="true"]').map(button => button.getAttribute('aria-label'))).toEqual(['スライム HP −6'])
    expect(sent()).toBe(before)
  })

  it('ターンが始まったら閉じる', async () => {
    await played()
    let answer: (reply: typeof TURN) => void = () => {}
    mocked.setBattleReady.mockReturnValue(new Promise(resolve => { answer = resolve }))
    fireEvent.click(screen.getByRole('button', { name: 'READY' }))
    readOf('前のターン')
    expect(screen.queryByRole('dialog')).not.toBeNull()
    answer(response(battle({ turn: 3 }), [step('ResolutionStarted'), ...blow(by('slam', 'e2', 'card_1'), 'hero', 4), step('TurnStart')]))
    await pass(200)
    expect(all('.kv-battle')[0].dataset.turn).toBe('show')
    expect(screen.queryByRole('dialog')).toBeNull()
    await pass(20000)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
