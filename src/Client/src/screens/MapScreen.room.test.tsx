import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountProvider } from '../context/AccountContext'
import { setActiveRunMember } from '../api/client'
import type { EventInstanceDto, RewardStateDto, RunPartyMemberStateDto, RunSnapshotDto } from '../api/types'
import type { RoomContextValue, RoomPin } from '../room/RoomContext'
import { MapScreen } from './MapScreen'

vi.mock('./BattleScreen', () => ({
  BattleScreen: () => <div data-testid="battle-screen-stub" />,
}))

const roomHub = vi.hoisted(() => ({
  listeners: { run: new Set<() => void>(), battle: new Set<() => void>() },
  pins: {} as Record<string, { screen: string; x: number; y: number; at: number }>,
  sendPin: null as null | ((screen: string, x: number, y: number) => void),
  back: null as null | (() => void),
}))

vi.mock('../room/RoomContext', () => ({
  useRoom: (): RoomContextValue => ({
    room: null,
    connectionState: 'connected',
    pins: roomHub.pins as Record<string, RoomPin>,
    refresh: async () => null,
    setRoom: () => {},
    sendPin: (...args) => roomHub.sendPin?.(...args),
    back: () => roomHub.back?.(),
    subscribe: (signal, listener) => {
      roomHub.listeners[signal].add(listener as () => void)
      return () => { roomHub.listeners[signal].delete(listener as () => void) }
    },
  }),
}))

function reward(gold: number): RewardStateDto {
  return {
    gold, goldClaimed: false, potionId: null, potionClaimed: false,
    cardChoices: [], cardStatus: 'Claimed', relicId: null, relicClaimed: false,
    isBossReward: false, rerollUsed: false, rerollAvailable: false,
  }
}

function event(over: Partial<EventInstanceDto> = {}): EventInstanceDto {
  return {
    eventId: 'blessing_fountain', name: '祝福の泉', startMessage: '泉が湧いている。',
    choices: [
      { label: '飲む', conditionSummary: null, conditionMet: true, resultMessage: '力が湧いた。' },
      { label: '立ち去る', conditionSummary: null, conditionMet: true, resultMessage: '去った。' },
    ],
    chosenIndex: null,
    ...over,
  }
}

function member(slot: number, over: Partial<RunPartyMemberStateDto> = {}): RunPartyMemberStateDto {
  return {
    memberId: `player:${slot}`, slotIndex: slot,
    characterId: ['default', 'striker_shion', 'striker_cain'][slot],
    controlMode: 'Human', currentHp: 60 + slot, maxHp: 80, gold: 100 + slot,
    deck: [], potions: ['', '', ''], potionSlotCount: 3, relics: [],
    activeReward: null, activeMerchant: null, activeEvent: null,
    activeRestPending: false, activeRestCompleted: false, activeActStartRelicChoice: null,
    restHealPreview: null, discardUsesSoFar: 0,
    ...over,
  }
}

type RoomPart = Partial<NonNullable<RunSnapshotDto['run']['room']>> | null

function snapshot(members: RunPartyMemberStateDto[], room: RoomPart = {}): RunSnapshotDto {
  const host = members[0]
  return {
    run: {
      schemaVersion: 10, currentAct: 1, currentNodeId: 0, visitedNodeIds: [0], unknownResolutions: {},
      characterId: host.characterId, currentHp: host.currentHp, maxHp: host.maxHp, gold: host.gold,
      deck: host.deck, relics: host.relics, potions: host.potions, potionSlotCount: 3,
      activeBattle: null, activeReward: host.activeReward, activeMerchant: host.activeMerchant,
      activeEvent: host.activeEvent, activeRestPending: host.activeRestPending,
      activeRestCompleted: host.activeRestCompleted, playSeconds: 0, savedAtUtc: '2026-12-06T00:00:00Z',
      progress: 'InProgress', activeActStartRelicChoice: host.activeActStartRelicChoice,
      hostMemberId: 'player:0', partyMembers: members,
      room: room === null ? null : {
        code: '123456', myMemberId: 'player:1', hostAccountId: 'alice',
        seats: members.map((m, i) => ({ memberId: m.memberId, accountId: ['alice', 'bob', 'carol'][i], connected: true })),
        destinationVotes: {}, hostGraceEndsAtUtc: null,
        ...room,
      },
    },
    map: {
      startNodeId: 0, bossNodeId: 2,
      nodes: [
        { id: 0, row: 0, column: 0, kind: 'Start', outgoingNodeIds: [1] },
        { id: 1, row: 1, column: 0, kind: 'Enemy', outgoingNodeIds: [2] },
        { id: 2, row: 2, column: 0, kind: 'Boss', outgoingNodeIds: [] },
      ],
    },
  } as unknown as RunSnapshotDto
}

