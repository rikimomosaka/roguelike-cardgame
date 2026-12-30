// 戦いの場（雷雨・サーチライト）と、帯電の札を、本物の戦闘の画面に流し込む。場も帯電も届かない間は、今までの画面のまま。
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/battle'
import type { BattleStateDto, RunSnapshotDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { BattleView } from './BattleView'
import { actor, card, intent, participant, state } from './testBattle'

vi.mock('../../api/battle', () => ({
  advanceBattle: vi.fn(), autoPlayBattle: vi.fn(), createBattleCommandId: (kind: string) => `id-${kind}`, editBattleBackpack: vi.fn(), endTurn: vi.fn(),
  finalizeBattle: vi.fn(), getBattle: vi.fn(), getBattleReplay: vi.fn(), playCard: vi.fn(), resolveCardChoice: vi.fn(), setBattleController: vi.fn(),
  setBattleReady: vi.fn(), setBattleTarget: vi.fn(), startBattle: vi.fn(), usePotion: vi.fn(), useTacticalSkill: vi.fn(), useUltimateSkill: vi.fn(),
}))
vi.mock('../../hooks/useCardCatalog', () => {
  const entry = (name: string, description: string) => ({ name, rarity: 1, cardType: 'Attack', cost: 1, description, effects: [] })
  const catalog = { burst: entry('過電流', '敵に[N:5]アタック。\n放電3：敵に[N:12]アタック。'), brave: entry('一気呵成', '条件：自身のエナジーが[N:3]以上。\n敵に[N:20]アタック。') }
  return { useCardCatalog: () => ({ names: { burst: '過電流', brave: '一気呵成' }, catalog }), usePotionCatalog: () => ({ names: {}, catalog: {} }) }
})
vi.mock('../../hooks/useCharacterCatalog', () => ({ useCharacterCatalog: () => ({ names: { sera: 'セラ' }, catalog: { sera: { id: 'sera', name: 'セラ', characterClass: 'Striker', maxHp: 40, skills: [] } } }) }))
vi.mock('../../hooks/useEnemyCatalog', () => ({ useEnemyCatalog: () => ({ names: {}, catalog: { viper: { id: 'viper', name: 'ボルトヴァイパー', imageId: 'slime_green_s', deck: [] } } }) }))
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

const SNAPSHOT = { run: { characterId: 'sera', deck: [], relics: [] } } as unknown as RunSnapshotDto
function battle(over: Partial<BattleStateDto> = {}): BattleStateDto {
  const base = state({
    allies: [actor('hero', { definitionId: 'hero', charge: 2, statuses: { strength: 1 } })],
    enemies: [actor('e1', { definitionId: 'viper', charge: 4, intent: { ...intent(18), dischargeAmount: 4 } }), actor('e2', { definitionId: 'viper', slotIndex: 1, intent: intent(6) })], ...over,
  })
  return { ...base, participants: [participant(base, { characterId: 'sera' })] }
}
const all = (selector: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>(selector)]
const body = (id: string) => all(`.kv-actor[data-actor-id="${id}"]`)[0]
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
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
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('帯電の札', () => {
  it('帯電のある人の棒に付き、状態の印の列には混ざらない。無い人には出ない', async () => {
    await open(battle())
    expect(all('.kv-charge').map(node => node.closest<HTMLElement>('.kv-actor')?.dataset.actorId).sort()).toEqual(['e1', 'hero'])
    expect(all('.kv-charge', body('hero'))[0].getAttribute('aria-label')).toBe('帯電 2')
    // 状態の印は、攻勢の 1 つだけ。
    const chips = all('.kv-actor__buffs > .kv-status', body('hero'))
    expect(chips).toHaveLength(1)
    expect(chips[0].textContent).not.toContain('帯電')
    expect(all('.kv-charge__strike, .kv-hp__strike, .kv-field, .kv-weather, .kv-turnbox__warn')).toHaveLength(0)
  })

  it('放電するターンの予告だけに、稲妻が付く', async () => {
    await open(battle())
    expect(all('.kv-intent__bolt', body('e1'))).toHaveLength(1)
    expect(all('.kv-intent__bolt', body('e2'))).toHaveLength(0)
  })

  it('雷雨の間は、全員に「落雷N」と棒の縞。場の札も出る', async () => {
    await open(battle({ fieldId: 'thunderstorm' }))
    expect(all('.kv-charge')).toHaveLength(3)
    expect(all('.kv-charge__strike', body('hero'))[0].textContent).toBe('落雷2')
    expect(all('.kv-charge', body('e2'))[0].dataset.empty).toBe('true')
    expect(all('.kv-hp__strike', body('hero'))).toHaveLength(1)
    expect(screen.getByLabelText('場: 雷雨').textContent).toContain('落雷ダメージを受ける')
    expect(all('.kv-turnbox__warn')).toHaveLength(0)
  })

  it('落雷でダウンする見込みの時だけ、READY の上に警告', async () => {
    await open(battle({ fieldId: 'thunderstorm', allies: [actor('hero', { definitionId: 'hero', charge: 2, currentHp: 2 })], enemies: [actor('e1', { definitionId: 'viper' })] }))
    expect(screen.getByRole('alert').textContent).toBe('落雷でダウンする見込み')
  })
})

describe('サーチライト', () => {
  it('今照らされている敵に光、次に標的が付く味方に輪、場の札に次の相手', async () => {
    await open(battle({ fieldId: 'searchlight', nextLightSide: 'ally', nextLightTargets: ['hero'], enemies: [actor('e1', { definitionId: 'viper', statuses: { marked: 1 } }), actor('e2', { definitionId: 'viper', slotIndex: 1, currentHp: 9 })] }))
    expect(all('.kv-beam')).toHaveLength(1)
    expect(all('.kv-beamnext')).toHaveLength(1)
    expect(all('.kv-field__next')[0].textContent).toBe('次は味方: セラ')
    // 落雷は、雷雨だけの決まり。
    expect(all('.kv-charge__strike')).toHaveLength(0)
  })
})

describe('手札の、条件と放電の行', () => {
  const row = (id: string) => all(`.kv-hand__slot[data-instance-id="${id}"]`)[0]

  it('足りない放電は、その行だけが暗く、札は使える。満たしていない条件は、札ごと使えない', async () => {
    await open(battle({ hand: [card('h1', { cardDefinitionId: 'burst' }), card('h2', { cardDefinitionId: 'brave', cardPlayRestricted: true, cardPlayRestrictionReason: 'エナジーがあと1足りない' })] }))
    expect(all('.card-desc-line--dim', row('h1'))).toHaveLength(1)
    expect(row('h1').dataset.dim).toBeUndefined()
    expect(all('.card-desc-line--unmet', row('h2'))).toHaveLength(1)
    expect(row('h2').dataset.dim).toBe('true')
  })
})
