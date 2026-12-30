// 何人かの旅の画面: 1 人で何人も動かす旅の受け渡し・命令の宛て先と、ルームの票・知らせ・終わり方。
// 差し替えるのは、サーバーへの命令・ルームの接続・図鑑・戦場の中身・音だけ。
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EventInstanceDto, RunPartyMemberStateDto, RunResultDto, RunSnapshotDto, RunStateDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import type { RoomContextValue } from '../../room/RoomContext'
import type { BattleCompany } from '../battle/seats'
import { forgetPen } from './penLines'
import { RunScreen } from './RunScreen'

const { server, stand, hub } = vi.hoisted(() => ({
  server: {
    getCurrentRun: vi.fn(), moveToNode: vi.fn(), abandonRun: vi.fn(), chooseActStartRelic: vi.fn(), enterActStart: vi.fn(), proceedReward: vi.fn(), chooseEvent: vi.fn(), leaveMerchant: vi.fn(), tradeAtMerchant: vi.fn(),
    setActiveRunMember: vi.fn(), claimGold: vi.fn(), claimPotionIfFits: vi.fn(), buyFromMerchant: vi.fn(), editBackpack: vi.fn(),
  },
  stand: { sound: { se: vi.fn(), bgm: vi.fn(), stop: vi.fn(), duck: vi.fn(), combo: vi.fn() } },
  hub: { now: {} as Partial<RoomContextValue>, listeners: { run: new Set<() => void>(), battle: new Set<() => void>() } },
}))
vi.mock('../../api/client', async original => ({ ...await original<typeof import('../../api/client')>(), setActiveRunMember: server.setActiveRunMember }))
vi.mock('../../api/runs', async original => ({
  ...await original<typeof import('../../api/runs')>(),
  getCurrentRun: server.getCurrentRun, moveToNode: server.moveToNode, abandonRun: server.abandonRun, heartbeat: async () => undefined,
}))
vi.mock('../../api/actStart', () => ({ chooseActStartRelic: server.chooseActStartRelic, enterActStart: server.enterActStart }))
vi.mock('../../api/rewards', async original => ({
  ...await original<typeof import('../../api/rewards')>(),
  proceedReward: server.proceedReward, claimGold: server.claimGold, claimPotionIfFits: server.claimPotionIfFits, editBackpack: server.editBackpack,
}))
vi.mock('../../api/merchant', async original => ({
  ...await original<typeof import('../../api/merchant')>(),
  buyFromMerchant: server.buyFromMerchant, discardAtMerchant: vi.fn(), leaveMerchant: server.leaveMerchant, tradeAtMerchant: server.tradeAtMerchant,
}))
vi.mock('../../api/event', () => ({ chooseEvent: server.chooseEvent, chooseEventRelic: vi.fn(), selectEventCards: vi.fn() }))
vi.mock('../../context/AccountContext', () => ({ useAccount: () => ({ accountId: 'aki' }) }))
vi.mock('../../room/RoomContext', () => ({ useRoom: () => hub.now }))
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(), usePresentationSettings: () => ({ effectiveMotionLevel: 'off' }),
}))
vi.mock('../../hooks/useCharacterCatalog', () => {
  const catalog = { default: { name: 'セラ' }, striker_shion: { name: 'シオン' }, striker_cain: { name: 'カイン' }, enhancer_lyra: { name: 'リラ' } }
  return { useCharacterCatalog: () => ({ catalog, names: { default: 'セラ' }, loading: false }) }
})
vi.mock('../../hooks/useCardCatalog', () => {
  const catalog = { jab: { name: '小突き', rarity: 1, cardType: 'Attack', cost: 1, description: '', effects: [] } }
  return { useCardCatalog: () => ({ names: { jab: '小突き' }, catalog }), usePotionCatalog: () => ({ names: {}, catalog: { tonic: { name: '強壮薬', shape: '#', description: '' } } }) }
})
vi.mock('../../hooks/useRelicCatalog', () => {
  const relic = (name: string) => ({ name, rarity: 'Common', effectText: '効く' })
  const catalog = { lens: relic('レンズ'), ember: relic('残り火'), claw: relic('爪') }
  return { useRelicCatalog: () => ({ names: {}, catalog }) }
})
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {} }) }))
vi.mock('../ui/kvHooks', async original => ({ ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => stand.sound }))
/** 戦場の代わり。押すと「見終わった」。 */
vi.mock('../battle/BattleView', () => ({
  BattleView: ({ onReady, company }: { onReady: () => void; company?: BattleCompany }) => {
    useEffect(onReady, [onReady])
    return <button type="button" className="kv-battle" onClick={() => company?.room?.onGone?.()}>戦場</button>
  },
}))

