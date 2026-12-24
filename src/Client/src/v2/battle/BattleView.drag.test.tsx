// 手札・消耗品・調合・収納カードを、つかんで離す。サーバーへ送るのは、決めた時に 1 回だけ、やめた時は 0 回。
// 戦闘の画面と進行役は本物。差し替えるのは、サーバーへの命令・図鑑・音だけ。
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/battle'
import type { BackpackDto, BattleStateDto, PackItem, RunSnapshotDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { BattleView } from './BattleView'
import { playLine } from './layout'
import { packRow } from './packRow'
import { card, participant, response, state } from './testBattle'

vi.mock('../../api/battle', () => ({
  autoPlayBattle: vi.fn(), createBattleCommandId: (kind: string) => `id-${kind}`, editBattleBackpack: vi.fn(), endTurn: vi.fn(),
  finalizeBattle: vi.fn(), getBattle: vi.fn(), playCard: vi.fn(), resolveCardChoice: vi.fn(), setBattleController: vi.fn(),
  setBattleReady: vi.fn(), setBattleTarget: vi.fn(), startBattle: vi.fn(), usePotion: vi.fn(), useTacticalSkill: vi.fn(), useUltimateSkill: vi.fn(),
}))
vi.mock('../../hooks/useCardCatalog', () => {
  const entry = (name: string, cardType: string) => ({ name, rarity: 1, cardType, cost: 1, description: '', effects: [] })
  const cards = { strike: entry('斬撃', 'Attack'), guard: entry('守り', 'Skill'), kept: entry('しまった札', 'Skill') }
  const potion = (name: string) => ({ name, description: `${name}の効果`, rarity: 1 })
  const potions = { fire: potion('火炎瓶'), base: potion('試薬') }
  return { useCardCatalog: () => ({ names: { strike: '斬撃', guard: '守り', kept: 'しまった札' }, catalog: cards }), usePotionCatalog: () => ({ names: {}, catalog: potions }) }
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

const mocked = vi.mocked(api)
const COMMANDS = ['autoPlayBattle', 'editBattleBackpack', 'endTurn', 'playCard', 'resolveCardChoice', 'setBattleReady', 'setBattleTarget', 'usePotion', 'useTacticalSkill', 'useUltimateSkill'] as const
/** 今までに送った命令。 */
const sent = () => COMMANDS.flatMap(name => mocked[name].mock.calls.map(call => [name, call[1]] as const))

const STAGE = { width: 1280, height: 720 }
const item = (id: number, definitionId: string, over: Partial<PackItem> = {}): PackItem =>
  ({ id, definitionId, position: { x: id - 1, y: 0 }, shape: '#', origin: 'Stored', consumable: true, ...over })
const BAG: BackpackDto = {
  width: 6, height: 3, items: [item(1, 'fire'), item(2, 'base', { brewed: true }), item(3, 'kept', { card: { id: 'kept', upgraded: false } })],
  targets: { 1: 'Enemy', 2: 'Ally' }, recipes: { 2: { 1: { resultId: 'fire', copy: false, draw: false } } },
}
function battle(): BattleStateDto {
  const base = state({ actionRevision: 7, hand: [card('c1'), card('c2', { cardDefinitionId: 'guard' })], backpack: BAG })
  return { ...base, participants: [participant(base)] }
}
const SNAPSHOT = { run: { characterId: 'default', deck: [], relics: [] } } as unknown as RunSnapshotDto

type At = { x: number; y: number }
const shelf = (id: number): At => packRow(BAG, STAGE).slots.find(slot => slot.item.id === id)!
const LOW = { x: 420, y: playLine(STAGE) + 60 }
const OPEN = { x: 470, y: playLine(STAGE) - 120 }
const HAND = { x: 640, y: 620 }
const OUTSIDE = { x: 640, y: -24 }
const handCard = (id: string) => document.querySelector<HTMLElement>(`[data-instance-id="${id}"]`)!
const packCell = (id: number) => document.querySelector<HTMLElement>(`[data-item-id="${id}"]`)!
/** 敵の体の真ん中。 */
function foe(): At {
  const { left, top } = document.querySelector<HTMLElement>('[data-actor-id="e1"]')!.style
  return { x: parseFloat(left), y: parseFloat(top) - 90 }
}

type Way = { name: string; grab: () => HTMLElement; from: At; good: () => At; idle: At; command: unknown[] }
const WAYS: Way[] = [
  { name: '手札のアタック', grab: () => handCard('c1'), from: { x: 580, y: 650 }, good: foe, idle: LOW, command: ['playCard', { cardInstanceId: 'c1' }] },
  { name: '手札のスキル', grab: () => handCard('c2'), from: { x: 700, y: 650 }, good: () => OPEN, idle: LOW, command: ['playCard', { cardInstanceId: 'c2' }] },
  { name: '消耗品', grab: () => packCell(1), from: shelf(1), good: foe, idle: OPEN, command: ['usePotion', { itemId: 1, targetEnemyIndex: 0 }] },
  { name: '調合', grab: () => packCell(1), from: shelf(1), good: () => shelf(2), idle: OPEN, command: ['editBattleBackpack', { action: 'mix', itemId: 2, secondItemId: 1 }] },
  { name: '収納カード', grab: () => packCell(3), from: shelf(3), good: () => HAND, idle: OPEN, command: ['editBattleBackpack', { action: 'addToHand', itemId: 3 }] },
]

let kind: 'mouse' | 'touch' = 'mouse'
const down = (target: HTMLElement, at: At) =>
  fireEvent.pointerDown(target, { pointerId: 1, pointerType: kind, isPrimary: true, button: 0, buttons: 1, clientX: at.x, clientY: at.y })
const move = (at: At) => fireEvent.pointerMove(window, { pointerId: 1, pointerType: kind, buttons: 1, clientX: at.x, clientY: at.y })
const up = (at: At) => fireEvent.pointerUp(window, { pointerId: 1, pointerType: kind, clientX: at.x, clientY: at.y })
/** 流している演出と、返事を待つ所を進める。 */
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(3000) })
/** 離した後に click も出す（マウスで同じ所へ戻って離した時・指の端末のブラウザー）。 */
async function release(target: HTMLElement, at: At) {
  up(at)
  if (target.isConnected) fireEvent.click(target, { detail: 1 })
  await settle()
}

let unmount = () => {}
async function open() {
  mocked.getBattle.mockImplementation(async () => battle())
  mocked.playCard.mockImplementation(async () => response(battle()))
  mocked.usePotion.mockImplementation(async () => response(battle()))
  mocked.editBattleBackpack.mockImplementation(async () => response(battle()))
  ;({ unmount } = render(
    <TooltipHost>
      <div className="kv-stage kv-app"><BattleView accountId="player" snapshot={SNAPSHOT} kind="Enemy" onReady={vi.fn()} onHp={vi.fn()} onResolved={vi.fn()} /></div>
    </TooltipHost>,
  ))
  await settle()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  window.innerWidth = STAGE.width
  window.innerHeight = STAGE.height
  kind = 'mouse'
  Object.values(mocked).forEach(fn => { if (vi.isMockFunction(fn)) fn.mockReset() })
})
afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe.each(WAYS)('$name', ({ grab, from, good, idle, command }) => {
  it.each(['mouse', 'touch'] as const)('%s: 決めた所で離すと、1 回だけ送る', async (pointer) => {
    kind = pointer
    await open()
    const target = grab()
    down(target, from)
    move(idle)
    move(good())
    await release(target, good())
    expect(sent()).toEqual([[command[0], expect.objectContaining(command[1] as object)]])
  })

  it('速く払って離しても、離した所で決まる', async () => {
    await open()
    const target = grab()
    const at = good()
    down(target, from)
    await release(target, at)
    expect(sent()).toHaveLength(1)
  })

  const stops: [string, (target: HTMLElement) => void | Promise<void>][] = [
    ['何も起きない所で離す', target => release(target, idle)],
    ['舞台の外で離す', target => release(target, OUTSIDE)],
    ['指を取り上げられる', target => {
      fireEvent.pointerCancel(window, { pointerId: 1 })
      return release(target, good())
    }],
    ['よその窓へ移る', target => {
      fireEvent.blur(window)
      return release(target, good())
    }],
    ['画面の大きさが変わる', target => {
      fireEvent(window, new Event('resize'))
      return release(target, good())
    }],
    ['Esc を押す', target => {
      fireEvent.keyDown(window, { key: 'Escape' })
      return release(target, good())
    }],
    ['地図が開く', target => {
      document.body.append(Object.assign(document.createElement('div'), { className: 'kv-map' }))
      return release(target, good())
    }],
    ['戦いの画面が閉じる', async (target) => {
      const at = good()
      unmount()
      await release(target, at)
    }],
  ]
  it.each(stops)('%s: 送らない', async (_, stop) => {
    await open()
    const target = grab()
    down(target, from)
    // 決まる所の上まで来てから、やめる。
    move(good())
    await stop(target)
    expect(sent()).toEqual([])
  })
})

