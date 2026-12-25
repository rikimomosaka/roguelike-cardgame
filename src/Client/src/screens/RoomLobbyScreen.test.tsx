import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchCharacterCatalog, getCardCatalog } from '../api/catalog'
import { getCurrentRoom, setRoomCharacter, setRoomReady, startRoom } from '../api/rooms'
import type { RoomDto } from '../api/types'
import { TooltipHost } from '../components/Tooltip'
import { RoomProvider } from '../room/RoomContext'
import { connectRoom, type RoomHandlers } from '../room/roomConnection'
import { RoomLobbyScreen } from './RoomLobbyScreen'

vi.mock('../api/catalog', () => ({
  fetchCharacterCatalog: vi.fn(),
  fetchUnitCatalog: vi.fn().mockResolvedValue({}),
  peekUnitCatalog: vi.fn(() => null),
  peekCharacterCatalog: vi.fn(() => null),
  peekEnemyCatalog: vi.fn(() => null),
  getCardCatalog: vi.fn(),
  subscribeCardCatalog: vi.fn(() => () => {}),
}))

vi.mock('../api/rooms', () => ({
  getCurrentRoom: vi.fn(),
  setRoomCharacter: vi.fn(),
  setRoomReady: vi.fn(),
  startRoom: vi.fn(),
  leaveRoom: vi.fn(),
}))

vi.mock('../room/roomConnection', () => ({
  connectRoom: vi.fn(),
}))

function character(id: string, name: string) {
  return {
    id, name, maxHp: 80, startingGold: 1000, potionSlotCount: 3, heightTier: 1,
    characterClass: 'Striker' as const, deck: ['strike'], description: `${name}の説明`,
    traitName: '特性', traitDescription: '', traitEffects: '', energyPerTurn: 3, drawPerTurn: 5,
    skills: [], playable: true,
  }
}

const characters = {
  default: character('default', '残光剣士セラ'),
  striker_shion: character('striker_shion', '転相拳士シオン'),
}

function room(overrides: Partial<RoomDto> = {}): RoomDto {
  return {
    code: '123456',
    phase: 'Lobby',
    hostAccountId: 'alice',
    myMemberId: 'player:0',
    seats: [
      { memberId: 'player:0', accountId: 'alice', characterId: null, ready: false, connected: true },
      { memberId: 'player:1', accountId: 'bob', characterId: 'striker_shion', ready: true, connected: true },
    ],
    ...overrides,
  }
}

let handlers: RoomHandlers = {}

function renderLobby(props: { accountId?: string; onStarted?: () => void; onClosed?: (reason: string) => void } = {}) {
  return render(
    <TooltipHost>
      <RoomProvider accountId={props.accountId ?? 'alice'} active onClosed={props.onClosed}>
        <RoomLobbyScreen
          accountId={props.accountId ?? 'alice'}
          onStarted={props.onStarted ?? (() => {})}
          onLeft={() => {}}
        />
      </RoomProvider>
    </TooltipHost>,
  )
}

