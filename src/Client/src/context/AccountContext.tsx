import { createContext, useCallback, useContext, useState } from 'react'
import type { ReactNode } from 'react'
import { adminAccountId } from '../admin/accountId'
import { ACCOUNT_TOKEN_STORAGE_KEY, readAccountToken } from '../api/client'

const STORAGE_KEY = 'rcg.accountId'
/** 最後にログインした ID。ログアウト後もログイン画面の入力欄に入れておく。 */
const LAST_ID_STORAGE_KEY = 'rcg.lastAccountId'

type AccountContextValue = {
  accountId: string | null
  /** token はログイン・作成の応答で受け取ったもの（パスワード未設定のアカウントには無い）。 */
  login: (id: string, token?: string | null) => void
  logout: () => void
}

const AccountContext = createContext<AccountContextValue | null>(null)

// eslint-disable-next-line react-refresh/only-export-components
export function readLastAccountId(): string {
  try {
    return localStorage.getItem(LAST_ID_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

function endManagement() {
  if (!import.meta.env.DEV) return
  const id = adminAccountId(localStorage.getItem(STORAGE_KEY))
  const token = readAccountToken()
  if (!id || !token) return
  void fetch('/api/v1/admin/logout', {
    method: 'POST', keepalive: true,
    headers: { 'X-Account-Id': id, 'X-Account-Token': token },
  }).catch(() => {})
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const [accountId, setAccountId] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : window.localStorage.getItem(STORAGE_KEY),
  )

  const login = useCallback((id: string, token?: string | null) => {
    endManagement()
    localStorage.setItem(STORAGE_KEY, id)
    localStorage.setItem(LAST_ID_STORAGE_KEY, id)
    if (token) localStorage.setItem(ACCOUNT_TOKEN_STORAGE_KEY, token)
    else localStorage.removeItem(ACCOUNT_TOKEN_STORAGE_KEY)
    setAccountId(id)
  }, [])

  const logout = useCallback(() => {
    endManagement()
    const current = localStorage.getItem(STORAGE_KEY)
    if (current) localStorage.setItem(LAST_ID_STORAGE_KEY, current)
    localStorage.removeItem(STORAGE_KEY)
    localStorage.removeItem(ACCOUNT_TOKEN_STORAGE_KEY)
    setAccountId(null)
  }, [])

  return (
    <AccountContext.Provider value={{ accountId, login, logout }}>
      {children}
    </AccountContext.Provider>
  )
}

// This hook intentionally shares the provider's module so both use the same
// private context instance. It is not a React component Fast Refresh boundary.
// eslint-disable-next-line react-refresh/only-export-components
export function useAccount(): AccountContextValue {
  const ctx = useContext(AccountContext)
  if (!ctx) throw new Error('useAccount must be used within AccountProvider')
  return ctx
}
