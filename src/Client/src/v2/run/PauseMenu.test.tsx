// 旅の途中のメニューの「感想を送る」: 出すか・送れるか・送れたと出す時。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { PauseMenu } from './PauseMenu'

const { api } = vi.hoisted(() => ({ api: { fetchFeedbackLink: vi.fn(), sendFeedback: vi.fn() } }))
vi.mock('../../api/feedback', async original => ({ ...await original<typeof import('../../api/feedback')>(), fetchFeedbackLink: api.fetchFeedbackLink, sendFeedback: api.sendFeedback }))
vi.mock('../../context/AccountContext', () => ({ useAccount: () => ({ accountId: 'aki' }) }))
vi.mock('../screens/SettingsScreen', () => ({ SettingsScreen: () => null }))

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) => act(async () => { fireEvent.click(button(name)) })
const box = () => screen.getByRole('textbox', { name: '感想' })
const write = (text: string) => act(async () => { fireEvent.change(box(), { target: { value: text } }) })
async function open(link: 'connected' | 'preview' | 'hidden', where?: string) {
  api.fetchFeedbackLink.mockResolvedValue(link)
  const props = { onClose: vi.fn(), onExit: vi.fn(), onAbandon: vi.fn() }
  await act(async () => { render(<PauseMenu inBattle={where === 'battle'} busy={false} where={where} {...props} />) })
  return props
}

beforeEach(() => {
  api.sendFeedback.mockReset().mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('旅の途中のメニューの「感想を送る」', () => {
  it('サーバーが受け付けない配る版では、メニューに出さない（F のキーも効かない）', async () => {
    await open('hidden')
    expect(screen.queryByRole('button', { name: /感想を送る/ })).toBeNull()
    await act(async () => { fireEvent.keyDown(window, { key: 'f' }) })
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(button(/^設定/)).toBeInTheDocument()
  })

  it('つながっている時は、書いた文に今の画面を添えて送り、サーバーが受け取ってから「送りました」と出す', async () => {
    let done = () => {}
    api.sendFeedback.mockReturnValue(new Promise<void>((resolve) => { done = resolve }))
    await open('connected', 'battle')
    await press(/感想を送る/)
    expect(button('送る')).toBeDisabled()
    expect(screen.getByRole('dialog').textContent).toContain('今の画面（戦闘）')
    // 送る物の説明に、記録される物（アカウントと旅の番号）も書く。
    expect(screen.getByRole('dialog').textContent).toContain('アカウントと旅の番号も一緒に記録します')
    await write('  盾の数字が見やすい。  ')
    await press('送る')
    expect(api.sendFeedback).toHaveBeenCalledExactlyOnceWith('aki', { text: '盾の数字が見やすい。', screen: 'battle', room: false })
    // 返事が来るまでは、送れたと出さない。
    expect(screen.queryByText(/送りました/)).toBeNull()
    expect(button('送っています…')).toBeDisabled()
    await act(async () => { done() })
    expect(screen.getByRole('status').textContent).toContain('送りました')
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('送れなかった時は、送れなかったと出して、書いた文を残す。メニューへ戻っても消えない', async () => {
    api.sendFeedback.mockRejectedValue(new Error('サーバーに届きません'))
    await open('connected')
    await press(/感想を送る/)
    await write('地図が見づらい')
    await press('送る')
    expect(screen.getByRole('alert').textContent).toContain('送れませんでした')
    expect(screen.getByRole('alert').textContent).toContain('サーバーに届きません')
    expect(screen.queryByText(/送りました/)).toBeNull()
    expect(box()).toHaveValue('地図が見づらい')
    await press('戻る')
    await act(async () => { fireEvent.keyDown(window, { key: 'f' }) })
    expect(box()).toHaveValue('地図が見づらい')
  })

  it('サーバーに断られた時は、その訳をそのまま出す。続けて送りすぎ（429）なら、少し待つように書く', async () => {
    await open('connected')
    await press(/感想を送る/)
    await write('もう 1 通')
    api.sendFeedback.mockRejectedValueOnce(new ApiError(429, JSON.stringify({ title: '続けて送れるのは、1分に1回までです。' })))
    await press('送る')
    expect(screen.getByRole('alert').textContent).toBe('送れませんでした。（続けて送れるのは、1分に1回までです。）書いた文は残っています。少し待ってから、もう一度お試しください。')
    expect(box()).toHaveValue('もう 1 通')
    // 中身が決まりに合わない（400）時は、待つようには書かない。
    api.sendFeedback.mockRejectedValueOnce(new ApiError(400, JSON.stringify({ title: '感想は1000字までです。' })))
    await press('送る')
    expect(screen.getByRole('alert').textContent).toBe('送れませんでした。（感想は1000字までです。）書いた文は残っています。もう一度お試しください。')
    // 送れた時だけ、文が消える。
    await press('送る')
    expect(screen.getByRole('status').textContent).toContain('送りました')
  })

  it('画面だけの確認（開発サーバー）では「準備中」と書き、書いても送れない', async () => {
    await open('preview')
    expect(button(/感想を送る/).textContent).toContain('準備中')
    await press(/感想を送る/)
    await write('書いてみた')
    expect(screen.getByRole('dialog').textContent).toContain('準備中')
    expect(button('送る')).toBeDisabled()
    expect(api.sendFeedback).not.toHaveBeenCalled()
  })

  it('文を書いている間は、メニューのキー（Q・X）が効かない', async () => {
    const { onExit } = await open('connected')
    await press(/感想を送る/)
    fireEvent.keyDown(box(), { key: 'q' })
    fireEvent.keyDown(box(), { key: 'x' })
    expect(onExit).not.toHaveBeenCalled()
    expect(box()).toBeInTheDocument()
  })
})
