// 進行役の状態が、画面まで届くか: 残光の分身、保存した攻撃の印、仕掛けた伏策。
// 戦闘の画面と進行役は本物。差し替えるのは、サーバーへの命令・図鑑・音だけ。
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/battle'
import type { BattleEventStepDto, BattleReplayCardDto, BattleStateDto, FinisherRecordDto, RunSnapshotDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { USUAL, moodNow } from '../audio/mood'
import { BattleView } from './BattleView'
import { actor, card, intent, participant, response, state, step } from './testBattle'

vi.mock('../../api/battle', () => ({
  autoPlayBattle: vi.fn(), createBattleCommandId: (kind: string) => `id-${kind}`, editBattleBackpack: vi.fn(), endTurn: vi.fn(),
  finalizeBattle: vi.fn(), getBattle: vi.fn(), playCard: vi.fn(), resolveCardChoice: vi.fn(), setBattleController: vi.fn(),
  setBattleReady: vi.fn(), setBattleTarget: vi.fn(), startBattle: vi.fn(), usePotion: vi.fn(), useTacticalSkill: vi.fn(), useUltimateSkill: vi.fn(),
}))
vi.mock('../../hooks/useCardCatalog', () => {
  const entry = (name: string) => ({ name, rarity: 1, cardType: 'Attack', cost: 1, description: '', effects: [] })
  const cards = { slash: entry('斬撃'), snare: entry('落とし穴') }
  return { useCardCatalog: () => ({ names: { slash: '斬撃', snare: '落とし穴' }, catalog: cards }), usePotionCatalog: () => ({ names: {}, catalog: {} }) }
})
vi.mock('../../hooks/useCharacterCatalog', () => ({ useCharacterCatalog: () => ({ names: {}, catalog: null }) }))
vi.mock('../../hooks/useEnemyCatalog', () => ({ useEnemyCatalog: () => ({ names: {}, catalog: null }) }))
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {}, catalog: null }) }))
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(),
  usePresentationSettings: () => ({ effectiveMotionLevel: 'off', flashesEnabled: false, screenShakeEnabled: false }),
}))
vi.mock('../ui/kvHooks', async original => {
  const sound = { se: vi.fn(), bgm: vi.fn(), stop: vi.fn(), duck: vi.fn(), combo: vi.fn() }
  return { ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => sound }
})
/** 「演出を省略」のボタンは、今は出さない設定。残してある働きを確かめるテストだけ、true にして出す。 */
const skipButton = vi.hoisted(() => ({ force: false }))
vi.mock('../../screens/battleScreen/skipButton', async original => {
  const real = await original<typeof import('../../screens/battleScreen/skipButton')>()
  return { get SHOW_SKIP_BUTTON() { return skipButton.force || real.SHOW_SKIP_BUTTON } }
})
const mocked = vi.mocked(api)

const SNAPSHOT = { run: { characterId: 'default', deck: [], relics: [] } } as unknown as RunSnapshotDto
const slash = (id: string) => ({ cardInstanceId: id, definitionId: 'slash', displayName: '斬撃', cardType: 'Attack', rarity: 'Common', costChanges: [], description: '' }) as unknown as BattleReplayCardDto
const RECORD: FinisherRecordDto = {
  afterimageStacks: 1, savedByFinisher: true, isPlannedAfterimageIntentAvailable: true, plannedAfterimageIntent: intent(18),
  cards: [1, 2, 3].map(playSequence => ({ playSequence, card: slash(`c${playSequence}`) })),
}
const TRAP = card('trap', { cardDefinitionId: 'snare', isContingencyArmed: true, contingencyTriggerText: '敵の攻撃を受けた時' })
/** セラの戦闘。 */
function battle(over: Partial<BattleStateDto> = {}): BattleStateDto {
  const base = state({ actionRevision: 7, hand: [card('a', { cardDefinitionId: 'slash' })], ...over })
  return { ...base, participants: [participant(base, { characterId: 'default' })] }
}
const again = (at: number) => step('ReenactCardEffects', { casterInstanceId: 'hero', note: `afterimage:${at}/3`, card: slash(`c${at}`) })
const hit = (targetInstanceId: string): BattleEventStepDto[] => [
  step('AttackFire', { casterInstanceId: 'hero', targetInstanceId, amount: 3, hitIndex: 0 }),
  step('DealDamage', { casterInstanceId: 'hero', targetInstanceId, amount: 3, actualHpLoss: 3, blockedAmount: 0, hitIndex: 0, damageType: 'Attack' }),
]

const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
/** 条件がそろうまで、少しずつ進める。 */
async function until(ready: () => boolean) {
  for (let i = 0; i < 400 && !ready(); i++) await pass(10)
  expect(ready()).toBe(true)
}
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const hero = () => all('.kv-actor[data-actor-id="hero"]')[0]
const saved = () => all('.kv-keeps[data-kind="saved"] .kv-keep')