describe('足元の魔法陣', () => {
  const circled = () => [...document.querySelectorAll<HTMLElement>('.kv-actor:has(.kv-actor__circle)')].map(actor => actor.dataset.actorId)
  const body = (id: string): At => {
    const { left, top } = document.querySelector<HTMLElement>(`[data-actor-id="${id}"]`)!.style
    return { x: parseFloat(left), y: parseFloat(top) - 90 }
  }
  const pass = () => act(async () => { await vi.advanceTimersByTimeAsync(60) })

  it('選んでいる敵だけに出る。カードを構えて別の敵を指すと、そこへ移り、やめると戻る', async () => {
    await open()
    expect(circled()).toEqual(['e1'])
    down(handCard('c1'), { x: 580, y: 650 })
    move(OPEN)
    await pass()
    expect(circled()).toEqual(['e1'])
    move(body('e2'))
    await pass()
    expect(circled()).toEqual(['e2'])
    fireEvent.keyDown(window, { key: 'Escape' })
    await pass()
    expect(circled()).toEqual(['e1'])
  })

  it('攻撃ではないカードを構えて主人公を指すと、味方の側にも出る。敵の側は、選んでいる敵のまま', async () => {
    await open()
    down(handCard('c2'), { x: 700, y: 650 })
    move(OPEN)
    await pass()
    expect(circled()).toEqual(['e1'])
    move(body('hero'))
    await pass()
    expect(circled().sort()).toEqual(['e1', 'hero'])
  })

  it('瓶を使う相手を押して選ぶ間は、選べる人みんなに出る', async () => {
    await open()
    fireEvent.click(packCell(1))
    await pass()
    expect(document.querySelector('.kv-aimnote')).toHaveTextContent('使う敵を選んでください')
    expect(circled()).toEqual(['e1', 'e2'])
  })
})

describe('指の長押し', () => {
  it('手札を長く押して離しても、使わない。立ててある札でも同じ', async () => {
    kind = 'touch'
    await open()
    for (let i = 0; i < 2; i++) {
      const target = handCard('c1')
      down(target, { x: 580, y: 650 })
      await act(async () => { await vi.advanceTimersByTimeAsync(600) })
      await release(target, { x: 580, y: 650 })
      expect(target).toHaveAttribute('data-raised', 'true')
    }
    expect(sent()).toEqual([])
  })
})
