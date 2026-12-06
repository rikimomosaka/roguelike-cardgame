import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoom, fetchRoomsEnabled, getCurrentRoom, joinRoom } from '../api/rooms'
import type { RoomDto } from '../api/types'
import { AccountProvider } from '../context/AccountContext'
import { MainMenuScreen } from './MainMenuScreen'

vi.mock('../hooks/useCharacterCatalog', () => ({
  useCharacterCatalog: () => ({ catalog: null, names: {}, loading: false }),
}))
vi.mock('../api/runs', () => ({
  getCurrentRun: vi.fn().mockResolvedValue(null),
  getPlaytestInfo: vi.fn().mockResolvedValue({ enabled: false }),
  startPlaytestRun: vi.fn(),
}))
vi.mock('../api/tutorial', () => ({
  getTutorialStatus: vi.fn().mockResolvedValue({ offered: true, completed: true }),
  declineTutorial: vi.fn(),
}))
vi.mock('../api/rooms', () => ({
  fetchRoomsEnabled: vi.fn(),
  getCurrentRoom: vi.fn(),
  createRoom: vi.fn(),
  joinRoom: vi.fn(),
}))

const lobby: RoomDto = {
  code: '654321', phase: 'Lobby', hostAccountId: 'alice', myMemberId: 'player:0',
  seats: [{ memberId: 'player:0', accountId: 'alice', characterId: null, ready: false, connected: true }],
}

function renderMenu(onOpenRoom = vi.fn(), notice?: string) {
  localStorage.setItem('rcg.accountId', 'alice')
  render(
    <AccountProvider>
      <MainMenuScreen
        onOpenSettings={() => {}}
        onLogout={() => {}}
        onAchievements={() => {}}
        onOpenRoom={onOpenRoom}
        notice={notice}
      />
    </AccountProvider>,
  )
  return onOpenRoom
}

describe('MainMenuScreen のルームの入口', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(fetchRoomsEnabled).mockResolvedValue(true)
    vi.mocked(getCurrentRoom).mockResolvedValue(null)
  })

  it('ルームが使えないサーバーでは、マルチは準備中のまま', async () => {
    vi.mocked(fetchRoomsEnabled).mockResolvedValue(false)
    renderMenu()
    await waitFor(() => expect(fetchRoomsEnabled).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'マルチ' }))
    expect(await screen.findByText(/準備中/)).toBeInTheDocument()
  })

  it('マルチからルームを作ると、そのルームを開く', async () => {
    vi.mocked(createRoom).mockResolvedValue(lobby)
    const onOpenRoom = renderMenu()
    await waitFor(() => expect(getCurrentRoom).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'マルチ' }))
    fireEvent.click(await screen.findByRole('button', { name: 'ルームを作る' }))
    await waitFor(() => expect(onOpenRoom).toHaveBeenCalledWith(lobby))
    expect(createRoom).toHaveBeenCalledWith('alice')
  })

  it('番号は数字 6 桁を入れた時だけ「入る」を押せる', async () => {
    vi.mocked(joinRoom).mockResolvedValue({ ...lobby, myMemberId: 'player:1' })
    const onOpenRoom = renderMenu()
    await waitFor(() => expect(getCurrentRoom).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'マルチ' }))
    const input = await screen.findByLabelText('ルーム番号')
    const join = screen.getByRole('button', { name: '入る' })
    fireEvent.change(input, { target: { value: '12a45' } })
    expect(join).toBeDisabled()
    fireEvent.change(input, { target: { value: '654321' } })
    expect(join).toBeEnabled()
    fireEvent.click(join)
    await waitFor(() => expect(joinRoom).toHaveBeenCalledWith('alice', '654321'))
    await waitFor(() => expect(onOpenRoom).toHaveBeenCalled())
  })

  it('入れなかった時は理由を出す', async () => {
    vi.mocked(joinRoom).mockRejectedValue(new Error('その番号のルームはありません。'))
    renderMenu()
    await waitFor(() => expect(getCurrentRoom).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'マルチ' }))
    fireEvent.change(await screen.findByLabelText('ルーム番号'), { target: { value: '000000' } })
    fireEvent.click(screen.getByRole('button', { name: '入る' }))
    expect(await screen.findByText('その番号のルームはありません。')).toBeInTheDocument()
  })

  it('席があるルームがあれば「ルームに戻る」を出す', async () => {
    vi.mocked(getCurrentRoom).mockResolvedValue({ ...lobby, phase: 'InRun' })
    const onOpenRoom = renderMenu()
    fireEvent.click(await screen.findByRole('button', { name: 'ルームに戻る' }))
    expect(onOpenRoom).toHaveBeenCalledWith({ ...lobby, phase: 'InRun' })
    expect(screen.queryByRole('button', { name: 'マルチ' })).not.toBeInTheDocument()
  })

  it('お知らせ（ルームが閉じた理由など）を出して、閉じられる', async () => {
    renderMenu(vi.fn(), 'ホストが戻らなかったため、ランを終了しました。')
    expect(await screen.findByText('ホストが戻らなかったため、ランを終了しました。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }))
    expect(screen.queryByText('ホストが戻らなかったため、ランを終了しました。')).not.toBeInTheDocument()
  })
})