const HEROES = ['default', 'striker_shion', 'striker_cain', 'enhancer_lyra']
type Over = Partial<RunPartyMemberStateDto>
const member = (slotIndex: number, over: Over = {}): RunPartyMemberStateDto => ({
  memberId: `player:${slotIndex}`, slotIndex, characterId: HEROES[slotIndex], controlMode: 'Human', currentHp: 50 - slotIndex, maxHp: 60, gold: 300, deck: [{ id: 'jab', upgraded: false }], relics: [],
  backpack: { width: 3, height: 3, items: [] }, activeReward: null, activeMerchant: null, activeEvent: null, activeRestPending: false, activeRestCompleted: false,
  activeActStartRelicChoice: null, restHealPreview: null, discardUsesSoFar: 0, ...over,
}) as unknown as RunPartyMemberStateDto

/** 直下は、いつもホスト（先頭）の写し。 */
function trip(members: RunPartyMemberStateDto[], over: Partial<RunStateDto> = {}): RunSnapshotDto {
  const { currentHp, maxHp, gold, deck, relics, backpack, activeReward, activeMerchant, activeEvent, activeRestPending, activeRestCompleted, activeActStartRelicChoice, characterId } = members[0]
  return {
    run: {
      schemaVersion: 10, currentAct: 1, currentNodeId: 2, visitedNodeIds: [1, 2], unknownResolutions: {}, playSeconds: 0, progress: 'InProgress', savedAtUtc: '2026-12-24T00:00:00.0000001+00:00',
      characterId, currentHp, maxHp, gold, deck, relics, backpack, activeBattle: null, activeReward, activeMerchant, activeEvent, activeRestPending, activeRestCompleted, activeActStartRelicChoice,
      hostMemberId: 'player:0', partyMembers: members, ...over,
    },
    map: {
      startNodeId: 1, bossNodeId: 5,
      nodes: [[1, 'Start', 0, [2]], [2, 'Enemy', 1, [3, 4]], [3, 'Enemy', 2, [5]], [4, 'Rest', 2, [5]], [5, 'Boss', 3, []]].map(([id, kind, row, outgoingNodeIds]) => ({ id, kind, row, column: 1, outgoingNodeIds })),
    },
  } as unknown as RunSnapshotDto
}
const choice = (...relicIds: string[]): Over => ({ activeActStartRelicChoice: { relicIds } } as Over)
const spoils = (over = {}): Over => ({ activeReward: { gold: 100, goldClaimed: false, cardChoices: [], cardStatus: 'Claimed', isBossReward: false, ...over } } as unknown as Over)
const scene = (over: Partial<EventInstanceDto> = {}): Over => ({
  activeEvent: { eventId: 'forest_shrine', name: '祠', startMessage: '祠がある。', chosenIndex: null, choices: [0, 1].map(index => ({ index, label: `行動${index}`, conditionMet: true, resultMessage: null })), ...over },
} as unknown as Over)

