import { render, screen, waitFor } from '@testing-library/react'
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, UNAUTHORIZED_EVENT } from './api/client'
import App from './App'

const account = vi.hoisted(() => ({ logout: vi.fn() }))
const accountsApi = vi.hoisted(() => ({ getAccount: vi.fn() }))

vi.mock('./api/accounts', () => accountsApi)

vi.mock('./context/AccountContext', () => ({
  useAccount: () => ({ accountId: 'alice', logout: account.logout }),
}))

vi.mock('./audio', () => ({
  useAudio: () => ({ playBgm: vi.fn(), playSe: vi.fn(async () => true), stopBgm: vi.fn() }),
}))

vi.mock('./screens/MainMenuScreen', () => ({
  MainMenuScreen: () => <p>mocked main menu</p>,
}))

vi.mock('./screens/LoginScreen', () => ({
  LoginScreen: () => <p>mocked login</p>,
}))

describe('App login state', () => {
  beforeEach(() => {
    localStorage.clear()
    account.logout.mockClear()
    accountsApi.getAccount.mockReset()
    accountsApi.getAccount.mockResolvedValue({ id: 'alice', hasPassword: true })
  })

  it('opens the main menu when the stored login is still accepted', async () => {
    localStorage.setItem('rcg.accountToken', 'tok-alice')
    render(<App />)

    expect(await screen.findByText('mocked main menu')).toBeInTheDocument()
    expect(account.logout).not.toHaveBeenCalled()
  })

  it('asks a device without a login token to log in again', async () => {
    render(<App />)

    expect(await screen.findByText('mocked login')).toBeInTheDocument()
    expect(account.logout).toHaveBeenCalledTimes(1)
    expect(accountsApi.getAccount).not.toHaveBeenCalled()
  })

  it('returns to login when the server rejects the stored token at startup', async () => {
    localStorage.setItem('rcg.accountToken', 'stale')
    accountsApi.getAccount.mockRejectedValue(new ApiError(401, '{}'))
    render(<App />)

    expect(await screen.findByText('mocked login')).toBeInTheDocument()
    expect(account.logout).toHaveBeenCalledTimes(1)
  })

  it('returns to login when the token is rejected in the middle of play', async () => {
    localStorage.setItem('rcg.accountToken', 'tok-alice')
    render(<App />)
    expect(await screen.findByText('mocked main menu')).toBeInTheDocument()

    act(() => {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    })

    await waitFor(() => expect(screen.getByText('mocked login')).toBeInTheDocument())
    expect(account.logout).toHaveBeenCalledTimes(1)
  })
})
