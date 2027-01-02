// 戦技・奥義の名乗り（画面いっぱいの絵）は、技を使った主人公の物だけを出す。敵・呼んだ仲間の技は、本人の頭の上に名前を出す。
// 戦闘の画面と進行役は本物。差し替えるのは、サーバーへの命令・図鑑・音だけ。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/battle'
import type { BattleEventStepDto, BattleStateDto, RunSnapshotDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { BattleView } from './BattleView'
import { actor, crew, response, step } from './testBattle'

vi.mock('../../api/battle', () => ({
  autoPlayBattle: vi.fn(), createBattleCommandId: (kind: string) => `id-${kind}`, editBattleBackpack: vi.fn(), endTurn: vi.fn(),
  finalizeBattle: vi.fn(), getBattle: vi.fn(), playCard: vi.fn(), resolveCardChoice: vi.fn(), setBattleController: vi.fn(),
  setBattleReady: vi.fn(), setBattleTarget: vi.fn(), startBattle: vi.fn(), usePotion: vi.fn(), useTacticalSkill: vi.fn(), useUltimateSkill: vi.fn(),
}))
vi.mock('../../hooks/useCardCatalog', () => {
  const empty = { names: {}, catalog: {} }
  return { useCardCatalog: () => empty, usePotionCatalog: () => empty }
})
vi.mock('../../hooks/useCharacterCatalog', () => {
  const skill = (id: string, name: string) => ({ id, name, energyCost: 0, comboGaugeCost: 3, oncePerTurn: true, description: '', requiresCardsInHand: false })
  const catalog = {
    default: { id: 'default', name: 'セラ', maxHp: 70, skills: [skill('tactical', '瞬歩'), skill('ultimate', '残光乱舞')] },
    striker_cain: { id: 'striker_cain', name: 'カイン', maxHp: 66, skills: [skill('tactical', '瘴気'), skill('ultimate', '執行')] },
  }
  return { useCharacterCatalog: () => ({ names: { default: 'セラ', striker_cain: 'カイン' }, catalog }) }
})
vi.mock('../../hooks/useEnemyCatalog', () => ({ useEnemyCatalog: () => ({ names: {}, catalog: null }) }))
vi.mock('../../hooks/useUnitCatalog', () => {
  const catalog = { wisp: { id: 'wisp', name: 'ウィスプ', imageId: 'wisp', skills: [{ id: 'ultimate', name: '星火爆発' }] } }
  return { useUnitCatalog: () => ({ names: {}, catalog }) }
})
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
/** セラを操作していて、隣にカインと、呼んだ仲間がいる戦闘。 */
function battle(over: Partial<BattleStateDto> = {}): BattleStateDto {
  const base = crew({ sera: { characterId: 'default' }, cain: { characterId: 'striker_cain' } }, over)
  return { ...base, allies: [...base.allies, actor('wisp-1', { definitionId: 'wisp', slotIndex: 2 })] }
}
const cast = (casterInstanceId: string, over: Partial<BattleEventStepDto['event']> = {}) => step('UseCharacterSkill', { casterInstanceId, note: 'ultimate', ...over })
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

/** ターンの解決で used が流れる間に出た、名乗りと、頭の上の字。 */
async function shownWhile(used: BattleEventStepDto) {
  mocked.getBattle.mockResolvedValue(battle())
  render(
    <TooltipHost>
      <div className="kv-stage kv-app"><BattleView accountId="player" snapshot={SNAPSHOT} kind="Enemy" onReady={vi.fn()} onHp={vi.fn()} onResolved={vi.fn()} /></div>
    </TooltipHost>,
  )
  await pass(3000)
  mocked.setBattleReady.mockResolvedValue(response(battle({ turn: 2 }), [step('ResolutionStarted'), used, step('TurnStart')]))
  fireEvent.click(screen.getByRole('button', { name: 'READY' }))
  const cutins = new Set<string | null>()
  const heads = new Set<string>()
  for (let i = 0; i < 400; i++) {
    await pass(10)
    for (const cutin of document.querySelectorAll('.kv-cutin')) cutins.add(cutin.getAttribute('aria-label'))
    for (const word of document.querySelectorAll('.kv-actor__action')) heads.add(`${word.closest<HTMLElement>('.kv-actor')?.dataset.actorId}:${word.textContent}`)
  }
  return { cutins: [...cutins], heads: [...heads] }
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

describe('戦技・奥義の名乗り', () => {
  it('敵の技では、操作している主人公の名乗りを出さない', async () => {
    expect(await shownWhile(cast('e1', { skillName: '大津波' }))).toEqual({ cutins: [], heads: ['e1:大津波'] })
  })

  it('呼んだ仲間の技でも出さない。名前は図鑑から引く', async () => {
    expect(await shownWhile(cast('wisp-1'))).toEqual({ cutins: [], heads: ['wisp-1:星火爆発'] })
  })

  it('自分の技は、今までどおり名乗る', async () => {
    expect(await shownWhile(cast('h-sera'))).toEqual({ cutins: ['奥義「残光乱舞」'], heads: [] })
    cleanup()
    expect(await shownWhile(cast('h-sera', { note: 'tactical' }))).toEqual({ cutins: ['戦技「瞬歩」'], heads: [] })
  })

  it('隣の主人公の技は、その人の名乗りになる（操作している人の絵と名前で代用しない）', async () => {
    expect(await shownWhile(cast('h-cain'))).toEqual({ cutins: ['奥義「執行」'], heads: [] })
  })
})
