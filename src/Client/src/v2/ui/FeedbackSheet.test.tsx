// 旅の外（メインメニュー・旅の結果）の「感想を送る」: 出すか・どの画面として送るか。窓の中身は PauseMenu.test.tsx と同じ部品。
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackButton } from './FeedbackSheet'

const { api } = vi.hoisted(() => ({ api: { fetchFeedbackLink: vi.fn(), sendFeedback: vi.fn() } }))
vi.mock('../../api/feedback', async original => ({ ...await original<typeof import('../../api/feedback')>(), fetchFeedbackLink: api.fetchFeedbackLink, sendFeedback: api.sendFeedback }))
vi.mock('../../context/AccountContext', () => ({ useAccount: () => ({ accountId: 'aki' }) }))

async function show(link: 'connected' | 'preview' | 'hidden') {
  api.fetchFeedbackLink.mockResolvedValue(link)
  await act(async () => { render(<FeedbackButton where="menu" />) })
}

beforeEach(() => { api.sendFeedback.mockReset().mockResolvedValue(undefined) })
afterEach(() => cleanup())

describe('旅の外の「感想を送る」', () => {
  it('受け付けない配る版では出さない', async () => {
    await show('hidden')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('メインメニューからは「メニュー」として送る。閉じても書きかけの文は残る', async () => {
    await show('connected')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '感想を送る' })) })
    const dialog = screen.getByRole('dialog')
    expect(dialog.textContent).toContain('今の画面（メニュー）')
    expect(dialog.textContent).toContain('アカウントと旅の番号も一緒に記録します')
    fireEvent.change(within(dialog).getByRole('textbox', { name: '感想' }), { target: { value: '  音が良い ' } })
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: '戻る' })) })
    expect(screen.queryByRole('dialog')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '感想を送る' })) })
    expect(screen.getByRole('textbox', { name: '感想' })).toHaveValue('  音が良い ')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '送る' })) })
    expect(api.sendFeedback).toHaveBeenCalledExactlyOnceWith('aki', { text: '音が良い', screen: 'menu', room: false })
    expect(screen.getByRole('status').textContent).toContain('送りました')
  })

  it('画面だけの確認（開発サーバー）では「準備中」と書き、送れない', async () => {
    await show('preview')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '感想を送る（準備中）' })) })
    fireEvent.change(screen.getByRole('textbox', { name: '感想' }), { target: { value: '書いた' } })
    expect(screen.getByRole('button', { name: '送る' })).toBeDisabled()
    expect(api.sendFeedback).not.toHaveBeenCalled()
  })

  it('窓の見た目は、旅の画面の CSS に頼らない（旅の外でも同じ大きさで出る）', () => {
    const css = readFileSync('src/v2/styles/feedback.css', 'utf8').replaceAll('\r\n', '\n')
    expect(css).toMatch(/\.kv-sheet\.kv-feedback \{ width: 640px; \}/)
    expect(readFileSync('src/v2/ui/FeedbackSheet.tsx', 'utf8')).toContain("import '../styles/feedback.css'")
    expect(readFileSync('src/v2/styles/run.css', 'utf8')).not.toMatch(/\.kv-feedback[^\n]*\{/)
  })
})