function renderMap(snap: RunSnapshotDto) {
  // 呼ぶたびに新しい要素を作る（同じ要素だと React が描き直さない）。
  const view = () => (
    <AccountProvider>
      <MapScreen snapshot={snap} onExitToMenu={() => {}} onAbandon={() => {}} />
    </AccountProvider>
  )
  const utils = render(view())
  return { ...utils, rerenderSame: () => utils.rerender(view()) }
}

const goldShown = (amount: number) =>
  screen.queryAllByText((_, el) => new RegExp(`^\\s*${amount}\\s*ゴールド`).test(el?.textContent ?? '')).length > 0

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }))

describe('MapScreen: ルームのラン', () => {
  let fetchMock: ReturnType<typeof vi.fn>
  const calls = () => fetchMock.mock.calls.map(args => ({
    url: String(args[0]), method: (args[1] as RequestInit | undefined)?.method ?? 'GET',
  }))

  beforeEach(() => {
    localStorage.setItem('rcg.accountId', 'bob')
    fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    roomHub.listeners.run.clear()
    roomHub.listeners.battle.clear()
    roomHub.pins = {}
    roomHub.sendPin = null
    roomHub.back = null
  })
  afterEach(() => {
    setActiveRunMember(null)
    vi.unstubAllGlobals()
  })

  it('ルームのランでは自分の席の中身を出し、帯を押しても替わらない', () => {
    renderMap(snapshot([member(0, { activeReward: reward(11) }), member(1, { activeReward: reward(22) })]))

    expect(goldShown(22)).toBe(true)
    expect(goldShown(11)).toBe(false)
    const bar = screen.getByRole('group', { name: 'パーティ' })
    expect(within(bar).queryAllByRole('button')).toHaveLength(0)
    // 席の名前（アカウント ID）と、自分の印。
    expect(within(bar).getByText('alice')).toBeInTheDocument()
    expect(within(bar).getByText('bob')).toBeInTheDocument()
    expect(within(bar).getByText('あなた')).toBeInTheDocument()
  })

  it('API に memberId を付けない', async () => {
    renderMap(snapshot([member(0, { activeReward: reward(11) }), member(1, { activeReward: reward(22) })]))
    fireEvent.click(screen.getByRole('button', { name: /22\s*ゴールド/ }))
    await waitFor(() => expect(calls().some(call => call.url.includes('/runs/current/reward/gold'))).toBe(true))
    expect(calls().every(call => !call.url.includes('memberId'))).toBe(true)
  })

  it('マスを押すと票になり、ほかの人の票の印がマスに出る', async () => {
    const members = [member(0), member(1)]
    fetchMock.mockImplementation((input: unknown) => String(input).includes('/runs/current/move')
      ? json(snapshot(members, { destinationVotes: { 'player:0': 1, 'player:1': 1 } }))
      : Promise.resolve(new Response(null, { status: 204 })))
    renderMap(snapshot(members, { destinationVotes: { 'player:0': 1 } }))

    const node = screen.getByTestId('map-node-1')
    expect(within(node).getByLabelText('票: alice')).toBeInTheDocument()
    expect(node).toHaveAttribute('data-selectable', 'true')

    fireEvent.click(node)

    await waitFor(() => expect(within(screen.getByTestId('map-node-1')).getByLabelText('票: alice・bob')).toBeInTheDocument())
    expect(calls().filter(call => call.url.includes('/runs/current/move'))).toHaveLength(1)
    // 票を入れただけ（まだ進んでいない）。
    expect(screen.getByTestId('map-node-0')).toHaveAttribute('data-current', 'true')
  })

  it('票を入れる前に、自分の報酬だけを閉じる', async () => {
    const members = [member(0, { activeReward: reward(11) }), member(1, { activeReward: reward(22) })]
    renderMap(snapshot(members))
    fireEvent.click(screen.getByText('閉じる'))
    await waitFor(() => expect(screen.getByTestId('map-node-1')).toHaveAttribute('data-selectable', 'true'))

    fireEvent.click(screen.getByTestId('map-node-1'))

    await waitFor(() => expect(calls().some(call => call.url.includes('/runs/current/move'))).toBe(true))
    const sent = calls().map(call => call.url)
    const move = sent.findIndex(url => url.includes('/runs/current/move'))
    expect(sent.slice(0, move).filter(url => url.includes('/reward/proceed'))).toHaveLength(1)
  })

  it('自分に選び残しがある間は、マスを押せない', () => {
    renderMap(snapshot([member(0), member(1, { activeEvent: event() })]))
    expect(screen.getByTestId('map-node-1')).toHaveAttribute('data-selectable', 'false')
    expect(screen.getByText(/まだ選んでいない物があります/)).toBeInTheDocument()
  })

  it('ほかの人の選び残しは、自分の票を止めない。待っている相手の名前を出す', () => {
    renderMap(snapshot([member(0, { activeEvent: event() }), member(1)]))
    expect(screen.getByTestId('map-node-1')).toHaveAttribute('data-selectable', 'true')
    expect(screen.getByText(/alice を待っています/)).toBeInTheDocument()
  })

  it('RunChanged が来たら取り直して、ほかの人の変化を出す', async () => {
    renderMap(snapshot([member(0), member(1)]))
    const bar = screen.getByRole('group', { name: 'パーティ' })
    expect(within(bar).getByText('60/80')).toBeInTheDocument()

    fetchMock.mockImplementation((input: unknown, init?: RequestInit) =>
      String(input).endsWith('/runs/current') && (init?.method ?? 'GET') === 'GET'
        ? json(snapshot([member(0, { currentHp: 33 }), member(1)]))
        : Promise.resolve(new Response(null, { status: 204 })))
    await act(async () => { roomHub.listeners.run.forEach(listener => listener()) })

    await waitFor(() => expect(within(screen.getByRole('group', { name: 'パーティ' })).getByText('33/80')).toBeInTheDocument())
  })

  it('イベントで選ぶと「みんなを待っています」になり、ほかの人の選択の印が出る', async () => {
    const picked = [
      member(0, { activeEvent: event({ voteIndex: 0 }) }),
      member(1, { activeEvent: event({ voteIndex: 1 }) }),
    ]
    fetchMock.mockImplementation((input: unknown) => String(input).includes('/event/choose')
      ? json(snapshot(picked))
      : Promise.resolve(new Response(null, { status: 204 })))
    renderMap(snapshot([member(0, { activeEvent: event({ voteIndex: 0 }) }), member(1, { activeEvent: event() })]))

    // ほかの人（alice）が今選んでいる印。
    expect(screen.getByRole('button', { name: /飲む/ })).toHaveTextContent('alice')
    fireEvent.click(screen.getByRole('button', { name: /立ち去る/ }))

    await waitFor(() => expect(screen.getByRole('button', { name: /立ち去る/ })).toHaveTextContent('選んだ（みんなを待っています）'))
    // 入れ直せる。
    expect(screen.getByRole('button', { name: /飲む/ })).toBeEnabled()
  })

  it('ほかの人のピンを出し、同じ人の次のピンで置き換える', () => {
    roomHub.pins = {
      'player:0': { screen: 'map', x: 0.25, y: 0.5, at: 1 },
      'player:2': { screen: 'event', x: 0.1, y: 0.1, at: 1 },
    }
    const view = renderMap(snapshot([member(0), member(1), member(2)]))
    const pin = screen.getByTestId('tap-pin-player:0')
    expect(pin).toHaveTextContent('alice')
    expect(pin.style.left).toBe('25%')
    expect(pin.style.top).toBe('50%')
    // 別の画面（イベント）のピンは出さない。
    expect(screen.queryByTestId('tap-pin-player:2')).toBeNull()

    roomHub.pins = { 'player:0': { screen: 'map', x: 0.75, y: 0.2, at: 2 } }
    view.rerenderSame()
    expect(screen.getAllByTestId('tap-pin-player:0')).toHaveLength(1)
    expect(screen.getByTestId('tap-pin-player:0').style.left).toBe('75%')
  })

  it('ホストが切れている間は、残り時間を出す', () => {
    const endsAt = new Date(Date.now() + 125_000).toISOString()
    renderMap(snapshot([member(0), member(1)], { hostGraceEndsAtUtc: endsAt }))
    expect(screen.getByText(/ホストの接続を待っています（残り 2:0\d）/)).toBeInTheDocument()
  })

  it('ゲストには「あきらめる」を出さない', async () => {
    renderMap(snapshot([member(0), member(1)]))
    fireEvent.click(screen.getByRole('button', { name: 'メニュー' }))
    expect(await screen.findByRole('button', { name: 'ルームから抜ける' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'あきらめる' })).toBeNull()
  })

  it('ホストには「あきらめる」が出る', async () => {
    localStorage.setItem('rcg.accountId', 'alice')
    renderMap(snapshot([member(0), member(1)], { myMemberId: 'player:0' }))
    fireEvent.click(screen.getByRole('button', { name: 'メニュー' }))
    expect(await screen.findByRole('button', { name: 'あきらめる' })).toBeInTheDocument()
  })

  it('自分の席が CPU に替わっている時は、戻すボタンを出す', () => {
    const back = vi.fn()
    roomHub.back = back
    renderMap(snapshot([member(0), member(1, { controlMode: 'Cpu' })]))
    fireEvent.click(screen.getByRole('button', { name: '操作を戻す' }))
    expect(back).toHaveBeenCalledTimes(1)
  })

  it('ルームでないパーティのランは、今までどおり帯で切り替えられる', async () => {
    localStorage.setItem('rcg.accountId', 'alice')
    renderMap(snapshot([member(0, { activeReward: reward(11) }), member(1, { activeReward: reward(22) })], null))
    expect(goldShown(11)).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /^striker_shion/ }))
    await waitFor(() => expect(goldShown(22)).toBe(true))
  })
})
