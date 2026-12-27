// かばう（ガーディアンのクラス特性）の画面: かばう相手は、ガーディアンを動かす人が選択状態にしている味方（専用のボタンは無い）。
// かばわれている人の頭の上に、かばっているガーディアンの顔と盾が出る（全員の画面）。決まりは cover.ts。
// 戦闘の画面と進行役は本物。差し替えるのは、サーバーへの命令・図鑑・音だけ。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/battle'
import type { BattleStateDto, RunSnapshotDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { BattleView } from './BattleView'
import type { BattleCompany } from './seats'
import { crew, type Seat } from './testBattle'

vi.mock('../../api/battle', () => ({
  advanceBattle: vi.fn(), autoPlayBattle: vi.fn(), createBattleCommandId: (kind: string) => `id-${kind}`, editBattleBackpack: vi.fn(), endTurn: vi.fn(),
  finalizeBattle: vi.fn(), getBattle: vi.fn(), getBattleReplay: vi.fn(), playCard: vi.fn(), resolveCardChoice: vi.fn(), setBattleController: vi.fn(),
  setBattleReady: vi.fn(), setBattleTarget: vi.fn(), startBattle: vi.fn(), usePotion: vi.fn(), useTacticalSkill: vi.fn(), useUltimateSkill: vi.fn(),
}))
vi.mock('../../hooks/useCardCatalog', () => ({ useCardCatalog: () => ({ names: {}, catalog: {} }), usePotionCatalog: () => ({ names: {}, catalog: {} }) }))
vi.mock('../../hooks/useCharacterCatalog', () => {
  const hero = (id: string, name: string, characterClass: string) => ({
    id, name, characterClass, maxHp: 40, skills: [], classTraitName: characterClass === 'Guardian' ? 'かばう' : '先駆け', classTraitEffects: `${characterClass}の文。`,
  })
  const catalog = { mire: hero('mire', 'ミレイユ', 'Guardian'), sera: hero('sera', 'セラ', 'Striker'), baldo: hero('baldo', 'バルド', 'Guardian') }
  return { useCharacterCatalog: () => ({ names: { mire: 'ミレイユ', sera: 'セラ', baldo: 'バルド' }, catalog }) }
})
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
const mocked = vi.mocked(api)

const SNAPSHOT = { run: { characterId: 'mire', deck: [], relics: [] } } as unknown as RunSnapshotDto
/**
 * g = ミレイユ（ガーディアン。味方の 0 番）、s = セラ（1 番）、b = バルド（ガーディアン。2 番）。
 * pick = ミレイユが選択状態にしている味方の番号（直下と、その席の欄の両方に入れる。サーバーが返す形）。
 */
function trio(pick = 0, seats: { g?: Seat; s?: Seat; b?: Seat } = {}, over: Partial<BattleStateDto> = {}): BattleStateDto {
  return crew({
    g: { characterId: 'mire', targetAllyIndex: pick, ...seats.g }, s: { characterId: 'sera', hp: 33, targetAllyIndex: 1, ...seats.s },
    b: { characterId: 'baldo', targetAllyIndex: 2, ...seats.b },
  }, { targetAllyIndex: pick, ...over })
}

const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const body = (id: string) => document.querySelector<HTMLElement>(`.kv-actor[data-actor-id="${id}"]`)!
const hit = (id: string) => body(id).querySelector<HTMLElement>('.kv-actor__hit')!
const marks = () => [...document.querySelectorAll('.kv-cover')].map(mark => mark.getAttribute('aria-label'))
/** 印が出ている人（かばわれている人の体の中に出る）。 */
const marked = () => [...document.querySelectorAll<HTMLElement>('.kv-actor')].filter(actor => actor.querySelector('.kv-cover')).map(actor => actor.dataset.actorId)

async function open(current: BattleStateDto, company?: BattleCompany) {
  mocked.getBattle.mockResolvedValue(current)
  render(
    <TooltipHost>
      <div className="kv-stage kv-app"><BattleView accountId="player" snapshot={SNAPSHOT} kind="Enemy" onReady={vi.fn()} onHp={vi.fn()} onResolved={vi.fn()} company={company} /></div>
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

describe('かばっている人の印', () => {
  it('ガーディアンが選択状態にしている味方の頭の上に、そのガーディアンの顔が出る（かばう側の上ではない）。「かばう相手」のボタンは無い', async () => {
    await open(trio(1))
    expect(marks()).toEqual(['ミレイユがセラをかばっている'])
    expect(marked()).toEqual(['h-s'])
    expect(document.querySelectorAll('.kv-cover .kv-seatface')).toHaveLength(1)
    // 頭上の物（予告）の枠の中に出る: 枠ごと拡大されるので、スマホでも頭の真上に来る。
    expect(document.querySelector('.kv-cover')!.parentElement!.classList.contains('kv-actor__over')).toBe(true)
    expect(screen.queryByRole('button', { name: /かばう/ })).toBeNull()
    expect(document.querySelector('.kv-aimnote')).toBeNull()
  })

  it('ガーディアンを動かしていない人の画面でも、同じ印が出る（その席の選択から読む）', async () => {
    await open(trio(1), { first: 's' })
    expect(marks()).toEqual(['ミレイユがセラをかばっている'])
    expect(marked()).toEqual(['h-s'])
  })

  it('自分自身か、ほかのガーディアンを選んでいる間は、印を出さない', async () => {
    await open(trio(0))
    expect(marks()).toEqual([])
    cleanup()
    await open(trio(2))
    expect(marks()).toEqual([])
  })

  it('何人ものガーディアンが同じ人を選んでいれば、顔を並べる', async () => {
    await open(trio(1, { b: { targetAllyIndex: 1 } }))
    expect(marks()).toEqual(['ミレイユ・バルドがセラをかばっている'])
    expect(marked()).toEqual(['h-s'])
    expect(document.querySelectorAll('.kv-cover .kv-seatface')).toHaveLength(2)
  })
})

describe('選択を切り替える', () => {
  it('味方を押して選ぶと、印は返事を待たずにその人の上へ移る。送るのは、いつもの対象の変更だけ', async () => {
    await open(trio(0))
    expect(marks()).toEqual([])
    let answer: (state: BattleStateDto) => void = () => {}
    mocked.setBattleTarget.mockReturnValue(new Promise(resolve => { answer = resolve }))
    fireEvent.click(hit('h-s'))
    await pass(0)
    expect(mocked.setBattleTarget).toHaveBeenCalledTimes(1)
    const sent = mocked.setBattleTarget.mock.calls[0][1]
    expect(sent).toEqual(expect.objectContaining({ side: 'Ally', slotIndex: 1, participantId: 'g', actorInstanceId: 'h-g', commandId: 'id-set-target' }))
    expect(sent).not.toHaveProperty('guardTargetInstanceId')
    expect(sent).not.toHaveProperty('clearGuardTarget')
    expect(marks()).toEqual(['ミレイユがセラをかばっている'])
    expect(marked()).toEqual(['h-s'])
    await act(async () => { answer(trio(1, {}, { actionRevision: 8 })) })
    await pass(0)
    expect(marked()).toEqual(['h-s'])
    // 選んでいる味方（足元の魔法陣）と、印の相手は同じ人。
    expect(body('h-s').dataset.target).toBe('true')
  })

  it('ほかのガーディアン・自分自身へ選び直すと、印は消える', async () => {
    await open(trio(1))
    expect(marked()).toEqual(['h-s'])
    mocked.setBattleTarget.mockResolvedValue(trio(2, {}, { actionRevision: 8 }))
    fireEvent.click(hit('h-b'))
    await pass(0)
    expect(marks()).toEqual([])
    mocked.setBattleTarget.mockResolvedValue(trio(0, {}, { actionRevision: 9 }))
    fireEvent.click(hit('h-g'))
    await pass(0)
    expect(marks()).toEqual([])
    mocked.setBattleTarget.mockResolvedValue(trio(1, {}, { actionRevision: 10 }))
    fireEvent.click(hit('h-s'))
    await pass(0)
    expect(marked()).toEqual(['h-s'])
  })

  it('READY の後も、最後に選んでいた味方の印は出たまま', async () => {
    await open(trio(1, { g: { isReady: true } }))
    expect(marks()).toEqual(['ミレイユがセラをかばっている'])
  })
})