describe('RoomLobbyScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    handlers = {}
    vi.mocked(fetchCharacterCatalog).mockResolvedValue(characters as never)
    vi.mocked(getCardCatalog).mockResolvedValue({} as never)
    vi.mocked(getCurrentRoom).mockResolvedValue(room())
    vi.mocked(connectRoom).mockImplementation((_accountId, given) => {
      handlers = given
      return { pin: vi.fn(), draw: vi.fn(), undoStroke: vi.fn(), clearStrokes: vi.fn(), back: vi.fn(), stop: vi.fn(async () => {}) }
    })
  })

  it('選べるキャラを実装の陣で並べ直さずにカタログ順で表示する', async () => {
    vi.mocked(fetchCharacterCatalog).mockResolvedValue({
      ...characters,
      striker_cain: { ...character('striker_cain', 'カイン'), releaseWave: 3 },
      tactician_arle: { ...character('tactician_arle', 'アルル'), characterClass: 'Tactician', releaseWave: 2 },
      tutorial_tsukasa: { ...character('tutorial_tsukasa', 'つかさ'), hidden: true },
      guardian_mireille: { ...character('guardian_mireille', 'ミレイユ'), playable: false },
    })
    const { container } = renderLobby()
    await screen.findByRole('button', { name: 'アルルを選択' })
    expect(Array.from(container.querySelectorAll('[data-portrait]'), item => item.getAttribute('data-portrait')))
      .toEqual(['default', 'striker_shion', 'striker_cain', 'tactician_arle'])
  })

  it('ルーム番号と席の一覧を出す。ホストには印が付く', async () => {
    renderLobby()
    expect(await screen.findByText('123456')).toBeInTheDocument()
    const seats = within(screen.getByRole('list', { name: '席' })).getAllByRole('listitem')
    expect(seats).toHaveLength(2)
    expect(within(seats[0]).getByText('alice')).toBeInTheDocument()
    expect(within(seats[0]).getByText('ホスト')).toBeInTheDocument()
    expect(within(seats[1]).getByText('bob')).toBeInTheDocument()
    expect(within(seats[1]).queryByText('ホスト')).not.toBeInTheDocument()
    expect(within(seats[1]).getByText('準備OK')).toBeInTheDocument()
  })

  it('ほかの人が選んだキャラは選べず、誰が選んだかを出す', async () => {
    renderLobby()
    const taken = await screen.findByLabelText('転相拳士シオン（bob が選択中）')
    expect(taken).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(taken)
    expect(setRoomCharacter).not.toHaveBeenCalled()

    vi.mocked(setRoomCharacter).mockResolvedValue(room())
    fireEvent.click(screen.getByRole('button', { name: '残光剣士セラを選択' }))
    await waitFor(() => expect(setRoomCharacter).toHaveBeenCalledWith('alice', 'default'))
  })

  it('キャラを選ぶまで「準備できた」は押せない', async () => {
    renderLobby()
    expect(await screen.findByRole('button', { name: '準備できた' })).toBeDisabled()

    vi.mocked(getCurrentRoom).mockResolvedValue(room({
      seats: [
        { memberId: 'player:0', accountId: 'alice', characterId: 'default', ready: false, connected: true },
        { memberId: 'player:1', accountId: 'bob', characterId: 'striker_shion', ready: true, connected: true },
      ],
    }))
    await act(async () => { handlers.onRoomChanged?.() })
    const ready = await screen.findByRole('button', { name: '準備できた' })
    await waitFor(() => expect(ready).toBeEnabled())
    vi.mocked(setRoomReady).mockResolvedValue(room())
    fireEvent.click(ready)
    await waitFor(() => expect(setRoomReady).toHaveBeenCalledWith('alice', true))
  })

  it('「開始」はホストだけに出て、2 人以上で全員が準備できた時だけ押せる', async () => {
    renderLobby()
    expect(await screen.findByRole('button', { name: '開始' })).toBeDisabled()

    vi.mocked(getCurrentRoom).mockResolvedValue(room({
      seats: [
        { memberId: 'player:0', accountId: 'alice', characterId: 'default', ready: true, connected: true },
        { memberId: 'player:1', accountId: 'bob', characterId: 'striker_shion', ready: true, connected: true },
      ],
    }))
    await act(async () => { handlers.onRoomChanged?.() })
    await waitFor(() => expect(screen.getByRole('button', { name: '開始' })).toBeEnabled())
    vi.mocked(startRoom).mockResolvedValue(room({ phase: 'InRun' }))
    fireEvent.click(screen.getByRole('button', { name: '開始' }))
    await waitFor(() => expect(startRoom).toHaveBeenCalledWith('alice'))
  })

  it('ゲストには「開始」が出ない', async () => {
    vi.mocked(getCurrentRoom).mockResolvedValue(room({ myMemberId: 'player:1' }))
    renderLobby({ accountId: 'bob' })
    await screen.findByText('123456')
    expect(screen.queryByRole('button', { name: '開始' })).not.toBeInTheDocument()
  })

  it('RoomChanged が来たら取り直して、席の変化を出す', async () => {
    renderLobby()
    await screen.findByText('123456')
    vi.mocked(getCurrentRoom).mockResolvedValue(room({
      seats: [
        ...room().seats,
        { memberId: 'player:2', accountId: 'carol', characterId: null, ready: false, connected: false },
      ],
    }))
    await act(async () => { handlers.onRoomChanged?.() })
    const seats = await waitFor(() => {
      const items = within(screen.getByRole('list', { name: '席' })).getAllByRole('listitem')
      expect(items).toHaveLength(3)
      return items
    })
    expect(within(seats[2]).getByText('carol')).toBeInTheDocument()
    expect(within(seats[2]).getByText('切断中')).toBeInTheDocument()
  })

  it('開始されたら onStarted を呼ぶ', async () => {
    const onStarted = vi.fn()
    renderLobby({ onStarted })
    await screen.findByText('123456')
    vi.mocked(getCurrentRoom).mockResolvedValue(room({ phase: 'InRun' }))
    await act(async () => { handlers.onRoomChanged?.() })
    await waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
  })

  it('ルームが閉じたら onClosed に理由を渡す', async () => {
    const onClosed = vi.fn()
    renderLobby({ onClosed })
    await screen.findByText('123456')
    await act(async () => { handlers.onRoomClosed?.('hostLeft') })
    expect(onClosed).toHaveBeenCalledWith('hostLeft')
  })
})