function open(snapshot: RunSnapshotDto, ended?: RunResultDto) {
  const props = { onExitToHub: vi.fn(), onFinished: vi.fn(), onAbandoned: vi.fn() }
  const show = (now?: RunResultDto) => <TooltipHost><RunScreen snapshot={snapshot} ended={now} {...props} /></TooltipHost>
  const view = render(show(ended))
  return { ...props, end: (result: RunResultDto) => act(async () => { view.rerender(show(result)) }) }
}
const press = (target: HTMLElement) => act(async () => { fireEvent.click(target) })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const chips = () => within(screen.getByRole('group', { name: 'パーティ' })).getAllByRole('button').map(chip => chip.getAttribute('aria-label'))
const seated = (id: string) => document.querySelector(`[data-seat="${id}"]`)?.getAttribute('aria-pressed') === 'true'
const layer = () => document.querySelector('.kv-run')?.getAttribute('data-layer') ?? null

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  for (const command of Object.values(server)) command.mockReset()
  Object.values(stand.sound).forEach(cue => cue.mockClear())
  hub.now = { room: null, connectionState: 'disconnected', pins: {}, strokes: [], subscribe: () => () => {} }
  forgetPen()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('消耗品の自動収納', () => {
  const bag = (count: number) => ({
    width: 3, height: 3, items: Array.from({ length: count }, (_, x) => ({
      id: x + 1, definitionId: 'fire_potion', shape: '#/#', origin: 'Stored' as const, position: { x, y: 0 }, consumable: false,
    })),
  })
  const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(3000) })

  it.each([true, false])('一括受取で収納窓を開かず、入らない時は未受取で戻れる（収納可能 %s）', async fits => {
    vi.useFakeTimers()
    const reward = { potionId: 'fire_potion', potionClaimed: false }
    open(trip([member(0, { ...spoils(reward), backpack: bag(fits ? 0 : 3) })]))
    server.claimPotionIfFits.mockResolvedValue(fits)
    server.getCurrentRun.mockResolvedValue(trip([member(0, {
      ...spoils({ ...reward, goldClaimed: true, potionClaimed: fits }), backpack: bag(fits ? 1 : 3),
    })]))
    await press(button('まとめて受け取る'))
    await settle()
    expect(server.claimPotionIfFits).toHaveBeenCalledExactlyOnceWith('aki')
    expect(document.querySelector('.pack-layer')).toBeNull()
    expect(button(fits ? 'バックパック 2/9マス' : 'バックパック 6/9マス')).toBeInTheDocument()
    if (!fits) {
      expect(button('fire_potionを受け取る')).toBeEnabled()
      await press(button('地図に戻る'))
    }
    expect(layer()).toBeNull()
  })

  it('イベントで収納済みの薬を受け取っても整理を挟まない', async () => {
    vi.useFakeTimers()
    open(trip([member(0, scene())]))
    server.chooseEvent.mockResolvedValue(trip([member(0, { ...scene({ chosenIndex: 0 }), backpack: bag(1) })]))
    await press(button('行動0'))
    await settle()
    expect(button('バックパック 2/9マス')).toBeInTheDocument()
    expect(document.querySelector('.pack-layer')).toBeNull()
    expect(button('地図に戻る')).toBeEnabled()
  })

  it('イベントで入らない薬は入手演出を出さず、閉じるだけで見送って進める', async () => {
    vi.useFakeTimers()
    const full = bag(3)
    const outside = { ...full.items[0], id: 4, position: null, origin: 'Event' as const }
    const resolved = scene({ chosenIndex: 0 })
    open(trip([member(0, { ...scene(), backpack: full })]))
    server.chooseEvent.mockResolvedValue(trip([member(0, {
      ...resolved, backpack: { ...full, items: [...full.items, outside] },
    })]))
    server.getCurrentRun.mockResolvedValue(trip([member(0, { ...resolved, backpack: full })]))
    await press(button('行動0'))
    expect(screen.queryByText('ポーションを手に入れた')).toBeNull()
    await settle()
    await press(within(screen.getByRole('dialog', { name: 'バックパック' })).getByRole('button', { name: '閉じる' }))
    expect(server.editBackpack).toHaveBeenCalledExactlyOnceWith('aki', { action: 'close', confirmed: [4], rewardCardId: undefined })
    expect(document.querySelector('.pack-layer')).toBeNull()
    expect(button('バックパック 6/9マス')).toBeInTheDocument()
    await press(button('地図に戻る'))
    expect(layer()).toBeNull()
  })

  it('商店は了承後に購入し、廃棄欄に届いた品を整理できる', async () => {
    vi.useFakeTimers()
    const stock = (sold: boolean) => ({
      cards: [], relics: [], potions: [{ kind: 'potion', id: 'fire_potion', price: 250, sold }],
      discardSlotUsed: false, discardPrice: 500,
    })
    const full = bag(3)
    full.items.push(...full.items.map(item => ({ ...item, id: item.id + 3, definitionId: 'ward_token', shape: '#', position: { ...item.position, y: 2 } })))
    open(trip([member(0, { activeMerchant: stock(false), backpack: full })]))
    server.buyFromMerchant.mockResolvedValue(trip([member(0, {
      activeMerchant: stock(true), gold: 50, backpack: {
        ...full, items: [...full.items, { ...full.items[0], id: 7, position: null, origin: 'Purchased' }],
      },
    })]))
    await press(button('fire_potion 250ゴールド'))
    await press(button('購入する fire_potion 250ゴールド'))
    expect(server.buyFromMerchant).not.toHaveBeenCalled()
    await press(button('購入する（250ゴールド）'))
    await settle()
    expect(server.buyFromMerchant).toHaveBeenCalledExactlyOnceWith('aki', { kind: 'potion', id: 'fire_potion', confirmFull: true })
    expect(document.querySelector('.pack-tray-items button')).toBeInTheDocument()
  })
})

