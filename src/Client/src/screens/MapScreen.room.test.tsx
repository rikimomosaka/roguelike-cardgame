import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountProvider } from '../context/AccountContext'
import { setActiveRunMember } from '../api/client'
import type { EventInstanceDto, RewardStateDto, RunPartyMemberStateDto, RunSnapshotDto } from '../api/types'
import type { RoomContextValue, RoomPin } from '../room/RoomContext'
import { PEN_WIDTH_PX, type RoomStroke } from '../room/strokes'
import { MapScreen } from './MapScreen'

vi.mock('./BattleScreen', () => ({
  BattleScreen: () => <div data-testid="battle-screen-stub" />,
}))

const roomHub = vi.hoisted(() => ({
  listeners: { run: new Set<() => void>(), battle: new Set<() => void>() },
  pins: {} as Record<string, { screen: string; x: number; y: number; at: number }>,
  sendPin: null as null | ((screen: string, x: number, y: number, selfMemberId?: string) => void),
  back: null as null | (() => void),
  strokes: [] as { id: string; memberId: string; act: number; width: number; points: number[] }[],
  drawStroke: null as null | ((stroke: { id: string; memberId: string; act: number; width: number; points: number[] }) => void),
  undoStroke: null as null | ((memberId: string) => void),
  clearStrokes: null as null | ((memberId: string) => void),
}))

