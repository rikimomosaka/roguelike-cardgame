// ルームの待合: 棚の顔を押すと選ぶ・ほかの人の物は見るだけ・始まったら 1 度だけ知らせる。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RoomDto, RoomSeatDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import type { RoomContextValue } from '../../room/RoomContext'
import { LobbyScreen } from './LobbyScreen'

const { rooms, hub } = vi.hoisted(() => ({
  rooms: { leaveRoom: vi.fn(), setRoomCharacter: vi.fn(), setRoomReady: vi.fn(), startRoom: vi.fn() },
  hub: { now: {} as Partial<RoomContextValue> },
}))
vi.mock('../../api/rooms', () => rooms)
vi.mock('../../room/RoomContext', () => ({ useRoom: () => hub.now }))
vi.mock('../../context/AccountContext', () => ({ useAccount: () => ({ accountId: 'aki' }) }))
vi.mock('../../presentation', async original => ({ ...await original<typeof import('../../presentation')>(), usePresentationSettings: () => ({ effectiveMotionLevel: 'off' }) }))
vi.mock('../ui/kvHooks', async original => ({ ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => ({ se: vi.fn() }) }))
vi.mock('../../api/catalog', async (original) => {
  const hero = (id: string, name: string, playable = true) => ({ id, name, maxHp: 70, playable, deck: ['jab'], characterClass: 'Striker' })
  return {
    ...await original<typeof import('../../api/catalog')>(), getCardCatalog: async () => ({}),
    fetchCharacterCatalog: async () => ({ default: hero('default', 'セラ'), striker_shion: hero('striker_shion', 'シオン'), striker_cain: hero('striker_cain', 'カイン'), later: hero('later', 'だれか', false) }),
  }
})

const seat = (index: number, over: Partial<RoomSeatDto> = {}): RoomSeatDto => ({ memberId: `m${index}`, accountId: ['aki', 'fuyu'][index], characterId: null, ready: false, connected: true, ...over })
const room = (seats: RoomSeatDto[], over: Partial<RoomDto> = {}): RoomDto => ({ code: '123456', phase: 'Lobby', hostAccountId: 'aki', myMemberId: 'm0', seats, ...over })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) => act(async () => { fireEvent.click(button(name)) })
const setRoom = vi.fn()

async function open(value: RoomDto) {
  const props = { onStarted: vi.fn(), onLeft: vi.fn() }
  const show = (next: RoomDto) => {
    hub.now = { room: next, setRoom, connectionState: 'connected' }
    return <TooltipHost><LobbyScreen {...props} /></TooltipHost>
  }
  const view = render(show(value))
  await screen.findByRole('button', { name: /^セラ/ })
  return { ...props, turn: (next: RoomDto) => act(async () => { view.rerender(show(next)) }) }
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  for (const command of Object.values(rooms)) command.mockReset().mockResolvedValue(room([seat(0), seat(1)]))
  setRoom.mockReset()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('待合', () => {
  it('空いている主人公は、押すと自分の物になる。ほかの人の物と準備中の人は、見るだけ', async () => {
    await open(room([seat(0), seat(1, { characterId: 'striker_shion' })]))
    await press('シオン（fuyu が選択中）')
    expect(screen.getByRole('status')).toHaveTextContent('fuyu が選択中です。')
    await press('だれか（準備中）')
    expect(screen.queryByRole('button', { name: /^初期デッキ/ })).toBeNull()
    expect(rooms.setRoomCharacter).not.toHaveBeenCalled()
    expect(button('だれか（準備中）')).toHaveAttribute('aria-pressed', 'true')
    await press('カイン')
    expect(rooms.setRoomCharacter).toHaveBeenCalledExactlyOnceWith('aki', 'striker_cain')
    expect(setRoom).toHaveBeenCalledOnce()
  })

  it('見ている自分の主人公をもう一度押すと、選ぶのをやめる。準備を済ませた後は替えられない', async () => {
    const { turn } = await open(room([seat(0, { characterId: 'default' }), seat(1)]))
    await press('セラ（あなたのキャラクター）')
    expect(rooms.setRoomCharacter).toHaveBeenLastCalledWith('aki', null)
    await turn(room([seat(0, { characterId: 'default', ready: true }), seat(1)]))
    await press('カイン')
    expect(rooms.setRoomCharacter).toHaveBeenCalledOnce()
    await press('準備を取り消す')
    expect(rooms.setRoomReady).toHaveBeenLastCalledWith('aki', false)
  })

  it('続けて押した時は、返事を待って、最後に押した人だけを選ぶ', async () => {
    let answer = (_: RoomDto) => { void _ }
    rooms.setRoomCharacter.mockReturnValueOnce(new Promise<RoomDto>(resolve => { answer = resolve }))
    await open(room([seat(0), seat(1)]))
    await press('セラ')
    await press('シオン')
    await press('カイン')
    expect(rooms.setRoomCharacter).toHaveBeenCalledTimes(1)
    await act(async () => { answer(room([seat(0, { characterId: 'default' }), seat(1)])) })
    expect(rooms.setRoomCharacter.mock.calls).toEqual([['aki', 'default'], ['aki', 'striker_cain']])
  })

  it('開始はホストだけに出て、全員の準備ができるまで押せない。断られたら、理由を出す', async () => {
    const ready = { characterId: 'default', ready: true }
    const { turn } = await open(room([seat(0, ready), seat(1, { characterId: 'striker_shion' })]))
    expect(button('開始')).toBeDisabled()
    await turn(room([seat(0, ready), seat(1, { characterId: 'striker_shion', ready: true })]))
    rooms.startRoom.mockRejectedValue(new Error('もう始まっています。'))
    await press('開始')
    expect(screen.getByRole('alert')).toHaveTextContent('もう始まっています。')
    await turn(room([seat(0, ready), seat(1, ready)], { myMemberId: 'm1' }))
    expect(screen.queryByRole('button', { name: '開始' })).toBeNull()
  })

  it('ランが始まったら、1 度だけ旅へ移る。出る時は、席を立ててから戻る', async () => {
    const { onStarted, onLeft, turn } = await open(room([seat(0), seat(1)]))
    rooms.leaveRoom.mockRejectedValue(new Error('席が無い'))
    await press('出る')
    expect(rooms.leaveRoom).toHaveBeenCalledExactlyOnceWith('aki')
    expect(onLeft).toHaveBeenCalledOnce()
    await turn(room([seat(0), seat(1)], { phase: 'InRun' }))
    await turn(room([seat(0), seat(1)], { phase: 'InRun', code: '123456' }))
    expect(onStarted).toHaveBeenCalledOnce()
  })
})
