// 休憩所の窓: 自分の主人公と、持っているサモンカードの HP。「休む」にカーソルを合わせると、休んだ後の HP を先に見せる。
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RestHealPreviewDto, RunStateDto } from '../../api/types'
import { RestLayer } from './RestLayer'
import type { RunTools } from './runTools'

vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(), usePresentationSettings: () => ({ effectiveMotionLevel: 'off' }),
}))
vi.mock('../../hooks/useCardCatalog', () => {
  const summon = (name: string, rarity: number, hp: number, maxHp: number, imageId: string) =>
    ({ name, displayName: null, rarity, cardType: 'Unit', cost: 1, description: '', upgradable: false, summon: { sourceId: imageId, imageId, isEnemy: true, hp, maxHp } })
  const catalog: Record<string, unknown> = {
    strike: { name: '斬撃', displayName: null, rarity: 1, cardType: 'Attack', cost: 1, description: '', upgradable: true },
    guard: { name: '守り', displayName: null, rarity: 1, cardType: 'Skill', cost: 1, description: '', upgradable: true },
    'summon.jaw_worm.r2.c1.h18': summon('ジョウ・ワーム', 2, 18, 40, 'jaw_worm'),
    'summon.cave_bat_a.r1.c1.hf': summon('洞窟コウモリ', 1, 30, 30, 'cave_bat_a'),
  }
  return { useCardCatalog: () => ({ names: {}, catalog }), usePotionCatalog: () => ({ names: {}, catalog: {} }) }
})
vi.mock('../../hooks/useCharacterCatalog', () => ({ useCharacterCatalog: () => ({ names: { sera: 'セラ' }, catalog: null }) }))
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {} }) }))
vi.mock('../../hooks/useSummonCardCatalog', async () => {
  const { EMPTY_SUMMON_CATALOG } = await import('../../api/summonCards')
  return { useSummonCardCatalog: () => EMPTY_SUMMON_CATALOG }
})
vi.mock('../ui/kvHooks', async original => {
  const sound = { se: vi.fn(), bgm: vi.fn(), stop: vi.fn(), duck: vi.fn(), combo: vi.fn() }
  return { ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => sound }
})

const WORM = 'summon.jaw_worm.r2.c1.h18', BAT = 'summon.cave_bat_a.r1.c1.hf'
const preview = (over: Partial<RestHealPreviewDto> = {}): RestHealPreviewDto => ({
  currentHpBefore: 30, maxHpBefore: 80, basePercent: 30, baseHealAmount: 24, passiveBonusAmount: 0, currentHpAfter: 54, maxHpAfter: 80,
  summonCards: [{ deckIndex: 1, hpBefore: 18, hpAfter: 30, maxHp: 40 }, { deckIndex: 2, hpBefore: 30, hpAfter: 30, maxHp: 30 }], ...over,
})
const run = (over: Partial<RunStateDto> = {}) => ({
  currentAct: 1, currentNodeId: 3, characterId: 'sera', currentHp: 30, maxHp: 80, activeRestPending: true, activeRestCompleted: false,
  deck: [{ id: 'strike', upgraded: false }, { id: WORM, upgraded: false }, { id: BAT, upgraded: false }], restHealPreview: preview(), ...over,
}) as unknown as RunStateDto

function open(state: RunStateDto) {
  const tools: RunTools = { accountId: 'alice', run: state, busy: false, perform: async () => true }
  render(<RestLayer tools={tools} onClose={vi.fn()} />)
}
const rows = () => [...document.querySelectorAll<HTMLElement>('.kv-rest__hp')]
const labels = () => rows().map(row => row.getAttribute('aria-label'))
/** 行ごとの [今の HP の割合, 青く出す所の先]。 */
const bars = () => rows().map(row => {
  const bar = row.querySelector<HTMLElement>('.kv-hp')!
  return [bar.style.getPropertyValue('--kv-hp-ratio'), bar.style.getPropertyValue('--kv-hp-after')].map(Number)
})
const rest = () => screen.getByRole('button', { name: /^休む/ })

beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('休憩所の HP', () => {
  it('自分の主人公の下に、持っているサモンカードが、デッキの順に並ぶ。左に、主人公は顔、サモンカードはカードの絵', () => {
    open(run())
    expect(labels()).toEqual(['セラ HP 30/80', 'ジョウ・ワーム HP 18/40', '洞窟コウモリ HP 30/30'])
    const [hero, worm, bat] = rows()
    expect(hero.querySelector('.kv-seatface')).not.toBeNull()
    expect(worm.querySelector('.card-owner-art-host > .card-owner-art--summon-r')?.getAttribute('data-owner')).toBe('jaw_worm')
    expect(bat.querySelector('.card-owner-art-host > .card-owner-art--summon-c')?.getAttribute('data-owner')).toBe('cave_bat_a')
    // 合わせていない間は、戻る分を出さない。
    expect(bars()).toEqual([[30 / 80, 30 / 80], [18 / 40, 18 / 40], [1, 1]])
    expect(document.querySelector('.kv-rest__lives')?.hasAttribute('data-many')).toBe(false)
  })

  it('「休む」にカーソルを合わせると、だれの HP がどうなるかを出す（戻る分を棒の先に、数は「前→後」。満タンは同じ数）。離すと戻る', () => {
    open(run())
    fireEvent.mouseEnter(rest())
    expect(labels()).toEqual(['セラ HP 30→54', 'ジョウ・ワーム HP 18→30', '洞窟コウモリ HP 30→30'])
    expect(bars()).toEqual([[30 / 80, 54 / 80], [18 / 40, 30 / 40], [1, 1]])
    expect(rows().map(row => row.querySelector('.kv-rest__num')?.textContent)).toEqual(['→', '→', '→'])
    fireEvent.mouseLeave(rest())
    expect(labels()).toEqual(['セラ HP 30/80', 'ジョウ・ワーム HP 18/40', '洞窟コウモリ HP 30/30'])
    // キーで選んだ時も出す。
    fireEvent.focus(rest())
    expect(labels()[0]).toBe('セラ HP 30→54')
  })

  it('「休む」の説明には、HP の動きを書かない（棒と数で分かる）', () => {
    open(run())
    expect(rest().querySelector('small')?.textContent).toBe('最大HPの30％を回復する。')
  })

  it('休むと最大 HP が増える時も、棒は右の端までにする', () => {
    open(run({ currentHp: 70, restHealPreview: preview({ currentHpBefore: 70, currentHpAfter: 85, maxHpAfter: 85 }) }))
    fireEvent.mouseEnter(rest())
    expect(labels()[0]).toBe('セラ HP 70→85')
    expect(bars()[0]).toEqual([70 / 80, 1])
  })

  it('サモンカードの予告を返さない前の版のサーバーでは、サモンカードの行は今の HP のまま（主人公だけ出す）', () => {
    open(run({ restHealPreview: preview({ summonCards: undefined }) }))
    fireEvent.mouseEnter(rest())
    expect(labels()).toEqual(['セラ HP 30→54', 'ジョウ・ワーム HP 18/40', '洞窟コウモリ HP 30/30'])
  })

  it('休んだ後は、新しい HP をそのまま出す（予告は出さない）', () => {
    open(run({ currentHp: 54, activeRestCompleted: true, restHealPreview: null, deck: [{ id: 'strike', upgraded: false }, { id: BAT, upgraded: false }] as RunStateDto['deck'] }))
    expect(labels()).toEqual(['セラ HP 54/80', '洞窟コウモリ HP 30/30'])
    expect(screen.queryByRole('button', { name: /^休む/ })).toBeNull()
  })

  it('サモンカードが 5 枚からは、2 列に並べる', () => {
    open(run({ deck: Array(5).fill({ id: WORM, upgraded: false }), restHealPreview: preview({ summonCards: [] }) }))
    expect(rows()).toHaveLength(6)
    expect(document.querySelector('.kv-rest__lives')?.getAttribute('data-many')).toBe('true')
  })

  it('カーソルを合わせられない端末（指で押すスマホ）では、休む前から、いつも出す', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(hover: none)' }))
    open(run())
    expect(labels()).toEqual(['セラ HP 30→54', 'ジョウ・ワーム HP 18→30', '洞窟コウモリ HP 30→30'])
  })
})

describe('鍛える窓', () => {
  const forgeButton = () => screen.getByRole('button', { name: /^鍛える/ })
  const picks = () => [...document.querySelectorAll<HTMLElement>('.kv-deckselect__grid .kv-pick')]
  const mixed = [{ id: 'strike', upgraded: false }, { id: WORM, upgraded: false }, { id: 'strike', upgraded: true }, { id: 'guard', upgraded: false }] as RunStateDto['deck']

  it('デッキの全部が、デッキの順に並ぶ。強化できないカード（強化済み・強化の無いカード）は、暗く出て選べない', () => {
    open(run({ deck: mixed }))
    fireEvent.click(forgeButton())
    expect(picks().map(pick => [pick.getAttribute('data-card-id'), pick.getAttribute('data-locked')])).toEqual([
      ['strike', null], [WORM, 'true'], ['strike', 'true'], ['guard', null],
    ])
    expect(picks()[2].getAttribute('aria-label')).toBe('strike＋（選べません）')
    expect(document.querySelector('.kv-deckselect__hint')?.textContent).toBe('強化するカードを1枚選びます。暗いカードは、強化できません。')
    // 強化できないカードを押しても、決定のボタンは押せないまま。
    fireEvent.click(picks()[1])
    fireEvent.keyDown(picks()[2], { key: 'Enter' })
    expect(screen.getByRole('button', { name: '強化する' })).toBeDisabled()
  })

  it('強化できるカードを選ぶと、そのカードのデッキの位置で強化する（強化できないカードが間にあっても、ずれない）', async () => {
    const perform = vi.fn(async () => true)
    render(<RestLayer tools={{ accountId: 'alice', run: run({ deck: mixed }), busy: false, perform }} onClose={vi.fn()} />)
    fireEvent.click(forgeButton())
    fireEvent.click(picks()[3])
    fireEvent.click(screen.getByRole('button', { name: '強化する' }))
    expect(perform).toHaveBeenCalledExactlyOnceWith(expect.any(String), expect.any(Function), { change: { kind: 'upgrade', indices: [3] } })
  })

  it('全部強化できる時は、暗いカードの案内を出さない', () => {
    open(run({ deck: [{ id: 'strike', upgraded: false }, { id: 'guard', upgraded: false }] as RunStateDto['deck'] }))
    fireEvent.click(forgeButton())
    expect(picks().every(pick => !pick.hasAttribute('data-locked'))).toBe(true)
    expect(document.querySelector('.kv-deckselect__hint')?.textContent).toBe('強化するカードを1枚選びます。')
  })

  it('強化できるカードが 1 枚も無ければ、「鍛える」は押せない（強化できないカードが残っていても）', () => {
    open(run({ deck: [{ id: WORM, upgraded: false }, { id: 'strike', upgraded: true }] as RunStateDto['deck'] }))
    expect(forgeButton()).toBeDisabled()
    expect(forgeButton().querySelector('small')?.textContent).toBe('強化できるカードがありません。')
  })
})