describe('1 人で何人も動かす旅', () => {
  it('選び終えると、まだの人へ自動で替わり、命令もその人の分として届く', async () => {
    open(trip([member(0, choice('lens', 'ember')), member(1, choice('claw'))]))
    expect(chips()).toEqual(['セラ を操作する HP 50/60 未選択', 'シオン を操作する HP 49/60 未選択'])
    expect(server.setActiveRunMember).toHaveBeenLastCalledWith(null)
    server.chooseActStartRelic.mockResolvedValue(trip([member(0, { relics: ['lens'] }), member(1, choice('claw'))]))
    await press(button(/^レンズ/))
    await press(button('これを持っていく'))
    expect(server.chooseActStartRelic).toHaveBeenLastCalledWith('aki', 'lens')
    await waitFor(() => expect(seated('player:1')).toBe(true))
    expect(server.setActiveRunMember).toHaveBeenLastCalledWith('player:1')
    expect(layer()).toBe('relic')
    expect(button(/^爪/)).toBeInTheDocument()

    server.chooseActStartRelic.mockResolvedValue(trip([member(0), member(1, { relics: ['claw'] })]))
    await press(button(/^爪/))
    await press(button('これを持っていく'))
    // 残っている人がいなければ、そのまま地図に残る。
    expect(layer()).toBeNull()
    expect(seated('player:1')).toBe(true)
  })

  it('札を押すと、その人に替わる。用が残っている人へは、勝手に戻さない', async () => {
    vi.useFakeTimers()
    open(trip([member(0, { activeRestPending: true }), member(1), member(2, { activeRestPending: true })]))
    expect(layer()).toBe('rest')
    await press(button(/^シオン を操作する/))
    expect(seated('player:1')).toBe(true)
    expect(layer()).toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    expect(seated('player:1')).toBe(true)
    // 行き先は、全員が選び終えるまで選べない。だれの分が残っているかは、案内に出る。
    expect(screen.getByRole('status')).toHaveTextContent('セラ・カインが、まだ選び終えていません')
    expect(button(/^戦闘（3段目/)).toHaveAttribute('aria-disabled', 'true')
  })

  it('報酬を残したまま進むと、全員の分を閉じてから歩く。宛て先は、終われば元の人に戻る', async () => {
    const order: string[] = []
    server.setActiveRunMember.mockImplementation((id: string | null) => { order.push(`宛て先 ${id}`) })
    server.proceedReward.mockImplementation(async () => { order.push('閉じる') })
    server.moveToNode.mockImplementation(async () => { order.push('進む'); return trip([member(0, { activeRestPending: true }), member(1, { activeRestPending: true })], { currentNodeId: 4, visitedNodeIds: [1, 2, 4] }) })
    open(trip([member(0, spoils()), member(1, spoils())]))
    await press(button('地図に戻る'))
    await waitFor(() => expect(seated('player:1')).toBe(true))
    await press(button('地図に戻る'))
    expect(chips()).toEqual(['セラ を操作する HP 50/60 未受取', 'シオン を操作する HP 49/60 未受取'])
    order.length = 0
    await press(button(/^休憩所（3段目/))
    expect(order.slice(0, 6)).toEqual(['宛て先 null', '閉じる', '宛て先 player:1', '閉じる', '宛て先 player:1', '進む'])
    // 新しいマスでは、先頭の人から。
    await waitFor(() => expect(layer()).toBe('rest'))
    expect(seated('player:0')).toBe(true)
  })

  it('ソロ4人でねだった商品は他3人の店に届き、支払ったキャラの応答で消える', async () => {
    const ask = { tradeId: 'one', kind: 'potion' as const, id: 'tonic', price: 250,
      recipientId: null, expiresAt: new Date(Date.now() + 120000).toISOString() }
    const shop = (held: boolean, sold = false) => trip([0, 1, 2, 3].map(i => member(i, {
      activeMerchant: {
        cards: [], relics: [], potions: [{ kind: 'potion', id: ask.id, price: 250, sold: sold && i === 0 }],
        discardSlotUsed: false, discardPrice: 500, trades: held && i === 0 ? [ask] : [],
      },
    })))
    open(shop(false))
    server.tradeAtMerchant.mockResolvedValueOnce(shop(true)).mockResolvedValueOnce(shop(false, true))
    await press(button('強壮薬 250ゴールド'))
    await press(button('ねだる'))
    expect(server.tradeAtMerchant).toHaveBeenCalledWith('aki', 1, 2, { path: 'reserve', item: { kind: 'potion', id: ask.id, price: 250 } })
    for (const name of ['シオン', 'カイン', 'リラ']) {
      await press(button(new RegExp('^' + name + ' を操作する')))
      expect(screen.getByRole('region', { name: '味方との取引' })).toHaveTextContent('セラ からのお願い')
      expect(button('支払う')).toBeEnabled()
    }
    expect(server.setActiveRunMember).toHaveBeenLastCalledWith('player:3')
    await press(button('支払う'))
    expect(server.tradeAtMerchant).toHaveBeenLastCalledWith('aki', 1, 2, expect.objectContaining({ action: 'pay', tradeId: 'one' }))
    expect(screen.queryByText('支払う')).toBeNull()
  })

  it('店は、買わずに出られるので、寄っていない人へ勝手には替えず、印で知らせる', async () => {
    vi.useFakeTimers()
    const shop = { activeMerchant: { cards: [], relics: [], potions: [], discardSlotUsed: false, discardPrice: 500 } } as unknown as Over
    const both = trip([member(0, shop), member(1, shop)])
    open(both)
    server.leaveMerchant.mockResolvedValue(both)
    await press(button('立ち去る'))
    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    expect(seated('player:0')).toBe(true)
    expect(layer()).toBeNull()
    expect(chips()[1]).toContain('買い物')
    await press(button(/^シオン を操作する/))
    expect(layer()).toBe('merchant')
  })
})

