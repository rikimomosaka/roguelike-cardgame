import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountProvider } from '../context/AccountContext'
import { LoginScreen } from './LoginScreen'

const onLoggedIn = vi.fn()

function renderScreen() {
  return render(
    <AccountProvider>
      <LoginScreen onLoggedIn={onLoggedIn} />
    </AccountProvider>,
  )
}

function fill(id: string, password: string) {
  fireEvent.change(screen.getByLabelText('アカウント ID'), { target: { value: id } })
  fireEvent.change(screen.getByLabelText('パスワード'), { target: { value: password } })
}

function sentRequest(fetchMock: ReturnType<typeof vi.fn>) {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
  return { url, method: init.method, body: JSON.parse(String(init.body)) as Record<string, unknown> }
}

describe('LoginScreen', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    localStorage.clear()
    onLoggedIn.mockClear()
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('タイトルの立ち絵もセラ、シオン、カインの順に並べる', () => {
    const { container } = renderScreen()
    expect(Array.from(container.querySelectorAll('.title-portraits__leaf'), item => item.getAttribute('data-portrait')))
      .toEqual(['default', 'striker_shion', 'striker_cain'])
  })

  it('renders both tabs', () => {
    renderScreen()
    expect(screen.getByRole('tab', { name: '新規作成' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '既存 ID で続行' })).toBeInTheDocument()
  })

  it('rejects empty id before sending request', () => {
    renderScreen()
    fireEvent.click(screen.getByRole('button', { name: 'アカウント作成' }))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.getByText(/入力してください/i)).toBeInTheDocument()
  })

  it('rejects a missing or too short password before sending request', () => {
    renderScreen()
    fireEvent.change(screen.getByLabelText('アカウント ID'), { target: { value: 'alice' } })
    fireEvent.click(screen.getByRole('button', { name: 'アカウント作成' }))
    expect(screen.getByText('パスワードを入力してください。')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('パスワード'), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'アカウント作成' }))
    expect(screen.getByRole('alert')).toHaveTextContent('4 文字以上')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('creates new account with the password and keeps the token', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ id: 'alice', createdAt: '2026-04-20T12:00:00Z', hasPassword: true, token: 'tok-alice' }),
        { status: 201 },
      ),
    )
    renderScreen()
    fill('alice', 'secret-1')
    fireEvent.click(screen.getByRole('button', { name: 'アカウント作成' }))

    await waitFor(() => expect(onLoggedIn).toHaveBeenCalledWith('alice'))
    expect(sentRequest(fetchMock)).toEqual({
      url: '/api/v1/accounts',
      method: 'POST',
      body: { accountId: 'alice', password: 'secret-1' },
    })
    expect(localStorage.getItem('rcg.accountId')).toBe('alice')
    expect(localStorage.getItem('rcg.accountToken')).toBe('tok-alice')
  })

  it('shows conflict message on 409', async () => {
    fetchMock.mockResolvedValue(new Response('dup', { status: 409 }))
    renderScreen()
    fill('dup', 'secret-1')
    fireEvent.click(screen.getByRole('button', { name: 'アカウント作成' }))

    await waitFor(() =>
      expect(screen.getByText(/すでに使われています/)).toBeInTheDocument(),
    )
    expect(onLoggedIn).not.toHaveBeenCalled()
  })

  it('logs in an existing account by sending the password', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ id: 'Bob', createdAt: '2026-04-20T12:00:00Z', hasPassword: true, token: 'tok-bob' }),
        { status: 200 },
      ),
    )
    renderScreen()
    fireEvent.click(screen.getByRole('tab', { name: '既存 ID で続行' }))
    fill('bob', 'hunter22')
    fireEvent.click(screen.getByRole('button', { name: 'ログイン' }))

    // サーバーに保存されている綴りでログインする。
    await waitFor(() => expect(onLoggedIn).toHaveBeenCalledWith('Bob'))
    expect(sentRequest(fetchMock)).toEqual({
      url: '/api/v1/accounts/login',
      method: 'POST',
      body: { accountId: 'bob', password: 'hunter22' },
    })
    expect(localStorage.getItem('rcg.accountToken')).toBe('tok-bob')
  })

  it('shows not-found message on 404 existing flow', async () => {
    fetchMock.mockResolvedValue(new Response('missing', { status: 404 }))
    renderScreen()
    fireEvent.click(screen.getByRole('tab', { name: '既存 ID で続行' }))
    fill('ghost', 'whatever')
    fireEvent.click(screen.getByRole('button', { name: 'ログイン' }))

    await waitFor(() =>
      expect(screen.getByText(/登録されていません/)).toBeInTheDocument(),
    )
  })

  it('shows a wrong-password message on 401 and does not log in', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ title: 'パスワードが違います。', status: 401 }), { status: 401 }),
    )
    renderScreen()
    fireEvent.click(screen.getByRole('tab', { name: '既存 ID で続行' }))
    fill('bob', 'not-it')
    fireEvent.click(screen.getByRole('button', { name: 'ログイン' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('パスワードが違います。'))
    expect(onLoggedIn).not.toHaveBeenCalled()
    expect(localStorage.getItem('rcg.accountId')).toBeNull()
  })

  it('shows the server explanation when login is temporarily locked', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ title: 'パスワードを続けてまちがえました。30 秒待ってからやり直してください。', status: 429 }),
        { status: 429 },
      ),
    )
    renderScreen()
    fireEvent.click(screen.getByRole('tab', { name: '既存 ID で続行' }))
    fill('bob', 'not-it')
    fireEvent.click(screen.getByRole('button', { name: 'ログイン' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('30 秒待って'))
  })

  it('starts on the existing tab with the last used id filled in', () => {
    localStorage.setItem('rcg.lastAccountId', 'carol')
    renderScreen()
    expect(screen.getByRole('tab', { name: '既存 ID で続行' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('アカウント ID')).toHaveValue('carol')
    expect(screen.getByRole('button', { name: 'ログイン' })).toBeInTheDocument()
  })

  it('rejects id with slash in client-side validation', () => {
    renderScreen()
    fireEvent.change(screen.getByLabelText('アカウント ID'), { target: { value: 'bad/id' } })
    fireEvent.click(screen.getByRole('button', { name: 'アカウント作成' }))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.getByText(/使用できない文字/)).toBeInTheDocument()
  })
})