async function open(current: BattleStateDto) {
  mocked.getBattle.mockResolvedValue(current)
  render(
    <TooltipHost>
      <div className="kv-stage kv-app"><BattleView accountId="player" snapshot={SNAPSHOT} kind="Enemy" onReady={vi.fn()} onHp={vi.fn()} onResolved={vi.fn()} /></div>
    </TooltipHost>,
  )
  await pass(3000)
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
  skipButton.force = false
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('セラの残光', () => {
  const run = async () => {
    await open(battle({ finisherRecord: RECORD }))
    mocked.setBattleReady.mockResolvedValue(response(battle({ turn: 2 }), [
      step('ResolutionStarted'), again(1), ...hit('e1'), again(2), ...hit('e1'), again(3), ...hit('e2'), step('TurnStart'),
    ]))
    fireEvent.click(screen.getByRole('button', { name: 'READY' }))
    await until(() => all('.kv-clone').length > 0)
  }

  it('分身はいつも 1 体。その間、本人は休んでいる。印は、使った物から消えて、終わると全部無くなる', async () => {
    await run()
    const left: string[] = []
    // 分身が出ても、戦場の部品は増えない（景色を暗くする幕を重ねない）。
    const layers = all('.kv-battle > span[aria-hidden]').map(layer => layer.className)
    expect(layers).toEqual(['kv-dusk'])
    for (let i = 0; i < 400 && all('.kv-clone:not([data-leaving])').length > 0; i++) {
      expect(all('.kv-clone')).toHaveLength(1)
      expect(hero().dataset.resting).toBe('true')
      const now = saved().map(mark => mark.dataset.hot ? '!' : '.').join('')
      if (now !== left.at(-1)) left.push(now)
      await pass(10)
    }
    expect(left).toEqual(['!..', '!.', '!'])
    await pass(4000)
    expect(all('.kv-clone')).toEqual([])
    expect(hero().dataset.resting).toBeUndefined()
    expect(saved()).toEqual([])
  })

  it('「演出を省略」のボタンは、流している間も出さない（2027-01-02〜）。READY は元の場所のまま', async () => {
    await run()
    expect(screen.queryByRole('button', { name: '演出を省略' })).toBeNull()
    expect(all('.kv-turnbox__skip')).toEqual([])
    expect(all('.kv-turnbox .kv-ready')).toHaveLength(1)
  })

  it('演出を省略したら、分身はすぐ消えて、本人が戻る', async () => {
    skipButton.force = true
    await run()
    fireEvent.click(screen.getByRole('button', { name: '演出を省略' }))
    await pass(0)
    expect(all('.kv-clone')).toEqual([])
    expect(hero().dataset.resting).toBeUndefined()
  })
})

describe('曲の様子', () => {
  it('自分の番で手が止まると静まり、行動が始まるとすぐ戻る。戦闘を離れると、元の鳴り方に戻る', async () => {
    await open(battle())
    expect(moodNow()).toEqual({ acting: false, danger: false })
    mocked.setBattleReady.mockResolvedValue(response(battle({ turn: 2 }), [step('ResolutionStarted'), ...hit('e1'), step('TurnStart')]))
    fireEvent.click(screen.getByRole('button', { name: 'READY' }))
    await pass(0)
    expect(moodNow().acting).toBe(true)
    // 自分の番に戻っても、少しの間は鳴り続ける（続けてカードを使う人の曲を、途切れさせない）。
    await until(() => all('.kv-battle')[0].dataset.turn !== 'show')
    expect(moodNow().acting).toBe(true)
    await pass(6000)
    expect(moodNow().acting).toBe(false)
    cleanup()
    expect(moodNow()).toEqual(USUAL)
  })

  it('HP が 3 割以下の間だけ、鼓動の様子になる。倒れた後は鳴らさない', async () => {
    for (const [currentHp, danger] of [[13, false], [12, true], [0, false]] as const) {
      await open(battle({ allies: [actor('hero', { definitionId: 'hero', currentHp })] }))
      expect(moodNow().danger, `HP ${currentHp}/40`).toBe(danger)
      cleanup()
    }
  })
})

describe('主人公の横に残る物', () => {
  it('保存した攻撃は、枚数だけ並ぶ。押すと、何が保存されたかと、残光の予定が見られる', async () => {
    await open(battle({ finisherRecord: RECORD }))
    expect(saved()).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: '保存した攻撃 3枚' }))
    const window = screen.getByRole('dialog')
    expect(within(window).getByRole('tab', { selected: true }).textContent).toBe('保存 3')
    expect(window.textContent).toContain('攻撃終了時に、3枚を番号順に1回ずつ再実行します。')
    expect(window.textContent).toContain('残光の予定アタック値: 単体 18')
  })

  it('仕掛けた伏策は、伏せた札で並ぶ。押すと、除外が開く。何も無い時は、何も出さない', async () => {
    await open(battle({ exhaustPile: [TRAP] }))
    expect(all('.kv-keeps[data-kind="armed"] .kv-keep')).toHaveLength(1)
    expect(saved()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: '仕掛けた伏策 1枚' }))
    const window = screen.getByRole('dialog')
    expect(within(window).getByRole('tab', { selected: true }).textContent).toBe('除外 1')
    // 保存した攻撃が無い時は、「保存」の札を出さない。
    expect(within(window).queryByRole('tab', { name: /保存/ })).toBeNull()
  })
})