describe('ルームの旅', () => {
  const seats = [{ memberId: 'player:0', accountId: 'aki', connected: true }, { memberId: 'player:1', accountId: 'fuyu', connected: true }]
  const together = (members: RunPartyMemberStateDto[], { me = 0, votes = {}, ...over }: Partial<RunStateDto> & { me?: number; votes?: Record<string, number> } = {}) => trip(members, {
    room: { code: '123456', myMemberId: `player:${me}`, hostAccountId: 'aki', seats, destinationVotes: votes, hostGraceEndsAtUtc: null }, ...over,
  } as Partial<RunStateDto>)
  const back = vi.fn()
  const sendPin = vi.fn()
  const signal = () => act(async () => { hub.listeners.run.forEach(listener => listener()) })
  beforeEach(() => {
    back.mockReset()
    sendPin.mockReset()
    hub.listeners.run.clear()
    const subscribe: RoomContextValue['subscribe'] = (kind, listener) => {
      hub.listeners[kind].add(listener)
      return () => { hub.listeners[kind].delete(listener) }
    }
    hub.now = { room: { code: '123456', phase: 'InRun', hostAccountId: 'aki', myMemberId: 'player:0', seats: [] }, connectionState: 'connected', pins: {}, strokes: [], subscribe, back, sendPin }
  })

  it('開発用の層スキップは全員の場面が終わった時のホストだけに出す', () => {
    const label = '層をスキップ（開発用）'
    open(together([member(0), member(1, spoils())]))
    expect(screen.queryByText(label)).toBeNull()
    cleanup()
    open(together([member(0), member(1)], { me: 1 }))
    expect(screen.queryByText(label)).toBeNull()
    cleanup()
    open(together([member(0), member(1)]))
    expect(button(label)).toBeEnabled()
  })

  it('マスを押すと票になり、全員がそろうまでは歩かない。そろった知らせで取り直して、歩き出す', async () => {
    open(together([member(0), member(1)]))
    server.moveToNode.mockResolvedValue(together([member(0), member(1)], { votes: { 'player:0': 4 } }))
    await press(button(/^休憩所（3段目/))
    expect(server.moveToNode).toHaveBeenCalledExactlyOnceWith('aki', 4, expect.any(Number))
    expect(button(/^休憩所（3段目・.*票 aki/)).toBeInTheDocument()
    expect(document.querySelector('[aria-current="location"]')).toHaveAttribute('data-node-id', '2')
    expect(document.querySelector('.kv-party__wait')).toHaveTextContent('fuyu を待っています')

    server.getCurrentRun.mockResolvedValue(together([member(0, { activeRestPending: true }), member(1, { activeRestPending: true })], { currentNodeId: 4, visitedNodeIds: [1, 2, 4], savedAtUtc: '2026-12-24T00:00:00.0000002+00:00' }))
    await signal()
    await waitFor(() => expect(layer()).toBe('rest'))
  })

  it('後から届いた古い状態は、使わない', async () => {
    open(together([member(0), member(1)], { savedAtUtc: '2026-12-24T00:00:00.0000009+00:00' }))
    server.getCurrentRun.mockResolvedValue(together([member(0, { gold: 9990 }), member(1)], { savedAtUtc: '2026-12-24T00:00:00.0000003+00:00' }))
    await signal()
    expect(server.getCurrentRun).toHaveBeenCalledOnce()
    expect(screen.getByRole('group', { name: 'ゴールド 300' })).toBeInTheDocument()
  })

  it('先に選んでいた自分にも、全員がそろって決まった時に、起きた事を見せる', async () => {
    open(together([member(0, scene({ voteIndex: 1 })), member(1, scene())]))
    expect(button(/行動1/)).toHaveAttribute('aria-pressed', 'true')
    server.getCurrentRun.mockResolvedValue(together([member(0, { ...scene({ chosenIndex: 1, resultMessage: '火が宿った。' }), relics: ['ember'] }), member(1, scene({ chosenIndex: 0 }))], { savedAtUtc: '2026-12-24T00:00:00.0000002+00:00' }))
    await signal()
    expect(button('レリックを手に入れた：残り火。閉じる')).toBeInTheDocument()
  })

  it('イベントでは、押した位置をみんなに見せる。選択肢を押した時は、票の顔が出るので見せない', async () => {
    open(together([member(0, scene()), member(1, scene())]))
    fireEvent.pointerDown(document.querySelector('.kv-event__say')!, { button: 0, clientX: 640, clientY: 600 })
    expect(sendPin).toHaveBeenCalledOnce()
    fireEvent.pointerDown(button('行動0'), { button: 0, clientX: 640, clientY: 400 })
    expect(sendPin).toHaveBeenCalledOnce()
  })

  it('前のマスで押されたピンは、次のマスには持ち越さない', async () => {
    const pins = () => [...document.querySelectorAll('.kv-pin')].map(pin => pin.textContent)
    hub.now = { ...hub.now, pins: { 'player:1': { screen: 'map', x: 0.5, y: 0.5, at: Date.now() } } }
    open(together([member(0), member(1)]))
    expect(pins()).toEqual(['fuyu'])
    await new Promise(resolve => setTimeout(resolve, 5))
    server.getCurrentRun.mockResolvedValue(together([member(0), member(1)], { currentNodeId: 4, visitedNodeIds: [1, 2, 4], savedAtUtc: '2026-12-24T00:00:00.0000002+00:00' }))
    await signal()
    await waitFor(() => expect(document.querySelector('[aria-current="location"]')).toHaveAttribute('data-node-id', '4'))
    expect(pins()).toEqual([])
  })

  it('札を押すと、その人の様子が開く。命令の宛て先は、いつも自分の席', async () => {
    open(together([member(0), member(1)], { me: 1 }))
    await press(button(/^aki（セラ）の様子を見る/))
    expect(screen.getByRole('dialog', { name: 'aki' })).toHaveTextContent('デッキ 1枚')
    expect(server.setActiveRunMember.mock.calls.every(([id]) => id === null)).toBe(true)
  })

  it('旅をあきらめられるのは、ホストだけ。ゲストは抜けられる', async () => {
    open(together([member(0), member(1)], { me: 1 }))
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('button', { name: /^旅をあきらめる/ })).toBeNull()
    expect(button(/^ルームから抜ける/)).toBeInTheDocument()
    cleanup()
    open(together([member(0), member(1)]))
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(button(/^旅をあきらめる/)).toBeInTheDocument()
  })

  it('自分のキャラが CPU に渡っていたら、部屋へ「戻る」と伝えられる', async () => {
    open(together([member(0), member(1, { controlMode: 'Cpu' })], { me: 1 }))
    expect(document.querySelector('.kv-party__wait')).toHaveTextContent('CPU が操作中')
    await press(button('操作を戻す'))
    expect(back).toHaveBeenCalledOnce()
  })

  const result = { outcome: 'Cleared' } as unknown as RunResultDto
  it('ほかの人の操作でランが終わったら、地図からはすぐ結果へ。戦いを見ている間は、見終わるのを待つ', async () => {
    vi.useFakeTimers()
    const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
    const road = open(together([member(0), member(1)]))
    await road.end(result)
    await pass(1000)
    expect(road.onFinished).toHaveBeenCalledExactlyOnceWith(result, expect.anything())
    cleanup()

    const fight = open(together([member(0), member(1)], { activeBattle: { encounterId: 'x' } as unknown as RunStateDto['activeBattle'] }))
    await fight.end(result)
    await pass(5000)
    expect(fight.onFinished).not.toHaveBeenCalled()
    await press(button('戦場'))
    await pass(1000)
    expect(fight.onFinished).toHaveBeenCalledOnce()
    cleanup()

    // 見終わらないままでも、20 秒で移る。
    const stuck = open(together([member(0), member(1)], { activeBattle: { encounterId: 'x' } as unknown as RunStateDto['activeBattle'] }))
    await stuck.end(result)
    await pass(21_000)
    expect(stuck.onFinished).toHaveBeenCalledOnce()
  })
})