vi.mock('../room/RoomContext', () => ({
  useRoom: (): RoomContextValue => ({
    room: null,
    connectionState: 'connected',
    pins: roomHub.pins as Record<string, RoomPin>,
    strokes: roomHub.strokes as RoomStroke[],
    drawStroke: stroke => roomHub.drawStroke?.(stroke),
    undoStroke: memberId => roomHub.undoStroke?.(memberId),
    clearStrokes: memberId => roomHub.clearStrokes?.(memberId),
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
    deck: [], backpack: { width: 3, height: 3, items: [] }, relics: [],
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
      deck: host.deck, relics: host.relics, backpack: host.backpack,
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
    roomHub.strokes = []
    roomHub.drawStroke = null
    roomHub.undoStroke = null
    roomHub.clearStrokes = null
  })
  afterEach(() => {
    setActiveRunMember(null)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('ルームのランでは自分の席の中身を出し、帯を押しても替わらない', () => {
    renderMap(snapshot([member(0, { activeReward: reward(11) }), member(1, { activeReward: reward(22) })]))

    expect(goldShown(22)).toBe(true)
    expect(goldShown(11)).toBe(false)
    const bar = screen.getByRole('group', { name: 'パーティ' })
    // 席の名前（アカウント ID）。自分の行は顔の枠で見分ける。
    expect(within(bar).getByText('alice')).toBeInTheDocument()
    expect(within(bar).getByText('bob')).toBeInTheDocument()
    expect(bar.querySelectorAll('.room-member.is-self')).toHaveLength(1)
    // 押しても、見るメンバーは替わらない（その人の情報が開くだけ）。
    fireEvent.click(within(bar).getByRole('button', { name: /alice/ }))
    expect(goldShown(22)).toBe(true)
    expect(goldShown(11)).toBe(false)
  })

  it('メンバーは画面の左に縦に並び、席の色の枠が付く', () => {
    renderMap(snapshot([member(0), member(1), member(2)]))

    const bar = screen.getByRole('group', { name: 'パーティ' })
    // 戦闘と同じ部品。
    expect(bar).toHaveClass('room-members')
    const rows = Array.from(bar.querySelectorAll<HTMLElement>('.room-member'))
    expect(rows).toHaveLength(3)
    expect(within(bar).getAllByRole('button', { name: /の様子を見る/ })).toHaveLength(3)
    expect(rows[0].style.borderColor).not.toBe('')
    expect(rows[0].style.borderColor).not.toBe(rows[1].style.borderColor)
  })

  it('メンバーを押すと、その人のデッキ・レリック・ポーション・所持金が見られる', async () => {
    renderMap(snapshot([
      member(0, {
        gold: 123,
        deck: [{ id: 'universal_basic_attack', upgraded: false }, { id: 'universal_basic_defense', upgraded: true }],
        relics: ['relic_a'], backpack: { width: 3, height: 3, items: [{ id: 1, definitionId: 'potion_a', origin: 'Stored', shape: '#/#', position: { x: 0, y: 0 }, consumable: false }] },
      } as Partial<RunPartyMemberStateDto>),
      member(1),
    ]))

    fireEvent.click(within(screen.getByRole('group', { name: 'パーティ' })).getByRole('button', { name: /alice/ }))

    const dialog = await screen.findByRole('dialog', { name: /alice/ })
    expect(dialog).toHaveTextContent('60/80')
    expect(dialog).toHaveTextContent('123')
    expect(within(dialog).getByRole('list', { name: 'デッキ (2枚)' }).children).toHaveLength(2)
    expect(within(dialog).getByRole('list', { name: 'レリック (1個)' }).children).toHaveLength(1)
    expect(within(dialog).getByRole('list', { name: 'バックパック' }).children).toHaveLength(1)
    // 開いた時は「閉じる」に合わせる（レリックに合うと、その説明が開いた瞬間に出てしまう）。
    await waitFor(() => expect(within(dialog).getByRole('button', { name: '閉じる' })).toHaveFocus())

    fireEvent.click(within(dialog).getByRole('button', { name: '閉じる' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /alice/ })).toBeNull())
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
    // HP は一覧には出さない。行を押した窓で見る。
    const bar = screen.getByRole('group', { name: 'パーティ' })
    fireEvent.click(within(bar).getByRole('button', { name: /alice/ }))
    expect(await screen.findByRole('dialog', { name: /alice/ })).toHaveTextContent('60/80')

    fetchMock.mockImplementation((input: unknown, init?: RequestInit) =>
      String(input).endsWith('/runs/current') && (init?.method ?? 'GET') === 'GET'
        ? json(snapshot([member(0, { currentHp: 33 }), member(1)]))
        : Promise.resolve(new Response(null, { status: 204 })))
    await act(async () => { roomHub.listeners.run.forEach(listener => listener()) })

    await waitFor(() => expect(screen.getByRole('dialog', { name: /alice/ })).toHaveTextContent('33/80'))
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
      'player:1': { screen: 'map', x: 0.6, y: 0.6, at: 1 },
      'player:2': { screen: 'event', x: 0.1, y: 0.1, at: 1 },
    }
    const view = renderMap(snapshot([member(0), member(1), member(2)]))
    const pin = screen.getByTestId('tap-pin-player:0')
    expect(pin).toHaveTextContent('alice')
    // 使っているキャラの顔を、席の色の枠で出す。
    const face = pin.querySelector('img')!
    expect(face.getAttribute('src')).toContain('default')
    expect((face.parentElement as HTMLElement).style.borderColor).not.toBe('')
    expect(pin.style.left).toBe('25%')
    expect(pin.style.top).toBe('50%')
    // 自分のピンも出す。
    expect(screen.getByTestId('tap-pin-player:1')).toHaveTextContent('bob')
    // 別の画面（イベント）のピンは出さない。
    expect(screen.queryByTestId('tap-pin-player:2')).toBeNull()

    roomHub.pins = { 'player:0': { screen: 'map', x: 0.75, y: 0.2, at: 2 } }
    view.rerenderSame()
    expect(screen.getAllByTestId('tap-pin-player:0')).toHaveLength(1)
    expect(screen.getByTestId('tap-pin-player:0').style.left).toBe('75%')
  })

  it('地図を押すと、自分の席のピンとして流す', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, x: 0, y: 0, toJSON: () => ({}),
    })
    const pinned = vi.fn()
    roomHub.sendPin = pinned
    renderMap(snapshot([member(0), member(1)]))

    fireEvent.pointerDown(document.querySelector('.map-screen__stage')!, { button: 0, pointerId: 1, clientX: 250, clientY: 500 })

    expect(pinned).toHaveBeenCalledWith('map', 0.25, 0.5, 'player:1')
  })

  it('票の印は、票を入れた人のキャラの顔（外枠が席の色）', () => {
    renderMap(snapshot([member(0), member(1)], { destinationVotes: { 'player:0': 1 } }))

    const mark = within(screen.getByTestId('map-node-1')).getByLabelText('票: alice').firstElementChild as HTMLElement
    expect(mark.querySelector('img')!.getAttribute('src')).toContain('default')
    expect(mark.style.borderColor).not.toBe('')
    expect(mark).toHaveTextContent('')
  })

  it('地図は 30%〜400% まで拡大・縮小できる', () => {
    renderMap(snapshot([member(0), member(1)]))
    const rate = () => screen.getByLabelText('ズーム率').textContent

    for (let i = 0; i < 10; i++) fireEvent.click(screen.getByRole('button', { name: '縮小' }))
    expect(rate()).toBe('30%')
    for (let i = 0; i < 30; i++) fireEvent.click(screen.getByRole('button', { name: '拡大' }))
    expect(rate()).toBe('400%')
  })

  describe('マップに線を引く', () => {
    const stage = () => document.querySelector('.map-screen__stage') as HTMLElement
    beforeEach(() => {
      // 地図の層を 1000×1000 として測る（割合 = 座標 / 1000）。
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
        left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, x: 0, y: 0, toJSON: () => ({}),
      })
    })

    it('右ボタンを押したまま動かすと、自分の線として流す（ピンは出さない）', () => {
      const drawn: RoomStroke[] = []
      const pinned = vi.fn()
      roomHub.drawStroke = stroke => drawn.push(stroke)
      roomHub.sendPin = pinned
      renderMap(snapshot([member(0), member(1)]))

      fireEvent.pointerDown(stage(), { button: 2, pointerId: 1, clientX: 100, clientY: 200 })
      fireEvent.pointerMove(stage(), { pointerId: 1, clientX: 300, clientY: 400 })
      fireEvent.pointerMove(stage(), { pointerId: 1, clientX: 500, clientY: 600 })
      fireEvent.pointerUp(stage(), { button: 2, pointerId: 1, clientX: 500, clientY: 600 })

      const last = drawn.at(-1)!
      expect(last.memberId).toBe('player:1')
      expect(last.act).toBe(1)
      expect(last.points).toEqual([0.1, 0.2, 0.3, 0.4, 0.5, 0.6])
      // 等倍で引いた線は、ペンの太さそのまま。
      expect(last.width).toBe(PEN_WIDTH_PX)
      // 1 本の線は、同じ ID で伸ばして送る。
      expect(new Set(drawn.map(stroke => stroke.id)).size).toBe(1)
      expect(pinned).not.toHaveBeenCalled()
      // 右クリックのメニューは出さない。
      expect(fireEvent.contextMenu(stage())).toBe(false)
    })

    it('ペンを入れると、左ボタン（指）でも引ける', () => {
      const drawn: RoomStroke[] = []
      roomHub.drawStroke = stroke => drawn.push(stroke)
      renderMap(snapshot([member(0), member(1)]))

      const pen = screen.getByRole('button', { name: 'ペン' })
      expect(pen).toHaveAttribute('aria-pressed', 'false')
      fireEvent.click(pen)
      expect(pen).toHaveAttribute('aria-pressed', 'true')
      fireEvent.pointerDown(stage(), { button: 0, pointerId: 1, clientX: 100, clientY: 100 })
      fireEvent.pointerMove(stage(), { pointerId: 1, clientX: 400, clientY: 100 })
      fireEvent.pointerUp(stage(), { button: 0, pointerId: 1, clientX: 400, clientY: 100 })

      expect(drawn.at(-1)!.points).toEqual([0.1, 0.1, 0.4, 0.1])
    })

    it('動かさずに離した時は、線にしない', () => {
      const drawStroke = vi.fn()
      roomHub.drawStroke = drawStroke
      renderMap(snapshot([member(0), member(1)]))

      fireEvent.pointerDown(stage(), { button: 2, pointerId: 1, clientX: 100, clientY: 200 })
      fireEvent.pointerUp(stage(), { button: 2, pointerId: 1, clientX: 100, clientY: 200 })

      expect(drawStroke).not.toHaveBeenCalled()
    })

    it('縮小して引いた線は太い線として残り、表示の太さは今の拡大率に合わせる', () => {
      const drawn: RoomStroke[] = []
      roomHub.drawStroke = stroke => drawn.push(stroke)
      roomHub.strokes = [{ id: 'a', memberId: 'player:0', act: 1, width: 10, points: [0.1, 0.1, 0.2, 0.2] }]
      renderMap(snapshot([member(0), member(1)]))
      const line = () => document.querySelector('.map-drawings polyline') as SVGPolylineElement
      expect(line().style.strokeWidth).toBe('10px')

      fireEvent.click(screen.getByRole('button', { name: '縮小' }))
      fireEvent.click(screen.getByRole('button', { name: '縮小' }))
      // 60% に縮小: 線は 10 × 0.6 = 6px で見える。
      expect(parseFloat(line().style.strokeWidth)).toBeCloseTo(6)
      fireEvent.pointerDown(stage(), { button: 2, pointerId: 1, clientX: 100, clientY: 200 })
      fireEvent.pointerMove(stage(), { pointerId: 1, clientX: 300, clientY: 400 })
      fireEvent.pointerUp(stage(), { button: 2, pointerId: 1, clientX: 300, clientY: 400 })

      // 60% で引いた線は、地図の上では PEN / 0.6 の太さ（描いた人の画面では PEN のまま）。
      expect(drawn.at(-1)!.width).toBeCloseTo(PEN_WIDTH_PX / 0.6)
    })

    it('ピンは、拡大率が変わっても画面の上で同じ大きさ', () => {
      roomHub.pins = { 'player:0': { screen: 'map', x: 0.25, y: 0.5, at: 1 } }
      renderMap(snapshot([member(0), member(1)]))
      const pins = () => document.querySelector('.tap-pins') as HTMLElement
      expect(pins().style.getPropertyValue('--tap-pin-scale')).toBe('1')

      fireEvent.click(screen.getByRole('button', { name: '拡大' }))
      expect(parseFloat(pins().style.getPropertyValue('--tap-pin-scale'))).toBeCloseTo(1 / 1.2)
    })

    it('今の層の線を、引いた人の席の色で出す', () => {
      roomHub.strokes = [
        { id: 'a', memberId: 'player:0', act: 1, width: 4, points: [0.1, 0.1, 0.2, 0.2] },
        { id: 'b', memberId: 'player:1', act: 1, width: 4, points: [0.3, 0.3, 0.4, 0.4] },
        { id: 'old', memberId: 'player:0', act: 2, width: 4, points: [0.5, 0.5, 0.6, 0.6] },
      ]
      renderMap(snapshot([member(0), member(1)]))

      const lines = document.querySelectorAll('.map-drawings polyline')
      expect(lines).toHaveLength(2)
      expect(lines[0].getAttribute('points')).toBe('0.1,0.1 0.2,0.2')
      expect(lines[0].getAttribute('stroke')).not.toBe(lines[1].getAttribute('stroke'))
    })

    it('「ひとつ戻る」「全て削除」は、自分の線がある時だけ押せる', () => {
      const undo = vi.fn()
      const clear = vi.fn()
      roomHub.undoStroke = undo
      roomHub.clearStrokes = clear
      roomHub.strokes = [{ id: 'a', memberId: 'player:0', act: 1, width: 4, points: [0.1, 0.1, 0.2, 0.2] }]
      const view = renderMap(snapshot([member(0), member(1)]))
      expect(screen.getByRole('button', { name: '線をひとつ戻す' })).toBeDisabled()
      expect(screen.getByRole('button', { name: '自分の線を全て削除' })).toBeDisabled()

      roomHub.strokes = [...roomHub.strokes, { id: 'b', memberId: 'player:1', act: 1, width: 4, points: [0.3, 0.3, 0.4, 0.4] }]
      view.rerenderSame()
      fireEvent.click(screen.getByRole('button', { name: '線をひとつ戻す' }))
      fireEvent.click(screen.getByRole('button', { name: '自分の線を全て削除' }))

      expect(undo).toHaveBeenCalledWith('player:1')
      expect(clear).toHaveBeenCalledWith('player:1')
    })

    it('ルームでないランでは、ペンの線を地図に描いてもルームに送らない', () => {
      const drawStroke = vi.fn()
      roomHub.drawStroke = drawStroke
      renderMap(snapshot([member(0), member(1)], null))

      fireEvent.click(screen.getByRole('button', { name: 'ペン' }))
      fireEvent.pointerDown(stage(), { button: 0, pointerId: 1, clientX: 100, clientY: 100 })
      fireEvent.pointerMove(stage(), { pointerId: 1, clientX: 400, clientY: 100 })
      fireEvent.pointerUp(stage(), { button: 0, pointerId: 1, clientX: 400, clientY: 100 })

      expect(stage().querySelector('.map-drawings polyline')).toBeInTheDocument()
      expect(drawStroke).not.toHaveBeenCalled()
    })
  })

  it('戦闘中もホストの再接続を待つ残り時間が見える', () => {
    const endsAt = new Date(Date.now() + 125_000).toISOString()
    const snap = snapshot([member(0), member(1)], { hostGraceEndsAtUtc: endsAt })
    snap.run.activeBattle = { encounterId: 'enc_w_jaw_worm', outcome: 'Pending', enemies: [] }
    renderMap(snap)
    expect(screen.getByTestId('battle-screen-stub')).toBeInTheDocument()
    expect(screen.getByText(/ホストの接続を待っています（残り 2:0\d）/)).toBeInTheDocument()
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
